//! Live analysis of what the PC is playing: WASAPI loopback of the default OUTPUT device
//! (never the microphone; nothing is stored). Emits "audio:frame" about 60 times a second.

use crate::types::{AudioFrame, Emitter};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use parking_lot::Mutex;
use rustfft::{num_complex::Complex, FftPlanner};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// FFT sizes: 4096 for the bass end of the spectrum (11.7 Hz bins at 48 kHz), 2048 for the rest
/// (faster response), 1024 for onsets and beats (lowest latency).
const FFT_BIG: usize = 4096;
const FFT_MID: usize = 2048;
const FFT_ONSET: usize = 1024;
/// Spectrum bands whose top edge is below this come from the 4096-point FFT.
const SPLIT_HZ: f32 = 250.0;
const BINS: usize = 32;
const SPEC_LO: f32 = 30.0;
const SPEC_HI: f32 = 16000.0;
/// Spectrum display: dB range below the running peak, how fast the peak falls per frame (~3 dB/s),
/// and the quietest the peak may get (so near-silence is not blown up to full scale).
const SPEC_RANGE_DB: f32 = 48.0;
const SPEC_PEAK_FALL_DB: f32 = 0.05;
const SPEC_PEAK_FLOOR_DB: f32 = -45.0;
/// Tempo search range and the onset history it looks at.
const MIN_BPM: f32 = 70.0;
const MAX_BPM: f32 = 180.0;
const TEMPO_WINDOW_S: f64 = 8.0;
/// Shortest gap between two detected beats (200 BPM).
const MIN_BEAT_INTERVAL: Duration = Duration::from_millis(300);
/// The onset window reports a transient a little after it happens.
const ONSET_LATENCY_S: f64 = 0.010;
/// Log bands (30 Hz..8 kHz) for the tempo onset envelope.
const ONSET_BANDS: usize = 24;

struct Shared {
    buf: Mutex<VecDeque<f32>>,
    sample_rate: AtomicU32,
}

/// Called with the beat strength whenever a beat is detected (used to push beats to phones).
pub type BeatHook = Arc<dyn Fn(f32) + Send + Sync>;

pub fn start(emit: Emitter, on_beat: BeatHook) {
    let shared = Arc::new(Shared { buf: Mutex::new(VecDeque::with_capacity(48_000)), sample_rate: AtomicU32::new(48_000) });
    let s1 = shared.clone();
    std::thread::Builder::new().name("audio-capture".into()).spawn(move || capture_loop(s1)).expect("spawn audio capture");
    std::thread::Builder::new()
        .name("audio-analysis".into())
        .spawn(move || analysis_loop(shared, emit, on_beat))
        .expect("spawn audio analysis");
}

fn capture_loop(shared: Arc<Shared>) {
    loop {
        match open_stream(&shared) {
            Ok((stream, name, failed)) => {
                let _ = stream.play();
                // Watch for errors or a default device change.
                loop {
                    std::thread::sleep(Duration::from_millis(1000));
                    if failed.load(Ordering::Relaxed) {
                        break;
                    }
                    let cur = cpal::default_host().default_output_device().and_then(|d| d.name().ok());
                    if cur.as_deref() != Some(name.as_str()) {
                        break;
                    }
                }
                drop(stream);
            }
            Err(e) => {
                log::warn!("audio loopback unavailable: {e}");
            }
        }
        std::thread::sleep(Duration::from_secs(2));
    }
}

