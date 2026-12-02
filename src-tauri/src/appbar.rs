//! Colocación de los docks (uno por monitor).
//!
//! - Modo fijo: cada dock se registra como AppBar de Windows en el borde
//!   inferior de su monitor; las ventanas maximizadas ya no quedan debajo.
//! - Modo auto-ocultar: no reserva espacio; el dock se esconde y aparece al
//!   llevar el cursor al borde inferior de ese monitor.

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, Monitor, WebviewWindow};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::UI::Shell::{
    SHAppBarMessage, ABE_BOTTOM, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetWindowRect, IsWindow, SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, WM_APP,
};

const APPBAR_CALLBACK: u32 = WM_APP + 1;

/// AppBars registrados: etiqueta de la ventana → HWND.
static APPBARS: Mutex<Option<HashMap<String, isize>>> = Mutex::new(None);
/// Docks fijos: etiqueta → (HWND, rect del monitor, alto en px físicos).
static FIXED: Mutex<Option<HashMap<String, (isize, RECT, i32)>>> = Mutex::new(None);
/// Docks en auto-ocultar: etiqueta → (rect del dock, rect del monitor), px físicos.
static FLOATING: Mutex<Option<HashMap<String, (RECT, RECT)>>> = Mutex::new(None);
static WATCHER_STARTED: AtomicBool = AtomicBool::new(false);
static GUARD_STARTED: AtomicBool = AtomicBool::new(false);

fn appbar_data(hwnd: HWND) -> APPBARDATA {
    APPBARDATA {
        cbSize: std::mem::size_of::<APPBARDATA>() as u32,
        hWnd: hwnd,
        uCallbackMessage: APPBAR_CALLBACK,
        uEdge: ABE_BOTTOM,
        rc: RECT::default(),
        lParam: LPARAM(0),
    }
}

fn hwnd_of(window: &WebviewWindow) -> tauri::Result<HWND> {
    Ok(HWND(window.hwnd()?.0 as *mut c_void))
}

fn screen_rect(monitor: &Monitor) -> RECT {
    let pos = monitor.position();
    let size = monitor.size();
    RECT {
        left: pos.x,
        top: pos.y,
        right: pos.x + size.width as i32,
        bottom: pos.y + size.height as i32,
    }
}

fn place(hwnd: HWND, rc: &RECT) {
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            rc.left,
            rc.top,
            rc.right - rc.left,
            rc.bottom - rc.top,
            SWP_NOACTIVATE,
        );
    }
}

/// Modo fijo: AppBar en el borde inferior de `monitor`.
pub fn init_fixed(app: &AppHandle, window: &WebviewWindow, monitor: &Monitor, logical_height: f64) -> tauri::Result<()> {
    let label = window.label().to_string();
    remove_one(&label);
    forget_floating(&label);
    let hwnd = hwnd_of(window)?;
    let screen = screen_rect(monitor);
    let height = (logical_height * monitor.scale_factor()).round() as i32;

    let rc = reserve(hwnd, &screen, height);
    if let Ok(mut bars) = APPBARS.lock() {
        bars.get_or_insert_with(HashMap::new).insert(label.clone(), hwnd.0 as isize);
    }
    if let Ok(mut fixed) = FIXED.lock() {
        fixed.get_or_insert_with(HashMap::new).insert(label, (hwnd.0 as isize, screen, height));
    }
    persist();

    // Mostrar antes de colocar: si no, al mostrarse se ajusta al área de trabajo
    // (que ya excluye el AppBar) y queda encima de su propio espacio.
    window.show()?;
    place(hwnd, &rc);
    set_visible(app, window, true);
    start_guard();
    Ok(())
}

/// Registra (o vuelve a registrar) el AppBar y reserva el borde inferior.
/// Devuelve el rectángulo que Windows le concedió.
fn reserve(hwnd: HWND, screen: &RECT, height: i32) -> RECT {
    let mut abd = appbar_data(hwnd);
    unsafe {
        // Si ya estaba registrado, ABM_NEW no hace nada.
        SHAppBarMessage(ABM_NEW, &mut abd);
        abd.rc = RECT { top: screen.bottom - height, ..*screen };
        // Windows ajusta el rectángulo para no chocar con otras barras.
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        abd.rc.top = abd.rc.bottom - height;
        SHAppBarMessage(ABM_SETPOS, &mut abd);
    }
    abd.rc
}

