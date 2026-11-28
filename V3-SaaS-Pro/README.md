# Kaudal Advanced V3

Demostración frontend de flujo de caja en USD. React y TypeScript presentan el historial consultado por TanStack Query. Zustand conserva las preferencias de vista y React Hook Form valida el registro. MSW simula las peticiones HTTP en el mismo origen.

## Ejecutar en local

Con Node.js 22.13 o posterior de la rama 22, 24.x o 26+, y npm:

```bash
npm ci
npm run dev
```

Usa la URL local indicada por Vite. El Service Worker y la generación de UUID requieren localhost, 127.0.0.1 o HTTPS. El fallback permite trabajar con un historial temporal desde un navegador que bloquee el worker.

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:coverage
npm run build
npm run preview
```

## Probar la simulación

Abre **Simulación de demostración** en la barra lateral o al pie de la vista móvil. Selecciona latencia, error HTTP 500 o fallo de red. Un alta o borrado muestra el cambio provisional y su rollback si falla. Vuelve a la respuesta normal para reintentar una consulta o volver a enviar el borrador. La simulación inicia desactivada y sus errores no quedan persistidos. Si una escritura tiene un resultado incierto, usa **Revisar historial** para consultar y comprobar los movimientos antes de volver al borrador. **Consultar historial** lee la sesión actual. Recarga la página para ver los cambios de otras pestañas.

[Arquitectura](../Documentacion/arquitectura-v3.md) · [Cierre 022-C y capturas](../Auditorias/V3/Cierre-022-C/README.md) · [Auditoría base](../Auditorias/V3/README.md) · [Licencia Inter](src/styles/fonts/OFL-Inter.txt) · [Licencia MSW](public/LICENSE-MSW.md)
