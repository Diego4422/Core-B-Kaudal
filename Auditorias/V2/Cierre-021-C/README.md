# Cierre técnico · Kaudal Dashboard V2 · Orden 021-C

Intervención limitada sobre el commit `1815149d6bf4f14e35b82c1ac145961c603c269b`, dentro de las semanas 17–20. La valoración visual externa de 9,6/10 corresponde a la versión auditada antes del cierre. Las correcciones conservan su identidad y distribución.

| Hallazgo | Resultado verificado |
| --- | --- |
| V2-01 · Proporción de gastos | Las barras usan los céntimos de cada categoría sobre el total. En el ejemplo, $1,540.00 de $2,629.50 llena el 58,566 % de la pista y se etiqueta como 58.57 %. |
| V2-02 · Rótulos del flujo | El gráfico muestra los rangos, los años cuando hay más de uno y la duración o marca parcial. El detalle conserva los importes y fechas exactos. |
| V2-03 · Ventana temporal | `groupFlow` excluye entradas previas y posteriores al periodo y devuelve un conjunto vacío cuando ninguna fecha pertenece a la ventana. |
| V2-04 · Redondeo | La presentación redondea en centésimas de porcentaje mediante aritmética entera. Los porcentajes positivos menores que el umbral aparecen como «< 0.01 %». |
| V2-06 · Futuras excluidas | Resumen y Movimientos avisan del número excluido en periodos limitados. Todo el historial vuelve a mostrarlas con el registro original intacto. |

## Pruebas y capturas

- [TypeScript](typecheck.txt), [ESLint](eslint.txt), [Prettier](prettier.txt) y [build de producción](build.txt) aprobados.
- [Vitest y React Testing Library](vitest.txt) aprobaron 84 de 84 pruebas. La [cobertura V8](cobertura.json) fue 97,75 % en líneas, 95,23 % en funciones, 91,39 % en ramas y 95,74 % en sentencias.
- La [mutación de intervalos](mutacion-intervalos.txt) rotó la asignación sin cambiar el total agregado. La prueba anterior de suma pasó, la nueva prueba de importes por intervalo falló y ambas pasaron al restaurar la fuente.
- [Chromium](graficos-responsive.json) verificó las barras y los rótulos de historiales simples y multianuales a 320, 390, 768 y 1440 px. El detalle se abrió por teclado y el aviso no alteró el historial guardado.
- [Axe](axe-cierre.json) detectó cero infracciones en ocho estados. Las etiquetas y avisos añadidos mantienen los colores de texto y fondo medidos en [contraste manual](contraste-manual.json).
- [Gráficos a 1440 px](kaudal-v2-graficos-1440.png) · [Gráficos a 390 px](kaudal-v2-graficos-390.png).

| Lighthouse 13.6.0 | Rendimiento | Accesibilidad | Buenas prácticas | SEO | LCP | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Móvil](lighthouse-movil.report.html) | 99 | 100 | 100 | 100 | 1,849 s | 0,04998 |
| [Escritorio](lighthouse-escritorio.report.html) | 100 | 100 | 100 | 100 | 0,203 s | 0,00008 |

Las métricas se midieron en laboratorio local. Para repetir Chromium, arranca la vista previa y ChromeDriver según la [auditoría original](../README.md). Desde `Auditorias/V2`, ejecuta `python3 Cierre-021-C/verificar-graficos.py funcional --out Cierre-021-C` y luego `python3 Cierre-021-C/verificar-graficos.py axe --out Cierre-021-C --axe /ruta/a/axe.min.js`.

## Aplazados

- V2-05 · Las barras de importes extremos pequeños conservan la proporción aunque queden por debajo de un píxel. Los datos exactos siguen disponibles.
- V2-07 · Confirmación al descartar borradores y conservación de filtros entre vistas.
- V2-08 · Actualización de periodos al cambiar el día con la página abierta.
- V2-09 · Textos secundarios, estado de carga, ErrorBoundary y propiedades internas.

La comprobación optimista de almacenamiento sigue expuesta a una ventana de carrera entre pestañas.
