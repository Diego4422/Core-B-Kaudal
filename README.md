# Kaudal · Control de caja en USD

**Core B de DCR Web Studio.** Kaudal es una aplicación demostrativa para registrar ingresos y gastos, consultar movimientos y entender el flujo de caja. Las tres versiones comparten la identidad Midnight Glass, la tipografía Inter local y cálculos en céntimos enteros para mantener importes exactos.

**Kaudal Advanced V3 es una demostración avanzada de frontend con una API simulada. Su alcance excluye un SaaS full-stack y un sistema contable de producción.** Los datos de ejemplo son ficticios y el historial se conserva en el navegador.

![Kaudal Advanced V3 con balance, flujo de caja y gastos por categoría](Auditorias/V3/kaudal-v3-1440.png)

## Tres versiones independientes

| Versión | Funciones y tecnologías | Alcance curricular | URL pública |
| --- | --- | --- | --- |
| [Kaudal Control V1](V1-Core-TS/README.md) | Registro, balance, búsqueda y filtros, almacenamiento local y validaciones. TypeScript, Zod y Vitest. | Semanas 13–16 | [Ver demo](https://kaudal-control.pages.dev/) |
| [Kaudal Dashboard V2](V2-React-App/README.md) | Dashboard, periodos, gráficos SVG accesibles, formularios y protecciones de historial. React, TypeScript, Zod y React Testing Library. | Semanas 17–20 | [Ver demo](https://kaudal-dashboard.pages.dev/) |
| [Kaudal Advanced V3](V3-SaaS-Pro/README.md) | API simulada, operaciones optimistas serializadas, reconciliación de respuestas inciertas, preferencias locales y panel de fallos. Zustand, TanStack Query, React Hook Form, Zod y MSW. | Semanas 21–24 | [Ver demo](https://core-b-kaudal.pages.dev/) |

Capturas reales en [V1 escritorio](Auditorias/V1/kaudal-1440.png), [V1 móvil](Auditorias/V1/kaudal-390.png), [V2 escritorio](Auditorias/V2/Cierre-021-C/kaudal-v2-graficos-1440.png), [V2 móvil](Auditorias/V2/Cierre-021-C/kaudal-v2-graficos-390.png) y [V3 móvil](Auditorias/V3/kaudal-v3-390.png). La revisión de un resultado incierto se documenta en la [captura de recuperación](Auditorias/V3/Cierre-022-C/historial-recuperado.png).

## Arquitectura

V1 separa el dominio financiero, la persistencia y la interfaz. V2 conserva ese núcleo y añade componentes de React y dos gráficos SVG. V3 usa TanStack Query para los movimientos y Zustand para la vista y las preferencias. Un Service Worker de MSW intercepta las peticiones de la API en el mismo origen y las dirige al repositorio del navegador. Las escrituras pasan por una cola y las respuestas inciertas se verifican antes de habilitar nuevas operaciones. [V1](Documentacion/arquitectura-v1.md) · [V2](Documentacion/arquitectura-v2.md) · [V3](Documentacion/arquitectura-v3.md)

## Ejecutar y compilar

Usa Node.js compatible con el `package.json` de la versión elegida. Para las tres versiones se admite Node.js 22.13 o superior dentro de la rama 22, 24.x o 26+. Desde la raíz, entra en `V1-Core-TS`, `V2-React-App` o `V3-SaaS-Pro` y ejecuta:

```bash
npm ci
npm run dev
```

En esa misma carpeta, `npm test` ejecuta Vitest y `npm run typecheck` verifica TypeScript. V2 y V3 incluyen `npm run lint` y `npm run format:check`. Usa `npm run build` para crear `dist/` y `npm run preview` para servir esa compilación. Cada `dist/` puede alojarse en un origen estático propio. [Preparación de Cloudflare Pages](Documentacion/publicacion-pages.md)

## Validación y auditorías

| Versión | Pruebas | Lighthouse móvil · rendimiento y LCP | Evidencias |
| --- | ---: | --- | --- |
| V1 | 64/64 | 100 · 1,148 s | [Orden 020-C](Auditorias/V1/Cierre-020-C/README.md) |
| V2 | 84/84 | 99 · 1,849 s | [Orden 021-C](Auditorias/V2/Cierre-021-C/README.md) |
| V3 | 122/122 en el cierre 023 | 96 · 2,724 s, cierre 022-C | [Orden 022-C](Auditorias/V3/Cierre-022-C/README.md) · [Orden 023 y N-01](Auditorias/Cierre-023/README.md) |

La revisión independiente de V3 verificó 121 pruebas y 93,66 % de cobertura de líneas en el commit auditado. La preparación 023 suma la regresión N-01. Los registros de Lighthouse corresponden a mediciones de laboratorio; el cierre 023 ejecutó la regresión y la verificación de compilaciones estáticas.

## Límites conocidos

El historial es local y cada versión utiliza claves separadas. La detección de conflictos entre pestañas es optimista y los cambios de otras pestañas se consultan al recargar. En V3, un fallo al iniciar el Service Worker activa un modo temporal que protege los datos guardados. Las altas requieren `crypto.randomUUID()` en un contexto seguro, como HTTPS o localhost. El LCP móvil de V3 del cierre 022-C superó el objetivo de 2,5 s. [Detalles del cierre](Auditorias/V3/Cierre-022-C/README.md)
