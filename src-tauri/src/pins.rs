//! Apps ancladas al dock. Se guardan en %APPDATA%\dynamic-island\pinned.json.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use windows::core::{w, PCWSTR};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::win;

const MAX_PINNED: usize = 30;

#[derive(Serialize, Deserialize, Clone)]
pub struct Pinned {
    path: String,
    name: String,
}

#[derive(Serialize)]
pub struct PinnedApp {
    path: String,
    name: String,
    icon: Option<String>,
}

fn file() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|a| PathBuf::from(a).join("dynamic-island").join("pinned.json"))
}

fn is_launchable(path: &str) -> bool {
    let p = Path::new(path);
    p.is_absolute()
        && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"))
        && p.is_file()
}

fn load() -> Vec<Pinned> {
    file()
        .and_then(|f| fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub async fn get_pinned() -> Vec<PinnedApp> {
    load()
        .into_iter()
        .map(|p| PinnedApp {
            icon: win::file_icon(&p.path),
            path: p.path,
            name: p.name,
        })
        .collect()
}

#[tauri::command]
pub async fn set_pinned(list: Vec<Pinned>) -> Result<(), String> {
    let list: Vec<Pinned> = list
        .into_iter()
        .filter(|p| is_launchable(&p.path))
        .map(|p| Pinned {
            name: p.name.chars().take(60).collect(),
            path: p.path,
        })
        .take(MAX_PINNED)
        .collect();
    let path = file().ok_or("sin carpeta APPDATA")?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(&list).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

/// Abre un .exe como si se hiciera doble clic (con su carpeta como directorio de trabajo).
#[tauri::command]
pub async fn launch_app(path: String) -> Result<(), String> {
    if !is_launchable(&path) {
        return Err("solo se pueden abrir ejecutables existentes".into());
    }
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let file = wide(&path);
    let dir = wide(
        &Path::new(&path)
            .parent()
            .map(|d| d.to_string_lossy().into_owned())
            .unwrap_or_default(),
    );
    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR(dir.as_ptr()),
            SW_SHOWNORMAL,
        )
    };
    // ShellExecute devuelve un valor > 32 si todo salió bien.
    if result.0 as isize > 32 {
        Ok(())
    } else {
        Err("no se pudo abrir la app".into())
    }
}
