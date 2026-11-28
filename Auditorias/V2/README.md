# Auditoría · Kaudal Dashboard V2 · Orden 021

Esta auditoría registra la entrega inicial. Consulta el [cierre 021-C](Cierre-021-C/README.md) para los resultados y gráficos corregidos.

Compilación local servida por Vite en 127.0.0.1:8771. Chromium 157.0.8103.78.

| Validación | Resultado |
| --- | --- |
| [TypeScript](typecheck.txt) · [ESLint](eslint.txt) · [Prettier](prettier.txt) | Aprobados sin errores |
| [Vitest y React Testing Library](vitest.txt) | 77 de 77 pruebas. Se trasladaron las 64 regresiones de V1 y se añadieron 13 pruebas de datos, componentes y hooks. |
| [Cobertura V8](cobertura.json) | 97,59 % líneas · 94,92 % funciones · 91,22 % ramas · 95,39 % sentencias |
| [Compilación 1](build-1.sha256) · [Compilación 2](build-2.sha256) | SHA-256 idéntico por archivo |
| [Chromium](funcional.json) | Ocho anchos, doce ampliaciones en ambas vistas, foco, Escape, movimiento reducido, gráficos actualizados, persistencia, conflicto entre pestañas y R-01. Cero errores de consola. |
| [Axe](axe.json) · [Contraste manual](contraste-manual.json) | Cero infracciones en ocho estados. Se calcularon los contrastes que Axe dejó para revisión manual. |
| [Validación HTML](validacion-html.json) | Cero errores. Cinco mensajes informativos sobre el cierre de etiquetas vacías formateadas por Prettier. |
| [Reutilización e integridad](integridad-y-reutilizacion.json) | Núcleo de dominio, esquemas, fuente e isotipo verificados por hash. El árbol aprobado de V1 y los otros proyectos se conservaron. |

| Lighthouse 13.6.0 | Rendimiento | Accesibilidad | Buenas prácticas | SEO | LCP | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Móvil](lighthouse-movil.report.html) | 100 | 100 | 100 | 100 | 0,752 s | 0,04998 |
| [Escritorio](lighthouse-escritorio.report.html) | 100 | 100 | 100 | 100 | 0,202 s | 0,00008 |

Las métricas son mediciones de laboratorio local.

## Capturas reales

- [1440 px](kaudal-v2-1440.png) · [1280 px](kaudal-v2-1280.png) · [768 px](kaudal-v2-768.png) · [390 px](kaudal-v2-390.png)
- [Gráficos](kaudal-v2-graficos.png) · [Historial de escritorio](kaudal-v2-historial-1440.png) · [Historial móvil](kaudal-v2-historial-390.png)
- [Modal de registro](kaudal-v2-registro.png) · [Validación por campo](kaudal-v2-error.png) · [Historial protegido](kaudal-v2-historial-protegido.png) · [Conflicto](kaudal-v2-conflicto.png)

Para repetir Chromium, sirve el build de V2 con `npm run preview -- --host 127.0.0.1 --port 8771` y arranca ChromeDriver local en el puerto 9521. Ejecuta `python3 verificar-navegador.py funcional` y después `python3 verificar-navegador.py axe --axe /ruta/a/axe.min.js` desde esta carpeta.
