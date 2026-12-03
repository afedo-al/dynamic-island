//! Ventana oculta que recibe avisos del sistema y del instalador.
//!
//! - Apagar, reiniciar o cerrar sesión: Windows avisa a las ventanas de nivel
//!   superior con WM_QUERYENDSESSION y WM_ENDSESSION. Antes de cerrar se deja
//!   la barra y el espacio de los docks como estaban, para que al volver a
//!   encender la barra no quede en "ocultar automáticamente". Si el apagado se
//!   cancela (otra app lo impide), todo vuelve a como dicen los ajustes.
//! - Instalar una versión nueva o desinstalar: el instalador busca esta
//!   ventana por su clase y le manda WM_CLOSE para que la app se cierre
//!   ordenadamente (devolviendo la barra) en vez de matarla a la fuerza.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::thread;

use tauri::AppHandle;
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW, TranslateMessage,
    MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_CLOSE, WM_ENDSESSION, WM_QUERYENDSESSION, WNDCLASSW,
};

static APP: OnceLock<AppHandle> = OnceLock::new();
/// Se limpió por un aviso de fin de sesión que aún puede cancelarse.
static ENDING: AtomicBool = AtomicBool::new(false);

pub fn start(app: AppHandle) {
    let _ = APP.set(app);
    thread::spawn(|| unsafe {
        let Ok(module) = GetModuleHandleW(None) else { return };
        // El instalador (src-tauri/windows/hooks.nsh) busca esta clase.
        let class = w!("MareolaSessionWatcher");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(window_proc),
            hInstance: module.into(),
            lpszClassName: class,
            ..Default::default()
        };
        RegisterClassW(&wc);
        // Ventana de nivel superior, nunca visible: las ventanas "solo mensaje"
        // no reciben los avisos de fin de sesión.
        let Ok(_hwnd) = CreateWindowExW(
            WINDOW_EX_STYLE(0),
            class,
            w!(""),
            WINDOW_STYLE(0),
            0,
            0,
            0,
            0,
            None,
            None,
            Some(module.into()),
            None,
        ) else {
            eprintln!("[sesión] no se pudo crear la ventana de avisos");
            return;
        };
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

unsafe extern "system" fn window_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        // "¿Se puede cerrar la sesión?": sí, pero antes dejar todo como estaba.
        WM_QUERYENDSESSION => {
            ENDING.store(true, Ordering::SeqCst);
            crate::cleanup();
            LRESULT(1)
        }
        WM_ENDSESSION => {
            if wparam.0 != 0 {
                // La sesión termina de verdad.
                crate::cleanup();
            } else if ENDING.swap(false, Ordering::SeqCst) {
                // Otra app canceló el apagado: Mareola sigue abierta, así que
                // vuelven el dock y la barra oculta.
                if let Some(app) = APP.get() {
                    crate::restore_layout(app);
                }
            }
            LRESULT(0)
        }
        // El instalador pide cerrar la app: salir ordenadamente.
        WM_CLOSE => {
            crate::cleanup();
            if let Some(app) = APP.get() {
                app.exit(0);
            }
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}
