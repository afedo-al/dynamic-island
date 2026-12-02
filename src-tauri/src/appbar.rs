//! Colocación del dock.
//!
//! - Modo fijo: se registra como AppBar de Windows; el sistema reserva ese borde
//!   y las ventanas maximizadas ya no quedan debajo del dock.
//! - Modo auto-ocultar: no reserva espacio; el dock se esconde y aparece al
//!   llevar el cursor al borde inferior (un hilo vigila el cursor).

use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::UI::Shell::{
    SHAppBarMessage, ABE_BOTTOM, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, WM_APP,
};

static AUTOHIDE: AtomicBool = AtomicBool::new(false);
static WATCHER_STARTED: AtomicBool = AtomicBool::new(false);
/// Rectángulo del dock y del monitor (px físicos) para el vigilante.
static GEOMETRY: Mutex<Option<(RECT, RECT)>> = Mutex::new(None);

static DOCK_HWND: AtomicIsize = AtomicIsize::new(0);
const APPBAR_CALLBACK: u32 = WM_APP + 1;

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

pub fn init_dock(window: &WebviewWindow, logical_height: f64) -> tauri::Result<()> {
    let hwnd = HWND(window.hwnd()?.0 as *mut c_void);
    let Some(monitor) = window.primary_monitor()? else {
        window.show()?;
        return Ok(());
    };
    let pos = *monitor.position();
    let size = *monitor.size();
    let height = (logical_height * monitor.scale_factor()).round() as i32;

    let mut abd = appbar_data(hwnd);
    unsafe {
        SHAppBarMessage(ABM_NEW, &mut abd);
        DOCK_HWND.store(hwnd.0 as isize, Ordering::SeqCst);

        let bottom = pos.y + size.height as i32;
        abd.rc = RECT {
            left: pos.x,
            right: pos.x + size.width as i32,
            top: bottom - height,
            bottom,
        };
        // Windows ajusta el rectángulo para no chocar con otras barras (p. ej. la nativa).
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        abd.rc.top = abd.rc.bottom - height;
        SHAppBarMessage(ABM_SETPOS, &mut abd);
    }

    // Hay que mostrarla antes y luego colocarla con Win32: si se posiciona con
    // Tauri, al mostrarse se ajusta al área de trabajo, que ya excluye el AppBar,
    // y la ventana termina justo encima de su propio espacio reservado.
    window.show()?;
    place(hwnd, &abd.rc);
    Ok(())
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

/// Modo auto-ocultar: sin AppBar, pegado al borde inferior del monitor.
pub fn init_floating(app: &AppHandle, window: &WebviewWindow, logical_height: f64) -> tauri::Result<()> {
    remove();
    let hwnd = HWND(window.hwnd()?.0 as *mut c_void);
    let Some(monitor) = window.primary_monitor()? else {
        return Ok(());
    };
    let pos = *monitor.position();
    let size = *monitor.size();
    let height = (logical_height * monitor.scale_factor()).round() as i32;
    let screen = RECT {
        left: pos.x,
        top: pos.y,
        right: pos.x + size.width as i32,
        bottom: pos.y + size.height as i32,
    };
    let rc = RECT { top: screen.bottom - height, ..screen };
    window.show()?;
    place(hwnd, &rc);
    if let Ok(mut g) = GEOMETRY.lock() {
        *g = Some((rc, screen));
    }
    AUTOHIDE.store(true, Ordering::SeqCst);
    set_visible(app, window, false);
    start_watcher(app.clone());
    Ok(())
}

/// Sale del modo auto-ocultar (el dock queda visible y clicable).
pub fn disable_autohide(app: &AppHandle) {
    AUTOHIDE.store(false, Ordering::SeqCst);
    if let Some(dock) = app.get_webview_window("dock") {
        set_visible(app, &dock, true);
    }
}

fn set_visible(app: &AppHandle, window: &WebviewWindow, visible: bool) {
    // Escondido, el dock es transparente y los clics pasan a lo de abajo.
    let _ = window.set_ignore_cursor_events(!visible);
    let _ = app.emit_to("dock", "dock-visibility", visible);
}

fn start_watcher(app: AppHandle) {
    if WATCHER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(move || {
        let mut shown = false;
        let mut since: Option<Instant> = None;
        loop {
            thread::sleep(Duration::from_millis(50));
            if !AUTOHIDE.load(Ordering::SeqCst) {
                shown = true;
                since = None;
                continue;
            }
            let Some((dock, screen)) = GEOMETRY.lock().ok().and_then(|g| *g) else { continue };
            let mut p = POINT::default();
            if unsafe { GetCursorPos(&mut p) }.is_err() || p.x < screen.left || p.x > screen.right {
                continue;
            }
            // Aparece al apoyar el cursor en el borde; se va al alejarse del dock.
            let want = if shown { p.y >= dock.top - 24 } else { p.y >= screen.bottom - 2 };
            if want == shown {
                since = None;
                continue;
            }
            let delay = if shown { 600 } else { 180 };
            if since.get_or_insert_with(Instant::now).elapsed() >= Duration::from_millis(delay) {
                shown = want;
                since = None;
                if let Some(w) = app.get_webview_window("dock") {
                    set_visible(&app, &w, shown);
                }
            }
        }
    });
}

/// Quita el AppBar. Se puede llamar varias veces sin problema.
pub fn remove() {
    let raw = DOCK_HWND.swap(0, Ordering::SeqCst);
    if raw == 0 {
        return;
    }
    let mut abd = appbar_data(HWND(raw as *mut c_void));
    unsafe {
        SHAppBarMessage(ABM_REMOVE, &mut abd);
    }
}
