/** Lo que GG sabe de un juego, venga de IGDB o del inventario. */
export interface DatosJuego {
  /** El id del juego en IGDB. Es también la clave en el inventario. */
  igdbId: number
  titulo: string
  /** Año de la primera salida, si IGDB lo sabe. */
  anio: number | null
  /** Quién lo desarrolló (no quién lo distribuyó). */
  estudios: string[]
  /** Quién lo distribuyó. */
  distribuidoras: string[]
  plataformas: string[]
  /** El `image_id` de la portada en IGDB, o null si no tiene. */
  portadaId: string | null
  /** Cuándo sale (o salió) en PC o Switch 2; null si IGDB no da fechas. */
  salida: Salida | null
}

/**
 * Una fecha de salida con la precisión que da IGDB. `fecha` es AAAA-MM-DD
 * (para mes, trimestre o año, el día que pone IGDB, que suele ser el último
 * del periodo); null si no hay fecha («TBD»).
 */
export interface Salida {
  fecha: string | null
  precision: 'dia' | 'mes' | 't1' | 't2' | 't3' | 't4' | 'anio' | 'tbd'
}

/** En qué punto está un juego. */
export type Estado = 'completado' | 'pendiente' | 'wishlist' | 'drop'

/** Lo que se ve en el inventario: todo, o un estado. */
export type Filtro = 'todo' | Estado

/** Un juego apuntado: los datos y lo que te pareció. */
export interface JuegoApuntado extends DatosJuego {
  estado: Estado
  /**
   * De 1 a 5, en redondeles enteros. Obligatoria si está completado, opcional
   * pendiente o en drop, y nunca en la wishlist.
   */
  nota: number | null
  comentario: string
  /** Cuándo se apuntó, en ISO. */
  apuntado: string
  /** Última vez que se tocó la nota o el comentario, en ISO. */
  actualizado: string
}

/** Cómo está apuntado un juego, para marcarlo en la búsqueda. */
export interface Apunte {
  estado: Estado
  nota: number | null
}

/** Un resultado de búsqueda, con su apunte si ya está en el inventario. */
export interface Resultado extends DatosJuego {
  apunte: Apunte | null
}

export interface EntradaApunte {
  datos: DatosJuego
  estado: Estado
  nota: number | null
  comentario: string
}

/**
 * El precio de un juego en la tienda de Steam de España.
 * - precio: a la venta; céntimos, y el descuento en tanto por cien.
 * - sin-precio: está en Steam, pero no se vende (gratis, retirado o sin salir).
 * - no-esta: IGDB no lo tiene en Steam.
 */
export type PrecioSteam =
  | { tipo: 'precio'; steamId: number; moneda: string; final: number; inicial: number; descuento: number }
  | { tipo: 'sin-precio'; steamId: number }
  | { tipo: 'no-esta' }

/** Por defecto, por fecha (lo más nuevo arriba); los demás, en sus dos sentidos. */
export type Orden = 'fecha' | 'valoracion-mas' | 'valoracion-menos' | 'a-z' | 'z-a'

/** El año de salida por el que se filtra: uno, los que aún no tienen fecha, o todos. */
export type FiltroAnio = number | 'tba' | 'todos'

export interface EstadoIgdb {
  /** Si hay identificador y secreto guardados. */
  configurado: boolean
  clientId: string
}

export interface EstadoActualizacion {
  /** «disponible» espera a que se pulse: no se baja nada hasta entonces. */
  fase: 'ociosa' | 'disponible' | 'descargando' | 'lista' | 'error'
  version: string | null
  /** De 0 a 100 mientras se descarga. */
  porcentaje: number
  mensaje: string | null
}

/**
 * El precio más bajo en tiendas de claves (G2A, Instant Gaming, Gamivo…)
 * según GG.deals, solo con claves que se activan en España (región `es`:
 * EU y GLOBAL). Céntimos.
 * - precio: hay ofertas; el precio es el de la más barata.
 * - sin-ofertas: GG.deals tiene el juego, pero ninguna tienda de claves lo vende.
 * - no-esta: no está en Steam, o GG.deals no lo tiene.
 */
/** De GG.deals: lo más barato en tiendas de claves. */
export type PrecioClaves =
  | { tipo: 'precio'; actual: number; moneda: string; url: string }
  | { tipo: 'sin-ofertas'; url: string }
  | { tipo: 'no-esta' }

export type TiendaOficial = 'gog' | 'microsoft' | 'nintendo'

/** El precio en una tienda oficial: GOG, Microsoft Store o la eShop de Nintendo. */
export interface PrecioTienda {
  tienda: TiendaOficial
  /** En céntimos. */
  final: number
  inicial: number
  moneda: string
  url: string
}

export interface EstadoGgDeals {
  /** Si hay clave guardada. */
  configurado: boolean
}

/** Los avisos de estreno en Google Calendar. */
export interface EstadoCalendario {
  /** «sin-credenciales»: falta `google-oauth.json` en la carpeta de datos. */
  fase: 'sin-credenciales' | 'desconectado' | 'conectando' | 'sincronizando' | 'al-dia' | 'error'
  /** Cuántos estrenos hay en el calendario. */
  eventos: number
  mensaje: string | null
  /** Mientras se espera el permiso: el enlace de Google, por si el navegador no se abrió. */
  enlace: string | null
}

/** Si está conectada la cuenta de Steam para las horas jugadas. */
export interface EstadoCuentaSteam {
  configurado: boolean
}

/** Las horas jugadas a un juego, de tu biblioteca de Steam. */
export type HorasJugadas =
  | { tipo: 'horas'; minutos: number }
  /** Está en Steam, pero no en tu biblioteca. */
  | { tipo: 'no-lo-tienes' }
  /** No está en Steam (de Switch 2 o de Epic, por ejemplo). */
  | { tipo: 'no-esta' }
  /** Está en Steam, pero la cuenta de Steam no está conectada. */
  | { tipo: 'sin-conectar' }
