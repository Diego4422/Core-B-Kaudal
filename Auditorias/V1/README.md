# Evidencias · Kaudal Control V1

Evidencias de la construcción inicial. Consulta el [cierre técnico 020-C](Cierre-020-C/README.md) para la validación de las correcciones de persistencia.

Compilación de producción servida en `http://127.0.0.1:8770/`, verificada con Node 26.13.1, npm 12.2.3 y Chromium 157.0.8103.78.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Instalación y TypeScript estricto | `npm ci` completado y 0 errores de tipos | [Instalación](npm-ci.txt) · [Typecheck](typecheck.txt) |
| Reproducibilidad | Dos builds con SHA-256 idénticos por archivo | [Build 1](build-1.sha256) · [Build 2](build-2.sha256) |
| Vitest | 46 de 46 pruebas aprobadas | [Resultados](vitest.txt) |
| HTML | 0 errores y 0 avisos con Nu Html Checker | [Informe](validacion-html.json) |
| Chromium | 8 anchos, 6 ampliaciones al 150 % y 200 %, registro, filtros, persistencia, recuperación, teclado y 0 errores de consola | [Resultado funcional](funcional.json) |
| Axe y contraste | 0 infracciones en 8 estados. Las comprobaciones de contraste que Axe delegó se calcularon con los tokens CSS | [Axe](axe.json) · [Contraste](contraste-manual.json) |
| Integridad de proyectos previos | HEAD, referencias, estado y SHA-256 iguales antes y después | [Antes](integridad-antes.json) · [Después](integridad-despues.json) |

## Cobertura V8

| Alcance | Líneas | Funciones | Ramas | Sentencias |
| --- | ---: | ---: | ---: | ---: |
| Todo `src/` | 40,90 % | 52,00 % | 48,96 % | 40,50 % |
| Dominio, esquemas, estado y almacenamiento | 97,96 % | 92,86 % | 94,06 % | 96,39 % |

La cobertura de Vitest incluye los archivos de interfaz en su denominador. Las pruebas de la interfaz se ejecutaron en Chromium y se documentan por separado. [Salida V8](cobertura.txt) · [Datos por archivo](cobertura.json)

## Lighthouse 13.6.0

| Perfil | Rendimiento | Accesibilidad | Buenas prácticas | SEO | LCP | CLS | Informe |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Móvil | 100 | 100 | 100 | 100 | 0,753 s | 0 | [HTML](lighthouse-movil.report.html) · [JSON](lighthouse-movil.report.json) |
| Escritorio | 100 | 100 | 100 | 100 | 0,203 s | 0,000048 | [HTML](lighthouse-escritorio.report.html) · [JSON](lighthouse-escritorio.report.json) |

Son mediciones de laboratorio por HTTP local. La primera auditoría de Lighthouse detectó que Vite respondía con HTML en `/robots.txt`. La compilación final incluye un archivo de texto válido y se midió de nuevo.

## Capturas de Chromium

- [1440 px](kaudal-1440.png) · [1280 px](kaudal-1280.png) · [768 px](kaudal-768.png) · [390 px](kaudal-390.png)
- [Formulario](kaudal-formulario.png) · [Errores](kaudal-error.png) · [Datos dañados](kaudal-almacenamiento-danado.png) · [Confirmación](kaudal-confirmacion.png)

Para repetir la comprobación, sirve `dist/` con `npm run preview -- --host 127.0.0.1 --port 8770` en la carpeta V1 y ejecuta ChromeDriver local en el puerto 9520. Desde esta carpeta, ejecuta `python3 verificar-navegador.py funcional` y después `python3 verificar-navegador.py axe --axe /ruta/a/axe.min.js`. El script acepta `--url`, `--driver`, `--chromium` y `--out`.
