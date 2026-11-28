# Arquitectura · Kaudal Advanced V3

Kaudal es una demostración frontend de portafolio. Los movimientos de ejemplo y la API son simulados. No hay backend, cuentas, banca, pagos ni transmisión de movimientos a un servicio externo. La aplicación se compila como sitio estático y el worker se sirve desde la misma raíz.

## Responsabilidades y semanas

| Semana | Capa | Responsabilidad |
| --- | --- | --- |
| 21 | Zustand | Selección de vista, filtros, periodos y configuración efímera de simulación. Persistencia validada de vista y periodos en `kaudal_v3_prefs`. |
| 22 | TanStack Query y Fetch | Historial consultado, actualizaciones provisionales, reconciliación y recuperación, con `AbortSignal` en lecturas. |
| 23 | React Hook Form y Zod | Borrador, validación, errores de formulario y estado de envío. El comando HTTP vuelve a validarse en la capa de operaciones. |
| 24 | MSW, React Testing Library y Vitest | Manejadores compartidos, integración sin servidor externo y evidencia de React Profiler en Chromium. |

React conserva el estado efímero de los diálogos y avisos. Los KPIs y los gráficos se derivan del historial en Query. Zustand no contiene transacciones y no guarda los textos de búsqueda ni los modos de error. El repositorio simulado usa el núcleo aprobado y persiste mediante `kaudal_v3_data`. Las claves de Kaudal V1 y V2 quedan fuera de las rutas de la aplicación.

## Contrato HTTP

Cada operación usa un cliente del mismo origen. Las respuestas exitosas se validan con Zod y emplean `{ ok: true, data }`. Los errores HTTP emplean `{ ok: false, error: { code, message } }`. La respuesta de historial incluye movimientos y metadatos de persistencia.

| Método y ruta | Función |
| --- | --- |
| `GET /api/transactions` | Consulta del historial, incluido el vacío |
| `POST /api/transactions` | Alta. Devuelve 201 con el UUID definitivo y el historial confirmado |
| `DELETE /api/transactions/:id` | Borrado por UUID. Devuelve 404 si el registro ya no existe |
| `GET /api/transactions/reset-plan` | Comprueba el original y emite una confirmación vinculada a la revisión observada |
| `POST /api/transactions/reset` | Aplica una confirmación válida para iniciar vacío o cargar ejemplos |

Las solicitudes incompatibles reciben 400, los errores de dominio 422 y los conflictos o confirmaciones caducadas 409. Los fallos locales que impiden un reemplazo confirmado pueden recibir 503. El cliente separa éxito, HTTP no exitoso, respuesta incompatible, error de red y cancelación. El error HTTP 500 y el fallo de red de la simulación ocurren antes de tocar el repositorio.

## Ciclo de escritura y rollback

Una cola FIFO de la sesión serializa preparación de reemplazos y todas las mutaciones, incluido lo que sucede antes y después de cada petición. En su turno, la mutación cancela lecturas activas, toma una instantánea y, cuando procede, aplica un alta con ID provisional o un borrado reversible. Si la petición falla, restaura solo la instantánea de ese turno. La siguiente operación parte de la caché restaurada o confirmada. Los reemplazos esperan confirmación de la API antes de cambiar la caché.

Tras un éxito se instala el historial validado de la respuesta y se invalida la clave sin forzar un GET que compita con la cola. Las lecturas automáticas por foco y reconexión están desactivadas. El control de actualización manual queda bloqueado durante escrituras. El formulario bloquea un doble envío y conserva su borrador si falla la operación. Las escrituras no se reintentan automáticamente.

## Transporte, persistencia y recuperación

El navegador inicia `setupWorker` y espera su activación. Luego inicia el GET del historial en la caché de Query y monta React, que se suscribe a la misma consulta. En las pruebas se usa `setupServer` con los mismos manejadores y cliente. El archivo de worker es el distribuido por MSW. Vite separa sus dependencias del código de la interfaz y sirve el formulario de alta al abrirlo, para que React Hook Form quede fuera de la descarga de arranque. Si el navegador bloquea Service Workers, el mismo contrato llama al mismo despachador con un repositorio temporal. La interfaz señala ese modo y ofrece restaurar ejemplos en memoria. El fallback no consulta ni sustituye la copia persistida.

El repositorio conserva las protecciones de lectura inicial, formato incompatible, cuota, límites, identificadores, fecha local y conflictos. Cada plan de reemplazo se vincula también a una revisión de la sesión. R-01 permite confirmar un reemplazo temporal y bloquea escrituras futuras de esa sesión hasta una recarga o un reemplazo persistente expresamente confirmado.

La comprobación entre pestañas sigue siendo optimista y no atómica. Los borradores de formulario y la simulación se mantienen en la página y se pierden al recargar. Un bloqueo del worker deja la sesión temporal. Los perfiles de rendimiento son de laboratorio local.

## Gráficos

Se conservan los dos gráficos SVG corregidos en la Orden 021-C. El flujo usa totales por intervalo y detalle exacto, y el gasto usa proporciones del total con porcentajes redondeados por separado. Las vistas aplican los avisos de fechas futuras y los estados de la caché. La prueba de agrupación exige céntimos exactos por intervalo, además del total agregado.

[Cancelación de consultas en TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation) · [Integración de MSW en navegador](https://mswjs.io/guides/integrations/browser)
