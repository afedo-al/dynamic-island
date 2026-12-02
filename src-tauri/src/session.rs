//! Restaurar la barra de tareas al apagar, reiniciar o cerrar sesión.
//!
//! Windows avisa a las ventanas de nivel superior con WM_QUERYENDSESSION y
//! WM_ENDSESSION antes de cerrar la sesión. Una ventana oculta propia recibe
//! esos avisos y deja la barra y el espacio de los docks como estaban, para
//! que al volver a encender la barra no quede en "ocultar automáticamente".

use std::thread;

use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW, TranslateMessage,
    MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_ENDSESSION, WM_QUERYENDSESSION, WNDCLASSW,
};

pub fn start() {
    thread::spawn(|| unsafe {
        let Ok(module) = GetModuleHandleW(None) else { return };
        let class = w!("DynamicIslandSessionWatcher");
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
            crate::cleanup();
            LRESULT(1)
        }
        // La sesión termina de verdad (wparam != 0).
        WM_ENDSESSION => {
            if wparam.0 != 0 {
                crate::cleanup();
            }
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}
