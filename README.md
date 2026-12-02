# Dynamic Island para Windows

Un Island en la parte superior de la pantalla que se adapta a **cualquier app**, más un dock que muestra tus ventanas abiertas.

Hecho con **Tauri v2**: backend en Rust (APIs de Windows) y frontend en React + TypeScript, con animaciones de resorte de `motion`.

## Qué hace hoy

- **Island**: muestra la hora cuando no pasa nada, la actividad más importante cuando la hay y una vista ampliada al pasar el mouse. Fuera de la píldora, los clics pasan a la ventana de abajo.
- **API local**: cualquier programa puede mandarle cosas al Island con una petición HTTP (ver abajo).
- **Dock**: lista las ventanas abiertas en tiempo real, agrupadas por app, con sus iconos.
  - Clic: enfoca la ventana, la restaura o la minimiza.
  - Clic central: cierra la ventana.
  - Se registra como **AppBar**, así que las ventanas maximizadas no quedan debajo.
  - **Reemplaza la barra de tareas de Windows**: la oculta en todos los monitores y añade su propio botón de Inicio.
- **Icono en la bandeja** con dos opciones: *Ocultar barra de Windows* (activar/desactivar) y *Salir*.

### Si te quedas sin barra de tareas

La app restaura la barra nativa al salir desde la bandeja, si hace *panic* y, si se cerró de golpe, la próxima vez que se abre. Cuando la app se mata sin aviso (por ejemplo, al detener `npm run tauri dev`), ejecuta:

```powershell
.\scripts\restaurar-barra.ps1
```

## Requisitos

- Node.js
- [Rust](https://rustup.rs)
- Visual Studio Build Tools con "Desarrollo para el escritorio con C++"
- WebView2 (ya viene con Windows 11)

## Ejecutar

```powershell
npm install
npm run tauri dev
```

## Mandar eventos al Island

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:47800/activity `
  -ContentType "application/json" `
  -Body '{"id":"build","title":"Compilando proyecto","progress":0.4,"icon":"⚙","priority":5,"ttl":60}'

Invoke-RestMethod -Method Delete -Uri http://127.0.0.1:47800/activity/build
```

| Campo | Tipo | Notas |
|---|---|---|
| `id` | texto | Obligatorio. Si se repite, actualiza la actividad existente. |
| `title` | texto | Obligatorio, máx. 80 caracteres |
| `subtitle` | texto | Opcional |
| `source` | texto | Nombre de la app que la envía |
| `icon` | texto | Emoji o 1-4 caracteres |
| `progress` | 0–1 | Muestra un anillo o una barra de progreso |
| `priority` | -100–100 | La más alta ocupa la píldora |
| `ttl` | segundos | Se borra sola pasado ese tiempo |
| `accent` | `#RRGGBB` | Color de acento |

Para ver una demo: `.\scripts\demo.ps1`.

## Estructura

```
src/island/        Island (React)
src/dock/          Dock (React)
src-tauri/src/
  main.rs          arranque, bandeja, limpieza al salir
  island.rs        posición y detección de hover (clics pasan a través)
  appbar.rs        registro del dock como AppBar de Windows
  taskbar.rs       ocultar/restaurar la barra nativa (con marcador anti-crash)
  win.rs           enumerar ventanas, iconos, activar/cerrar
  window_watcher.rs  hooks de Windows → evento `windows-changed`
  events_server.rs   API local en el puerto 47800
```

## Próximos pasos

1. Proveedor de **música** nativo (Windows Media Session / SMTC).
2. **Acciones** en las actividades: botones que avisan de vuelta a la app que las envió.
3. Apps **ancladas** en el dock y menú de clic derecho.
4. Fondo acrílico o mica.
5. Dock en cada monitor (hoy solo en el principal).
6. Bandeja del sistema y reloj propios (los iconos de la bandeja nativa se ocultan junto con la barra).
