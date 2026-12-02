//! Carpeta de datos de la app: %APPDATA%\Mareola.
//!
//! Las versiones anteriores guardaban todo en %APPDATA%\dynamic-island. La
//! primera vez se mueve esa carpeta a la nueva, para no perder ajustes, apps
//! ancladas ni archivos guardados.

use std::fs;
use std::path::PathBuf;
use std::sync::Once;

const DIR: &str = "Mareola";
const OLD_DIR: &str = "dynamic-island";

static MIGRATE: Once = Once::new();

/// Ruta de un archivo dentro de la carpeta de datos.
pub fn data_file(name: &str) -> Option<PathBuf> {
    let appdata = PathBuf::from(std::env::var_os("APPDATA")?);
    let dir = appdata.join(DIR);
    MIGRATE.call_once(|| {
        let old = appdata.join(OLD_DIR);
        if old.is_dir() && !dir.exists() {
            if let Err(e) = fs::rename(&old, &dir) {
                eprintln!("[datos] no se pudo mover {} a {}: {e}", old.display(), dir.display());
            }
        }
    });
    Some(dir.join(name))
}