fn open_stream(shared: &Arc<Shared>) -> Result<(cpal::Stream, String, Arc<AtomicBool>), String> {
    let host = cpal::default_host();
    let dev = host.default_output_device().ok_or("no output device")?;
    let name = dev.name().unwrap_or_default();
    let cfg = dev.default_output_config().map_err(|e| e.to_string())?;
    let channels = cfg.channels() as usize;
    shared.sample_rate.store(cfg.sample_rate().0, Ordering::Relaxed);
    let failed = Arc::new(AtomicBool::new(false));
    let f2 = failed.clone();
    let err_cb = move |e: cpal::StreamError| {
        log::warn!("audio stream error: {e}");
        f2.store(true, Ordering::Relaxed);
    };
    let sc: cpal::StreamConfig = cfg.config();
    fn push<T: Copy>(shared: &Shared, data: &[T], channels: usize, conv: impl Fn(T) -> f32) {
        let mut b = shared.buf.lock();
        for frame in data.chunks(channels.max(1)) {
            let s: f32 = frame.iter().map(|x| conv(*x)).sum::<f32>() / frame.len() as f32;
            b.push_back(s);
        }
        let cap = 48_000;
        while b.len() > cap {
            b.pop_front();
        }
    }
    let sh = shared.clone();
    let stream = match cfg.sample_format() {
        cpal::SampleFormat::F32 => dev.build_input_stream(&sc, move |d: &[f32], _| push(&sh, d, channels, |x| x), err_cb, None),
        cpal::SampleFormat::I16 => {
            dev.build_input_stream(&sc, move |d: &[i16], _| push(&sh, d, channels, |x| x as f32 / 32768.0), err_cb, None)
        }
        cpal::SampleFormat::I32 => dev.build_input_stream(
            &sc,
            move |d: &[i32], _| push(&sh, d, channels, |x| x as f32 / 2147483648.0),
            err_cb,
            None,
        ),
        cpal::SampleFormat::U16 => dev.build_input_stream(
            &sc,
            move |d: &[u16], _| push(&sh, d, channels, |x| (x as f32 - 32768.0) / 32768.0),
            err_cb,
            None,
        ),
        f => return Err(format!("unsupported sample format {f:?}")),
    }
    .map_err(|e| e.to_string())?;
    Ok((stream, name, failed))
}

/// Running peak tracker for auto-gain.
struct Agc {
    peak: f32,
    floor: f32,
}
impl Agc {
    fn new(floor: f32) -> Self {
        Agc { peak: floor, floor }
    }
    fn norm(&mut self, v: f32) -> f32 {
        self.peak = (self.peak * 0.997).max(v).max(self.floor);
        (v / self.peak).clamp(0.0, 1.0)
    }
}

fn smooth(prev: f32, next: f32, attack: f32, release: f32) -> f32 {
    let k = if next > prev { attack } else { release };
    prev + (next - prev) * k
}

/// One FFT size with its Hann window. `power` gives the one-sided power per bin, scaled so the
/// bins sum to the mean square of the signal. That makes band powers comparable between FFT sizes.
struct Spec {
    n: usize,
    fft: Arc<dyn rustfft::Fft<f32>>,
    hann: Vec<f32>,
    norm: f32,
}

impl Spec {
    fn new(planner: &mut FftPlanner<f32>, n: usize) -> Self {
        let hann: Vec<f32> =
            (0..n).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (n as f32 - 1.0)).cos()).collect();
        let w2: f32 = hann.iter().map(|w| w * w).sum();
        Spec { n, fft: planner.plan_fft_forward(n), hann, norm: 1.0 / (n as f32 * w2) }
    }

    /// Power per bin (0..=n/2) of the newest `n` samples of `window`.
    fn power(&self, window: &VecDeque<f32>) -> Vec<f32> {
        let skip = window.len().saturating_sub(self.n);
        let mut buf: Vec<Complex<f32>> = window
            .iter()
            .skip(skip)
            .zip(&self.hann)
            .map(|(s, w)| Complex { re: s * w, im: 0.0 })
            .collect();
        buf.resize(self.n, Complex { re: 0.0, im: 0.0 });
        self.fft.process(&mut buf);
        let half = self.n / 2;
        (0..=half)
            .map(|k| {
                let one_sided = if k == 0 || k == half { 1.0 } else { 2.0 };
                buf[k].norm_sqr() * one_sided * self.norm
            })
            .collect()
    }
}

/// Power between f0 and f1 Hz. The power curve is linearly interpolated between bin centres and
/// integrated, so a band narrower than one bin still gets its own (interpolated) value instead of
/// copying its neighbour's bin.
fn band_power(power: &[f32], hz_per_bin: f32, f0: f32, f1: f32) -> f32 {
    let last = (power.len() - 1) as f32;
    let b0 = (f0 / hz_per_bin).clamp(0.0, last);
    let b1 = (f1 / hz_per_bin).clamp(0.0, last);
    if b1 <= b0 {
        return 0.0;
    }
    let at = |x: f32| {
        let i = (x.floor() as usize).min(power.len() - 2);
        let t = x - i as f32;
        power[i] * (1.0 - t) + power[i + 1] * t
    };
    let steps = (((b1 - b0) / 0.25).ceil() as usize).max(4);
    let dx = (b1 - b0) / steps as f32;
    let mut sum = 0.5 * (at(b0) + at(b1));
    for i in 1..steps {
        sum += at(b0 + i as f32 * dx);
    }
    sum * dx
}

