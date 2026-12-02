# Dynamic Island para Windows

Un Island en la parte superior de la pantalla que se adapta a **cualquier app**, más un dock que reemplaza la barra de tareas de Windows.

Hecho con **Tauri v2**: backend en Rust (APIs de Windows) y frontend en React + TypeScript, con animaciones de resorte de `motion`.

> Las ideas de algunas funciones se inspiran en otros proyectos de escritorio (como Bloom), pero todo el código, los textos, los iconos y el diseño de este repositorio son propios.

## Qué hace

### Island
Una píldora que cambia de forma con animaciones de resorte. Fuera de la píldora, los clics pasan a la ventana de abajo.

- **En reposo**: hora, batería y clima.
- **Música**: carátula, título y un **visualizador que reacciona al audio real** del sistema (captura WASAPI + FFT), con un brillo del color de la carátula.
- **Letra sincronizada**: la línea que suena aparece en la píldora y, al expandir, una vista tipo karaoke donde la línea actual se va llenando de color. Las letras vienen de [LRCLIB](https://lrclib.net), una base abierta y gratuita. Solo se envían el título, el artista, el álbum y la duración; se puede desactivar en Ajustes.
- **Volumen y brillo**: al cambiarlos, el Island se convierte en una barra con el nivel. Las teclas de volumen las maneja la app, así que **no aparece el indicador de Windows** (se puede desactivar en Ajustes).
- **Actividades**: descargas, builds, el Pomodoro… con su progreso y **botones de acción**.
- **Al pasar el mouse** se expande con cuatro pestañas:
  - **Ahora**: reproductor (anterior, play/pausa, siguiente, progreso) y actividades.
  - **Agenda**: calendario del mes y temporizador **Pomodoro** de 25/5 min.
  - **Archivos**: **arrastra archivos al Island** para tenerlos a mano y **arrástralos de vuelta** a cualquier app (Explorer, correo, chats). Clic para abrir, clic derecho para mostrarlos en su carpeta.
  - **Control**: volumen, silencio, **brillo** (pantalla del portátil por WMI y monitores externos por DDC/CI), Wi-Fi, Bluetooth, batería, CPU y RAM.

### Animaciones
- **Island**:
  - Reloj con dígitos que ruedan.
  - Al cambiar de canción, la carátula gira como una tarjeta y el título entra deslizándose.
  - Barra de progreso en forma de onda que se mueve mientras suena la música.
  - Rebote y destello al llegar una actividad.
  - **Satélite**: una burbuja que se separa del Island cuando hay dos cosas a la vez (por ejemplo, una descarga mientras suena música, o la carátula girando mientras hay una actividad).
  - Animación al conectar el cargador.
  - Confeti al terminar un Pomodoro.
  - Paneles que entran en cascada.
- **Dock**:
  - Entrada en cascada al arrancar y un reflejo que lo recorre.
  - Brillo bajo la app activa que se desliza de un icono a otro.
  - Botón de Inicio animado.

### Dock
- Ventanas abiertas en tiempo real, agrupadas por app, con sus iconos.
- **Apps ancladas** que se abren aunque estén cerradas.
- **Vista previa en vivo** de las ventanas al dejar el cursor sobre un icono (miniaturas DWM).
- **Accesos rápidos**: Descargas, Documentos y Papelera. El icono de la papelera cambia si tiene algo.
- **Win + 1…9** abre la app N del dock.
- **Un dock en cada monitor**, cada uno con las ventanas de su pantalla. Se recolocan solos al conectar o desconectar monitores.
- **Zona de estado** propia: Wi-Fi, volumen y batería abren la Configuración rápida de Windows; el reloj abre las notificaciones y el calendario.
- Dos modos: **fijo** (reserva su espacio, como la barra nativa) o **auto-ocultar** (aparece al llevar el cursor al borde inferior).
- Magnificación al pasar el cursor y un rebote al abrir una app.
- Clic: enfocar, restaurar o minimizar. Clic central: cerrar. Clic derecho: menú con ventanas, *Abrir otra*, *Anclar/Desanclar* y *Cerrar*.
- **Reemplaza la barra de tareas de Windows**, con su propio botón de Inicio.

### Ajustes
Se abren desde el engranaje del Island o desde el icono de la bandeja (*Ajustes…*):

- **General**: tema oscuro, claro o automático, color de acento, **estilo del Island** (Clásico, Vidrio, Neón, Aurora, Holo), **estilo del Dock** (Vidrio, Sólido, Minimal, Neón, Holo), animaciones completas o reducidas, y reloj de 24 h.
- **Island**: visualizador, brillo ambiental, indicadores de volumen y brillo, reemplazar el indicador de Windows, ciudad y unidad del clima, y recordar archivos.
- **Dock**: ocultar la barra de Windows, modo, atajos Win+número, varios monitores, vista previa, accesos rápidos y zona de estado.

Se guardan en `%APPDATA%\dynamic-island\settings.json` y se aplican al momento.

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
| `actions` | lista | Hasta 3 botones `{"id":"…","label":"…"}` |

### Botones de acción

```powershell
# 1. Publicar una actividad con botones
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:47800/activity -ContentType "application/json" `
  -Body '{"id":"deploy","title":"Build listo","actions":[{"id":"ok","label":"Desplegar"},{"id":"no","label":"Luego"}]}'

# 2. Preguntar qué botones se pulsaron (devuelve y vacía la lista)
Invoke-RestMethod http://127.0.0.1:47800/activity/deploy/actions
# → { "actions": ["ok"] }
```

Para ver una demo: `.\scripts\demo.ps1`.

## Estructura

```
src/island/        Island (React) y sus paneles
src/dock/          Dock (React)
src/preview/       Tarjetas de vista previa de ventanas
src/settings/      Ventana de ajustes
src/shared/        Tema, ajustes y utilidades compartidas
src-tauri/src/
  main.rs            arranque, bandeja, limpieza al salir, aplicar ajustes
  settings.rs        ajustes persistentes
  island.rs          posición y detección de hover (clics pasan a través)
  appbar.rs          dock fijo (AppBar) o auto-ocultar
  taskbar.rs         ocultar/restaurar la barra nativa (con marcador anti-crash)
  media.rs           música del sistema (SMTC) y sus controles
  visualizer.rs      captura de audio (WASAPI loopback) + FFT
  audio.rs           volumen, teclas de volumen y aviso de cambios
  brightness.rs      brillo (WMI + DDC/CI) y aviso de cambios
  system.rs          batería, CPU y RAM
  radios.rs          Wi-Fi y Bluetooth
  previews.rs        miniaturas en vivo (DWM)
  shelf.rs           lista de archivos del Island
  extras.rs          Descargas, Documentos y Papelera
  hotkeys.rs         Win + 1…9
  pins.rs            apps ancladas y lanzarlas
  win.rs             enumerar ventanas, iconos, activar/cerrar
  window_watcher.rs  hooks de Windows → evento `windows-changed`
  events_server.rs   API local en el puerto 47800
```

## Limitaciones conocidas

- **Iconos de bandeja de otras apps** (los que están junto al reloj): Windows no ofrece una forma pública de leerlos, así que la zona de estado del dock no los muestra.
- El **brillo de monitores externos** depende de que el monitor tenga DDC/CI activado (suele estar en su menú).
- Las **teclas de brillo (Fn)** las gestiona el propio portátil: el Island muestra el cambio, pero el indicador de brillo de Windows puede seguir apareciendo.
