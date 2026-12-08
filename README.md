# GG

Diario de juegos para Windows: lo que has jugado y qué te ha parecido, con nota
de 1 a 5 y un comentario. Los datos (año, estudio, sistemas, portada) vienen de
[IGDB](https://www.igdb.com).

- **Estados.** Cada juego está COMPLETADO, EN PROCESO, en DROP o en la WISHLIST.
  Solo se valoran los completados, y solo se comenta lo completado o en DROP.
  El inventario se abre en EN PROCESO y se filtra por estado y por año de
  salida; VALORACIÓN ordena solo en COMPLETADO.
- **Un mes EN PROCESO pasa a DROP.** El día 29 avisa con una notificación de
  Windows («SE VA A DROPEAR…») y el 30 lo pasa, siempre con un día entre una
  cosa y otra. Solo con GG abierta.
- **Precios de la wishlist.** En la ficha, los de España en Steam, GOG,
  Microsoft Store (versión de PC) y la eShop de Nintendo; y, según
  [GG.deals](https://gg.deals), la tienda de claves más barata, solo con claves
  que se activan en España (EU y GLOBAL). En el inventario, solo el más barato de todos. GG.deals pide una
  clave de su API, gratis, que se guarda cifrada como la de Twitch.
- **Búsqueda.** Solo juegos oficiales (con distribuidora y con votos o
  expectación en IGDB), sin DLC, expansiones ni mods, del más nuevo al más viejo.
- **Juegos sin salir.** Muestran su fecha (la primera en PC o Switch 2) y solo
  pueden ir a la wishlist. Al abrir GG se ponen al día las fechas de la wishlist.
- **Avisos de rebaja.** Con GG abierta, mira los precios de la wishlist al
  abrir, cada seis horas y al volver de suspender, y avisa con una notificación
  de Windows si bajan en Steam o en GG.deals (en claves, desde un 5 %).
- **Horas jugadas.** En la ficha, las que llevas en cada juego según tu
  biblioteca de Steam. Pide una clave de la API web de Steam y que los detalles
  de juegos del perfil sean públicos.
- **Avisos de estreno en Google Calendar.** Opcional, desde la wishlist. GG
  crea un calendario «GG» y pone un evento a las 8:00 el día que sale cada juego
  de la wishlist con fecha exacta, con un aviso al empezar.

- **Local.** El inventario vive en `%APPDATA%\GG\gg.db` (SQLite) y las portadas
  de tus juegos en `%APPDATA%\GG\portadas`, así que se ve igual sin internet.
- **IGDB** pide una aplicación de Twitch (gratis). La primera vez que busques,
  GG explica cómo crearla. El secreto se guarda cifrado con tu usuario de
  Windows (DPAPI).
- **Se actualiza sola** desde las releases de este repositorio: avisa en la
  cabecera y no descarga nada hasta que lo pulsas.

## Tus datos

GG no tiene servidor: todo se guarda en tu equipo, en `%APPDATA%GG`, y solo
habla con los servicios que usas.

- **IGDB, Steam, GG.deals, GOG, Microsoft y Nintendo**: GG les pide datos y
  precios de juegos. A IGDB y
  GG.deals les manda tus claves para identificarse; a ninguno le manda tu
  inventario. Si conectas tu cuenta de Steam, GG lee tu biblioteca para las
  horas jugadas.
- **Google Calendar**, solo si lo conectas: GG pide el permiso más corto que
  hay (`calendar.app.created`), que solo deja crear calendarios y tocar los que
  ha creado GG. No ve tus otros calendarios ni nada más de tu cuenta. Sube el
  título y la fecha de salida de los juegos de tu wishlist que tienen día
  exacto, y nada más. El permiso se guarda cifrado con tu usuario de Windows.
  Al desconectar, GG lo revoca; el calendario «GG» se queda en tu cuenta hasta
  que lo borres tú.
- Ninguno de estos datos se comparte con nadie más.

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
