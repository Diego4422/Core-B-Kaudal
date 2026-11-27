# Kaudal Control · V1

Aplicación autónoma en TypeScript estricto, Zod, CSS y Vite. Vitest comprueba el dominio, la persistencia y el flujo entre ambos.

| Comando | Resultado |
| --- | --- |
| `npm ci` | Instala las dependencias del lockfile |
| `npm run dev` | Sirve el código en HTTP local |
| `npm run typecheck` | Verifica los tipos sin emitir JavaScript |
| `npm test` | Ejecuta la suite unitaria |
| `npm run test:coverage` | Emite el resumen y el informe V8 en `coverage/` |
| `npm run build` | Genera el sitio estático en `dist/` |
| `npm run preview` | Sirve el resultado de la compilación en local |

El registro requiere un contexto seguro (HTTPS, localhost o 127.0.0.1) para generar UUID con `crypto.randomUUID()`. Usa el calendario local y acepta importes decimales con punto. Las cifras se presentan en USD con dos decimales. El selector de fecha nativo sigue el formato visual del navegador y el historial muestra las fechas en español.

El aviso de almacenamiento permanece visible mientras el historial se mantenga en memoria. Si se cierra o recarga la página durante ese modo, los cambios temporales se pierden.

Si se detecta un conflicto, Kaudal conserva el borrador y los saldos de la sesión hasta la recarga. El formulario permanece en memoria de la página y su borrador se pierde al recargar.
