//! Estado del sistema para el Island: batería, CPU, RAM y volumen.
//! Se mide cada 2 s y se emite `system-stats` solo si algo cambió.

use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::FILETIME;
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::GetSystemTimes;

use crate::audio::{self, Volume};

#[derive(Serialize, Clone, Copy, PartialEq)]
pub struct Battery {
    percent: u8,
    charging: bool,
}

#[derive(Serialize, Clone, PartialEq)]
pub struct SystemStats {
    battery: Option<Battery>,
    /// Porcentaje 0-100.
    cpu: u8,
    ram: u8,
    volume: Option<Volume>,
}

static CURRENT: Mutex<Option<SystemStats>> = Mutex::new(None);

fn battery() -> Option<Battery> {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut s).ok()? };
    // 128 = sin batería (PC de escritorio); 255 = desconocido.
    if s.BatteryFlag & 128 != 0 || s.BatteryLifePercent > 100 {
        return None;
    }
    Some(Battery {
        percent: s.BatteryLifePercent,
        charging: s.ACLineStatus == 1,
    })
}

fn ram() -> u8 {
    let mut m = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    if unsafe { GlobalMemoryStatusEx(&mut m) }.is_err() {
        return 0;
    }
    m.dwMemoryLoad as u8
}

fn ticks(f: FILETIME) -> u64 {
    ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64
}

/// Uso de CPU entre dos muestras de GetSystemTimes.
#[derive(Default)]
struct CpuSampler {
    idle: u64,
    total: u64,
}

impl CpuSampler {
    fn sample(&mut self) -> u8 {
        let (mut idle, mut kernel, mut user) =
            (FILETIME::default(), FILETIME::default(), FILETIME::default());
        if unsafe { GetSystemTimes(Some(&mut idle as *mut _), Some(&mut kernel as *mut _), Some(&mut user as *mut _)) }
            .is_err()
        {
            return 0;
        }
        // El tiempo de kernel ya incluye el tiempo inactivo.
        let (idle, total) = (ticks(idle), ticks(kernel) + ticks(user));
        let (d_idle, d_total) = (idle.saturating_sub(self.idle), total.saturating_sub(self.total));
        self.idle = idle;
        self.total = total;
        if d_total == 0 {
            return 0;
        }
        ((1.0 - d_idle as f64 / d_total as f64) * 100.0).round().clamp(0.0, 100.0) as u8
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut cpu = CpuSampler::default();
        cpu.sample();
        loop {
            thread::sleep(Duration::from_secs(2));
            let stats = SystemStats {
                battery: battery(),
                cpu: cpu.sample(),
                ram: ram(),
                volume: audio::read(),
            };
            if let Ok(mut current) = CURRENT.lock() {
                if current.as_ref() != Some(&stats) {
                    let _ = app.emit_filter("system-stats", &stats, |t| crate::is_dock(t) || crate::is_label(t, "island"));
                    *current = Some(stats);
                }
            }
        }
    });
}

#[tauri::command]
pub fn system_stats() -> Option<SystemStats> {
    CURRENT.lock().ok().and_then(|c| c.clone())
}
