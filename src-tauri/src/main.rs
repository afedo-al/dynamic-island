#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod appbar;
mod audio;
mod events_server;
mod extras;
mod hotkeys;
mod island;
mod media;
mod pins;
mod previews;
mod radios;
mod settings;
mod shelf;
mod system;
mod taskbar;
mod visualizer;
mod win;
mod window_watcher;

use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use settings::Settings;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

/// Alto del dock en píxeles lógicos.
const DOCK_HEIGHT: f64 = 72.0;

/// Evita que dos recolocaciones del dock se pisen.
static LAYOUT_LOCK: Mutex<()> = Mutex::new(());

/// Deja todo como estaba: libera el espacio del dock y devuelve la barra nativa.
fn cleanup() {
    hotkeys::set_enabled(false);
    appbar::remove();
    taskbar::restore();
}

fn main() {
    // Si algo hace panic, no dejar al usuario sin barra de tareas.
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        cleanup();
        default_hook(info);
    }));

    // Si la ejecución anterior murió sin restaurar la barra, se arregla aquí.
    taskbar::recover_after_crash();
    settings::load();
    shelf::load();

    let app = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            win::list_windows,
            win::activate_window,
            win::close_window,
            win::open_start_menu,
            island::set_island_hit_rect,
            media::media_current,
            media::media_toggle,
            media::media_next,
            media::media_previous,
            system::system_stats,
            audio::set_volume,
            audio::set_mute,
            radios::get_radios,
            radios::set_radio,
            pins::get_pinned,
            pins::set_pinned,
            pins::launch_app,
            settings::get_settings,
            settings::update_settings,
            previews::show_previews,
            previews::hide_previews,
            shelf::get_shelf,
            shelf::add_to_shelf,
            shelf::remove_from_shelf,
            shelf::clear_shelf,
            shelf::open_shelf_item,
            shelf::reveal_shelf_item,
            extras::get_dock_extras,
            extras::open_extra,
            events_server::activity_action,
            open_settings,
        ])
        .setup(|app| {
            setup_tray(app)?;
            if let Some(island) = app.get_webview_window("island") {
                island::init(&island)?;
            }
            layout_dock(app.handle().clone());
            window_watcher::start(app.handle().clone());
            events_server::start(app.handle().clone());
            media::start(app.handle().clone());
            system::start(app.handle().clone());
            audio::start_watcher(app.handle().clone());
            visualizer::start(app.handle().clone());
            hotkeys::start(app.handle().clone());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error al construir la app");

    app.run(|_handle, event| {
        if let RunEvent::Exit = event {
            cleanup();
        }
    });
}

/// Reacciona a un cambio de ajustes que afecta al backend.
pub fn apply_settings(app: &AppHandle, old: &Settings, new: &Settings) {
    if old.hide_taskbar != new.hide_taskbar || old.dock_mode != new.dock_mode {
        layout_dock(app.clone());
    } else {
        hotkeys::set_enabled(new.win_hotkeys && new.hide_taskbar);
    }
}

/// Oculta o muestra la barra nativa según los ajustes y vuelve a colocar el dock.
/// El cambio de la barra es asíncrono en Explorer, así que se espera un momento.
fn layout_dock(app: AppHandle) {
    thread::spawn(move || {
        let Ok(_guard) = LAYOUT_LOCK.lock() else { return };
        let s = settings::get();
        appbar::remove();
        if s.hide_taskbar {
            taskbar::hide();
        } else {
            taskbar::restore();
        }
        hotkeys::set_enabled(s.win_hotkeys && s.hide_taskbar);
        thread::sleep(Duration::from_millis(350));
        let Some(dock) = app.get_webview_window("dock") else { return };
        let result = if s.dock_mode == "autohide" {
            appbar::init_floating(&app, &dock, DOCK_HEIGHT)
        } else {
            appbar::disable_autohide(&app);
            appbar::init_dock(&dock, DOCK_HEIGHT)
        };
        if let Err(e) = result {
            eprintln!("[dock] no se pudo colocar: {e}");
        }
    });
}

/// Abre (o enfoca) la ventana de ajustes.
#[tauri::command]
fn open_settings(app: AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(&app, "settings", WebviewUrl::App("settings.html".into()))
        .title("Ajustes · Dynamic Island")
        .inner_size(760.0, 600.0)
        .min_inner_size(620.0, 480.0)
        .center()
        .build();
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "settings", "Ajustes…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Dynamic Island")
        .on_menu_event(|app, event| match event.id().as_ref() {
            "settings" => open_settings(app.clone()),
            "quit" => {
                cleanup();
                app.exit(0);
            }
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
