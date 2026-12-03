//! Actualizaciones automáticas desde GitHub Releases.
//!
//! - Al arrancar (y cada 6 h) se busca una versión nueva. Si la hay, el Island
//!   lo avisa con los botones "Actualizar" y "Luego".
//! - Desde Ajustes → General también se puede buscar e instalar a mano.
//! - Las actualizaciones van firmadas: la app solo instala las que estén
//!   firmadas con nuestra clave (la pública está en tauri.conf.json).
//!
//! Solo funciona en la versión instalada (en desarrollo no se busca nada).

use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

/// Id de la actividad del Island que avisa de la actualización.
pub const ACTIVITY_ID: &str = "mareola-update";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

pub fn start(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    std::thread::spawn(move || {
        // Dar tiempo a que todo arranque y a que haya conexión.
        std::thread::sleep(Duration::from_secs(30));
        loop {
            if let Ok(Some(info)) = tauri::async_runtime::block_on(check(&app)) {
                announce(&app, &info);
            }
            std::thread::sleep(Duration::from_secs(6 * 3600));
        }
    });
}

async fn check(app: &AppHandle) -> Result<Option<UpdateInfo>, String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateInfo { version: u.version.clone(), notes: u.body.clone() }))
}

fn announce(app: &AppHandle, info: &UpdateInfo) {
    let _ = app.emit_to(
        "island",
        "activity-upsert",
        serde_json::json!({
            "id": ACTIVITY_ID,
            "source": "Mareola",
            "title": format!("Mareola {} disponible", info.version),
            "subtitle": "Actualiza para tener lo último",
            "icon": "⬆",
            "priority": 1,
            "actions": [
                { "id": "install", "label": "Actualizar" },
                { "id": "later", "label": "Luego" }
            ]
        }),
    );
}

/// Se pulsó un botón de la actividad de actualización.
pub fn on_action(app: &AppHandle, action: &str) {
    let _ = app.emit_to("island", "activity-remove", ACTIVITY_ID);
    if action == "install" {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = install(&app).await;
        });
    }
}

fn progress(app: &AppHandle, title: &str, value: Option<f64>) {
    let mut activity = serde_json::json!({
        "id": ACTIVITY_ID,
        "source": "Mareola",
        "title": title,
        "icon": "⬇",
        "priority": 5,
        "ttl": 120
    });
    // Sin progreso conocido, el campo no se envía (el Island no muestra barra).
    if let Some(v) = value {
        activity["progress"] = v.into();
    }
    let _ = app.emit_to("island", "activity-upsert", activity);
}

async fn install(app: &AppHandle) -> Result<(), String> {
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("ya tienes la última versión")?;

    let title = format!("Descargando Mareola {}", update.version);
    progress(app, &title, Some(0.0));
    let mut done: usize = 0;
    let bytes = update
        .download(
            |chunk, total| {
                done += chunk;
                if let Some(total) = total.filter(|t| *t > 0) {
                    progress(app, &title, Some(done as f64 / total as f64));
                }
            },
            || {},
        )
        .await
        .map_err(|e| {
            progress(app, "No se pudo descargar la actualización", None);
            e.to_string()
        })?;

    // El instalador cierra la app sin pasar por la salida normal: antes,
    // devolver la barra de Windows y liberar el espacio de los docks.
    progress(app, "Instalando… Mareola se reiniciará", None);
    crate::cleanup();
    if let Err(e) = update.install(bytes) {
        // Si falló, todo vuelve a como estaba.
        crate::restore_layout(app);
        progress(app, "No se pudo instalar la actualización", None);
        return Err(e.to_string());
    }
    app.restart();
}

// ---- Comandos de Ajustes ----

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    if cfg!(debug_assertions) {
        return Err("las actualizaciones solo funcionan en la versión instalada".into());
    }
    check(&app).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    if cfg!(debug_assertions) {
        return Err("las actualizaciones solo funcionan en la versión instalada".into());
    }
    install(&app).await
}
