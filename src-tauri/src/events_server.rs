//! API local para que CUALQUIER app o script muestre algo en el Island.
//!
//!   POST   http://127.0.0.1:47800/activity        (JSON de Activity)
//!   DELETE http://127.0.0.1:47800/activity/<id>
//!   GET    http://127.0.0.1:47800/health
//!
//! Solo escucha en localhost. Se rechazan peticiones con cabecera `Origin` para
//! que una página web abierta en el navegador no pueda escribir en el Island.

use std::io::Read;
use std::thread;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tiny_http::{Header, Method, Request, Response, Server};

pub const PORT: u16 = 47800;
const MAX_BODY: u64 = 16 * 1024;

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Activity {
    id: String,
    #[serde(default)]
    source: Option<String>,
    title: String,
    #[serde(default)]
    subtitle: Option<String>,
    /// Texto corto o emoji.
    #[serde(default)]
    icon: Option<String>,
    /// 0.0 a 1.0
    #[serde(default)]
    progress: Option<f64>,
    /// Mayor = más importante. Decide qué se ve en la píldora.
    #[serde(default)]
    priority: Option<i32>,
    /// Segundos hasta que desaparece sola.
    #[serde(default)]
    ttl: Option<u32>,
    /// Color de acento, formato #RGB o #RRGGBB.
    #[serde(default)]
    accent: Option<String>,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || "-_.:".contains(c))
}

fn clip(s: String, max: usize) -> String {
    s.chars().take(max).collect()
}

fn valid_color(c: &str) -> bool {
    let hex = c.strip_prefix('#').unwrap_or("");
    (hex.len() == 3 || hex.len() == 6) && hex.chars().all(|ch| ch.is_ascii_hexdigit())
}

impl Activity {
    fn sanitize(mut self) -> Result<Self, String> {
        if !valid_id(&self.id) {
            return Err("`id` debe tener 1-64 caracteres: letras, números, - _ . :".into());
        }
        self.title = clip(self.title, 80);
        if self.title.trim().is_empty() {
            return Err("`title` no puede estar vacío".into());
        }
        self.source = self.source.map(|s| clip(s, 40));
        self.subtitle = self.subtitle.map(|s| clip(s, 120));
        self.icon = self.icon.map(|s| clip(s, 4));
        self.progress = self
            .progress
            .filter(|p| p.is_finite())
            .map(|p| p.clamp(0.0, 1.0));
        self.priority = self.priority.map(|p| p.clamp(-100, 100));
        self.ttl = self.ttl.map(|t| t.min(86_400));
        self.accent = self.accent.filter(|c| valid_color(c));
        Ok(self)
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let server = match Server::http(("127.0.0.1", PORT)) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("[events] no se pudo abrir el puerto {PORT}: {e}");
                return;
            }
        };
        for req in server.incoming_requests() {
            handle(&app, req);
        }
    });
}

fn reply(req: Request, code: u16, body: String) {
    let header = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
        .expect("cabecera válida");
    let _ = req.respond(
        Response::from_string(body)
            .with_status_code(code)
            .with_header(header),
    );
}

fn error(req: Request, code: u16, msg: &str) {
    reply(req, code, serde_json::json!({ "error": msg }).to_string());
}

fn handle(app: &AppHandle, mut req: Request) {
    if req.headers().iter().any(|h| h.field.equiv("Origin")) {
        return error(req, 403, "peticiones desde navegador no permitidas");
    }
    let method = req.method().clone();
    let url = req.url().to_string();

    match (method, url.as_str()) {
        (Method::Get, "/health") => reply(req, 200, r#"{"ok":true}"#.into()),

        (Method::Post, "/activity") => {
            let mut body = String::new();
            let read = Read::take(req.as_reader(), MAX_BODY + 1).read_to_string(&mut body);
            if read.is_err() || body.len() as u64 > MAX_BODY {
                return error(req, 413, "cuerpo demasiado grande o inválido");
            }
            match serde_json::from_str::<Activity>(&body)
                .map_err(|e| e.to_string())
                .and_then(Activity::sanitize)
            {
                Ok(activity) => {
                    let _ = app.emit_to("island", "activity-upsert", &activity);
                    reply(req, 200, r#"{"ok":true}"#.into())
                }
                Err(e) => error(req, 400, &e),
            }
        }

        (Method::Delete, path) if path.starts_with("/activity/") => {
            let id = &path["/activity/".len()..];
            if !valid_id(id) {
                return error(req, 400, "id inválido");
            }
            let _ = app.emit_to("island", "activity-remove", id);
            reply(req, 200, r#"{"ok":true}"#.into())
        }

        _ => error(req, 404, "ruta no encontrada"),
    }
}
