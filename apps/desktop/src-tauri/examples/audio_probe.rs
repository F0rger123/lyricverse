//! Audio analysis probe.
//!   cargo run --example audio_probe -- record <file.f32> [seconds]   capture the PC's output (loopback, mono f32 48k... native rate)
//!   cargo run --example audio_probe -- play <file.f32> [sample_rate]  run the analyzer over a recording, print tempo/phase
//!   cargo run --example audio_probe -- live [seconds]                  run the analyzer live, print once a second
//! Recordings are raw little-endian f32 mono; the first 4 bytes are the sample rate (u32).
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use lyricverse_lib::audio::Analyzer;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

fn capture(secs: f32) -> (u32, Vec<f32>) {
    let dev = cpal::default_host().default_output_device().expect("no output device");
    let cfg = dev.default_output_config().expect("config");
    let sr = cfg.sample_rate().0;
    let ch = cfg.channels() as usize;
    let buf = Arc::new(Mutex::new(Vec::<f32>::new()));
    let b2 = buf.clone();
    assert_eq!(cfg.sample_format(), cpal::SampleFormat::F32, "probe only handles f32 output");
    let stream = dev
        .build_input_stream(
            &cfg.config(),
            move |d: &[f32], _| {
                let mut b = b2.lock().unwrap();
                for f in d.chunks(ch) {
                    b.push(f.iter().sum::<f32>() / f.len() as f32);
                }
            },
            |e| eprintln!("stream error {e}"),
            None,
        )
        .expect("loopback stream");
    stream.play().unwrap();
    std::thread::sleep(Duration::from_secs_f32(secs));
    drop(stream);
    let v = buf.lock().unwrap().clone();
    (sr, v)
}

fn run(sr: u32, samples: &[f32], every_s: f32) {
    let mut an = Analyzer::new(sr as f32);
    let hop = (sr as f32 / 60.0) as usize;
    let start = Instant::now();
    let mut beats = 0;
    for (i, chunk) in samples.chunks(hop).enumerate() {
        an.push(chunk.iter().copied());
        let f = an.analyze(start + Duration::from_secs_f64(i as f64 / 60.0));
        if f.beat {
            beats += 1;
        }
        if i % ((every_s * 60.0) as usize).max(1) == 0 {
            println!(
                "t={:>5.1}s bpm={:>5.1} conf={:.2} phase={:.2} beats={beats} spectrum[0..8]={:?}",
                i as f32 / 60.0,
                f.bpm,
                f.bpm_confidence,
                f.beat_phase,
                f.spectrum.iter().take(8).map(|v| (v * 100.0).round() / 100.0).collect::<Vec<_>>()
            );
        }
    }
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    match a.get(1).map(|s| s.as_str()) {
        Some("record") => {
            let path = &a[2];
            let secs: f32 = a.get(3).and_then(|s| s.parse().ok()).unwrap_or(30.0);
            let (sr, v) = capture(secs);
            let mut bytes = sr.to_le_bytes().to_vec();
            for s in &v {
                bytes.extend_from_slice(&s.to_le_bytes());
            }
            std::fs::write(path, bytes).unwrap();
            println!("wrote {} samples at {sr} Hz to {path}", v.len());
        }
        Some("play") => {
            let bytes = std::fs::read(&a[2]).unwrap();
            let sr = u32::from_le_bytes(bytes[..4].try_into().unwrap());
            let v: Vec<f32> = bytes[4..].as_chunks::<4>().0.iter().map(|c| f32::from_le_bytes(*c)).collect();
            run(sr, &v, 1.0);
        }
        Some("live") | None => {
            let secs: f32 = a.get(2).and_then(|s| s.parse().ok()).unwrap_or(20.0);
            let (sr, v) = capture(secs);
            run(sr, &v, 1.0);
        }
        Some(x) => eprintln!("unknown mode {x}"),
    }
}
