//! Previsualización de ventanas al pasar el cursor por el dock.
//!
//! Las miniaturas en vivo las dibuja el propio Windows (DWM thumbnails) encima
//! de la ventana "preview"; el frontend solo pinta las tarjetas, títulos y
//! botones alrededor. Un hilo la oculta cuando el cursor se aleja.

use std::ffi::c_void;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Dwm::{
    DwmQueryThumbnailSourceSize, DwmRegisterThumbnail, DwmUnregisterThumbnail,
    DwmUpdateThumbnailProperties, DWM_THUMBNAIL_PROPERTIES, DWM_TNP_OPACITY,
    DWM_TNP_RECTDESTINATION, DWM_TNP_SOURCECLIENTAREAONLY, DWM_TNP_VISIBLE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetWindowRect, SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_NOACTIVATE,
    SWP_SHOWWINDOW, SW_HIDE,
};

use crate::win;

const MAX_CARDS: usize = 4;
const CARD_W: f64 = 216.0;
const CARD_H: f64 = 158.0;
const GAP: f64 = 8.0;
const PAD: f64 = 10.0;
/// Zona de la miniatura dentro de la tarjeta (el resto es para el título).
const THUMB_INSET: f64 = 8.0;
const TITLE_H: f64 = 34.0;

#[derive(Serialize, Clone)]
pub struct Card {
    hwnd: i64,
    title: String,
    icon: Option<String>,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

static THUMBS: Mutex<Vec<isize>> = Mutex::new(Vec::new());
/// Cada vez que se muestran previews sube; los vigilantes viejos se retiran.
static GENERATION: AtomicU64 = AtomicU64::new(0);

fn hwnd_of(w: &tauri::WebviewWindow) -> Option<HWND> {
    w.hwnd().ok().map(|h| HWND(h.0 as *mut c_void))
}

fn clear_thumbs() {
    if let Ok(mut thumbs) = THUMBS.lock() {
        for t in thumbs.drain(..) {
            unsafe {
                let _ = DwmUnregisterThumbnail(t);
            }
        }
    }
}

fn hide(app: &AppHandle) {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    clear_thumbs();
    if let Some(h) = app.get_webview_window("preview").as_ref().and_then(hwnd_of) {
        unsafe {
            let _ = ShowWindow(h, SW_HIDE);
        }
    }
}

/// `anchor_x`/`anchor_w`: posición y ancho del icono, en px lógicos de la ventana del dock.
#[tauri::command]
pub async fn show_previews(app: AppHandle, dock: String, hwnds: Vec<i64>, anchor_x: f64, anchor_w: f64) -> Result<(), String> {
    let preview = app.get_webview_window("preview").ok_or("sin ventana preview")?;
    if !dock.starts_with("dock") { return Err("dock inválido".into()); }
    let dock = app.get_webview_window(&dock).ok_or("sin ventana dock")?;
    let (Some(dest), Some(dock_hwnd)) = (hwnd_of(&preview), hwnd_of(&dock)) else {
        return Err("ventanas no listas".into());
    };
    clear_thumbs();
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;

    let hwnds: Vec<i64> = hwnds.into_iter().take(MAX_CARDS).collect();
    if hwnds.is_empty() {
        hide(&app);
        return Ok(());
    }

    let scale = dock.scale_factor().map_err(|e| e.to_string())?;
    let mut dock_rect = RECT::default();
    unsafe { GetWindowRect(dock_hwnd, &mut dock_rect) }.map_err(|e| e.to_string())?;

    let n = hwnds.len() as f64;
    let width = PAD * 2.0 + n * CARD_W + (n - 1.0) * GAP;
    let height = PAD * 2.0 + CARD_H;
    let (pw, ph) = ((width * scale).round() as i32, (height * scale).round() as i32);
    let anchor_center = dock_rect.left + ((anchor_x + anchor_w / 2.0) * scale) as i32;
    let x = (anchor_center - pw / 2).clamp(dock_rect.left + 4, (dock_rect.right - pw - 4).max(dock_rect.left));
    let y = dock_rect.top - ph + (6.0 * scale) as i32;

    let mut cards = Vec::new();
    for (i, raw) in hwnds.iter().enumerate() {
        let source = HWND(*raw as isize as *mut c_void);
        let cx = PAD + i as f64 * (CARD_W + GAP);
        cards.push(Card {
            hwnd: *raw,
            title: win::title_of(source),
            icon: win::icon_of(source),
            x: cx,
            y: PAD,
            w: CARD_W,
            h: CARD_H,
        });

        // Zona disponible para la miniatura, ajustada a su proporción.
        let area = (
            cx + THUMB_INSET,
            PAD + THUMB_INSET,
            CARD_W - THUMB_INSET * 2.0,
            CARD_H - THUMB_INSET - TITLE_H,
        );
        unsafe {
            let Ok(thumb) = DwmRegisterThumbnail(dest, source) else { continue };
            let (mut w, mut h) = (area.2, area.3);
            if let Ok(size) = DwmQueryThumbnailSourceSize(thumb) {
                if size.cx > 0 && size.cy > 0 {
                    let ratio = size.cx as f64 / size.cy as f64;
                    if w / h > ratio {
                        w = h * ratio;
                    } else {
                        h = w / ratio;
                    }
                }
            }
            let left = area.0 + (area.2 - w) / 2.0;
            let top = area.1 + (area.3 - h) / 2.0;
            let props = DWM_THUMBNAIL_PROPERTIES {
                dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE | DWM_TNP_OPACITY | DWM_TNP_SOURCECLIENTAREAONLY,
                rcDestination: RECT {
                    left: (left * scale) as i32,
                    top: (top * scale) as i32,
                    right: ((left + w) * scale) as i32,
                    bottom: ((top + h) * scale) as i32,
                },
                opacity: 255,
                fVisible: BOOL(1),
                fSourceClientAreaOnly: BOOL(0),
                ..Default::default()
            };
            let _ = DwmUpdateThumbnailProperties(thumb, &props);
            if let Ok(mut t) = THUMBS.lock() {
                t.push(thumb);
            }
        }
    }

    let _ = app.emit_to("preview", "preview-show", &cards);
    unsafe {
        let _ = SetWindowPos(dest, Some(HWND_TOPMOST), x, y, pw, ph, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    }

    // Vigilante: oculta si el cursor sale del icono y de las previews un rato.
    let preview_rect = RECT { left: x, top: y, right: x + pw, bottom: y + ph };
    let anchor_rect = RECT {
        left: dock_rect.left + (anchor_x * scale) as i32 - 6,
        right: dock_rect.left + ((anchor_x + anchor_w) * scale) as i32 + 6,
        top: y + ph - 2,
        bottom: dock_rect.bottom,
    };
    thread::spawn(move || {
        let inside = |r: &RECT, p: &POINT| p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
        let mut outside_since: Option<Instant> = None;
        loop {
            thread::sleep(Duration::from_millis(70));
            if GENERATION.load(Ordering::SeqCst) != generation {
                return;
            }
            let mut p = POINT::default();
            if unsafe { GetCursorPos(&mut p) }.is_err() {
                continue;
            }
            if inside(&preview_rect, &p) || inside(&anchor_rect, &p) {
                outside_since = None;
            } else if outside_since.get_or_insert_with(Instant::now).elapsed() > Duration::from_millis(320) {
                hide(&app);
                return;
            }
        }
    });
    Ok(())
}

#[tauri::command]
pub fn hide_previews(app: AppHandle) {
    hide(&app);
}
