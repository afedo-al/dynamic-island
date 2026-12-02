#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod appbar;
mod audio;
mod events_server;
mod island;
mod media;
mod pins;
mod radios;
mod system;
mod taskbar;
mod win;
mod window_watcher;

use std::thread;
use std::time::Duration;

use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent};

/// Alto del dock en píxeles lógicos (lo que reserva el AppBar).
const DOCK_HEIGHT: f64 = 72.0;
/// Ocultar la barra nativa al arrancar.
const HIDE_NATIVE_TASKBAR: bool = true;

/// Deja todo como estaba: libera el espacio del dock y devuelve la barra nativa.
fn cleanup() {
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
        ])
        .setup(|app| {
            setup_tray(app)?;
            if let Some(island) = app.get_webview_window("island") {
                island::init(&island)?;
            }
            layout_dock(app.handle().clone(), HIDE_NATIVE_TASKBAR);
            window_watcher::start(app.handle().clone());
            events_server::start(app.handle().clone());
            media::start(app.handle().clone());
            system::start(app.handle().clone());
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

/// Oculta o muestra la barra nativa y vuelve a colocar el dock.
/// El cambio de la barra es asíncrono en Explorer, así que se espera un momento
/// antes de pedir posición para el AppBar.
fn layout_dock(app: AppHandle, hide_taskbar: bool) {
    thread::spawn(move || {
        appbar::remove();
        if hide_taskbar {
            taskbar::hide();
        } else {
            taskbar::restore();
        }
        thread::sleep(Duration::from_millis(350));
        if let Some(dock) = app.get_webview_window("dock") {
            if let Err(e) = appbar::init_dock(&dock, DOCK_HEIGHT) {
                eprintln!("[dock] no se pudo colocar: {e}");
            }
        }
    });
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let hide = CheckMenuItem::with_id(
        app,
        "hide-taskbar",
        "Ocultar barra de Windows",
        true,
        HIDE_NATIVE_TASKBAR,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&hide, &quit])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Dynamic Island")
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "hide-taskbar" => {
                let hide_now = !taskbar::is_hidden();
                let _ = hide.set_checked(hide_now);
                layout_dock(app.clone(), hide_now);
            }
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
