# Cierre técnico 022-C · Kaudal Advanced V3

Base auditada `d92b51fa8550eb9cfc231c735b8e143b03ea5a47` · Semanas 21–24. [Informe y evidencias de la versión base](../README.md)

| Hallazgo | Resolución |
| --- | --- |
| H-01 · Reconciliación | Los rechazos garantizados revierten la vista provisional. Una respuesta incierta activa un GET validado en el mismo turno FIFO. Si la verificación falla, la última vista conocida queda marcada y se bloquean las escrituras. El formulario conserva el borrador y el usuario revisa Movimientos antes de intentar otra operación. |
| H-02 · Consulta manual | **Consultar historial** incluye su alcance. Lee la API de la sesión. Los cambios de otras pestañas se ven al recargar y se detectan como conflicto al escribir. |
| H-03 · Zonas horarias | La fixture deriva `createdAt` del reloj de referencia con un desplazamiento de un minuto. El orden financiero conserva su implementación original. |
| H-04 · Transporte | El inicio exige un controlador activo que pertenezca al registro y al script esperado, con espera acotada. Un fallo inicial usa el repositorio temporal. Durante la sesión se bloquean los envíos al perder el control. Las respuestas HTML inesperadas ofrecen reconsulta cuando el transporte está disponible. |
| H-05 · Rendimiento | Se ensayó el montaje temprano de una vista de carga. Las dos mediciones iniciales empeoraron el LCP móvil. La compilación final mantiene el montaje tras la verificación del transporte. |
| H-06 · Arquitectura | Se documenta la diferencia entre el estado temporal de Zustand y las preferencias que sí persiste, además de la reconciliación, el bloqueo y la concurrencia entre pestañas. |
| H-07 · UUID | Las altas requieren `crypto.randomUUID()` en un contexto seguro. La cobertura del simulador se limita a los casos relacionados con este cierre. |

## Validación

TypeScript, ESLint y Prettier aprobados. [TypeScript](typescript.txt) · [ESLint](eslint.txt) · [Prettier](prettier.txt)

| Ejecución | Pruebas aprobadas |
| --- | ---: |
| UTC, suite completa | [121/121](vitest-utc.txt) |
| America/Lima, suite completa | [121/121](vitest-lima.txt) |
| Asia/Tokyo, concurrencia | [11/11](vitest-tokyo.txt) |
| Europe/Madrid, concurrencia | [11/11](vitest-madrid.txt) |
| UTC, regresiones dirigidas | [36/36](vitest-regresiones.txt) |

- Cobertura de líneas de **93,66 %** y dos compilaciones con todos los SHA-256 idénticos. [Cobertura](cobertura.txt) · [Primera compilación](build-1.sha256) · [Segunda compilación](build-2.sha256)
- Chromium 157.0.8103.78 pasó en 320, 375, 390, 430, 768, 1024, 1280 y 1440 px, y con texto al 200 % en 320 px. Se verificaron teclado, foco, movimiento reducido y errores deliberados sin errores inesperados. [Resultados funcionales](chromium.json)
- Axe registró cero infracciones en 5 estados. El informe conserva los elementos que requieren verificación manual. [Resultados Axe](axe.json)
- Se verificaron las huellas de V1 y V2, Core A VÉRTICE, Sazón de Lima, DCR Web Studio, el núcleo financiero y el lockfile de V3. [Integridad](integridad.json)

## Lighthouse antes y después

Lighthouse 13.6.0 · Rendimiento / Accesibilidad / Buenas prácticas / SEO.

| Compilación y perfil | Puntuaciones | LCP | CLS | Evidencia |
| --- | --- | ---: | ---: | --- |
| Base, móvil · mediana de 3 | 96 / 100 / 100 / 100 | 2,711 s | 0,000153 | [Base](../README.md#lighthouse) |
| Cierre, móvil · mediana de 3 | 96 / 100 / 100 / 100 | 2,724 s | 0,000153 | [1](lighthouse-movil-1.report.html) · [2](lighthouse-movil-2.report.html) · [3](lighthouse-movil-3.report.html) |
| Base, escritorio | 100 / 100 / 100 / 100 | 0,206 s | 0,000094 | [Base](../lighthouse-escritorio.report.html) |
| Cierre, escritorio | 100 / 100 / 100 / 100 | 0,209 s | 0,000094 | [Cierre](lighthouse-escritorio.report.html) |

Las tres ejecuciones móviles finales dieron 2,7255 s, 2,7105 s, 2,7245 s. La mediana queda 0,224 s por encima del objetivo de 2,5 s.

El ensayo de montaje temprano registró 3,004 s y 3,005 s. Se retiró ese cambio antes de medir el cierre. La biblioteca del worker permanece en la ruta crítica antes de consultar el historial y representa 156,25 kB comprimidos en la compilación. La ejecución final usa la misma simulación de red y CPU de la base. [Ensayo 1](ensayo-arranque-temprano/lighthouse-movil-1.report.json) · [Ensayo 2](ensayo-arranque-temprano/lighthouse-movil-2.report.json) · [Tamaños](build-1.txt)

## Capturas y reproducción

- [Alta reconciliada](alta-reconciliada.png) · [Borrador con resultado sin confirmar](resultado-incierto-formulario.png) · [Historial sin confirmar](historial-sin-confirmar.png) · [Recuperación pendiente de revisión](historial-recuperado.png).
- [Transporte interrumpido](transporte-interrumpido.png) · [Carga en el ensayo descartado](ensayo-arranque-temprano/arranque-transporte.png) · [Fallback inicial](fallback-sin-controlador.png).
- El guion de Chromium espera al controlador real antes de inyectar las respuestas anómalas. Para reproducir determinísticamente la pérdida de control, retira el controlador visible al cliente y emite `controllerchange` con el Service Worker real activo. Los datos se modifican mediante la ruta original de MSW antes de simular la pérdida de su respuesta.
- Usa [los comandos de V3](../../../V3-SaaS-Pro/README.md) y [el arnés Chromium](../README.md#reproducción). Ejecuta `python3 verificar-cierre.py funcional --out .` y luego `python3 verificar-cierre.py axe --out . --axe /ruta/axe.min.js` desde esta carpeta.

La protección entre pestañas sigue siendo optimista y no atómica. Tras perder el controlador durante una sesión, recargar permite restablecer el transporte y consultar el historial. La recarga descarta el borrador temporal. [Arquitectura actualizada](../../../Documentacion/arquitectura-v3.md)