/// Rectángulo que le tocaría al dock ahora mismo (sin cambiar nada).
fn expected_rect(hwnd: HWND, screen: &RECT, height: i32) -> RECT {
    let mut abd = appbar_data(hwnd);
    abd.rc = RECT { top: screen.bottom - height, ..*screen };
    unsafe {
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
    }
    abd.rc.top = abd.rc.bottom - height;
    abd.rc
}

/// Vigilante de los docks fijos. Al arrancar, Explorer tarda un poco en aplicar
/// el ocultado de la barra nativa; si el dock se colocó antes, quedaría corrido
/// o sin espacio reservado (y las ventanas maximizadas se meterían debajo).
/// Cada 1,5 s comprueba que cada dock esté en su sitio y con su espacio
/// reservado, y lo corrige solo si hace falta.
fn start_guard() {
    if GUARD_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(|| loop {
        thread::sleep(Duration::from_millis(1500));
        let docks = FIXED.lock().ok().and_then(|f| f.clone()).unwrap_or_default();
        for (_label, (raw, screen, height)) in docks {
            let hwnd = HWND(raw as *mut c_void);
            unsafe {
                if !IsWindow(Some(hwnd)).as_bool() {
                    continue;
                }
                let want = expected_rect(hwnd, &screen, height);
                let mut now = RECT::default();
                let _ = GetWindowRect(hwnd, &mut now);
                let mut info = MONITORINFO {
                    cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                    ..Default::default()
                };
                let _ = GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &mut info);
                let misplaced = now != want;
                // El área de trabajo debe terminar donde empieza el dock.
                let not_reserved = info.rcWork.bottom > want.top;
                if misplaced || not_reserved {
                    let rc = reserve(hwnd, &screen, height);
                    place(hwnd, &rc);
                }
            }
        }
    });
}

/// Modo auto-ocultar: sin AppBar, pegado al borde inferior de `monitor`.
pub fn init_floating(app: &AppHandle, window: &WebviewWindow, monitor: &Monitor, logical_height: f64) -> tauri::Result<()> {
    let label = window.label().to_string();
    remove_one(&label);
    let hwnd = hwnd_of(window)?;
    let screen = screen_rect(monitor);
    let height = (logical_height * monitor.scale_factor()).round() as i32;
    let rc = RECT { top: screen.bottom - height, ..screen };
    window.show()?;
    place(hwnd, &rc);
    if let Ok(mut f) = FLOATING.lock() {
        f.get_or_insert_with(HashMap::new).insert(label, (rc, screen));
    }
    set_visible(app, window, false);
    start_watcher(app.clone());
    Ok(())
}

fn forget_floating(label: &str) {
    if let Ok(mut f) = FLOATING.lock() {
        if let Some(map) = f.as_mut() {
            map.remove(label);
        }
    }
}

fn set_visible(app: &AppHandle, window: &WebviewWindow, visible: bool) {
    // Escondido, el dock es transparente y los clics pasan a lo de abajo.
    let _ = window.set_ignore_cursor_events(!visible);
    let _ = app.emit_to(window.label(), "dock-visibility", visible);
}

/// ¿El dock está en modo flotante (auto-ocultar o inteligente)?
pub fn is_floating(label: &str) -> bool {
    FLOATING.lock().is_ok_and(|f| f.as_ref().is_some_and(|m| m.contains_key(label)))
}

/// ¿La ventana activa se solapa con el rectángulo del dock?
fn covered(dock: &RECT) -> bool {
    crate::foreground::foreground_rect().is_some_and(|w| {
        w.left < dock.right && w.right > dock.left && w.top < dock.bottom && w.bottom > dock.top
    })
}

