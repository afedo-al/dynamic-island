# Publicar una versión

Las versiones siguen [SemVer](https://semver.org/lang/es/) y se publican desde GitHub Actions al subir una etiqueta `v*`.

## Pasos

1. **Versión.** Súbela en los tres sitios (deben coincidir; la publicación lo comprueba):
   - `package.json` → `npm version 1.2.3 --no-git-tag-version`
   - `src-tauri/Cargo.toml` → `version = "1.2.3"` (y `cargo update -p mareola` para el `Cargo.lock`)
   - `src-tauri/tauri.conf.json` → `"version": "1.2.3"`
2. **Cambios.** En [CHANGELOG.md](../CHANGELOG.md), renombra «Sin publicar» a `## [1.2.3] - AAAA-MM-DD`. Esa sección se usa como notas de la Release.
3. **Licencias.** Si cambiaron las dependencias, ejecuta `npm run licenses` y guarda `THIRD-PARTY-LICENSES.txt`.
4. **Comprobar.** `npm run check`, `npm run check:rust` y una prueba con `npm run tauri build`.
5. **Commit y etiqueta.**
   ```powershell
   git commit -am "chore: versión 1.2.3"
   git tag -a v1.2.3 -m "Mareola 1.2.3"
   git push origin master v1.2.3
   ```
6. **Revisar.** El workflow [Release](../.github/workflows/release.yml) tarda unos 15 minutos. Comprueba que la Release tiene `Mareola_1.2.3_x64-setup.exe`, su `.sig` y `latest.json`, y que este último indica la versión nueva:
   ```powershell
   (Invoke-RestMethod https://github.com/afedo-al/mareola/releases/latest/download/latest.json).version
   ```

## Firma de las actualizaciones

El actualizador solo acepta paquetes firmados con la clave de este proyecto. La Release necesita dos secretos del repositorio (*Settings → Secrets and variables → Actions*):

| Secreto | Contenido |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | La clave privada de minisign |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Su contraseña |

La clave privada vive fuera del repositorio y **nunca** se sube. Guarda una copia de seguridad: si se pierde, las copias instaladas no podrán actualizarse solas y habrá que publicar una versión con una clave nueva que la gente instale a mano.

## Si algo sale mal

- **La etiqueta no coincide con la versión:** el workflow se detiene antes de compilar. Corrige la versión, borra la etiqueta (`git push --delete origin v1.2.3` y `git tag -d v1.2.3`) y vuelve a crearla.
- **Release publicada con un fallo:** publica una versión de parche nueva. No reutilices un número de versión: las apps instaladas comparan versiones y no verían el cambio.
