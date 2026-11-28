# Kaudal

**Core B de DCR Web Studio** · Claridad en cada movimiento.

Kaudal es una aplicación demostrativa para registrar ingresos y gastos en USD y consultar el flujo de caja. Midnight Glass, el isotipo y la tipografía Inter local identifican las dos versiones.

| Versión | Alcance | Código y documentación | Evidencias |
| --- | --- | --- | --- |
| Kaudal Control V1 | Semanas 13–16 · TypeScript, Zod y Vitest | [V1-Core-TS](V1-Core-TS/README.md) · [Arquitectura](Documentacion/arquitectura-v1.md) | [Cierre 020-C](Auditorias/V1/Cierre-020-C/README.md) |
| Kaudal Dashboard V2 | Semanas 17–20 · React, TypeScript, Zod y gráficos SVG | [V2-React-App](V2-React-App/README.md) · [Arquitectura](Documentacion/arquitectura-v2.md) | [Cierre 021-C](Auditorias/V2/Cierre-021-C/README.md) |

![(Kaudal Dashboard V2) Flujo de caja por intervalos y proporción de gastos](Auditorias/V2/Cierre-021-C/kaudal-v2-graficos-1440.png)

## Ejecutar Kaudal Dashboard

Desde la raíz del repositorio, con Node.js 22.13 o posterior de la rama 22, 24.x o 26+, y npm:

```bash
cd V2-React-App
npm ci
npm run dev
```

Abre la URL local de Vite. Cada versión funciona por separado y conserva su historial bajo una clave distinta. La V1 aprobada queda registrada en la etiqueta local `v1.0-kaudal`. [Gráficos en móvil](Auditorias/V2/Cierre-021-C/kaudal-v2-graficos-390.png)
