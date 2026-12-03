# Cómo contribuir

Gracias por querer mejorar Mareola. Esta guía explica cómo preparar el entorno, qué se comprueba en cada cambio y cómo proponerlo.

## Antes de empezar

- **Fallos:** abre un [informe de fallo](https://github.com/afedo-al/mareola/issues/new?template=bug_report.yml) con los pasos para reproducirlo.
- **Ideas:** abre una [propuesta](https://github.com/afedo-al/mareola/issues/new?template=feature_request.yml) antes de un PR grande, para acordar el enfoque.
- **Seguridad:** no la publiques en un issue; sigue [SECURITY.md](SECURITY.md).

## Entorno

| Herramienta | Versión |
|---|---|
| Windows | 10 u 11 |
| Node.js | 22 o superior |
| Rust | estable, 1.88 o superior (`rustup component add rustfmt clippy`) |
| Visual Studio Build Tools | carga *Desarrollo para el escritorio con C++* |

```powershell
npm install
npm run tauri dev
```

> Detener `tauri dev` cierra la app de golpe. Si la barra de Windows queda oculta, ejecuta `.\scripts\restaurar-barra.ps1`.

Para trabajar en la interfaz sin tocar el sistema, usa el escaparate: con `npm run dev` en marcha, abre `http://localhost:1420/showcase.html?view=island&open=now`. Simula el backend con datos de ejemplo (ver [src/showcase/main.ts](src/showcase/main.ts)).

Si usas VS Code, el repositorio recomienda las extensiones de Biome, rust-analyzer, Tauri y EditorConfig.

## Comprobaciones

La CI ejecuta lo mismo que estos comandos; un PR tiene que pasarlos:

```powershell
npm run check        # Biome (formato + lint) y TypeScript
npm run check:rust   # rustfmt y Clippy sin avisos
npm run build        # build de la interfaz
```

Para arreglar el formato automáticamente: `npm run format` y `cargo fmt --manifest-path src-tauri/Cargo.toml`.

## Estilo

- **Idioma:** la interfaz, los comentarios, los commits y la documentación van en español.
- **TypeScript:** lo formatea [Biome](https://biomejs.dev) (líneas de 120, comillas dobles). Si una regla no aplica en un caso concreto, usa `// biome-ignore <regla>: <motivo>` explicando por qué.
- **Rust:** `rustfmt` con la configuración de [src-tauri/rustfmt.toml](src-tauri/rustfmt.toml) y Clippy sin avisos. Todo `unsafe` lleva un comentario que diga por qué es correcto.
- **Rendimiento:** lo que cambia muchas veces por segundo (niveles de audio, avance de la letra) no pasa por el estado de React; se escribe en el DOM desde una suscripción. No uses `filter: blur` animado.
- **Accesibilidad:** botones con `type` y nombre accesible, iconos decorativos con `aria-hidden`, controles personalizados con su `role` y manejo de teclado.
- **Sistema:** cualquier cambio que toque la barra de tareas, el AppBar o el cierre debe dejar Windows como estaba al salir, al apagar y si la app falla.

## Commits y PRs

- Mensajes con [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/): `feat:`, `fix:`, `perf:`, `docs:`, `refactor:`, `style:`, `ci:`, `chore:`.
- Un PR por cambio, con una descripción de qué cambia y cómo se ha probado (la plantilla lo pide).
- Si el cambio lo nota el usuario, añade una línea en la sección «Sin publicar» de [CHANGELOG.md](CHANGELOG.md).

## Publicar

Lo hace quien mantiene el proyecto; los pasos están en [docs/RELEASING.md](docs/RELEASING.md).

## Licencia

Al contribuir aceptas que tu aportación se publique bajo la [licencia MIT](LICENSE) del proyecto.