/// Edges of the 32 log-spaced spectrum bands, SPEC_LO..SPEC_HI Hz.
fn band_edges(sr: f32) -> Vec<f32> {
    let hi = SPEC_HI.min(sr / 2.0 - 1.0);
    (0..=BINS).map(|i| SPEC_LO * (hi / SPEC_LO).powf(i as f32 / BINS as f32)).collect()
}

pub struct Analyzer {
    sr: f32,
    big: Spec,
    mid: Spec,
    onset_fft: Spec,
    edges: Vec<f32>,
    window: VecDeque<f32>,
    t0: Instant,
    // spectrum
    spec_peak_db: f32,
    // onset / beats
    prev_onset_logs: Vec<f32>,
    prev_onset_bands: Vec<f32>,
    onset_edges: Vec<f32>,
    /// Leaky average of the normalized onset autocorrelation (longer memory than one window).
    ac_acc: Vec<f32>,
    low_hist: VecDeque<f32>,
    onset_peak: f32,
    last_beat: Option<Instant>,
    /// Onset envelope for tempo: (seconds since t0, strength).
    env: VecDeque<(f64, f32)>,
    frames_since_tempo: u32,
    // tempo
    bpm: f32,
    bpm_conf: f32,
    pending_bpm: f32,
    pending_count: u32,
    weak_count: u32,
    /// Seconds since t0 of a beat on the grid (phase 0), and the beat period in seconds.
    anchor: Option<f64>,
    agc_energy: Agc,
    agc_bass: Agc,
    agc_mid: Agc,
    agc_treble: Agc,
    frame: AudioFrame,
}

impl Analyzer {
    pub fn new(sr: f32) -> Self {
        let mut planner = FftPlanner::new();
        Analyzer {
            sr,
            big: Spec::new(&mut planner, FFT_BIG),
            mid: Spec::new(&mut planner, FFT_MID),
            onset_fft: Spec::new(&mut planner, FFT_ONSET),
            edges: band_edges(sr),
            window: VecDeque::from(vec![0.0; FFT_BIG]),
            t0: Instant::now(),
            spec_peak_db: SPEC_PEAK_FLOOR_DB,
            prev_onset_logs: vec![],
            prev_onset_bands: vec![],
            onset_edges: (0..=ONSET_BANDS)
                .map(|i| 30.0 * ((8000.0f32.min(sr / 2.0 - 1.0)) / 30.0).powf(i as f32 / ONSET_BANDS as f32))
                .collect(),
            ac_acc: vec![],
            low_hist: VecDeque::new(),
            onset_peak: 0.05,
            last_beat: None,
            env: VecDeque::new(),
            frames_since_tempo: 0,
            bpm: 0.0,
            bpm_conf: 0.0,
            pending_bpm: 0.0,
            pending_count: 0,
            weak_count: 0,
            anchor: None,
            agc_energy: Agc::new(0.02),
            agc_bass: Agc::new(0.02),
            agc_mid: Agc::new(0.01),
            agc_treble: Agc::new(0.003),
            frame: AudioFrame { spectrum: vec![0.0; BINS], ..Default::default() },
        }
    }

    pub fn push(&mut self, samples: impl IntoIterator<Item = f32>) {
        for s in samples {
            self.window.push_back(s);
        }
        while self.window.len() > FFT_BIG {
            self.window.pop_front();
        }
    }

