//! Win + 1…9 abre la app número N del dock (como hacía la barra nativa).
//!
//! Con la barra oculta, Explorer sigue recibiendo esas teclas, así que se usa un
//! hook de teclado de bajo nivel que se queda con Win+número y deja pasar todo
//! lo demás. El hook solo hace lo mínimo y delega el trabajo a otro hilo.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};
use std::thread;

use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_LWIN, VK_RWIN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage, HC_ACTION,
    KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_SYSKEYDOWN,
};

static ENABLED: AtomicBool = AtomicBool::new(false);
static EVENTS: OnceLock<Mutex<Sender<u32>>> = OnceLock::new();

/// Tecla sin asignar: se envía para que soltar Win no abra el menú Inicio.
const VK_UNASSIGNED: u16 = 0xE8;

pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::SeqCst);
}

pub fn start(app: AppHandle) {
    let (tx, rx) = channel::<u32>();
    let _ = EVENTS.set(Mutex::new(tx));

    thread::spawn(move || {
        for n in rx {
            mask_start_menu();
            let _ = app.emit_to("dock", "dock-hotkey", n);
        }
    });

    thread::spawn(|| unsafe {
        let Ok(_hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook), None, 0) else {
            eprintln!("[hotkeys] no se pudo instalar el hook de teclado");
            return;
        };
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

fn key_down(vk: VIRTUAL_KEY) -> bool {
    unsafe { (GetAsyncKeyState(vk.0 as i32) as u16) & 0x8000 != 0 }
}

unsafe extern "system" fn hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 && ENABLED.load(Ordering::Relaxed) {
        let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
        let injected = kb.flags.0 & LLKHF_INJECTED.0 != 0;
        let digit = (0x31..=0x39).contains(&kb.vkCode);
        if !injected && digit && (key_down(VK_LWIN) || key_down(VK_RWIN)) {
            let msg = wparam.0 as u32;
            if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
                if let Some(tx) = EVENTS.get().and_then(|m| m.lock().ok()) {
                    let _ = tx.send(kb.vkCode - 0x30);
                }
            }
            return LRESULT(1); // nos quedamos con la tecla
        }
    }
    CallNextHookEx(None, code, wparam, lparam)
}

fn mask_start_menu() {
    let key = |flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(VK_UNASSIGNED),
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    unsafe {
        SendInput(&[key(KEYBD_EVENT_FLAGS(0)), key(KEYEVENTF_KEYUP)], std::mem::size_of::<INPUT>() as i32);
    }
}
