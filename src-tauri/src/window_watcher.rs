//! Escucha cambios de ventanas con SetWinEventHook (sin sondear todo el tiempo)
//! y avisa al dock con el evento `windows-changed` solo cuando la lista cambia.

use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetForegroundWindow, GetMessageW, TranslateMessage, EVENT_OBJECT_CREATE, EVENT_OBJECT_NAMECHANGE,
    EVENT_OBJECT_SHOW, EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, MSG, OBJID_WINDOW, WINEVENT_OUTOFCONTEXT,
    WINEVENT_SKIPOWNPROCESS,
};

use crate::win::{self, WindowInfo, LAST_FOREGROUND};

static DIRTY: AtomicBool = AtomicBool::new(true);

pub fn start(app: AppHandle) {
    unsafe {
        LAST_FOREGROUND.store(GetForegroundWindow().0 as isize, Ordering::Relaxed);
    }

    // Hilo con bucle de mensajes: los hooks fuera de contexto lo necesitan.
    thread::spawn(|| unsafe {
        let flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
        let _system =
            SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, None, Some(on_event), 0, 0, flags);
        // La ventana activa, también cuando pasa a ser del propio Mareola (p. ej. al
        // pulsar el dock con el menú Inicio abierto): así se sabe que Inicio se cerró.
        let _active = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(on_foreground),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _objects = SetWinEventHook(EVENT_OBJECT_CREATE, EVENT_OBJECT_NAMECHANGE, None, Some(on_event), 0, 0, flags);
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });

    // Agrupa ráfagas de eventos: como mucho una enumeración cada 120 ms.
    thread::spawn(move || {
        let mut last: Vec<WindowInfo> = Vec::new();
        loop {
            thread::sleep(Duration::from_millis(120));
            if DIRTY.swap(false, Ordering::AcqRel) {
                let now = win::enumerate();
                if now != last {
                    let _ = app.emit_filter("windows-changed", &now, crate::is_dock);
                    last = now;
                }
            }
        }
    });
}

unsafe extern "system" fn on_event(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    if id_object != OBJID_WINDOW.0 {
        return;
    }
    if event == EVENT_SYSTEM_FOREGROUND {
        LAST_FOREGROUND.store(hwnd.0 as isize, Ordering::Relaxed);
    }
    if event == EVENT_OBJECT_SHOW {
        crate::osd::on_show(hwnd);
    }
    DIRTY.store(true, Ordering::Relaxed);
}

unsafe extern "system" fn on_foreground(
    _hook: HWINEVENTHOOK,
    _event: u32,
    hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    win::note_foreground(hwnd);
}
