//! Volumen del dispositivo de salida predeterminado (Core Audio).

use serde::Serialize;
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
