//! Oculta el indicador de volumen/brillo de Windows 11 cuando Mareola muestra el suyo.
//!
//! En muchos portátiles las teclas Fn de brillo las maneja el firmware: no llegan
//! como pulsaciones, así que no se pueden interceptar como las de volumen y
//! Windows dibuja su aviso abajo al centro. Ese aviso es una ventana de Explorer
//! (clase `XamlExplorerHostIslandWindow`, sin título y pequeña) que se reutiliza
//! cada vez. La primera vez que aparece se le asigna una región vacía: Windows la
//! puede seguir «mostrando», pero ya no tiene dónde dibujarse. Al cerrar Mareola o
//! apagar la opción, se le quita la región y vuelve a verse como siempre.

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};

use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Gdi::{CreateRectRgn, SetWindowRgn, HRGN};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetWindowRect, GetWindowTextLengthW, IsWindow, ShowWindow, SW_HIDE,
};

static ENABLED: AtomicBool = AtomicBool::new(false);
/// Ventana del aviso a la que se le quitó la región (0 = ninguna).
static HIDDEN: AtomicIsize = AtomicIsize::new(0);

const FLYOUT_CLASS: &str = "XamlExplorerHostIslandWindow";

pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::SeqCst);
    if !on {
        restore();
    }
}

/// Lo llama el vigilante de ventanas cuando una ventana se muestra.
pub fn on_show(hwnd: HWND) {
    if !ENABLED.load(Ordering::Relaxed) || HIDDEN.load(Ordering::Relaxed) == hwnd.0 as isize {
        return;
    }
    if !is_flyout(hwnd) {
        return;
    }
    unsafe {
        // Si SetWindowRgn tiene éxito, el sistema se queda con la región.
        let empty = CreateRectRgn(0, 0, 0, 0);
        if SetWindowRgn(hwnd, Some(empty), false) != 0 {
            HIDDEN.store(hwnd.0 as isize, Ordering::SeqCst);
        }
        // Esta primera vez ya se estaba mostrando: ocultarla también.
        let _ = ShowWindow(hwnd, SW_HIDE);
    }
}

/// Devuelve el aviso de Windows a la normalidad.
pub fn restore() {
    let h = HWND(HIDDEN.swap(0, Ordering::SeqCst) as *mut _);
    if !h.is_invalid() && unsafe { IsWindow(Some(h)) }.as_bool() {
        unsafe {
            SetWindowRgn(h, None::<HRGN>, true);
        }
    }
}

/// El aviso: ventana de Explorer de esa clase, sin título y pequeña. Así no se
/// confunde con el selector de tareas (Alt+Tab), que usa la misma clase pero
/// tiene título y ocupa la pantalla.
fn is_flyout(hwnd: HWND) -> bool {
    unsafe {
        let mut class = [0u16; 64];
        let n = GetClassNameW(hwnd, &mut class) as usize;
        if String::from_utf16_lossy(&class[..n]) != FLYOUT_CLASS || GetWindowTextLengthW(hwnd) != 0 {
            return false;
        }
        let mut r = RECT::default();
        if GetWindowRect(hwnd, &mut r).is_err() {
            return false;
        }
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        w > 0 && h > 0 && w < 400 && h < 120
    }
}
