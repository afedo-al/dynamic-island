# Seguridad

## Versiones con soporte

Solo la última versión publicada recibe arreglos de seguridad. Mareola se actualiza sola, así que basta con tenerla al día.

| Versión | Soporte |
|---|---|
| 1.0.x (la última) | ✅ |
| Anteriores | ❌ |

## Cómo informar de una vulnerabilidad

**No abras un issue público.** Usa el [aviso privado de GitHub](https://github.com/afedo-al/mareola/security/advisories/new) (pestaña *Security → Report a vulnerability*).

Incluye, si puedes:

- qué componente está afectado (API local, actualizador, instalador, interfaz…);
- los pasos para reproducirlo y su impacto;
- la versión de Mareola y de Windows.

Recibirás una primera respuesta en un plazo de 7 días. Cuando haya un arreglo publicado, el aviso se hará público con el crédito correspondiente, si lo quieres.

## Superficie de ataque

Para orientar la revisión, estas son las partes sensibles y cómo están protegidas:

| Componente | Protección |
|---|---|
| **API local** (`127.0.0.1:47800`) | Solo escucha en el propio equipo. Rechaza cualquier petición con cabecera `Origin`, así que una página web no puede usarla. Valida identificadores, longitudes y número de botones. |
| **Actualizaciones** | Los paquetes se verifican con una firma minisign antes de instalarse; la clave pública va dentro de la app y la privada nunca está en el repositorio. |
| **Interfaz** | Política de seguridad de contenido (CSP) que solo permite conectarse a Open-Meteo y LRCLIB. Las ventanas solo tienen los permisos básicos de Tauri (`core:default`). |
| **Instalador** | Cierra la app de forma ordenada antes de actualizar o desinstalar y restaura la barra de Windows si no responde. |

El instalador todavía no tiene firma de código (Authenticode); descárgalo solo desde las [Releases oficiales](https://github.com/afedo-al/mareola/releases).
