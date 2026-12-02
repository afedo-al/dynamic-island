# Dynamic Island para Windows

Un Island en la parte superior de la pantalla que se adapta a **cualquier app**, más un dock que muestra tus ventanas abiertas.

Hecho con **Tauri v2**: backend en Rust (APIs de Windows) y frontend en React + TypeScript, con animaciones de resorte de `motion`.

## Qué hace hoy

- **Island**: una píldora que cambia de forma con animaciones de resorte. Fuera de la píldora, los clics pasan a la ventana de abajo.
  - En reposo muestra la hora y la batería.
  - Si hay música, muestra la carátula, el título y barras animadas, con un brillo del color de la carátula.
  - Si hay una actividad (descarga, build, Pomodoro…), la muestra con su progreso.
  - Al pasar el mouse se expande con tres pestañas:
    - **Ahora**: reproductor (anterior, play/pausa, siguiente, progreso) y actividades.
    - **Calendario**: vista del mes y temporizador **Pomodoro** de 25/5 min, que también aparece en la píldora mientras corre.
    - **Control**: volumen, silencio, Wi-Fi, Bluetooth, batería, CPU y RAM.
- **Música**: lee lo que suena en Windows (Spotify, navegadores, reproductores) mediante las Media Session (SMTC).
- **API local**: cualquier programa puede mandarle cosas al Island con una petición HTTP (ver abajo).
- **Dock**: ventanas abiertas en tiempo real, agrupadas por app, con sus iconos.
  - **Apps ancladas**, que se guardan en `%APPDATA%\dynamic-island\pinned.json`.
  - Magnificación al pasar el cursor, como en macOS, y un rebote al abrir una app.
  - Clic: enfoca la ventana, la restaura o la minimiza. Si la app anclada está cerrada, la abre.
  - Clic central: cierra la ventana.
  - Clic derecho: menú con las ventanas de la app, *Abrir otra ventana*, *Anclar/Desanclar* y *Cerrar*.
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
  media.rs         música del sistema (SMTC) y sus controles
  system.rs        batería, CPU, RAM (+ volumen vía audio.rs)
  radios.rs        Wi-Fi y Bluetooth
  pins.rs          apps ancladas y lanzarlas
  win.rs           enumerar ventanas, iconos, activar/cerrar
  window_watcher.rs  hooks de Windows → evento `windows-changed`
  events_server.rs   API local en el puerto 47800
```

## Próximos pasos (lo que aún falta respecto a Bloom)

1. **Visualizador real**: capturar el audio del sistema con WASAPI. Hoy las barras son decorativas.
2. **Previews de ventanas** al pasar el cursor por el dock (miniaturas DWM).
3. **HUD de volumen y brillo** que reemplace al de Windows, y control de brillo.
4. **Modos del dock y del Island**: fijo, inteligente (se oculta) y asomar.
5. **Shelf**: arrastrar archivos al Island para tenerlos a mano.
6. **Ventana de ajustes**: tema claro/oscuro/adaptativo, escala, módulos y formato 24 h.
7. **Atajos Win+1…9** para las apps ancladas.
8. **Extras del dock**: unidades, carpetas y papelera.
9. **Clima** en la píldora.
10. **Acciones** en las actividades de la API, con botones que avisan a la app que las envió.
11. Dock en cada monitor y bandeja del sistema propia.
