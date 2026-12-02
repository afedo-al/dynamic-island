//! Registra el dock como AppBar de Windows: el sistema reserva ese borde de la
//! pantalla y las ventanas maximizadas ya no quedan debajo del dock.
//!
//! En esta versión NO se oculta la barra de tareas nativa: el AppBar se coloca
//! encima de ella. Ocultarla vendrá después, junto con la restauración tras un crash.

use std::ffi::c_void;
use std::sync::atomic::{AtomicIsize, Ordering};

use tauri::WebviewWindow;
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::UI::Shell::{
    SHAppBarMessage, ABE_BOTTOM, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
};
use windows::Win32::UI::WindowsAndMessaging::{
    SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, WM_APP,
};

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
