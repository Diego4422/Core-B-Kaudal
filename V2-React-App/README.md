# Kaudal Dashboard V2

Aplicación React autónoma de control de caja. Resumen por periodo, dos gráficos SVG, historial con filtros combinables y registro rápido mediante un diálogo accesible.

## Ejecutar

Con npm y Node.js 22.13 o posterior de la rama 22, 24.x o 26+:

```bash
npm ci
npm run dev
```

Abre la URL local de Vite. El registro requiere un contexto seguro para generar UUID mediante `crypto.randomUUID()`; usa localhost, 127.0.0.1 o HTTPS.

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:coverage
npm run build
npm run preview
```

La clave `kaudal_v2_data` pertenece solo a V2. Si el acceso al almacenamiento falla, Kaudal distingue los cambios temporales, la protección del original y los conflictos. Cuando el almacenamiento está bloqueado, el restablecimiento confirmado afecta únicamente al historial temporal. La validación de concurrencia es optimista y queda una ventana entre la comprobación y la escritura.

[Arquitectura React](../Documentacion/arquitectura-v2.md) · [Resultados y capturas del cierre](../Auditorias/V2/Cierre-021-C/README.md) · [Licencia de Inter](src/styles/fonts/OFL-Inter.txt)
