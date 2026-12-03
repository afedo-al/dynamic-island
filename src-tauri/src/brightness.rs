//! Brillo de pantalla.
//!
//! - Pantalla integrada (portátiles): WMI, clases WmiMonitorBrightness y
//!   WmiMonitorBrightnessMethods del espacio de nombres root\WMI.
//! - Monitores externos: DDC/CI con la Monitor Configuration API (si el
//!   monitor lo admite; muchos lo traen activado de fábrica).
//!
//! Todo vive en un hilo propio (COM/WMI no se comparte entre hilos). El hilo
//! aplica los cambios pedidos y vigila el brillo para avisar al Island cuando
//! cambia por otras vías (teclas Fn, Centro de actividades…).

use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};
use windows::core::{w, BOOL, BSTR, PCWSTR};
use windows::Win32::Devices::Display::{
    DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
    GetPhysicalMonitorsFromHMONITOR, SetMonitorBrightness, PHYSICAL_MONITOR,
};
use windows::Win32::Foundation::{LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};
use windows::Win32::System::Com::{
    CoCreateInstance, CoSetProxyBlanket, CLSCTX_INPROC_SERVER, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL,
    RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Variant::{VariantClear, VariantToUInt32WithDefault, VARIANT, VT_I4};
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemContext, IWbemLocator, IWbemServices, WbemLocator, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY, WBEM_INFINITE,
};

use crate::{audio, settings};

const RPC_C_AUTHN_WINNT: u32 = 10;
const RPC_C_AUTHZ_NONE: u32 = 0;

static COMMANDS: OnceLock<Mutex<Sender<u8>>> = OnceLock::new();
/// Último brillo conocido (0-100). None = no hay pantallas controlables.
static CURRENT: Mutex<Option<u8>> = Mutex::new(None);

pub fn start(app: AppHandle) {
    let (tx, rx) = channel::<u8>();
    let _ = COMMANDS.set(Mutex::new(tx));

    thread::spawn(move || {
        audio::ensure_com();
        let wmi = unsafe { connect_wmi() }.ok();
        let mut last_external_read = Instant::now() - Duration::from_secs(60);
        let mut last: Option<u8> = None;
        let mut own_change_until = Instant::now();

        loop {
            match rx.recv_timeout(Duration::from_millis(700)) {
                Ok(mut level) => {
                    // Mientras se arrastra el deslizador llegan muchos valores: usar el último.
                    while let Ok(next) = rx.try_recv() {
                        level = next;
                    }
                    if let Some(svc) = &wmi {
                        let _ = unsafe { set_internal(svc, level) };
                    }
                    set_external(level);
                    last = Some(level);
                    own_change_until = Instant::now() + Duration::from_millis(1500);
                    store(Some(level));
                    continue;
                }
                Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) => {}
            }

            // Lectura periódica: la pantalla integrada es barata; DDC/CI es lento, cada 15 s.
            let mut now = wmi.as_ref().and_then(|svc| unsafe { get_internal(svc) });
            if now.is_none() && last_external_read.elapsed() > Duration::from_secs(15) {
                last_external_read = Instant::now();
                now = get_external();
            } else if now.is_none() {
                now = last;
            }

            if now != last {
                let external = Instant::now() > own_change_until;
                if let (Some(level), Some(_), true) = (now, last, external) {
                    if settings::get().brightness_hud {
                        let _ = app.emit_to("island", "brightness-change", level);
                    }
                }
                last = now;
                store(now);
            }
        }
    });
}

fn store(level: Option<u8>) {
    if let Ok(mut c) = CURRENT.lock() {
        *c = level;
    }
}

// ---------- WMI (pantalla integrada) ----------

unsafe fn connect_wmi() -> windows::core::Result<IWbemServices> {
    let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
    let svc = locator.ConnectServer(
        &BSTR::from("ROOT\\WMI"),
        &BSTR::new(),
        &BSTR::new(),
        &BSTR::new(),
        0,
        &BSTR::new(),
        None::<&IWbemContext>,
    )?;
    CoSetProxyBlanket(
        &svc,
        RPC_C_AUTHN_WINNT,
        RPC_C_AUTHZ_NONE,
        PCWSTR::null(),
        RPC_C_AUTHN_LEVEL_CALL,
        RPC_C_IMP_LEVEL_IMPERSONATE,
        None,
        EOAC_NONE,
    )?;
    Ok(svc)
}

