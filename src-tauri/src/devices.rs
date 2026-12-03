//! Avisos de dispositivos en el Island:
//! - Unidades USB conectadas o retiradas.
//! - Cambio de la salida de audio (auriculares, altavoces Bluetooth…).
//!
//! Se comprueba cada 1,5 s comparando con el estado anterior; el primer
//! recorrido solo memoriza lo que ya había, sin avisar.

use std::collections::BTreeMap;
use std::ffi::c_void;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::core::PCWSTR;
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PropVariantToStringAlloc};
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL, STGM_READ};

use crate::{audio, settings};

const DRIVE_REMOVABLE: u32 = 2;

#[derive(Serialize, Clone)]
pub struct DeviceAlert {
    /// "usb" | "audio"
    kind: &'static str,
    name: String,
    connected: bool,
}

/// Unidades extraíbles: letra → nombre visible ("Kingston (E:)").
fn removable_drives() -> BTreeMap<char, String> {
    let mut drives = BTreeMap::new();
    let mask = unsafe { GetLogicalDrives() };
    for i in 0..26u32 {
        if mask & (1 << i) == 0 {
            continue;
        }
        let letter = (b'A' + i as u8) as char;
        let root: Vec<u16> = format!("{letter}:\\").encode_utf16().chain(Some(0)).collect();
        if unsafe { GetDriveTypeW(PCWSTR(root.as_ptr())) } != DRIVE_REMOVABLE {
            continue;
        }
        let mut label = [0u16; 64];
        let name = if unsafe { GetVolumeInformationW(PCWSTR(root.as_ptr()), Some(&mut label), None, None, None, None) }
            .is_ok()
        {
            let n = label.iter().position(|&c| c == 0).unwrap_or(0);
            String::from_utf16_lossy(&label[..n])
        } else {
            String::new()
        };
        let name = if name.trim().is_empty() { "Unidad USB".to_string() } else { name };
        drives.insert(letter, format!("{name} ({letter}:)"));
    }
    drives
}

/// (id, nombre) de la salida de audio predeterminada.
fn default_output() -> Option<(String, String)> {
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
        let id_ptr = device.GetId().ok()?;
        let id = id_ptr.to_string().unwrap_or_default();
        CoTaskMemFree(Some(id_ptr.0 as *const c_void));

        let store = device.OpenPropertyStore(STGM_READ).ok()?;
        let mut value = store.GetValue(&PKEY_Device_FriendlyName).ok()?;
        let name = PropVariantToStringAlloc(&value).ok().map(|p| {
            let s = p.to_string().unwrap_or_default();
            CoTaskMemFree(Some(p.0 as *const c_void));
            s
        });
        let _ = PropVariantClear(&mut value);
        Some((id, name.unwrap_or_else(|| "Salida de audio".into())))
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        audio::ensure_com();
        let mut drives = removable_drives();
        let mut output = default_output();
        loop {
            thread::sleep(Duration::from_millis(1500));
            let enabled = settings::get().device_alerts;

            let now = removable_drives();
            if enabled {
                for (letter, name) in &now {
                    if !drives.contains_key(letter) {
                        let _ = app.emit_to(
                            "island",
                            "device-alert",
                            DeviceAlert { kind: "usb", name: name.clone(), connected: true },
                        );
                    }
                }
                for (letter, name) in &drives {
                    if !now.contains_key(letter) {
                        let _ = app.emit_to(
                            "island",
                            "device-alert",
                            DeviceAlert { kind: "usb", name: name.clone(), connected: false },
                        );
                    }
                }
            }
            drives = now;

            let out = default_output();
            if let (Some((new_id, new_name)), Some((old_id, _))) = (&out, &output) {
                if new_id != old_id && enabled {
                    let _ = app.emit_to(
                        "island",
                        "device-alert",
                        DeviceAlert { kind: "audio", name: new_name.clone(), connected: true },
                    );
                }
            }
            if out.is_some() {
                output = out;
            }
        }
    });
}
