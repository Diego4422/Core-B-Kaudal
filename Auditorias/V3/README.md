# Auditoría técnica · Kaudal Advanced V3

Orden 022 · Semanas 21–24. Base aprobada de V2 `6caa7551b0cc75667f78ab13001eec45cb73451a`. Las mediciones de laboratorio se realizaron sobre la compilación de producción en localhost, con la latencia del simulador desactivada. React Profiler se ejecutó en Vite dev para tener instrumentación de React.

| Verificación | Resultado y evidencia |
| --- | --- |
| Instalación | `npm ci` completado con el lockfile de V3. Node.js 26.13.1 y npm 12.2.3. |
| Comprobaciones estáticas | TypeScript estricto, ESLint y Prettier aprobados. [TypeScript](typecheck.txt) · [ESLint](eslint.txt) · [Prettier](prettier.txt) |
| Vitest y MSW | 103 pruebas en nueve archivos y 91,46 % de cobertura de líneas. Las solicitudes no previstas hacen fallar la suite. [Salida de Vitest](vitest.txt) · [Cobertura](cobertura.txt) · [Datos de cobertura](cobertura.json) |
| Reproducibilidad | Dos compilaciones consecutivas produjeron los mismos SHA-256 para todo `dist/`. [Primera](build-1.sha256) · [Segunda](build-2.sha256) |
| Chromium | 320, 375, 390, 430, 768, 1024, 1280 y 1440 px sin desbordamiento detectado. Texto al 150 % y 200 % en 320, 390 y 1440 px en ambas vistas. Teclado, foco y movimiento reducido verificados. [Evidencia funcional](funcional.json) |
| Accesibilidad | Axe con reglas WCAG A y AA en nueve estados y cero infracciones detectadas. Cálculo adicional para los casos de contraste que Axe dejó pendientes por gradientes, iconos o elementos SVG. [Axe](axe.json) · [Contraste](contraste.json) |
| React Profiler | Carga, navegación, formulario y alta confirmada. 11 commits de React, mediana de 13,3 ms y tiempo máximo de 22,7 ms de render. [Perfil](react-profiler.json) |

## Flujos verificados

- Chromium y MSW cubrieron espera inicial, error HTTP 500, fallo de red, reintento de consulta, cambios provisionales, rollback, borrador conservado, UUID definitivo y alta persistida tras recarga. Tres mensajes de consola correspondieron a fallos inyectados. Cero errores inesperados registrados.
- La prueba de transporte temporal bloqueó el worker para confirmar el aviso, el reemplazo solo en memoria y la preservación de los tres originales locales. También se probaron el Service Worker activo, almacenamiento protegido, cuota y confirmaciones de reemplazo desactualizadas.
- Las pruebas de concurrencia cubren alta seguida de borrado, envío doble, fallo seguido de éxito, GET anterior, restablecimiento durante una escritura y conflicto externo. Las pruebas verifican convergencia entre caché e historial, valores de KPIs y gráficos y protección del original.
- El inventario registra 16 archivos que V3 reutiliza byte por byte, el cambio de clave del gestor de almacenamiento, las etiquetas y los árboles de V1 y V2. Core A VÉRTICE, Sazón de Lima y DCR Web Studio coinciden con las huellas verificadas antes de construir V3. [Integridad](integridad-y-reutilizacion.json)

## Lighthouse

Lighthouse 13.6.0 · Rendimiento / Accesibilidad / Buenas prácticas / SEO.

| Perfil | Puntuaciones | LCP | CLS | Reporte |
| --- | --- | --- | --- | --- |
| Móvil, mediana de tres ejecuciones | 96 / 100 / 100 / 100 | 2,711 s | 0,000153 | [HTML](lighthouse-movil.report.html) · [JSON 1](lighthouse-movil.report.json) · [JSON 2](lighthouse-movil-2.json) · [JSON 3](lighthouse-movil-3.json) |
| Escritorio | 100 / 100 / 100 / 100 | 0,206 s | 0,000094 | [HTML](lighthouse-escritorio.report.html) · [JSON](lighthouse-escritorio.report.json) |

La puntuación móvil y el CLS cumplen los objetivos. El LCP móvil supera el objetivo de 2,5 s con la simulación de red y CPU predeterminada de Lighthouse. Las tres ejecuciones registraron 2,7103 s, 2,7106 s, 2,7114 s. La traza de Chromium sin esa ralentización registró 0,207 s en la primera ejecución.

## Capturas en Chromium

- Resumen con datos de ejemplo a [1440 px](kaudal-v3-1440.png), [1280 px](kaudal-v3-1280.png), [768 px](kaudal-v3-768.png) y [390 px](kaudal-v3-390.png).
- [Formulario móvil](kaudal-v3-registro.png) · [Panel de simulación](kaudal-v3-simulacion.png).
- [Carga inicial](kaudal-v3-carga.png) · [Error y reintento](kaudal-v3-error-consulta.png) · [Alta provisional](kaudal-v3-mutacion-pendiente.png) · [Rollback y borrador](kaudal-v3-rollback.png) · [Transporte temporal](kaudal-v3-transporte-temporal.png).

## Reproducción

Los comandos de instalación, análisis, pruebas y compilación están en el [README de V3](../../V3-SaaS-Pro/README.md). Con Python 3 y ChromeDriver compatibles, inicia ChromeDriver en el puerto 9522 y sirve `npm run preview -- --host 127.0.0.1 --port 8772`. Desde esta carpeta ejecuta las suites en orden. `--axe` acepta la ruta local de `axe.min.js`. El script escribe las evidencias en esta carpeta.

```bash
python3 verificar-kaudal-avanzado.py funcional
python3 verificar-kaudal-avanzado.py axe --axe /ruta/local/axe.min.js
```

Para el perfil, sirve `npm run dev -- --host 127.0.0.1 --port 8773` y ejecuta `python3 verificar-kaudal-avanzado.py funcional --url 'http://127.0.0.1:8773/?perfil=1'`. Las condiciones de Lighthouse constan en cada JSON original.

Kaudal es una demostración local. La protección entre pestañas se basa en detección optimista y no atómica. La revisión de accesibilidad combina comprobaciones automáticas y teclado en Chromium, con los estados y anchos registrados.
