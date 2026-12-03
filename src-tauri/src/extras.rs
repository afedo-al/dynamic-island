//! Accesos extra en el dock: Descargas, Documentos y Papelera.

use std::ffi::c_void;
use std::process::Command;

use serde::Serialize;
use windows::core::{w, GUID, PCWSTR};
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::UI::Shell::{
    FOLDERID_Documents, FOLDERID_Downloads, SHGetKnownFolderPath, SHGetStockIconInfo, SHQueryRecycleBinW,
    ShellExecuteW, KF_FLAG_DEFAULT, SHGSI_ICON, SHGSI_LARGEICON, SHQUERYRBINFO, SHSTOCKICONINFO, SIID_RECYCLER,
    SIID_RECYCLERFULL,
};
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, SW_SHOWNORMAL};

use crate::win;

#[derive(Serialize)]
pub struct Extra {
    id: &'static str,
    name: &'static str,
    icon: Option<String>,
    /// Solo para la papelera.
    full: Option<bool>,
}

fn known_folder(id: &GUID) -> Option<String> {
    unsafe {
        let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let path = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const c_void));
        path
    }
}

fn recycle_bin_full() -> bool {
    let mut info = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }.is_ok() && info.i64NumItems > 0
}

fn recycle_icon(full: bool) -> Option<String> {
    let mut info = SHSTOCKICONINFO { cbSize: std::mem::size_of::<SHSTOCKICONINFO>() as u32, ..Default::default() };
    unsafe {
        SHGetStockIconInfo(
            if full { SIID_RECYCLERFULL } else { SIID_RECYCLER },
            SHGSI_ICON | SHGSI_LARGEICON,
            &mut info,
        )
        .ok()?;
        let url = win::hicon_to_data_url(info.hIcon);
        let _ = DestroyIcon(info.hIcon);
        url
    }
}

#[tauri::command]
pub async fn get_dock_extras() -> Vec<Extra> {
    let full = recycle_bin_full();
    vec![
        Extra {
            id: "downloads",
            name: "Descargas",
            icon: known_folder(&FOLDERID_Downloads).and_then(|p| win::file_icon(&p)),
            full: None,
        },
        Extra {
            id: "documents",
            name: "Documentos",
            icon: known_folder(&FOLDERID_Documents).and_then(|p| win::file_icon(&p)),
            full: None,
        },
        Extra { id: "recycle", name: "Papelera", icon: recycle_icon(full), full: Some(full) },
    ]
}

#[tauri::command]
pub async fn open_extra(id: String) -> Result<(), String> {
    let folder = match id.as_str() {
        "downloads" => known_folder(&FOLDERID_Downloads),
        "documents" => known_folder(&FOLDERID_Documents),
        "recycle" => {
            return Command::new("explorer.exe")
                .arg("shell:RecycleBinFolder")
                .spawn()
                .map(|_| ())
                .map_err(|e| e.to_string());
        }
        _ => return Err("acceso desconocido".into()),
    }
    .ok_or("carpeta no encontrada")?;
    shell_open(&folder);
    Ok(())
}

/// Abre en el navegador la página de un crédito. Solo direcciones fijas.
#[tauri::command]
pub async fn open_credit(id: String) -> Result<(), String> {
    let url = match id.as_str() {
        "open-meteo" => "https://open-meteo.com/",
        "cc-by" => "https://creativecommons.org/licenses/by/4.0/deed.es",
        _ => return Err("crédito desconocido".into()),
    };
    shell_open(url);
    Ok(())
}

fn shell_open(target: &str) {
    let wide: Vec<u16> = target.encode_utf16().chain(Some(0)).collect();
    unsafe {
        ShellExecuteW(None, w!("open"), PCWSTR(wide.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL);
    }
}
