//! "Archivos": se arrastran archivos al Island para tenerlos a mano.
//! Solo se pueden abrir rutas que estén en la lista (no rutas arbitrarias).

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use windows::core::{w, PCWSTR};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::{settings, win};

const MAX_ITEMS: usize = 12;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ShelfItem {
    path: String,
    name: String,
    is_dir: bool,
    #[serde(skip_deserializing)]
    icon: Option<String>,
}

static ITEMS: Mutex<Vec<ShelfItem>> = Mutex::new(Vec::new());

fn file() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|a| PathBuf::from(a).join("dynamic-island").join("shelf.json"))
}

fn item_for(path: &str) -> Option<ShelfItem> {
    let p = Path::new(path);
    if !p.is_absolute() || !p.exists() {
        return None;
    }
    Some(ShelfItem {
        path: path.to_string(),
        name: p.file_name()?.to_string_lossy().into_owned(),
        is_dir: p.is_dir(),
        icon: win::file_icon(path),
    })
}

fn persist(items: &[ShelfItem]) {
    let Some(path) = file() else { return };
    if settings::get().shelf_persist {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(json) = serde_json::to_string(items) {
            let _ = fs::write(path, json);
        }
    } else {
        let _ = fs::remove_file(path);
    }
}

/// Al arrancar: recuperar la lista guardada (si el ajuste lo pide).
pub fn load() {
    if !settings::get().shelf_persist {
        return;
    }
    let saved: Vec<ShelfItem> = file()
        .and_then(|f| fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    if let Ok(mut items) = ITEMS.lock() {
        *items = saved.iter().filter_map(|i| item_for(&i.path)).collect();
    }
}

fn changed(app: &AppHandle, items: &[ShelfItem]) {
    persist(items);
    let _ = app.emit_to("island", "shelf-changed", items);
}

fn contains(path: &str) -> bool {
    ITEMS.lock().is_ok_and(|items| items.iter().any(|i| i.path == path))
}

#[tauri::command]
pub fn get_shelf() -> Vec<ShelfItem> {
    ITEMS.lock().map(|i| i.clone()).unwrap_or_default()
}

#[tauri::command]
pub async fn add_to_shelf(app: AppHandle, paths: Vec<String>) -> Vec<ShelfItem> {
    let new: Vec<ShelfItem> = paths.iter().take(MAX_ITEMS).filter_map(|p| item_for(p)).collect();
    let Ok(mut items) = ITEMS.lock() else { return Vec::new() };
    for item in new.into_iter().rev() {
        items.retain(|i| i.path != item.path);
        items.insert(0, item);
    }
    items.truncate(MAX_ITEMS);
    let snapshot = items.clone();
    drop(items);
    changed(&app, &snapshot);
    snapshot
}

#[tauri::command]
pub fn remove_from_shelf(app: AppHandle, path: String) {
    let Ok(mut items) = ITEMS.lock() else { return };
    items.retain(|i| i.path != path);
    let snapshot = items.clone();
    drop(items);
    changed(&app, &snapshot);
}

#[tauri::command]
pub fn clear_shelf(app: AppHandle) {
    if let Ok(mut items) = ITEMS.lock() {
        items.clear();
    }
    changed(&app, &[]);
}

#[tauri::command]
pub fn open_shelf_item(path: String) -> Result<(), String> {
    if !contains(&path) {
        return Err("ese archivo no está en la lista".into());
    }
    let file: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
    let result = unsafe {
        ShellExecuteW(None, w!("open"), PCWSTR(file.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL)
    };
    if result.0 as isize > 32 {
        Ok(())
    } else {
        Err("no se pudo abrir".into())
    }
}

#[tauri::command]
pub fn reveal_shelf_item(path: String) -> Result<(), String> {
    if !contains(&path) {
        return Err("ese archivo no está en la lista".into());
    }
    Command::new("explorer.exe")
        .arg(format!("/select,{path}"))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
