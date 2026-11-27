# Cierre técnico 020-C · Kaudal Control V1

Commit auditado originalmente: `86a46c137b9ae92b4931c76a18be2d701ecf3f68`. Alcance curricular: semanas 13–16. La evaluación visual 020-A de 9,4/10 se conserva como valoración externa de las capturas iniciales. Los avisos de este cierre reutilizan la interfaz aprobada.

| Hallazgo | Resultado |
| --- | --- |
| F-01 · Lectura inicial fallida | Tres movimientos originales permanecieron intactos al volver el acceso. El alta quedó en memoria con cero escrituras automáticas. Si el reemplazo confirmado falla, se conserva la sesión temporal y sigue protegida la copia original. |
| F-02 · Conflictos entre pestañas | Alta, borrado y reemplazo rechazados ante cambios externos. Una confirmación abierta caduca cuando cambia el historial. Chromium verificó dos pestañas, los campos del borrador y la recuperación tras recargar. |
| F-03 · Fecha persistida posterior a hoy | Se conservó el movimiento del día 28 al cargar el día 27, incluso después de añadir otro. El formulario mantuvo el rechazo de fechas futuras y de fechas inexistentes. |
| F-04 · Generador de UUID | El fallo de `identify()` devuelve un error controlado. Chromium verificó el aviso y la conservación del historial. |
| F-05 · Regresiones | Se preservó la suite original y se añadieron 18 casos. Incluyen borrado con escritura fallida, persistencia vacía o inválida, fallo de reemplazo y separación de netos. |
| F-06 · Campos desconocidos | La validación estricta protege el contenido persistido incompatible y conserva la versión 1 del esquema. |

## Validaciones

- [TypeScript](typecheck.txt) sin errores · [Vitest](vitest.txt) 64/64 · [Compilación de producción](build.txt) completada.
- [Cobertura V8](cobertura.json) global de 42,58 % de líneas, 53,65 % de funciones, 50,00 % de ramas y 43,07 % de sentencias. Dominio, esquemas, estado y almacenamiento registraron 97,80 %, 93,62 %, 93,23 % y 96,19 %, respectivamente.
- [Chromium](persistencia.json) verificó los avisos a 320, 390, 768 y 1440 px, con texto al 200 % a 320 px. El neto filtrado fue +$8.10 y el balance global siguió en $194.03.
- [Axe](axe-cierre.json) no detectó infracciones en seis estados. Los avisos mantienen los tokens verificados en el [contraste manual original](../contraste-manual.json).
- [Captura de protección](proteccion-lectura-390.png) · [Conflicto móvil](conflicto-registro-390.png) · [Conflicto escritorio](conflicto-registro-1440.png).

| Lighthouse local | Rendimiento | Accesibilidad | Buenas prácticas | SEO | LCP | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Móvil](lighthouse-movil.report.html) | 100 | 100 | 100 | 100 | 1,148 s | 0,000222 |
| [Escritorio](lighthouse-escritorio.report.html) | 100 | 100 | 100 | 100 | 0,202 s | 0,000048 |

Para reproducir las pruebas en navegador, sirve el build local y arranca ChromeDriver según la [auditoría inicial](../README.md). Ejecuta `python3 verificar-navegador.py persistencia --out Cierre-020-C` y después `python3 verificar-navegador.py axe-cierre --out Cierre-020-C --axe /ruta/a/axe.min.js` desde `Auditorias/V1`.

## Límites y observaciones aplazadas

La comparación entre pestañas es optimista y no atómica. El borrador permanece en el formulario hasta la recarga. Se aplazaron la regulación de frecuencia de anuncios del buscador, las refactorizaciones cosméticas o de tipos, la limpieza de propiedades internas sin impacto, la ampliación de cobertura unitaria de UI, la migración a React y la sincronización completa entre pestañas.