    pub fn analyze(&mut self, now: Instant) -> AudioFrame {
        let t = now.saturating_duration_since(self.t0).as_secs_f64();
        let p_big = self.big.power(&self.window);
        let p_mid = self.mid.power(&self.window);
        let hz_big = self.sr / FFT_BIG as f32;
        let hz_mid = self.sr / FFT_MID as f32;

        // Loudness and the three broad bands (RMS amplitude in each band).
        let rms = {
            let n = FFT_ONSET.min(self.window.len());
            let s = self.window.iter().skip(self.window.len() - n);
            (s.map(|x| x * x).sum::<f32>() / n as f32).sqrt()
        };
        let nyq = self.sr / 2.0 - 1.0;
        let bass_raw = band_power(&p_big, hz_big, 20.0, 150.0).sqrt();
        let mid_raw = band_power(&p_mid, hz_mid, 150.0, 2000.0).sqrt();
        let treble_raw = band_power(&p_mid, hz_mid, 2000.0, 16000.0f32.min(nyq)).sqrt();
        {
            let f = &mut self.frame;
            let e = self.agc_energy.norm(rms);
            f.energy = smooth(f.energy, e, 0.6, 0.12);
            let v = self.agc_bass.norm(bass_raw);
            f.bass = smooth(f.bass, v, 0.7, 0.15);
            let v = self.agc_mid.norm(mid_raw);
            f.mid = smooth(f.mid, v, 0.6, 0.15);
            let v = self.agc_treble.norm(treble_raw);
            f.treble = smooth(f.treble, v, 0.6, 0.18);
        }

        // 32 log-spaced bands. Bass bands come from the 4096-point FFT (11.7 Hz bins at 48 kHz),
        // the rest from the 2048-point one (faster response). Each band integrates the power
        // between its edges, so every band is its own value. Shown in dB over a 48 dB range
        // below a slowly falling peak.
        let mut db = [0.0f32; BINS];
        let mut max_db = f32::MIN;
        for (i, out) in db.iter_mut().enumerate() {
            let (f0, f1) = (self.edges[i], self.edges[i + 1]);
            let p = if f1 <= SPLIT_HZ { band_power(&p_big, hz_big, f0, f1) } else { band_power(&p_mid, hz_mid, f0, f1) };
            *out = 10.0 * (p + 1e-12).log10();
            max_db = max_db.max(*out);
        }
        self.spec_peak_db = (self.spec_peak_db - SPEC_PEAK_FALL_DB).max(max_db).max(SPEC_PEAK_FLOOR_DB);
        let floor_db = self.spec_peak_db - SPEC_RANGE_DB;
        for (i, v) in db.iter().enumerate() {
            let n = ((v - floor_db) / SPEC_RANGE_DB).clamp(0.0, 1.0);
            self.frame.spectrum[i] = smooth(self.frame.spectrum[i], n, 0.7, 0.2);
        }

        // Onsets: spectral flux of log magnitudes on a short (1024) window for low latency.
        let p_on = self.onset_fft.power(&self.window);
        let hz_on = self.sr / FFT_ONSET as f32;
        let logs: Vec<f32> = p_on.iter().map(|p| (1.0 + 100.0 * p.sqrt()).ln()).collect();
        let lo_a = ((30.0 / hz_on) as usize).max(1);
        let lo_b = ((200.0 / hz_on).ceil() as usize).max(lo_a + 2).min(logs.len());
        let full_b = ((8000.0f32.min(nyq) / hz_on) as usize).min(logs.len());
        let (low_flux, full_flux) = if self.prev_onset_logs.len() == logs.len() {
            let pos = |a: usize, b: usize| {
                logs[a..b].iter().zip(&self.prev_onset_logs[a..b]).map(|(x, p)| (x - p).max(0.0)).sum::<f32>()
                    / (b - a) as f32
            };
            (pos(lo_a, lo_b), pos(lo_a, full_b))
        } else {
            (0.0, 0.0)
        };
        self.prev_onset_logs = logs;
        // Band-wise flux (24 log bands) for the tempo envelope: steadier than per-bin flux.
        let bands: Vec<f32> = self
            .onset_edges
            .windows(2)
            .map(|e| (1.0 + 100.0 * band_power(&p_on, hz_on, e[0], e[1]).sqrt()).ln())
            .collect();
        let band_flux = if self.prev_onset_bands.len() == bands.len() {
            bands.iter().zip(&self.prev_onset_bands).map(|(x, p)| (x - p).max(0.0)).sum::<f32>() / bands.len() as f32
        } else {
            0.0
        };
        self.prev_onset_bands = bands;
        let audible = rms > 0.003;
        let onset = if audible { 0.6 * low_flux + 0.4 * full_flux } else { 0.0 };
        let tempo_onset = if audible { band_flux + 0.5 * low_flux } else { 0.0 };
        self.onset_peak = (self.onset_peak * 0.998).max(onset).max(0.02);
        self.frame.onset = (onset / self.onset_peak).clamp(0.0, 1.0);

        // Tempo envelope (last TEMPO_WINDOW_S seconds).
        self.env.push_back((t, tempo_onset));
        while self.env.front().map(|e| t - e.0 > TEMPO_WINDOW_S).unwrap_or(false) {
            self.env.pop_front();
        }
        self.frames_since_tempo += 1;
        if self.frames_since_tempo >= 30 {
            self.frames_since_tempo = 0;
            self.update_tempo();
        }

        // Beat phase on the tempo grid.
        let period = if self.bpm > 0.0 { 60.0 / self.bpm as f64 } else { 0.0 };
        let phase = match (self.anchor, period > 0.0) {
            (Some(a), true) => ((t - a) / period).rem_euclid(1.0) as f32,
            _ => 0.0,
        };
        self.frame.beat_phase = phase;

        // Beats: adaptive threshold on low-band flux (mean + 1.5 sd of the last second), at most
        // one per 300 ms (200 BPM). When the tempo is known, onsets far off the grid need more.
        let n = self.low_hist.len().max(1) as f32;
        let mean = self.low_hist.iter().sum::<f32>() / n;
        let var = self.low_hist.iter().map(|x| (x - mean).powi(2)).sum::<f32>() / n;
        let mut thresh = mean + 1.5 * var.sqrt() + 0.012;
        let off_grid = period > 0.0 && self.bpm_conf > 0.4 && (0.3..0.7).contains(&phase);
        if off_grid {
            thresh *= 1.6;
        }
        self.low_hist.push_back(low_flux);
        if self.low_hist.len() > 60 {
            self.low_hist.pop_front();
        }
        let since = self.last_beat.map(|b| now.saturating_duration_since(b)).unwrap_or(Duration::from_secs(10));
        let is_beat = self.low_hist.len() >= 20 && low_flux > thresh && since >= MIN_BEAT_INTERVAL && audible;
        self.frame.beat = is_beat;
        self.frame.beat_strength = 0.0;
        if is_beat {
            self.frame.beat_strength = ((low_flux / thresh - 1.0) * 1.5 + 0.4).clamp(0.0, 1.0);
            self.last_beat = Some(now);
        }
        self.frame.bpm = self.bpm.round();
        self.frame.bpm_confidence = (self.bpm_conf * 100.0).round() / 100.0;
        self.frame.clone()
    }

