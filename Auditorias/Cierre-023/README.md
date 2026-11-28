# Preparación de publicación · Orden 023

Base técnica aprobada `1011477` · Core B de DCR Web Studio · Semanas 13–24.

## Regresión N-01

La prueba reprodujo el defecto con el filtro de gastos, una categoría, una búsqueda y el periodo de siete días activos. El repositorio guardó un ingreso, la respuesta se perdió y la reconciliación falló. Antes de la corrección, la búsqueda seguía mostrando «Gasto» al abrir la revisión.

La revisión abre todo el historial y bloquea los filtros hasta confirmar que se ha revisado. El test comprueba que se ven un ingreso anterior al periodo y el ingreso recuperado, que la caché coincide con el repositorio y que el formulario conserva el borrador. La escritura se ejecuta una sola vez. [Prueba N-01](n01-vitest.txt)

| Verificación de V3 | Resultado |
| --- | --- |
| TypeScript, ESLint y Prettier | Aprobados. [TypeScript](v3-typecheck.txt) · [ESLint](v3-lint.txt) · [Prettier](v3-format-check.txt) |
| N-01 | 1/1. [Salida de Vitest](n01-vitest.txt) |
| Suite completa | 122/122 en UTC. [Salida de Vitest](v3-vitest.txt) |

## Compilaciones independientes

Se compilaron con Node.js 26.13.1 y npm 12.2.3, con las dependencias instaladas de cada versión y sus lockfiles intactos. Los archivos de V1 y V2 coinciden con los SHA-256 de sus cierres aprobados.

| Compilación | Evidencia |
| --- | --- |
| Kaudal-Control-V1 | [Compilación](build-Kaudal-Control-V1.txt) · [SHA-256](Kaudal-Control-V1.sha256) |
| Kaudal-Dashboard-V2 | [Compilación](build-Kaudal-Dashboard-V2.txt) · [SHA-256](Kaudal-Dashboard-V2.sha256) |
| Kaudal-Advanced-V3 | [Compilación](build-Kaudal-Advanced-V3.txt) · [SHA-256](Kaudal-Advanced-V3.sha256) |

Las tres carpetas se sirvieron en orígenes HTTPS locales independientes con certificado efímero. Se comprobó cada archivo, los metadatos, favicon, robots, Inter, las claves de almacenamiento y la consola de Chromium. V3 cargó `/mockServiceWorker.js` como controlador activo y completó GET 200, POST 201 y DELETE 200. La ruta de la API devolvió 404 al consultarla fuera de Chromium directamente al servidor estático. [Resultados](estaticos.json) · [Guion de prueba](verificar-estaticos.py) · [Configuración para Pages](../../Documentacion/publicacion-pages.md)

## Etiquetas e integridad

- `v1.0-kaudal` apunta a `9d1aebe69b949fb698e847140472139170179ea2`.
- `v2.0-kaudal` apunta a `6caa7551b0cc75667f78ab13001eec45cb73451a`.
- La referencia aprobada de V3 es `1011477`. La comprobación local encontró las dos etiquetas anteriores.
- Los archivos de aplicación de V1 y V2 coinciden con sus etiquetas. Las verificaciones de integridad de Core A VÉRTICE, Sazón de Lima y DCR Web Studio coinciden con las referencias anteriores.

## Privacidad y publicación

La revisión de archivos y del historial buscó formatos reconocibles de credenciales, nombres de archivos privados y rutas locales. Las evidencias que incluían rutas de la máquina se guardaron en un ZIP privado fuera del repositorio. En el árbol actual las rutas pasaron a ser relativas al repositorio. El respaldo de código fuente se genera a partir de ese árbol, sin metadatos Git, dependencias instaladas ni cachés.

**El historial local conserva rutas privadas en commits anteriores.** Publicar todo ese historial expondría las rutas aunque el último árbol esté saneado. Las tres compilaciones y el ZIP del árbol actual quedan disponibles para revisión y autorización. [Inventario de seguridad](seguridad.json)