/// Primer objeto que devuelve una consulta WQL.
unsafe fn first(svc: &IWbemServices, query: &str) -> Option<IWbemClassObject> {
    let rows = svc
        .ExecQuery(
            &BSTR::from("WQL"),
            &BSTR::from(query),
            WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
            None::<&IWbemContext>,
        )
        .ok()?;
    let mut objects = [None];
    let mut returned = 0u32;
    let _ = rows.Next(WBEM_INFINITE, &mut objects, &mut returned);
    if returned == 0 {
        return None;
    }
    objects[0].take()
}

unsafe fn get_internal(svc: &IWbemServices) -> Option<u8> {
    let obj = first(svc, "SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active=TRUE")?;
    let mut value = VARIANT::default();
    obj.Get(w!("CurrentBrightness"), 0, &mut value, None, None).ok()?;
    let level = VariantToUInt32WithDefault(&value, u32::MAX);
    let _ = VariantClear(&mut value);
    (level <= 100).then_some(level as u8)
}

fn int_variant(v: i32) -> VARIANT {
    let mut var = VARIANT::default();
    unsafe {
        let inner = &mut *var.Anonymous.Anonymous;
        inner.vt = VT_I4;
        inner.Anonymous.lVal = v;
    }
    var
}

unsafe fn set_internal(svc: &IWbemServices, level: u8) -> windows::core::Result<()> {
    let Some(instance) = first(svc, "SELECT * FROM WmiMonitorBrightnessMethods WHERE Active=TRUE") else {
        return Ok(());
    };
    // Ruta del objeto (__PATH) para llamar al método sobre esa pantalla.
    let mut path = VARIANT::default();
    instance.Get(w!("__PATH"), 0, &mut path, None, None)?;
    let path_bstr: BSTR = (*path.Anonymous.Anonymous.Anonymous.bstrVal).clone();
    let _ = VariantClear(&mut path);

    let mut class: Option<IWbemClassObject> = None;
    svc.GetObject(
        &BSTR::from("WmiMonitorBrightnessMethods"),
        Default::default(),
        None::<&IWbemContext>,
        Some(&mut class),
        None,
    )?;
    let Some(class) = class else { return Ok(()) };
    let mut signature: Option<IWbemClassObject> = None;
    class.GetMethod(w!("WmiSetBrightness"), 0, &mut signature, std::ptr::null_mut())?;
    let Some(signature) = signature else { return Ok(()) };
    let params = signature.SpawnInstance(0)?;
    params.Put(w!("Timeout"), 0, &int_variant(0), 0)?;
    params.Put(w!("Brightness"), 0, &int_variant(level as i32), 0)?;
    svc.ExecMethod(
        &path_bstr,
        &BSTR::from("WmiSetBrightness"),
        Default::default(),
        None::<&IWbemContext>,
        &params,
        None,
        None,
    )
}

// ---------- DDC/CI (monitores externos) ----------

unsafe extern "system" fn collect_monitor(m: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> BOOL {
    (*(data.0 as *mut Vec<HMONITOR>)).push(m);
    BOOL(1)
}

/// Ejecuta `f` con cada monitor físico que acepta DDC/CI: (handle, mínimo, actual, máximo).
fn with_physical_monitors(mut f: impl FnMut(&PHYSICAL_MONITOR, u32, u32, u32)) {
    let mut monitors: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(collect_monitor), LPARAM(&mut monitors as *mut _ as isize));
        for m in monitors {
            let mut count = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(m, &mut count).is_err() || count == 0 {
                continue;
            }
            let mut physical = vec![PHYSICAL_MONITOR::default(); count as usize];
            if GetPhysicalMonitorsFromHMONITOR(m, &mut physical).is_err() {
                continue;
            }
            for p in &physical {
                let (mut min, mut cur, mut max) = (0u32, 0u32, 0u32);
                if GetMonitorBrightness(p.hPhysicalMonitor, &mut min, &mut cur, &mut max) != 0 && max > min {
                    f(p, min, cur, max);
                }
            }
            let _ = DestroyPhysicalMonitors(&physical);
        }
    }
}

fn get_external() -> Option<u8> {
    let mut level = None;
    with_physical_monitors(|_, min, cur, max| {
        level.get_or_insert((((cur - min) * 100) / (max - min)) as u8);
    });
    level
}

fn set_external(level: u8) {
    with_physical_monitors(|p, min, _, max| unsafe {
        SetMonitorBrightness(p.hPhysicalMonitor, min + (max - min) * level as u32 / 100);
    });
}

// ---------- Comandos ----------

#[tauri::command]
pub fn get_brightness() -> Option<u8> {
    CURRENT.lock().ok().and_then(|c| *c)
}

#[tauri::command]
pub fn set_brightness(level: u8) {
    if let Some(tx) = COMMANDS.get().and_then(|m| m.lock().ok()) {
        let _ = tx.send(level.min(100));
    }
}