    /// Tempo from the autocorrelation of the onset envelope (70..180 BPM), averaged over time,
    /// with a bonus from twice the lag and a mild preference for ~120 BPM to settle octave
    /// ambiguity. Then the beat phase: the grid offset that lines up with the most onset energy.
    fn update_tempo(&mut self) {
        let n = self.env.len();
        let span = match (self.env.front(), self.env.back()) {
            (Some(a), Some(b)) => b.0 - a.0,
            _ => 0.0,
        };
        if n < 120 || span < 3.5 {
            return;
        }
        let fps = (n - 1) as f64 / span;
        // Keep only the peaks: subtract a ~0.5 s moving average and half-wave rectify, then
        // remove the mean.
        let x: Vec<f32> = {
            let raw: Vec<f32> = self.env.iter().map(|e| e.1).collect();
            let half = ((fps * 0.25) as usize).max(1);
            let mut prefix = vec![0.0f32; n + 1];
            for i in 0..n {
                prefix[i + 1] = prefix[i] + raw[i];
            }
            let peaks: Vec<f32> = (0..n)
                .map(|i| {
                    let (a, b) = (i.saturating_sub(half), (i + half + 1).min(n));
                    (raw[i] - (prefix[b] - prefix[a]) / (b - a) as f32).max(0.0)
                })
                .collect();
            let mean = peaks.iter().sum::<f32>() / n as f32;
            peaks.iter().map(|v| v - mean).collect()
        };
        let lag_min = (fps * 60.0 / MAX_BPM as f64).floor() as usize;
        let lag_max = (fps * 60.0 / MIN_BPM as f64).ceil() as usize;
        let max_lag = (lag_max * 3 + 2).min(n - 1);
        let ac: Vec<f32> = (0..=max_lag)
            .map(|l| x[..n - l].iter().zip(&x[l..]).map(|(a, b)| a * b).sum::<f32>() / (n - l) as f32)
            .collect();
        if ac[0] <= 1e-9 {
            self.weak();
            return;
        }
        // Normalize and fold into the running average (time constant ~5 s of updates).
        let now_ac: Vec<f32> = ac.iter().map(|v| v / ac[0]).collect();
        if self.ac_acc.len() != now_ac.len() {
            self.ac_acc = now_ac;
        } else {
            for (a, v) in self.ac_acc.iter_mut().zip(&now_ac) {
                *a = *a * 0.9 + v * 0.1;
            }
        }
        let ac = &self.ac_acc;
        let ac_at = |l: f64| -> f32 {
            let i = l.floor() as usize;
            if i + 1 > max_lag {
                return 0.0;
            }
            let t = (l - i as f64) as f32;
            ac[i] * (1.0 - t) + ac[i + 1] * t
        };
        let score = |l: usize| -> f32 {
            let bpm = 60.0 * fps / l as f64;
            let prior = (-0.5 * ((bpm / 120.0).log2() / 1.0).powi(2)).exp() as f32;
            // The double-lag bonus is capped by the lag's own strength, so a weak lag can't win
            // only because twice it lines up (e.g. 4/3 of the tempo riding on a 1.5-beat rhythm).
            let own = ac[l];
            (own + 0.5 * ac_at(2.0 * l as f64).min(own.max(0.0))) * (0.5 + 0.5 * prior)
        };
        let mut best = lag_min.max(1);
        let mut best_s = f32::MIN;
        for l in lag_min.max(1)..=lag_max.min(max_lag) {
            let s = score(l);
            if s > best_s {
                best_s = s;
                best = l;
            }
        }
        // Sub-frame lag by a parabola through the neighbours.
        let mut lag = best as f64;
        if best > 1 && best < max_lag {
            let (a, b, c) = (score(best - 1), best_s, score(best + 1));
            let d = a - 2.0 * b + c;
            if d.abs() > 1e-12 {
                lag += (0.5 * (a - c) / d).clamp(-0.5, 0.5) as f64;
            }
        }
        let est = (60.0 * fps / lag) as f32;
        let conf = (ac_at(lag) * 2.0).clamp(0.0, 1.0);
        if !(MIN_BPM - 1.0..=MAX_BPM + 1.0).contains(&est) || conf < 0.08 {
            self.weak();
            return;
        }
        self.weak_count = 0;
        self.bpm_conf = self.bpm_conf * 0.7 + conf * 0.3;

        let close = |a: f32, b: f32, tol: f32| b > 0.0 && (a / b - 1.0).abs() < tol;
        if self.bpm == 0.0 {
            // Start once two estimates in a row agree.
            if close(est, self.pending_bpm, 0.04) {
                self.bpm = (est + self.pending_bpm) / 2.0;
                self.pending_count = 0;
            } else {
                self.pending_bpm = est;
            }
        } else if close(est, self.bpm, 0.04) {
            self.bpm = self.bpm * 0.8 + est * 0.2;
            self.pending_count = 0;
        } else {
            // A different tempo must hold for 3 estimates (1.5 s); a related one (x2, x3/2, x4/3
            // and the inverses: double time, triplet feel) for 8 (4 s), so it doesn't flip-flop.
            let octave = [2.0, 0.5, 1.5, 2.0 / 3.0, 4.0 / 3.0, 0.75].iter().any(|r| close(est, self.bpm * r, 0.05));
            if close(est, self.pending_bpm, 0.04) {
                self.pending_count += 1;
            } else {
                self.pending_bpm = est;
                self.pending_count = 1;
            }
            if self.pending_count >= if octave { 8 } else { 3 } {
                self.bpm = est;
                self.pending_count = 0;
                self.anchor = None;
            }
        }
        if self.bpm > 0.0 {
            self.update_phase(fps);
        }
    }

