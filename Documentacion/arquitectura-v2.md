# Arquitectura React · Kaudal Dashboard V2

## Flujo de datos

`main.tsx` monta la aplicación con `StrictMode`. `App` eleva la vista, el periodo del resumen y los diálogos. Cada componente recibe props tipadas y las vistas derivan sus resultados de la instantánea que expone `useTransactions`.

| Módulo | Responsabilidad |
| --- | --- |
| `domain/` y `schemas/` | Núcleo de V1 copiado byte por byte. Valida céntimos, límites acumulados, fechas, ID, categorías y cruces de tipo. |
| `storage/StorageManager.ts` | Mantiene protección, versión observada y comparación antes de la escritura. Usa `kaudal_v2_data`. |
| `state.ts` | Mantiene una única colección, aplica cada mutación y calcula el saldo global. Añade el reemplazo exclusivamente en memoria R-01. |
| `hooks/useTransactions.ts` | Inicializa la sesión en un efecto y retiene el motor en una referencia. React presenta sus instantáneas y muestra los conflictos. |
| `reporting.ts` | Selecciona periodos locales, agrupa datos para el flujo y consolida gastos por categoría. |
| `components/` | Resume, consulta o edita mediante formularios declarativos. El diálogo usa una referencia para el foco inicial y restaura el foco en su limpieza. |

La comprobación de la referencia evita sembrar dos veces durante el ciclo doble de efectos de StrictMode. Las escrituras ocurren al iniciar una clave ausente o como resultado de una acción explícita. Los cambios de vista y de filtros solo recalculan datos. No se instala ningún listener de almacenamiento ni se duplica una colección editable entre vistas.

## Indicadores y gráficos

El periodo **Todo el historial** muestra el balance acumulado. Los periodos de 7, 30 y 90 días incluyen hoy y etiquetan el neto como **Balance neto del periodo**. Los movimientos válidos ya persistidos después de hoy siguen en el historial acumulado. En Movimientos, aplicar filtros muestra el **Neto filtrado** de la selección y conserva el periodo que estaba activo en Resumen.

El gráfico de flujo agrupa ingresos y gastos hasta en seis intervalos. Usa etiquetas compactas para el eje y un detalle tabular desplegable con importes exactos. Los gastos se ordenan por categoría y cada fila muestra el importe, el porcentaje del total y una barra SVG proporcional a la categoría de mayor gasto. Las barras redundantes de las filas se ocultan a tecnologías asistivas porque los valores están disponibles como texto. Los cálculos monetarios se mantienen en céntimos.

## Protección de datos y R-01

La comprobación optimista compara el contenido actual con el último conocido. Los reemplazos persistentes quedan vinculados al contenido observado al abrir la confirmación. Si otra pestaña escribe, el cambio se rechaza y se conserva el borrador mientras la página siga abierta. La comparación entre lectura y escritura no es atómica.

Si la lectura falla cuando se abre el diálogo de restablecimiento, el plan pasa a memoria. Solo la confirmación modifica la sesión. El motor suspende futuras escrituras automáticas, incluso si se recupera el acceso, hasta un reemplazo persistente informado o una recarga. Cualquier historial anterior permanece protegido. La clave de V1 es independiente y Kaudal V2 no la lee ni la migra.

[Comparación de archivos reutilizados](../Auditorias/V2/integridad-y-reutilizacion.json)
