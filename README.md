# GG

Diario de juegos para Windows: lo que has jugado y qué te ha parecido, con nota
de 1 a 5 y un comentario. Los datos (año, estudio, sistemas, portada) vienen de
[IGDB](https://www.igdb.com).

- **Estados.** Cada juego está COMPLETADO (con nota), PENDIENTE o en DROP (nota
  opcional), o en la WISHLIST (sin nota). El inventario se filtra por estado.
- **Precios de la wishlist.** El de Steam España, leído de su tienda, y el más
  bajo de las tiendas de claves según [GG.deals](https://gg.deals), solo con
  claves que se activan en España (EU y GLOBAL). GG.deals pide una clave de su
  API, gratis, que se guarda cifrada como la de Twitch. Para Instant Gaming, un
  botón abre su búsqueda con el título.
- **Búsqueda.** Solo juegos oficiales (con distribuidora y con votos o
  expectación en IGDB), sin DLC, expansiones ni mods, del más nuevo al más viejo.
- **Juegos sin salir.** Muestran su fecha (la primera en PC o Switch 2) y solo
  pueden ir a la wishlist. Al abrir GG se ponen al día las fechas de la wishlist.

- **Local.** El inventario vive en `%APPDATA%\GG\gg.db` (SQLite) y las portadas
  de tus juegos en `%APPDATA%\GG\portadas`, así que se ve igual sin internet.
- **IGDB** pide una aplicación de Twitch (gratis). La primera vez que busques,
  GG explica cómo crearla. El secreto se guarda cifrado con tu usuario de
  Windows (DPAPI).
- **Se actualiza sola** desde las releases de este repositorio: avisa en la
  cabecera y no descarga nada hasta que lo pulsas.

## Desarrollo

Electron + React + TypeScript + `node:sqlite`.

```
npm install
npm run dev        # la app con recarga
npm test           # pruebas del núcleo, sin red ni Electron
npm run dist       # instalador en release/
npm run icono      # rehace resources/icon.ico y icon.png
```

Datos y portadas: IGDB.com.