fn start_watcher(app: AppHandle) {
    if WATCHER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(move || {
        // Por dock: (visible, desde cuándo el cursor pide cambiar).
        let mut state: HashMap<String, (bool, Option<Instant>)> = HashMap::new();
        loop {
            thread::sleep(Duration::from_millis(50));
            let smart = crate::settings::get().dock_mode == "smart";
            let docks = FLOATING.lock().ok().and_then(|f| f.clone()).unwrap_or_default();
            state.retain(|label, _| docks.contains_key(label));
            if docks.is_empty() {
                continue;
            }
            let mut p = POINT::default();
            if unsafe { GetCursorPos(&mut p) }.is_err() {
                continue;
            }
            for (label, (dock, screen)) in docks {
                let (shown, since) = state.entry(label.clone()).or_insert((false, None));
                let on_monitor = p.x >= screen.left && p.x < screen.right && p.y >= screen.top && p.y < screen.bottom;
                // Aparece al apoyar el cursor en el borde; se va al alejarse del dock.
                // Cursor: aparece al apoyarlo en el borde; se va al alejarse del dock.
                let cursor = on_monitor && if *shown { p.y >= dock.top - 24 } else { p.y >= screen.bottom - 2 };
                // Modo inteligente: además, visible siempre que ninguna ventana lo tape.
                let want = cursor || (smart && !covered(&dock) && !crate::foreground::is_fullscreen());
                if want == *shown {
                    *since = None;
                    continue;
                }
                let delay = if *shown { 600 } else { 180 };
                if since.get_or_insert_with(Instant::now).elapsed() >= Duration::from_millis(delay) {
                    *shown = want;
                    *since = None;
                    if let Some(w) = app.get_webview_window(&label) {
                        set_visible(&app, &w, want);
                    }
                }
            }
        }
    });
}

fn remove_one(label: &str) {
    if let Ok(mut fixed) = FIXED.lock() {
        if let Some(map) = fixed.as_mut() {
            map.remove(label);
        }
    }
    let raw = APPBARS.lock().ok().and_then(|mut b| b.as_mut().and_then(|m| m.remove(label)));
    if let Some(raw) = raw {
        remove_raw(raw);
    }
    persist();
}

fn remove_raw(raw: isize) {
    let mut abd = appbar_data(HWND(raw as *mut c_void));
    unsafe {
        SHAppBarMessage(ABM_REMOVE, &mut abd);
    }
}

// ---- Espacios "fantasma" tras un cierre brusco ----
//
// Si la app muere sin quitar sus AppBars (crash, o al reiniciar en desarrollo),
// Windows sigue reservando ese espacio y el dock nuevo queda encima de él.
// Por eso se apuntan en un archivo y se liberan al arrancar.

fn registry_file() -> Option<std::path::PathBuf> {
    std::env::var_os("APPDATA").map(|a| std::path::PathBuf::from(a).join("dynamic-island").join("appbars"))
}

fn persist() {
    let Some(path) = registry_file() else { return };
    let handles: Vec<String> = APPBARS
        .lock()
        .ok()
        .and_then(|b| b.as_ref().map(|m| m.values().map(|h| h.to_string()).collect()))
        .unwrap_or_default();
    if handles.is_empty() {
        let _ = std::fs::remove_file(path);
    } else {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(path, handles.join("\n"));
    }
}

/// Llamar al arrancar, antes de colocar los docks.
pub fn release_stale() {
    let Some(path) = registry_file() else { return };
    if let Ok(text) = std::fs::read_to_string(&path) {
        for raw in text.lines().filter_map(|l| l.trim().parse::<isize>().ok()) {
            remove_raw(raw);
        }
    }
    let _ = std::fs::remove_file(path);
}

/// Quita un dock (AppBar y auto-ocultar), p. ej. al desconectar su monitor.
pub fn forget(label: &str) {
    remove_one(label);
    forget_floating(label);
}

/// Quita todos los AppBars. Se puede llamar varias veces sin problema.
pub fn remove() {
    // Primero el vigilante deja de vigilarlos, para que no los vuelva a reservar.
    if let Ok(mut fixed) = FIXED.lock() {
        fixed.take();
    }
    let all: Vec<isize> = APPBARS
        .lock()
        .ok()
        .and_then(|mut b| b.take())
        .map(|m| m.into_values().collect())
        .unwrap_or_default();
    for raw in all {
        remove_raw(raw);
    }
    persist();
}
