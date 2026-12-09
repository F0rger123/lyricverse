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

const WIN: usize = 1024;
const BINS: usize = 32;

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

pub struct Analyzer {
    sr: f32,
    fft: Arc<dyn rustfft::Fft<f32>>,
    hann: Vec<f32>,
    window: VecDeque<f32>,
    prev_low: Vec<f32>,
    flux_hist: VecDeque<f32>,
    last_beat: Option<Instant>,
    beat_times: VecDeque<Instant>,
    bpm: f32,
    agc_energy: Agc,
    agc_bass: Agc,
    agc_mid: Agc,
    agc_treble: Agc,
    agc_spec: Agc,
    frame: AudioFrame,
}

impl Analyzer {
    pub fn new(sr: f32) -> Self {
        let mut planner = FftPlanner::new();
        let hann = (0..WIN).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (WIN as f32 - 1.0)).cos()).collect();
        Analyzer {
            sr,
            fft: planner.plan_fft_forward(WIN),
            hann,
            window: VecDeque::from(vec![0.0; WIN]),
            prev_low: vec![],
            flux_hist: VecDeque::new(),
            last_beat: None,
            beat_times: VecDeque::new(),
            bpm: 0.0,
            agc_energy: Agc::new(0.02),
            agc_bass: Agc::new(0.5),
            agc_mid: Agc::new(0.3),
            agc_treble: Agc::new(0.1),
            agc_spec: Agc::new(0.5),
            frame: AudioFrame { spectrum: vec![0.0; BINS], ..Default::default() },
        }
    }

    pub fn push(&mut self, samples: impl IntoIterator<Item = f32>) {
        for s in samples {
            self.window.push_back(s);
        }
        while self.window.len() > WIN {
            self.window.pop_front();
        }
    }

    fn band(&self, mags: &[f32], lo: f32, hi: f32) -> f32 {
        let hz = self.sr / WIN as f32;
        let a = ((lo / hz).floor() as usize).max(1);
        let b = ((hi / hz).ceil() as usize).min(mags.len() - 1).max(a + 1);
        mags[a..b].iter().sum::<f32>() / (b - a) as f32
    }

    pub fn analyze(&mut self, now: Instant) -> AudioFrame {
        let mut buf: Vec<Complex<f32>> =
            self.window.iter().zip(&self.hann).map(|(s, w)| Complex { re: s * w, im: 0.0 }).collect();
        self.fft.process(&mut buf);
        let half = WIN / 2;
        let mags: Vec<f32> = buf[..half].iter().map(|c| c.norm() * 2.0 / WIN as f32 * 10.0).collect();

        let rms = (self.window.iter().map(|s| s * s).sum::<f32>() / WIN as f32).sqrt();
        let bass_raw = self.band(&mags, 20.0, 150.0);
        let mid_raw = self.band(&mags, 150.0, 2000.0);
        let treble_raw = self.band(&mags, 2000.0, 16000.0_f32.min(self.sr / 2.0 - 1.0));

        let f = &mut self.frame;
        let e = self.agc_energy.norm(rms);
        f.energy = smooth(f.energy, e, 0.6, 0.12);
        let v = self.agc_bass.norm(bass_raw);
        f.bass = smooth(f.bass, v, 0.7, 0.15);
        let v = self.agc_mid.norm(mid_raw);
        f.mid = smooth(f.mid, v, 0.6, 0.15);
        let v = self.agc_treble.norm(treble_raw);
        f.treble = smooth(f.treble, v, 0.6, 0.18);

        // 32 log-spaced bins 30 Hz .. 16 kHz
        let hz = self.sr / WIN as f32;
        let (lo, hi) = (30.0f32, 16000.0f32.min(self.sr / 2.0 - 1.0));
        let mut spec = vec![0.0f32; BINS];
        let mut spec_max = 0.0f32;
        for (i, out) in spec.iter_mut().enumerate() {
            let f0 = lo * (hi / lo).powf(i as f32 / BINS as f32);
            let f1 = lo * (hi / lo).powf((i + 1) as f32 / BINS as f32);
            let a = ((f0 / hz) as usize).max(1);
            let b = ((f1 / hz).ceil() as usize).max(a + 1).min(half);
            let m = mags[a..b].iter().cloned().fold(0.0, f32::max);
            *out = (1.0 + 20.0 * m).ln();
            spec_max = spec_max.max(*out);
        }
        self.agc_spec.norm(spec_max);
        let peak = self.agc_spec.peak;
        for (i, v) in spec.iter().enumerate() {
            let n = (v / peak).clamp(0.0, 1.0);
            self.frame.spectrum[i] = smooth(self.frame.spectrum[i], n, 0.7, 0.2);
        }

        // Spectral flux on the low band (30-200 Hz), log magnitudes.
        let a = ((30.0 / hz) as usize).max(1);
        let b = ((200.0 / hz).ceil() as usize).max(a + 2);
        let low: Vec<f32> = mags[a..b].iter().map(|m| (1.0 + 50.0 * m).ln()).collect();
        let flux: f32 = if self.prev_low.len() == low.len() {
            low.iter().zip(&self.prev_low).map(|(x, p)| (x - p).max(0.0)).sum()
        } else {
            0.0
        };
        self.prev_low = low;
        let n = self.flux_hist.len().max(1) as f32;
        let mean = self.flux_hist.iter().sum::<f32>() / n;
        let var = self.flux_hist.iter().map(|x| (x - mean).powi(2)).sum::<f32>() / n;
        let thresh = mean + 1.5 * var.sqrt() + 0.05;
        self.flux_hist.push_back(flux);
        if self.flux_hist.len() > 60 {
            self.flux_hist.pop_front();
        }
        let since = self.last_beat.map(|t| now.duration_since(t)).unwrap_or(Duration::from_secs(10));
        let is_beat = self.flux_hist.len() >= 20 && flux > thresh && since >= Duration::from_millis(250) && rms > 0.003;
        self.frame.beat = is_beat;
        self.frame.beat_strength = 0.0;
        if is_beat {
            self.frame.beat_strength = ((flux / thresh - 1.0) * 1.5 + 0.4).clamp(0.0, 1.0);
            self.last_beat = Some(now);
            self.beat_times.push_back(now);
            while self.beat_times.len() > 24 {
                self.beat_times.pop_front();
            }
            self.update_bpm();
        }
        if since > Duration::from_secs(6) && !is_beat {
            self.bpm = 0.0;
            self.beat_times.clear();
        }
        self.frame.bpm = self.bpm.round();
        self.frame.clone()
    }

    fn update_bpm(&mut self) {
        let times: Vec<&Instant> = self.beat_times.iter().collect();
        let mut iv: Vec<f32> = times
            .windows(2)
            .map(|w| w[1].duration_since(*w[0]).as_secs_f32())
            .filter(|d| *d > 0.25 && *d < 2.0)
            .map(|mut d| {
                while 60.0 / d < 70.0 {
                    d /= 2.0;
                }
                while 60.0 / d > 180.0 {
                    d *= 2.0;
                }
                d
            })
            .collect();
        if iv.len() < 4 {
            return;
        }
        iv.sort_by(|a, b| a.partial_cmp(b).unwrap());
        let med = iv[iv.len() / 2];
        let bpm = (60.0 / med).clamp(70.0, 180.0);
        self.bpm = if self.bpm == 0.0 { bpm } else { self.bpm * 0.7 + bpm * 0.3 };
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
        f.spectrum.iter_mut().for_each(|v| *v = 0.0);
        self.window.iter_mut().for_each(|v| *v = 0.0);
        self.prev_low.clear();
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
    #[test]
    fn detects_120_bpm_kick() {
        let sr = 48_000.0f32;
        let mut an = Analyzer::new(sr);
        let hop = 800; // 60 fps
        let start = Instant::now();
        let mut beats = 0;
        let mut last = AudioFrame::default();
        let mut t = 0usize;
        for frame in 0..600 {
            let chunk: Vec<f32> = (0..hop)
                .map(|i| {
                    let n = t + i;
                    let secs = n as f32 / sr;
                    let ph = secs % 0.5; // kick every 0.5 s
                    let kick = (-ph * 30.0).exp() * (2.0 * std::f32::consts::PI * 60.0 * secs).sin() * 0.6;
                    let hat = ((n * 7919) % 1000) as f32 / 1000.0 * 0.02 - 0.01;
                    kick + hat
                })
                .collect();
            t += hop;
            an.push(chunk);
            last = an.analyze(start + Duration::from_micros(16_667 * frame));
            if last.beat {
                beats += 1;
            }
        }
        // 10 s at 120 BPM = 20 kicks
        assert!((15..=24).contains(&beats), "beats={beats}");
        assert!((last.bpm - 120.0).abs() <= 4.0, "bpm={}", last.bpm);
        assert!(last.spectrum.len() == 32);
        assert!(last.energy > 0.0 && last.energy <= 1.0);
    }
}
