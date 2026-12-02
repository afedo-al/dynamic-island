//! Volumen del dispositivo de salida predeterminado (Core Audio).

use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::settings;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

#[derive(Serialize, Clone, Copy, PartialEq)]
pub struct Volume {
    /// 0.0 a 1.0
    level: f32,
    muted: bool,
}

/// COM tiene que estar inicializado en cada hilo que lo use. Repetirlo no hace daño.
pub fn ensure_com() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
    ensure_com();
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
        device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
    }
}

pub fn read() -> Option<Volume> {
    let ep = endpoint().ok()?;
    unsafe {
        Some(Volume {
            // Redondeado para no emitir cambios por ruido de coma flotante.
            level: (ep.GetMasterVolumeLevelScalar().ok()? * 100.0).round() / 100.0,
            muted: ep.GetMute().ok()?.as_bool(),
        })
    }
}

/// Vigila el volumen (cada 100 ms) para el HUD del Island. Reabre el
/// dispositivo cada pocos segundos por si cambió la salida predeterminada.
pub fn start_watcher(app: AppHandle) {
    thread::spawn(move || {
        ensure_com();
        let mut ep: Option<IAudioEndpointVolume> = None;
        let mut opened = Instant::now();
        let mut last: Option<Volume> = None;
        loop {
            thread::sleep(Duration::from_millis(100));
            if ep.is_none() || opened.elapsed() > Duration::from_secs(4) {
                ep = endpoint().ok();
                opened = Instant::now();
            }
            let Some(e) = &ep else { continue };
            let read = unsafe {
                match (e.GetMasterVolumeLevelScalar(), e.GetMute()) {
                    (Ok(level), Ok(muted)) => Some(Volume {
                        level: (level * 100.0).round() / 100.0,
                        muted: muted.as_bool(),
                    }),
                    _ => None,
                }
            };
            match read {
                Some(v) => {
                    if last.is_some() && last != Some(v) && settings::get().volume_hud {
                        let _ = app.emit_to("island", "volume-change", v);
                    }
                    last = Some(v);
                }
                None => ep = None,
            }
        }
    });
}

/// Sube o baja el volumen (teclas de volumen). Subir/bajar quita el silencio.
pub fn step(delta: f32) {
    if let Ok(ep) = endpoint() {
        unsafe {
            let now = ep.GetMasterVolumeLevelScalar().unwrap_or(0.0);
            let next = ((now + delta) * 50.0).round() / 50.0; // pasos de 2 %
            let _ = ep.SetMasterVolumeLevelScalar(next.clamp(0.0, 1.0), std::ptr::null());
            let _ = ep.SetMute(false, std::ptr::null());
        }
    }
}

pub fn toggle_mute() {
    if let Ok(ep) = endpoint() {
        unsafe {
            let muted = ep.GetMute().map(|m| m.as_bool()).unwrap_or(false);
            let _ = ep.SetMute(!muted, std::ptr::null());
        }
    }
}

#[tauri::command]
pub async fn set_volume(level: f32) {
    if let Ok(ep) = endpoint() {
        unsafe {
            let _ = ep.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null());
        }
    }
}

#[tauri::command]
pub async fn set_mute(muted: bool) {
    if let Ok(ep) = endpoint() {
        unsafe {
            let _ = ep.SetMute(muted, std::ptr::null());
        }
    }
}
