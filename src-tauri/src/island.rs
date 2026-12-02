//! Ventana del Island: transparente, arriba al centro.
//!
//! La ventana es más grande que la "píldora" visible, así que por defecto ignora
//! el mouse (los clics pasan a lo que hay debajo). Un hilo revisa el cursor y solo
//! captura eventos cuando está sobre el rectángulo que reporta el frontend.

use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::{Emitter, PhysicalPosition, WebviewWindow};
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// Rectángulo activo en píxeles lógicos relativo a la ventana: [x, y, ancho, alto].
static HIT_RECT: Mutex<Option<[f64; 4]>> = Mutex::new(None);

#[tauri::command]
pub fn set_island_hit_rect(x: f64, y: f64, width: f64, height: f64) {
    if let Ok(mut r) = HIT_RECT.lock() {
        *r = Some([x, y, width, height]);
    }
}

pub fn init(window: &WebviewWindow) -> tauri::Result<()> {
    if let Some(monitor) = window.primary_monitor()? {
        let size = window.outer_size()?;
        let x = monitor.position().x + (monitor.size().width as i32 - size.width as i32) / 2;
        window.set_position(PhysicalPosition::new(x, monitor.position().y))?;
    }
    window.set_ignore_cursor_events(true)?;
    window.show()?;

    // La ventana no se mueve, así que la posición y escala se leen una vez.
    let origin = window.outer_position()?;
    let scale = window.scale_factor()?;
    let w = window.clone();
    thread::spawn(move || hover_loop(w, origin.x, origin.y, scale));
    Ok(())
}

fn hover_loop(window: WebviewWindow, ox: i32, oy: i32, scale: f64) {
    let mut was_inside = false;
    loop {
        thread::sleep(Duration::from_millis(30));
        let Some([x, y, w, h]) = HIT_RECT.lock().ok().and_then(|r| *r) else {
            continue;
        };
        let mut pt = POINT::default();
        if unsafe { GetCursorPos(&mut pt) }.is_err() {
            continue;
        }
        let lx = (pt.x - ox) as f64 / scale;
        let ly = (pt.y - oy) as f64 / scale;
        let inside = lx >= x && lx <= x + w && ly >= y && ly <= y + h;
        if inside != was_inside {
            was_inside = inside;
            let _ = window.set_ignore_cursor_events(!inside);
            let _ = window.emit_to("island", "island-hover", inside);
        }
    }
}