    fn weak(&mut self) {
        self.weak_count += 1;
        self.bpm_conf *= 0.7;
        // About 4 s with no usable estimate: tempo unknown.
        if self.weak_count >= 8 {
            self.bpm = 0.0;
            self.bpm_conf = 0.0;
            self.anchor = None;
            self.pending_count = 0;
            self.pending_bpm = 0.0;
        }
    }

    /// Find where the beats fall: try every offset of the beat grid over the last 4 s of the
    /// onset envelope and keep the one that collects the most onset energy. The grid anchor is
    /// then pulled toward it (a soft phase lock, so the phase never jumps around).
    fn update_phase(&mut self, fps: f64) {
        let n = self.env.len();
        let Some(&(t_last, _)) = self.env.back() else { return };
        let period_s = 60.0 / self.bpm as f64;
        let pf = period_s * fps; // frames per beat
        let look = (4.0 * fps) as usize;
        let at = |pos: f64| -> f32 {
            // pos counts back from the newest sample (0 = newest)
            let idx = (n - 1) as f64 - pos;
            if idx < 0.0 {
                return 0.0;
            }
            let i = idx.floor() as usize;
            let t = (idx - i as f64) as f32;
            let a = self.env[i].1;
            let b = if i + 1 < n { self.env[i + 1].1 } else { a };
            a * (1.0 - t) + b * t
        };
        let mut best_off = 0.0;
        let mut best_s = f32::MIN;
        let mut off = 0.0;
        while off < pf {
            let mut s = 0.0;
            let mut k = 0.0;
            while off + k * pf < look as f64 {
                s += at(off + k * pf);
                k += 1.0;
            }
            if s > best_s {
                best_s = s;
                best_off = off;
            }
            off += 0.5;
        }
        let measured = t_last - best_off / fps - ONSET_LATENCY_S;
        match self.anchor {
            None => self.anchor = Some(measured),
            Some(a) => {
                let err = ((measured - a) / period_s + 0.5).rem_euclid(1.0) - 0.5;
                self.anchor = Some(a + 0.35 * err * period_s);
            }
        }
    }

