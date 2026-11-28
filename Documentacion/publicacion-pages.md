# Preparación de Cloudflare Pages · Core B

Los tres proyectos se sirven como sitios estáticos independientes. Para una futura integración con Git, cada proyecto usa su propia raíz dentro del repositorio. [Directorios y compilación en Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Varios proyectos desde un repositorio](https://developers.cloudflare.com/pages/configuration/monorepos/)

| Compilación | Directorio raíz del proyecto | Comando de compilación | Directorio de salida |
| --- | --- | --- | --- |
| Kaudal-Control-V1 | `V1-Core-TS` | `npm run build` | `dist` |
| Kaudal-Dashboard-V2 | `V2-React-App` | `npm run build` | `dist` |
| Kaudal-Advanced-V3 | `V3-SaaS-Pro` | `npm run build` | `dist` |

Los lockfiles fijan las dependencias. Para una compilación local reproducible se instala con `npm ci` dentro de la versión correspondiente. En una futura carga directa, cada carpeta empaquetada se entrega como raíz del sitio y contiene su propio `index.html`.

Las compilaciones incluyen metadatos, favicon, `robots.txt`, CSS, JavaScript y tipografía local. V3 requiere que `mockServiceWorker.js` esté junto a `index.html`, servido por HTTPS y con alcance sobre el sitio. Las peticiones de V3 a `/api/transactions` las atiende MSW en el navegador. El sitio estático carece de servicios remotos y variables privadas. La verificación de publicación se realizó con un servidor HTTPS estático local. [Evidencia](../Auditorias/Cierre-023/README.md)

## Privacidad e historial

Las copias del árbol actual tienen rutas relativas en las evidencias. Los originales se guardaron localmente fuera del repositorio. Los commits históricos conservan sus archivos originales y contienen rutas privadas en antiguas evidencias. El ZIP de código fuente usa el árbol saneado. Para una publicación que proteja esas rutas, se debe autorizar por separado cómo preparar el historial público. [Informe de preparación](../Auditorias/Cierre-023/README.md)
