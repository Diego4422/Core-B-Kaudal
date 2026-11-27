# Kaudal Control

**Core B de DCR Web Studio** · V1 · Semanas 13–16

Kaudal es una aplicación demostrativa en USD para registrar ingresos y gastos y consultar el flujo de caja de un pequeño negocio. La primera apertura ofrece ocho movimientos ficticios. La interfaz Midnight Glass tiene un isotipo propio y usa Inter local, cifras tabulares y controles pensados para móvil y escritorio.

![Kaudal Control con el balance, el formulario y el historial a 1440 px](Auditorias/V1/kaudal-1440.png)

## Ejecutar en local

Con Node.js 22.12 o superior de la rama 22, Node.js 24.x o Node.js 26+, y npm, desde la raíz del proyecto:

```bash
cd V1-Core-TS
npm ci
npm run dev
```

Abre la URL que imprime Vite. Usa un origen local HTTP como `localhost` o `127.0.0.1`.

```bash
npm run typecheck
npm test
npm run test:coverage
npm run build
npm run preview
```

## Qué incluye

- Registro y eliminación confirmada de movimientos. Búsqueda por descripción o categoría, filtros combinables y neto filtrado independiente del balance global.
- Importes en céntimos enteros y validación de fechas locales, categorías, identificadores y límites acumulados.
- Historial persistente en el navegador. Si el historial está dañado o la lectura inicial falla, Kaudal protege el original y permite trabajar temporalmente. El reemplazo requiere confirmación y vuelve a comprobar el contenido antes de escribir.
- Interfaz y navegación por teclado, con tabla en escritorio y tarjetas en móvil.

## Documentación y evidencias

- [Aplicación V1 y comandos](V1-Core-TS/README.md)
- [Arquitectura y decisiones](Documentacion/arquitectura-v1.md)
- [Cierre técnico 020-C](Auditorias/V1/Cierre-020-C/README.md)
- [Auditoría visual inicial y capturas](Auditorias/V1/README.md)

El proyecto se preparó para revisión local. Usa datos ficticios y almacenamiento del navegador por origen. El historial queda en el dispositivo. Si otra pestaña modifica el contenido guardado, Kaudal rechaza la escritura desactualizada y pide recargar. Esta comprobación es optimista y puede haber una carrera entre la comparación y la escritura. Inter se incluye bajo [SIL Open Font License 1.1](V1-Core-TS/src/styles/fonts/OFL-Inter.txt).
