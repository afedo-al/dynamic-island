//! Abrir la app al iniciar sesión en Windows.
//!
//! Se usa la clave de usuario `HKCU\...\CurrentVersion\Run` (no necesita
//! permisos de administrador y aparece en Administrador de tareas → Inicio).

use std::ffi::c_void;

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
use windows::Win32::System::Registry::{RegDeleteKeyValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};

const RUN_KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const VALUE_NAME: PCWSTR = w!("Mareola");
/// Nombre usado por versiones anteriores; se borra para no dejar entradas viejas.
const OLD_VALUE_NAME: PCWSTR = w!("DynamicIsland");

/// Activa o desactiva el inicio automático con la ruta del ejecutable actual.
pub fn apply(enabled: bool) -> Result<(), String> {
    // En desarrollo el ejecutable depende del servidor de Vite: si arrancara
    // solo al iniciar sesión, mostraría ventanas en blanco. Solo en la versión
    // instalada (release) se registra.
    if enabled && cfg!(debug_assertions) {
        return Err("el inicio automático solo funciona en la versión instalada".into());
    }
    unsafe {
        let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN_KEY, OLD_VALUE_NAME);
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let command = format!("\"{}\"", exe.display());
            let wide: Vec<u16> = command.encode_utf16().chain(Some(0)).collect();
            let status = RegSetKeyValueW(
                HKEY_CURRENT_USER,
                RUN_KEY,
                VALUE_NAME,
                REG_SZ.0,
                Some(wide.as_ptr() as *const c_void),
                (wide.len() * 2) as u32,
            );
            if status != ERROR_SUCCESS {
                return Err(format!("no se pudo activar el inicio automático ({})", status.0));
            }
        } else {
            let status = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN_KEY, VALUE_NAME);
            // Si no existía, ya está desactivado.
            if status != ERROR_SUCCESS && status != ERROR_FILE_NOT_FOUND {
                return Err(format!("no se pudo desactivar el inicio automático ({})", status.0));
            }
        }
    }
    Ok(())
}
