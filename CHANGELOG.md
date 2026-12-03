# Cambios

Todos los cambios importantes de Mareola. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones, [SemVer](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-02

Primera versión pública.

### Island
- Píldora que cambia según lo que pasa: reposo (hora, batería y clima), música, actividades, volumen y brillo, cargador, avisos de dispositivos y batería baja. Si hay dos cosas a la vez, la segunda sale en una burbuja al lado.
- Al pasar el cursor se abre con cinco pestañas: **Hoy** (día, clima, semana, widgets y tareas con recordatorio), **Música**, **Agenda** (calendario y Pomodoro), **Archivos** y **Control** (volumen, brillo, Wi-Fi, Bluetooth, batería, CPU y RAM).
- Música de cualquier app (Spotify, navegador, reproductor de Windows…) con carátula, controles, barra de progreso en forma de onda y visualizador que reacciona al audio real.
- **Letra sincronizada** tipo karaoke: la línea que suena se llena de color, las largas se deslizan como un letrero, las pausas instrumentales se ven como puntos y al pulsar una línea la canción salta a ella. También puede verse la línea actual en la píldora.
- **Archivos**: suelta archivos sobre el Island para tenerlos a mano y arrástralos después a cualquier app.
- 10 estilos y 3 formas, fondos vivos según la pestaña y el clima, y brillo del color de la carátula.
- Se aparta en pantalla completa (juegos, vídeos, presentaciones).

### Dock
- Reemplaza la barra de tareas de Windows: ventanas abiertas agrupadas por app, apps ancladas, vista previa en vivo, zona de estado y accesos rápidos.
- Modos fijo, inteligente (se esconde cuando una ventana lo tapa) y auto-ocultar.
- Un dock por monitor, atajos **Win + 1…9**, 8 estilos y 3 formas.

### Sistema
- Bienvenida inicial: nada del sistema se toca antes de elegirlo.
- Abrir al iniciar Windows.
- La barra de Windows se restaura al salir, al apagar o cerrar sesión, si la app falla y al volver a abrirla tras un cierre inesperado.
- **Actualizaciones automáticas** desde GitHub Releases, firmadas: el Island avisa cuando hay una versión nueva.
- **API local** (`127.0.0.1:47800`) para que cualquier app o script muestre actividades con progreso y botones en el Island.
