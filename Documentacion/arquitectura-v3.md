# Arquitectura · Kaudal Advanced V3

Kaudal es una demostración frontend de portafolio. Los movimientos de ejemplo y la API son simulados. No hay backend, cuentas, banca, pagos ni transmisión de movimientos a un servicio externo. La aplicación se compila como sitio estático y el worker se sirve desde la misma raíz.

## Responsabilidades y semanas

| Semana | Capa | Responsabilidad |
| --- | --- | --- |
| 21 | Zustand | Selección de vista, filtros, periodos y configuración efímera de simulación. Persistencia validada de vista y periodos en `kaudal_v3_prefs`. |
| 22 | TanStack Query y Fetch | Historial consultado, actualizaciones provisionales, reconciliación y recuperación, con `AbortSignal` en lecturas. |
| 23 | React Hook Form y Zod | Borrador, validación, errores de formulario y estado de envío. El comando HTTP vuelve a validarse en la capa de operaciones. |
| 24 | MSW, React Testing Library y Vitest | Manejadores compartidos, integración sin servidor externo y evidencia de React Profiler en Chromium. |

React conserva el estado efímero de los diálogos y avisos. Los KPIs y los gráficos se derivan del historial en Query. Zustand mantiene temporalmente la búsqueda, los filtros y la configuración del simulador. Solo persiste la vista y los periodos en localStorage. Los movimientos y el estado de verificación pertenecen a TanStack Query. El repositorio simulado usa el núcleo aprobado y persiste mediante `kaudal_v3_data`. Las claves de Kaudal V1 y V2 quedan fuera de las rutas de la aplicación.

## Contrato HTTP

Cada operación usa un cliente del mismo origen. Las respuestas exitosas se validan con Zod y emplean `{ ok: true, data }`. Los errores HTTP emplean `{ ok: false, error: { code, message } }`. La respuesta de historial incluye movimientos y metadatos de persistencia.

| Método y ruta | Función |
| --- | --- |
| `GET /api/transactions` | Consulta del historial, incluido el vacío |
| `POST /api/transactions` | Alta. Devuelve 201 con el UUID definitivo y el historial confirmado |
| `DELETE /api/transactions/:id` | Borrado por UUID. Devuelve 404 si el registro ya no existe |
| `GET /api/transactions/reset-plan` | Comprueba el original y emite una confirmación vinculada a la revisión observada |
| `POST /api/transactions/reset` | Aplica una confirmación válida para iniciar vacío o cargar ejemplos |

Las solicitudes incompatibles reciben 400, los errores de dominio 422 y los conflictos o confirmaciones caducadas 409. Los fallos locales que impiden un reemplazo confirmado pueden recibir 503. El cliente separa éxito, HTTP no exitoso, respuesta incompatible, error de red y cancelación. El despachador incluye `writeRejected: true` en los rechazos conocidos emitidos antes de aplicar una escritura. El simulador de fallo de red comunica esa garantía mediante un error de demostración estructurado, que el cliente distingue de una pérdida real de la respuesta.

## Ciclo de escritura y rollback

Una cola FIFO serializa la preparación de reemplazos y el ciclo completo de cada escritura. En su turno, cada mutación cancela lecturas activas, toma una instantánea y, cuando procede, aplica un alta provisional o un borrado reversible. Tras una respuesta válida, instala el historial confirmado en caché. Si el contrato garantiza un rechazo previo, restaura la instantánea de ese turno.

Una respuesta perdida o incompatible activa un GET validado dentro del mismo turno y contra el mismo repositorio. La consulta de reconciliación omite las fallas deliberadas del panel de simulación. Si obtiene un historial válido, retira los IDs provisionales y actualiza los KPIs y gráficos. Un alta se confirma por el nuevo UUID y la coincidencia de sus datos, un borrado por la desaparición del ID y un vaciado por la transición a un historial vacío. Cuando el historial es válido y el resultado concreto sigue siendo ambiguo, la interfaz exige revisar los movimientos antes de actuar otra vez.

Si el GET falla, la última vista conocida queda marcada como no confirmada, se invalida la consulta y se bloquean altas, borrados y restablecimientos, incluidas las escrituras ya en cola. El usuario puede consultar de nuevo y confirmar la revisión en Movimientos. El formulario mantiene el borrador durante la revisión. La invalidación usa `refetchType: 'none'`, las lecturas por foco y reconexión están desactivadas y las escrituras jamás se reintentan automáticamente.

## Transporte, persistencia y recuperación

Kaudal inicia MSW antes de montar la aplicación. La consulta inicial solo comienza después de que `setupWorker` termine y la página disponga del controlador activo correspondiente al registro y al script local esperados. El resumen usa el esqueleto de carga mientras se resuelve la consulta. La espera de inicio y asignación está acotada. Las pruebas de HTTP usan `setupServer` con los mismos manejadores y cliente.

Ante un fallo de arranque, el despachador existente opera con almacenamiento temporal. Este modo protege el historial original y avisa que los cambios de la sesión se mantienen en memoria. Una pérdida del controlador durante una sesión bloquea nuevos envíos y requiere recargar. Durante una escritura se trata como resultado incierto y se conserva el repositorio original para la reconciliación. El cliente clasifica las páginas HTML inesperadas como fallos del transporte y la interfaz ofrece una nueva consulta cuando el controlador sigue disponible.

**Consultar historial** lee el estado de la API simulada de la sesión. Los cambios de otras pestañas se ven al recargar. Las escrituras conservan la comprobación de conflictos del almacenamiento. La comprobación entre pestañas es optimista y no atómica.

El repositorio conserva las protecciones de lectura inicial, formato incompatible, cuota, límites, identificadores, fecha local y conflictos. Cada plan de reemplazo se vincula también a una revisión de la sesión. R-01 permite confirmar un reemplazo temporal y bloquea escrituras futuras de esa sesión hasta una recarga o un reemplazo persistente expresamente confirmado.

Las altas requieren `crypto.randomUUID()` en un contexto seguro, como localhost o HTTPS. Los borradores y la simulación se pierden al recargar. Los perfiles de rendimiento son de laboratorio local.

## Gráficos

Se conservan los dos gráficos SVG corregidos en la Orden 021-C. El flujo usa totales por intervalo y detalle exacto, y el gasto usa proporciones del total con porcentajes redondeados por separado. Las vistas aplican los avisos de fechas futuras y los estados de la caché. La prueba de agrupación exige céntimos exactos por intervalo, además del total agregado.

[Cancelación de consultas en TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation) · [Integración de MSW en navegador](https://mswjs.io/guides/integrations/browser)
