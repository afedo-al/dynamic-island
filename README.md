# Mareola

Un **Island** en la parte superior de la pantalla que se adapta a lo que estás haciendo (música, descargas, temporizadores, avisos de cualquier app) y un **dock** que reemplaza la barra de tareas de Windows.

**Versión 1.0.1.** Solo para Windows. [Descargar](https://github.com/afedo-al/mareola/releases/latest) · [Cambios](CHANGELOG.md)

Hecho con **Tauri v2**: backend en Rust (APIs nativas de Windows) e interfaz en React + TypeScript, con animaciones de resorte de [`motion`](https://motion.dev).

> Proyecto independiente. No está afiliado a Apple, Microsoft, Spotify ni a ningún otro de los servicios o apps que se mencionan. Algunas funciones se inspiran en ideas de otros proyectos de escritorio (como Bloom), pero el código, los textos, los iconos y el diseño de este repositorio son propios.

<!-- Añadir aquí capturas o un GIF del Island y del dock antes de publicar. -->

---

## Índice

- [Características](#características)
- [Requisitos](#requisitos)
- [Instalación](#instalación)
- [Cómo se usa](#cómo-se-usa)
- [Personalización](#personalización)
- [API local: el Island para cualquier app](#api-local-el-island-para-cualquier-app)
- [Privacidad](#privacidad)
- [Si te quedas sin barra de tareas](#si-te-quedas-sin-barra-de-tareas)
- [Desarrollo](#desarrollo)
- [Limitaciones conocidas](#limitaciones-conocidas)

---

## Características

### Island

La píldora cambia de forma según lo más importante en cada momento:

| Estado | Qué muestra |
|---|---|
| **Reposo** | Hora (con dígitos que ruedan), batería y clima |
| **Música** | Carátula, título o **la línea de la letra que suena** (si no cabe, se desliza como un letrero), y un **visualizador que reacciona al audio real** |
| **Actividad** | Descargas, builds, Pomodoro… con su progreso y botones de acción |
| **Volumen / brillo** | Una barra con el nivel al cambiarlos (sustituye al indicador de Windows) |
| **Cargador** | Una batería que se llena al conectarlo |
| **Dispositivos** | Aviso al conectar o retirar un USB y al cambiar la salida de audio (auriculares, Bluetooth…) |
| **Batería baja** | Aviso al bajar del nivel elegido y cada 5 % menos |
| **Satélite** | Si hay dos cosas a la vez, la segunda sale en una burbuja al lado |

Al **pasar el cursor** se expande con cinco pestañas:

- **Hoy**: tu día de un vistazo, con fecha, ciudad, clima con máxima y mínima, la semana con hoy resaltado, tareas pendientes y la siguiente. Debajo, **dos widgets a elegir** (clima, reloj mundial, fase de la luna, batería, sistema, Pomodoro o siguiente tarea) y la **lista de tareas**, con hora opcional y **recordatorio**: a su hora, el Island la muestra con los botones *Hecho* y *+10 min*.
- **Música**: reproductor (anterior, play/pausa, siguiente), barra de progreso en forma de onda, **letra sincronizada tipo karaoke** (la línea que suena se llena de color, las largas se deslizan, las pausas instrumentales se ven como puntos y **al pulsar una línea la canción salta a ella**) y actividades.
- **Agenda**: calendario del mes y temporizador **Pomodoro** (25/5 min) con confeti al terminar.
- **Archivos**: **arrastra archivos al Island** para tenerlos a mano y **arrástralos después a cualquier app**.
- **Control**: volumen, brillo, Wi-Fi, Bluetooth, batería, CPU y RAM.

Fuera de la píldora, los clics pasan a la ventana de abajo: el Island no estorba. En **pantalla completa** (juegos, vídeos, presentaciones: ventanas sin barra de título que cubren todo el monitor) se aparta hacia arriba; al llevar el cursor al borde superior vuelve a aparecer. Una ventana maximizada normal no cuenta como pantalla completa.

### Dock

- Ventanas abiertas en tiempo real, agrupadas por app, con sus iconos (también los de apps de la Microsoft Store).
- **Apps ancladas**, que se abren aunque estén cerradas.
- **Vista previa en vivo** de las ventanas al dejar el cursor sobre un icono.
- **Un dock en cada monitor**, con las ventanas de esa pantalla.
- **Zona de estado**: Wi-Fi, volumen, batería y reloj (abren los paneles de Windows).
- **Accesos rápidos**: Descargas, Documentos y Papelera.
- **Win + 1…9** abre la app N del dock.
- Modos: **fijo** (reserva su espacio, como la barra de Windows), **inteligente** (se esconde solo cuando una ventana lo tapa) o **auto-ocultar**. En pantalla completa se aparta.
- Magnificación al pasar el cursor, brillo que se desliza bajo la app activa y entrada en cascada.
- Clic: enfocar, restaurar o minimizar. Clic central: cerrar. Clic derecho: menú con ventanas, *Abrir otra*, *Anclar/Desanclar* y *Cerrar*.

### Primera vez

Al abrirla por primera vez aparece una **bienvenida** que pregunta si el dock debe reemplazar a la barra de Windows, cómo se comporta, si la app se encarga de las teclas de volumen y si debe abrirse al iniciar Windows. **Nada del sistema se toca antes de elegirlo.** Se puede volver a ver desde Ajustes → General.

### Personalización

- **Tema**: oscuro, claro o automático (sigue a Windows), y color de acento.
- **10 estilos de Island**: Clásico, Vidrio, Neón, Aurora, Holo, Contorno, Degradado, Atardecer, Perla y Terminal.
- **3 formas de Island**: Píldora flotante, Muesca (pegada arriba, como en un portátil) y Suave.
- **8 estilos de dock**: Vidrio, Sólido, Minimal, Neón, Holo, Aurora, Ambiente (del color de la carátula) y Escarcha.
- **3 formas de dock**: Flotante, Barra completa (de lado a lado) y Cápsulas (burbujas separadas).
- **Animaciones** completas o reducidas.
- Cada módulo se puede activar o desactivar por separado.

---

## Requisitos

- **Windows 11** (probado). Windows 10 debería funcionar, pero no se ha probado.
- WebView2: ya viene con Windows 11.

---

## Instalación

1. Descarga `Mareola_x.y.z_x64-setup.exe` de la [última versión](https://github.com/afedo-al/mareola/releases/latest).
2. Ábrelo. Como el instalador aún no tiene firma de código, Windows puede mostrar **«Windows protegió tu PC»**: pulsa *Más información → Ejecutar de todos modos*.
3. Al abrir Mareola por primera vez, la bienvenida te pregunta qué quieres que haga.

### Actualizaciones

Mareola busca versiones nuevas al arrancar y cada 6 horas. Cuando hay una, el Island lo avisa con el botón **Actualizar**; también puedes buscarlas en Ajustes → General → *Actualizaciones*. Las actualizaciones van firmadas: la app solo instala las publicadas por este repositorio.

### Desinstalar

Desde *Configuración de Windows → Aplicaciones → Aplicaciones instaladas → Mareola*. La barra de Windows vuelve a la normalidad al cerrar la app.

---

## Cómo se usa

| Acción | Cómo |
|---|---|
| Abrir el Island | Pasar el cursor por encima |
| Abrir Ajustes | Engranaje del Island, icono de la bandeja → *Ajustes…*, o volver a abrir Mareola desde el menú Inicio (si ya está abierta, abre sus Ajustes en vez de otra copia) |
| Abrir con Windows | Ajustes → General → *Abrir al iniciar Windows* (solo en la versión instalada) |
| Ver la letra | Island abierto → botón de letra junto a la canción (se recuerda abierta) |
| Saltar a una parte de la canción | Pulsar esa línea de la letra |
| Guardar archivos en el Island | Arrastrarlos sobre la píldora (uno o varios) |
| Sacar un archivo del Island | Arrastrarlo desde la pestaña Archivos a cualquier app |
| Abrir la app N del dock | `Win` + `1`…`9` |
| Cerrar una ventana desde el dock | Clic central sobre su icono |
| Salir | Icono de la bandeja → *Salir* (restaura la barra de Windows) |

---

## Personalización

Todos los ajustes están en **Ajustes** y se aplican al momento. Se guardan en `%APPDATA%\Mareola\settings.json`.

| Sección | Opciones |
|---|---|
| **General** | Tema, color de acento, estilo y forma del Island, estilo y forma del dock, animaciones, abrir al iniciar Windows, volver a ver la bienvenida, reloj de 24 h |
| **Island** | Visualizador y brillo ambiental, widgets de «Hoy» y ciudad del reloj mundial, letra (y letra en la píldora), indicadores de volumen y brillo, reemplazar el indicador de Windows, avisos de dispositivos, nivel de batería baja, apartarse en pantalla completa, ciudad y unidad del clima, recordar archivos |
| **Dock** | Ocultar la barra de Windows, modo (fijo, inteligente o auto-ocultar), atajos Win+número, dock en todos los monitores, solo las ventanas de cada monitor, vista previa, accesos rápidos, zona de estado |

---

## API local: el Island para cualquier app

Cualquier programa o script puede mostrar cosas en el Island con una petición HTTP a `127.0.0.1:47800`. Solo escucha en tu equipo y rechaza peticiones hechas desde páginas web.

```powershell
# Mostrar o actualizar una actividad
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:47800/activity -ContentType "application/json" `
  -Body '{"id":"build","title":"Compilando proyecto","progress":0.4,"icon":"⚙","priority":5,"ttl":60}'

# Quitarla
Invoke-RestMethod -Method Delete -Uri http://127.0.0.1:47800/activity/build
```

```bash
curl -X POST http://127.0.0.1:47800/activity -H "Content-Type: application/json" \
  -d '{"id":"tests","title":"Tests en curso","progress":0.7,"accent":"#22c55e"}'
```

| Campo | Tipo | Notas |
|---|---|---|
| `id` | texto | **Obligatorio.** Si se repite, actualiza la actividad. Letras, números, `-` `_` `.` `:` |
| `title` | texto | **Obligatorio.** Máx. 80 caracteres |
| `subtitle` | texto | Opcional |
| `source` | texto | Nombre de la app que la envía |
| `icon` | texto | Emoji o 1–4 caracteres |
| `progress` | 0–1 | Anillo o barra de progreso |
| `priority` | -100–100 | La más alta ocupa la píldora; > 0 se impone a la música |
| `ttl` | segundos | Se borra sola pasado ese tiempo |
| `accent` | `#RRGGBB` | Color |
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

| Ruta | Qué hace |
|---|---|
| `POST /activity` | Crea o actualiza una actividad |
| `DELETE /activity/<id>` | La quita |
| `GET /activity/<id>/actions` | Botones pulsados desde la última consulta |
| `GET /health` | Comprobar que la app está en marcha |

Para ver una demo: `.\scripts\demo.ps1`.

---

## Privacidad

Todo funciona en tu equipo. Solo tres cosas se conectan a internet (el clima y la letra se pueden desactivar):

| Función | Servicio | Qué se envía |
|---|---|---|
| Clima | [Open-Meteo](https://open-meteo.com) | El nombre de la ciudad al buscarla y sus coordenadas |
| Letra | [LRCLIB](https://lrclib.net) | Título, artista, álbum y duración de la canción |
| Actualizaciones | GitHub | Nada: solo se descarga el aviso de la última versión |

No hay cuentas, analíticas ni telemetría. Los datos locales (ajustes, apps ancladas, archivos guardados) están en `%APPDATA%\Mareola\`.

---

## Si te quedas sin barra de tareas

La app oculta la barra de Windows mientras funciona y la restaura:

- al salir desde el icono de la bandeja;
- al apagar, reiniciar o cerrar sesión (y si el apagado se cancela, todo vuelve a como estaba);
- al actualizar o desinstalar: el instalador le pide que se cierre ordenadamente;
- si la app falla (*panic*);
- al volver a abrirla, si la vez anterior se cerró de golpe.

Si aun así te quedas sin barra, abre Mareola y ciérrala desde la bandeja, o ejecuta su modo de rescate (no abre nada, solo devuelve la barra):

```powershell
& "$env:LOCALAPPDATA\Mareola\mareola.exe" --restaurar-barra
```

Desde el código fuente también sirve `.\scripts\restaurar-barra.ps1`.

---

## Desarrollo

### Requisitos

- Node.js
- [Rust](https://rustup.rs)
- Visual Studio Build Tools con "Desarrollo para el escritorio con C++"

### Comandos

```powershell
npm install              # dependencias
npm run tauri dev        # modo desarrollo
npm run tauri build      # instalador en src-tauri\target\release\bundle\nsis
```

> Detener `tauri dev` cierra la app de golpe: si la barra de Windows queda oculta, usa `.\scripts\restaurar-barra.ps1`.

### Estructura

```
src/
  island/            Island: estados, paneles, música, letra, efectos
  dock/              Dock
  preview/           Tarjetas de vista previa de ventanas
  settings/          Ventana de ajustes
  welcome/           Bienvenida de la primera vez
  shared/            Tema, ajustes y utilidades compartidas
src-tauri/src/
  main.rs            Arranque, bandeja, docks por monitor, limpieza al salir
  settings.rs        Ajustes persistentes
  paths.rs           Carpeta de datos (%APPDATA%\Mareola)
  startup.rs         Abrir al iniciar Windows
  updater.rs         Actualizaciones automáticas (GitHub Releases)
  session.rs         Restaurar la barra al apagar o cerrar sesión
  foreground.rs      Ventana activa: pantalla completa y dock inteligente
  island.rs          Posición del Island y detección del cursor
  appbar.rs          Dock fijo (AppBar) o auto-ocultar, y vigilante de posición
  taskbar.rs         Ocultar/restaurar la barra de Windows (con recuperación tras un crash)
  media.rs           Música del sistema (SMTC) y controles
  visualizer.rs      Captura de audio (WASAPI loopback) + FFT
  audio.rs           Volumen y teclas de volumen
  brightness.rs      Brillo (WMI y DDC/CI)
  system.rs          Batería, CPU y RAM
  radios.rs          Wi-Fi y Bluetooth
  previews.rs        Miniaturas de ventanas (DWM)
  shelf.rs           Archivos del Island (lista, abrir, arrastrar a otras apps)
  shelf_drop.rs      Receptor propio de archivos soltados sobre el Island
  devices.rs         Avisos de USB y de cambio de salida de audio
  extras.rs          Descargas, Documentos y Papelera
  hotkeys.rs         Win + 1…9 y teclas de volumen
  pins.rs            Apps ancladas
  win.rs             Ventanas abiertas, iconos, activar/cerrar
  window_watcher.rs  Cambios de ventanas (hooks de Windows)
  events_server.rs   API local en el puerto 47800
```

### Publicar una versión

1. Sube la versión en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`, y añade sus cambios a `CHANGELOG.md`.
2. Crea y sube la etiqueta: `git tag v1.2.3` y `git push origin v1.2.3`.
3. GitHub Actions ([release.yml](.github/workflows/release.yml)) compila el instalador, lo firma para el actualizador y publica la Release con `latest.json`.

Necesita dos secretos en el repositorio: `TAURI_SIGNING_PRIVATE_KEY` (la clave privada) y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Si se pierde la clave privada, las versiones ya instaladas no podrán actualizarse solas.

### Cómo encaja todo

- El **backend** (Rust) habla con Windows y emite eventos (`media-update`, `windows-changed`, `system-stats`, `audio-levels`…).
- Cada ventana (Island, docks, previews, ajustes) es una página React que escucha esos eventos y llama a comandos del backend.
- Los **ajustes** viven en el backend; al cambiar, se avisa a todas las ventanas con `settings-changed`.

---

## Limitaciones conocidas

- **Iconos de la bandeja de otras apps** (junto al reloj): Windows no ofrece una forma pública de leerlos.
- **Brillo de monitores externos**: necesita que el monitor tenga DDC/CI activado.
- **Teclas de brillo (Fn)**: las gestiona el propio portátil; el aviso de brillo de Windows puede seguir apareciendo.
- **Archivos**: se pueden soltar varios a la vez (máximo 12 en la lista), pero **arrastrar desde el Island** a otra app funciona de uno en uno.
- Probado sobre todo en **una pantalla a 1920×1080 y 125 %** de escala; varios monitores y otras escalas, menos.

---

## Licencia

[MIT](LICENSE): puedes usar, copiar, modificar y distribuir el código libremente, también en proyectos comerciales, siempre que conserves el aviso de copyright y la licencia.
