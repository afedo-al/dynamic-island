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
use windows::Win32::UI::Shell::{
    SHAppBarMessage, ABE_BOTTOM, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, WM_APP,
};

const APPBAR_CALLBACK: u32 = WM_APP + 1;

/// AppBars registrados: etiqueta de la ventana → HWND.
static APPBARS: Mutex<Option<HashMap<String, isize>>> = Mutex::new(None);
/// Docks en auto-ocultar: etiqueta → (rect del dock, rect del monitor), px físicos.
static FLOATING: Mutex<Option<HashMap<String, (RECT, RECT)>>> = Mutex::new(None);
static WATCHER_STARTED: AtomicBool = AtomicBool::new(false);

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

    let mut abd = appbar_data(hwnd);
    unsafe {
        SHAppBarMessage(ABM_NEW, &mut abd);
        abd.rc = RECT { top: screen.bottom - height, ..screen };
        // Windows ajusta el rectángulo para no chocar con otras barras.
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        abd.rc.top = abd.rc.bottom - height;
        SHAppBarMessage(ABM_SETPOS, &mut abd);
    }
    if let Ok(mut bars) = APPBARS.lock() {
        bars.get_or_insert_with(HashMap::new).insert(label, hwnd.0 as isize);
    }

    // Mostrar antes de colocar: si no, al mostrarse se ajusta al área de trabajo
    // (que ya excluye el AppBar) y queda encima de su propio espacio.
    window.show()?;
    place(hwnd, &abd.rc);
    set_visible(app, window, true);
    Ok(())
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

fn start_watcher(app: AppHandle) {
    if WATCHER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(move || {
        // Por dock: (visible, desde cuándo el cursor pide cambiar).
        let mut state: HashMap<String, (bool, Option<Instant>)> = HashMap::new();
        loop {
            thread::sleep(Duration::from_millis(50));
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
                let want = on_monitor && if *shown { p.y >= dock.top - 24 } else { p.y >= screen.bottom - 2 };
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
    let raw = APPBARS.lock().ok().and_then(|mut b| b.as_mut().and_then(|m| m.remove(label)));
    if let Some(raw) = raw {
        let mut abd = appbar_data(HWND(raw as *mut c_void));
        unsafe {
            SHAppBarMessage(ABM_REMOVE, &mut abd);
        }
    }
}

/// Quita un dock (AppBar y auto-ocultar), p. ej. al desconectar su monitor.
pub fn forget(label: &str) {
    remove_one(label);
    forget_floating(label);
}

/// Quita todos los AppBars. Se puede llamar varias veces sin problema.
pub fn remove() {
    let all: Vec<isize> = APPBARS
        .lock()
        .ok()
        .and_then(|mut b| b.take())
        .map(|m| m.into_values().collect())
        .unwrap_or_default();
    for raw in all {
        let mut abd = appbar_data(HWND(raw as *mut c_void));
        unsafe {
            SHAppBarMessage(ABM_REMOVE, &mut abd);
        }
    }
}
