# Arquitectura V1 de Kaudal

## Recorrido de un movimiento

`main.ts` conecta el DOM local con un estado encapsulado mediante closure y con `StorageManager`. Al enviar el formulario, el estado construye el esquema Zod con la fecha local del momento. El DTO validado recibe un UUID y un instante de creación. Antes de editar el historial se validan de nuevo sus invariantes y se calculan sus totales. La interfaz refleja si el cambio se guardó en el navegador o quedó en memoria.

| Módulo | Responsabilidad |
| --- | --- |
| `src/domain/` | Parseo y formato USD, calendario, categorías, orden, filtros y totales |
| `src/schemas/` | Fuente de tipos con `z.infer`, DTO con `Omit`, errores con `Partial<Record<…>>` y un contrato genérico de resultado de operación |
| `src/storage/` | Acceso encapsulado a `kaudal_v1_data`, esquema versionado y protección de originales |
| `src/state.ts` | Historial ordenado, indicadores, registro, eliminación y recuperación |
| `src/ui/` | DOM tipado, campos, modales, renderizado y foco |
| `src/styles/` | Tokens Midnight Glass, Inter local y distribución responsive |

## Dinero y fechas

Los importes se analizan desde texto mediante partes enteras, con rango de 1 a 99 999 999 999 céntimos por movimiento. La suma absoluta se comprueba antes de cada adición contra `Number.MAX_SAFE_INTEGER`. Este límite también protege cada subtotal y el neto. El formato usa división entera de `BigInt` para preservar los últimos céntimos en importes extremos. Los IDs son únicos en la colección. El historial se ordena por fecha descendente, instante de creación descendente e ID ascendente.

La fecha de un movimiento se guarda como `YYYY-MM-DD` local. El formulario rechaza fechas inexistentes y fechas posteriores a hoy. La validación del historial comprueba el calendario sin aplicar el límite de hoy para poder conservar movimientos si cambia el reloj o la zona horaria. El esquema de cada registro persistido es estricto y un campo desconocido activa la protección del original. La presentación del historial usa los componentes de la fecha, sin convertir la fecha local a un instante UTC. Los filtros generan otro conjunto y calculan su propio neto.

## Persistencia y recuperación

| Situación | Resultado |
| --- | --- |
| Clave ausente | Se generan ocho ejemplos con fechas relativas al día local |
| Envoltura válida con historial vacío | Se conserva el historial vacío |
| JSON inválido, versión desconocida o colección incompatible | Se conserva el valor original y se inicia un historial temporal vacío |
| Lectura inicial fallida | Se bloquean las escrituras automáticas. La sesión puede operar en memoria y el aviso distingue esta situación de un historial dañado |
| Escritura ordinaria bloqueada | Se mantiene el cambio en memoria y se comunica el resultado. La versión conocida permanece intacta |
| Cambio externo detectado | Se rechaza la operación, se conserva la vista de la sesión y se pide recargar antes de continuar |
| Reemplazo confirmado | Se comprueba la versión observada al abrir la confirmación. Si falla el reemplazo, se conservan la protección del original y la vista de la sesión |

`StorageManager` recuerda la cadena observada al cargar y la actualiza cuando escribe correctamente. Compara el contenido actual antes de cada mutación persistente. Una confirmación se vincula al contenido observado al abrir el diálogo. Entre la lectura de control y la escritura existe una ventana de carrera. Esta comparación optimista no es atómica entre pestañas.

Los modales nativos permiten cancelar con Escape y devuelven el foco al control que los abrió, o al historial al desaparecer ese control. Las descripciones se escriben mediante `textContent`. Las únicas solicitudes de la aplicación son las cargas de sus archivos locales.
