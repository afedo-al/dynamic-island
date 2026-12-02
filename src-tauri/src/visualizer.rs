//! Visualizador real: captura lo que suena en el sistema (WASAPI en modo
//! loopback), lo pasa por una FFT y emite 5 bandas de frecuencia (0..1) unas
//! 30 veces por segundo con el evento `audio-levels`.
//!
//! Solo trabaja mientras hay música sonando y el ajuste está activado; el resto
//! del tiempo el hilo duerme.

use std::ffi::c_void;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};
use windows::Win32::Media::Audio::{
    eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
    AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
};
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL};

use crate::{audio, media, settings};

const N: usize = 1024;
const BANDS: [(f32, f32); 5] = [
    (35.0, 150.0),
    (150.0, 500.0),
    (500.0, 1_600.0),
    (1_600.0, 4_500.0),
    (4_500.0, 12_000.0),
];

fn should_run() -> bool {
    settings::get().visualizer && media::is_playing()
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        audio::ensure_com();
        loop {
            if !should_run() {
                thread::sleep(Duration::from_millis(400));
                continue;
            }
            if let Err(e) = capture(&app) {
                eprintln!("[visualizer] {e}");
                thread::sleep(Duration::from_secs(2));
            }
        }
    });
}

fn capture(app: &AppHandle) -> windows::core::Result<()> {
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;

        let format = client.GetMixFormat()?;
        let channels = (*format).nChannels.max(1) as usize;
        let rate = (*format).nSamplesPerSec as f32;
        let bits = (*format).wBitsPerSample;
        let init = client.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK,
            200_000, // 20 ms en unidades de 100 ns
            0,
            format,
            None,
        );
        CoTaskMemFree(Some(format as *const c_void));
        init?;
        // El formato de mezcla de Windows es float de 32 bits en la práctica.
        if bits != 32 {
            thread::sleep(Duration::from_secs(5));
            return Ok(());
        }

        let capture: IAudioCaptureClient = client.GetService()?;
        client.Start()?;

        let mut analyzer = Analyzer::new(rate);
        let mut last_emit = Instant::now();
        let mut last_levels = [0f32; 5];
        let started = Instant::now();

        while should_run() {
            thread::sleep(Duration::from_millis(10));
            loop {
                if capture.GetNextPacketSize()? == 0 {
                    break;
                }
                let mut data: *mut u8 = std::ptr::null_mut();
                let mut frames = 0u32;
                let mut flags = 0u32;
                capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let silent = flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
                if !silent && !data.is_null() {
                    let samples = std::slice::from_raw_parts(data as *const f32, frames as usize * channels);
                    for frame in samples.chunks_exact(channels) {
                        analyzer.push(frame.iter().sum::<f32>() / channels as f32);
                    }
                } else {
                    for _ in 0..frames {
                        analyzer.push(0.0);
                    }
                }
                capture.ReleaseBuffer(frames)?;
            }

            if last_emit.elapsed() >= Duration::from_millis(33) {
                last_emit = Instant::now();
                let levels = analyzer.levels();
                let changed = levels.iter().zip(last_levels).any(|(a, b)| (a - b).abs() > 0.01);
                if changed {
                    let _ = app.emit_to("island", "audio-levels", levels);
                    last_levels = levels;
                }
            }

            // Si cambió el dispositivo de salida (p. ej. auriculares), reabrir cada tanto.
            if started.elapsed() > Duration::from_secs(20) {
                break;
            }
        }

        let _ = client.Stop();
        if !should_run() {
            let _ = app.emit_to("island", "audio-levels", [0f32; 5]);
        }
        Ok(())
    }
}

struct Analyzer {
    ring: Vec<f32>,
    pos: usize,
    window: Vec<f32>,
    rate: f32,
    smooth: [f32; 5],
}

impl Analyzer {
    fn new(rate: f32) -> Self {
        let window = (0..N)
            .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (N - 1) as f32).cos())
            .collect();
        Self { ring: vec![0.0; N], pos: 0, window, rate, smooth: [0.0; 5] }
    }

    fn push(&mut self, sample: f32) {
        self.ring[self.pos] = sample;
        self.pos = (self.pos + 1) % N;
    }

    fn levels(&mut self) -> [f32; 5] {
        let mut re: Vec<f32> = (0..N).map(|i| self.ring[(self.pos + i) % N] * self.window[i]).collect();
        let mut im = vec![0f32; N];
        fft(&mut re, &mut im);

        let bin_hz = self.rate / N as f32;
        for (b, (lo, hi)) in BANDS.iter().enumerate() {
            let from = ((lo / bin_hz) as usize).max(1);
            let to = ((hi / bin_hz) as usize).clamp(from + 1, N / 2);
            let peak = (from..to)
                .map(|k| (re[k] * re[k] + im[k] * im[k]).sqrt() / (N as f32 / 4.0))
                .fold(0f32, f32::max);
            // A decibeles, con algo de realce en agudos (la música tiene menos energía ahí).
            let db = 20.0 * (peak + 1e-9).log10() + b as f32 * 3.0;
            let value = ((db + 54.0) / 50.0).clamp(0.0, 1.0);
            // Sube rápido, baja despacio: se ve más vivo y menos nervioso.
            let s = &mut self.smooth[b];
            *s = if value > *s { *s + (value - *s) * 0.65 } else { *s * 0.82 + value * 0.18 };
        }
        self.smooth.map(|v| (v * 100.0).round() / 100.0)
    }
}

/// FFT radix-2 iterativa, en el sitio.
fn fft(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    let mut j = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        let angle = -2.0 * std::f32::consts::PI / len as f32;
        let (w_re, w_im) = (angle.cos(), angle.sin());
        for start in (0..n).step_by(len) {
            let (mut c_re, mut c_im) = (1.0f32, 0.0f32);
            for k in 0..len / 2 {
                let (a, b) = (start + k, start + k + len / 2);
                let t_re = re[b] * c_re - im[b] * c_im;
                let t_im = re[b] * c_im + im[b] * c_re;
                re[b] = re[a] - t_re;
                im[b] = im[a] - t_im;
                re[a] += t_re;
                im[a] += t_im;
                let next = c_re * w_re - c_im * w_im;
                c_im = c_re * w_im + c_im * w_re;
                c_re = next;
            }
        }
        len <<= 1;
    }
}
