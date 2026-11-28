# Kaudal

**Core B de DCR Web Studio** · Claridad en cada movimiento.

Kaudal es una aplicación demostrativa para registrar ingresos y gastos en USD y consultar el flujo de caja. Midnight Glass, el isotipo y la tipografía Inter local identifican las tres versiones.

| Versión | Alcance | Código y documentación | Evidencias |
| --- | --- | --- | --- |
| Kaudal Control V1 | Semanas 13–16 · TypeScript, Zod y Vitest | [V1-Core-TS](V1-Core-TS/README.md) · [Arquitectura](Documentacion/arquitectura-v1.md) | [Cierre 020-C](Auditorias/V1/Cierre-020-C/README.md) |
| Kaudal Dashboard V2 | Semanas 17–20 · React, TypeScript, Zod y gráficos SVG | [V2-React-App](V2-React-App/README.md) · [Arquitectura](Documentacion/arquitectura-v2.md) | [Cierre 021-C](Auditorias/V2/Cierre-021-C/README.md) |
| Kaudal Advanced V3 | Semanas 21–24 · Zustand, TanStack Query, React Hook Form y MSW | [V3-SaaS-Pro](V3-SaaS-Pro/README.md) · [Arquitectura](Documentacion/arquitectura-v3.md) | [Cierre 022-C](Auditorias/V3/Cierre-022-C/README.md) · [Auditoría 022](Auditorias/V3/README.md) |

![Kaudal Advanced V3 con balance, flujo y gastos por categoría](Auditorias/V3/kaudal-v3-1440.png)

## Ejecutar Kaudal Advanced

Desde la raíz del repositorio, con Node.js 22.13 o posterior de la rama 22, 24.x o 26+, y npm:

```bash
cd V3-SaaS-Pro
npm ci
npm run dev
```

Abre la URL local de Vite. Cada versión funciona por separado y conserva su historial bajo una clave distinta. Las versiones aprobadas anteriores quedan registradas en `v1.0-kaudal` y `v2.0-kaudal`. [Captura móvil V3](Auditorias/V3/kaudal-v3-390.png)