    pub fn decay_to_silence(&mut self) -> AudioFrame {
        let f = &mut self.frame;
        f.energy = 0.0;
        f.bass = 0.0;
        f.mid = 0.0;
        f.treble = 0.0;
        f.beat = false;
        f.beat_strength = 0.0;
        f.bpm = 0.0;
        f.bpm_confidence = 0.0;
        f.beat_phase = 0.0;
        f.onset = 0.0;
        f.spectrum.iter_mut().for_each(|v| *v = 0.0);
        self.window.iter_mut().for_each(|v| *v = 0.0);
        self.prev_onset_logs.clear();
        self.prev_onset_bands.clear();
        self.ac_acc.clear();
        self.env.clear();
        self.low_hist.clear();
        self.bpm = 0.0;
        self.bpm_conf = 0.0;
        self.pending_bpm = 0.0;
        self.pending_count = 0;
        self.anchor = None;
        f.clone()
    }
}

fn analysis_loop(shared: Arc<Shared>, emit: Emitter, on_beat: BeatHook) {
    let mut sr = shared.sample_rate.load(Ordering::Relaxed);
    let mut an = Analyzer::new(sr as f32);
    let frame_dt = Duration::from_micros(16_667);
    let mut next = Instant::now();
    let mut last_data = Instant::now() - Duration::from_secs(10);
    let mut last_silent_emit = Instant::now() - Duration::from_secs(10);
    loop {
        next += frame_dt;
        let now = Instant::now();
        if next > now {
            std::thread::sleep(next - now);
        } else {
            next = now;
        }
        let cur_sr = shared.sample_rate.load(Ordering::Relaxed);
        if cur_sr != sr {
            sr = cur_sr;
            an = Analyzer::new(sr as f32);
        }
        let samples: Vec<f32> = shared.buf.lock().drain(..).collect();
        let now = Instant::now();
        // Treat near-silence (dither, muted output) as no audio.
        let loud = !samples.is_empty()
            && (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt() > 3e-4;
        if !samples.is_empty() && loud {
            last_data = now;
        }
        if now.duration_since(last_data) > Duration::from_millis(400) {
            // Silence or no capture: zeros at ~10 Hz.
            if now.duration_since(last_silent_emit) >= Duration::from_millis(100) {
                last_silent_emit = now;
                let f = an.decay_to_silence();
                emit("audio:frame", serde_json::to_value(&f).unwrap_or_default());
            }
            continue;
        }
        an.push(samples);
        let f = an.analyze(now);
        if f.beat {
            on_beat(f.beat_strength);
        }
        emit("audio:frame", serde_json::to_value(&f).unwrap_or_default());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Feed `secs` of a kick drum at `bpm` (plus a little noise) in 60 fps chunks.
    /// Returns (frames, beat count).
    fn run_kicks(bpm: f32, secs: f32, offbeat_hats: bool) -> (Vec<AudioFrame>, usize) {
        let sr = 48_000.0f32;
        let mut an = Analyzer::new(sr);
        let hop = 800; // 60 fps
        let start = Instant::now();
        let period = 60.0 / bpm;
        let mut frames = vec![];
        let mut beats = 0;
        let mut t = 0usize;
        let mut rng = 12345u32;
        let nframes = (secs * 60.0) as u64;
        for frame in 0..nframes {
            let chunk: Vec<f32> = (0..hop)
                .map(|i| {
                    let n = t + i;
                    let secs = n as f32 / sr;
                    let ph = secs % period;
                    let kick = (-ph * 30.0).exp() * (2.0 * std::f32::consts::PI * 60.0 * secs).sin() * 0.6;
                    rng = rng.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    let noise = (rng >> 8) as f32 / (1u32 << 24) as f32 - 0.5;
                    let hat = if offbeat_hats {
                        let hp = (secs + period / 2.0) % period;
                        (-hp * 120.0).exp() * noise * 0.3
                    } else {
                        0.0
                    };
                    kick + hat + noise * 0.02
                })
                .collect();
            t += hop;
            an.push(chunk);
            let f = an.analyze(start + Duration::from_micros(16_667 * frame));
            if f.beat {
                beats += 1;
            }
            frames.push(f);
        }
        (frames, beats)
    }

    #[test]
    fn detects_120_bpm_kick() {
        let (frames, beats) = run_kicks(120.0, 10.0, false);
        let last = frames.last().unwrap();
        // 10 s at 120 BPM = 20 kicks
        assert!((15..=24).contains(&beats), "beats={beats}");
        assert!((last.bpm - 120.0).abs() <= 2.0, "bpm={}", last.bpm);
        assert!(last.bpm_confidence > 0.3, "conf={}", last.bpm_confidence);
        assert!(last.spectrum.len() == 32);
        assert!(last.energy > 0.0 && last.energy <= 1.0);
    }

    #[test]
    fn tempo_range() {
        for bpm in [76.0f32, 95.0, 128.0, 140.0, 174.0] {
            let (frames, _) = run_kicks(bpm, 12.0, true);
            let got = frames.last().unwrap().bpm;
            eprintln!("tempo {bpm}: got {got} conf {}", frames.last().unwrap().bpm_confidence);
            assert!((got - bpm).abs() <= bpm * 0.03, "want {bpm} got {got}");
        }
    }

    #[test]
    fn beat_phase_locks_to_kicks() {
        let (frames, _) = run_kicks(120.0, 12.0, true);
        // Kicks start at t = 0, 0.5, 1.0 ...; frame k is at k/60 s. Check the last 4 s: the
        // phase near each kick should be close to 0 (or 1).
        let mut worst = 0.0f32;
        for (k, f) in frames.iter().enumerate().skip(8 * 60) {
            let t = k as f32 / 60.0;
            let expect = (t / 0.5).fract();
            let d = (f.beat_phase - expect + 0.5).rem_euclid(1.0) - 0.5;
            worst = worst.max(d.abs());
        }
        eprintln!("worst phase error {worst}");
        assert!(worst < 0.12, "phase error {worst} beats");
    }

    #[test]
    fn spectrum_bands_are_distinct() {
        // Pink-ish noise: every band should have its own value, and the low bands must not repeat.
        let sr = 48_000.0f32;
        let mut an = Analyzer::new(sr);
        let mut rng = 1u32;
        let (mut b0, mut b1, mut b2) = (0.0f32, 0.0f32, 0.0f32);
        let start = Instant::now();
        let mut last = AudioFrame::default();
        for frame in 0..120u64 {
            let chunk: Vec<f32> = (0..800)
                .map(|_| {
                    rng = rng.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    let w = (rng >> 8) as f32 / (1u32 << 24) as f32 - 0.5;
                    // Paul Kellet's economy pink filter
                    b0 = 0.99765 * b0 + w * 0.0990460;
                    b1 = 0.96300 * b1 + w * 0.2965164;
                    b2 = 0.57000 * b2 + w * 1.0526913;
                    (b0 + b1 + b2 + w * 0.1848) * 0.2
                })
                .collect();
            an.push(chunk);
            last = an.analyze(start + Duration::from_micros(16_667 * frame));
        }
        let s = &last.spectrum;
        eprintln!("pink {s:?}");
        for w in s.windows(2).take(8) {
            assert!((w[0] - w[1]).abs() > 1e-4, "low bands repeat: {s:?}");
        }
        assert!(s.iter().all(|v| *v > 0.2), "pink noise should light every band: {s:?}");
        // A 60 Hz tone lights the bass bands, not the top.
        let mut an = Analyzer::new(sr);
        let mut n = 0usize;
        for frame in 0..60u64 {
            let chunk: Vec<f32> = (0..800)
                .map(|_| {
                    n += 1;
                    (2.0 * std::f32::consts::PI * 60.0 * n as f32 / sr).sin() * 0.5
                })
                .collect();
            an.push(chunk);
            last = an.analyze(start + Duration::from_micros(16_667 * frame));
        }
        let s = &last.spectrum;
        let peak = s.iter().enumerate().fold((0, 0.0f32), |a, (i, v)| if *v > a.1 { (i, *v) } else { a }).0;
        let want = (0..BINS).find(|i| band_edges(sr)[i + 1] > 60.0).unwrap();
        assert!(peak.abs_diff(want) <= 1, "60 Hz peak in band {peak}, want {want}: {s:?}");
        assert!(s[BINS - 1] < 0.05, "top band lit by a 60 Hz tone: {s:?}");
    }
}
