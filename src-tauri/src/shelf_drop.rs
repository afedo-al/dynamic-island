//! Receptor propio de archivos soltados sobre el Island.
//!
//! El receptor que trae Tauri no llega a activarse en nuestras ventanas: el
//! navegador interno (WebView2) termina quedándose con el arrastre y, como
//! tiene desactivados los archivos externos, lo rechaza. Aquí registramos un
//! IDropTarget propio en la ventana del Island y en todas sus ventanas internas,
//! y lo comprobamos cada pocos segundos por si el navegador crea ventanas nuevas.
//!
//! Eventos al Island: `shelf-drag` con "enter", "leave" o "drop".

use std::cell::Cell;
use std::ffi::c_void;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use windows::core::{BOOL, Ref, Result};
use windows::Win32::Foundation::{HWND, LPARAM, POINTL};
use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL};
use windows::Win32::System::Ole::{
    IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop, CF_HDROP,
    DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE,
};
use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::EnumChildWindows;
use windows_core::implement;

use crate::shelf;

/// Ventanas en las que ya está registrado nuestro receptor.
static REGISTERED: Mutex<Vec<isize>> = Mutex::new(Vec::new());

#[implement(IDropTarget)]
struct IslandDropTarget {
    app: AppHandle,
    /// El arrastre actual trae archivos (si no, se rechaza).
    accept: Cell<bool>,
}

/// Rutas de los archivos que trae un arrastre (formato CF_HDROP).
fn paths_of(data: Ref<'_, IDataObject>) -> Vec<String> {
    let Ok(data) = data.ok() else { return Vec::new() };
    let format = FORMATETC {
        cfFormat: CF_HDROP.0,
        ptd: std::ptr::null_mut(),
        dwAspect: DVASPECT_CONTENT.0,
        lindex: -1,
        tymed: TYMED_HGLOBAL.0 as u32,
    };
    let mut paths = Vec::new();
    unsafe {
        let Ok(mut medium) = data.GetData(&format) else { return paths };
        let hdrop = HDROP(medium.u.hGlobal.0);
        let count = DragQueryFileW(hdrop, u32::MAX, None);
        for i in 0..count.min(50) {
            let len = DragQueryFileW(hdrop, i, None) as usize;
            let mut buf = vec![0u16; len + 1];
            DragQueryFileW(hdrop, i, Some(&mut buf));
            paths.push(String::from_utf16_lossy(&buf[..len]));
        }
        ReleaseStgMedium(&mut medium);
    }
    paths
}

impl IDropTarget_Impl for IslandDropTarget_Impl {
    fn DragEnter(
        &self,
        pdataobj: Ref<'_, IDataObject>,
        _keys: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        pdweffect: *mut DROPEFFECT,
    ) -> Result<()> {
        let accept = !paths_of(pdataobj).is_empty();
        self.accept.set(accept);
        unsafe { *pdweffect = if accept { DROPEFFECT_COPY } else { DROPEFFECT_NONE } };
        if accept {
            let _ = self.app.emit_to("island", "shelf-drag", "enter");
        }
        Ok(())
    }

    fn DragOver(&self, _keys: MODIFIERKEYS_FLAGS, _pt: &POINTL, pdweffect: *mut DROPEFFECT) -> Result<()> {
        unsafe { *pdweffect = if self.accept.get() { DROPEFFECT_COPY } else { DROPEFFECT_NONE } };
        Ok(())
    }

    fn DragLeave(&self) -> Result<()> {
        if self.accept.replace(false) {
            let _ = self.app.emit_to("island", "shelf-drag", "leave");
        }
        Ok(())
    }

    fn Drop(
        &self,
        pdataobj: Ref<'_, IDataObject>,
        _keys: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        pdweffect: *mut DROPEFFECT,
    ) -> Result<()> {
        let paths = paths_of(pdataobj);
        self.accept.set(false);
        unsafe { *pdweffect = if paths.is_empty() { DROPEFFECT_NONE } else { DROPEFFECT_COPY } };
        let _ = self.app.emit_to("island", "shelf-drag", "drop");
        if !paths.is_empty() {
            // Leer iconos lleva un momento: fuera del hilo de la interfaz.
            let app = self.app.clone();
            thread::spawn(move || {
                shelf::add_paths(&app, paths);
            });
        }
        Ok(())
    }
}

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
    (*(lparam.0 as *mut Vec<HWND>)).push(hwnd);
    BOOL(1)
}

/// Registra el receptor en la ventana del Island y en sus ventanas internas
/// que aún no lo tengan. Debe ejecutarse en el hilo de la interfaz (OLE).
unsafe fn ensure(app: &AppHandle) {
    let Some(window) = app.get_webview_window("island") else { return };
    let Ok(raw) = window.hwnd() else { return };
    let top = HWND(raw.0 as *mut c_void);
    let mut windows = vec![top];
    let _ = EnumChildWindows(Some(top), Some(collect), LPARAM(&mut windows as *mut Vec<HWND> as isize));

    let Ok(mut registered) = REGISTERED.lock() else { return };
    // Olvidar ventanas que ya no existen (o que ya no son del Island): así un
    // identificador reutilizado por una ventana nueva vuelve a registrarse.
    registered.retain(|raw| windows.iter().any(|h| h.0 as isize == *raw));
    for hwnd in windows {
        let key = hwnd.0 as isize;
        if registered.contains(&key) {
            continue;
        }
        let target: IDropTarget = IslandDropTarget { app: app.clone(), accept: Cell::new(false) }.into();
        // Quitar el receptor que hubiera (el del navegador, que rechaza archivos).
        let _ = RevokeDragDrop(hwnd);
        if RegisterDragDrop(hwnd, &target).is_ok() {
            registered.push(key);
        }
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || loop {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || unsafe { ensure(&handle) });
        thread::sleep(Duration::from_secs(4));
    });
}
