/** Lo que GG sabe de un juego, venga de IGDB o de la estantería. */
export interface DatosJuego {
  /** El id del juego en IGDB. Es también la clave en la estantería. */
  igdbId: number
  titulo: string
  /** Año de la primera salida, si IGDB lo sabe. */
  anio: number | null
  /** Quién lo desarrolló (no quién lo distribuyó). */
  estudios: string[]
  plataformas: string[]
  /** El `image_id` de la portada en IGDB, o null si no tiene. */
  portadaId: string | null
}

/** Un juego apuntado: los datos y lo que te pareció. */
export interface JuegoApuntado extends DatosJuego {
  /** De 1 a 5, en redondeles enteros. */
  nota: number
  comentario: string
  /** Cuándo se apuntó, en ISO. */
  apuntado: string
  /** Última vez que se tocó la nota o el comentario, en ISO. */
  actualizado: string
}

/** Un resultado de búsqueda, con la nota si ya está en la estantería. */
export interface Resultado extends DatosJuego {
  nota: number | null
}

export interface EntradaApunte {
  datos: DatosJuego
  nota: number
  comentario: string
}

export type Orden = 'recientes' | 'nota' | 'anio' | 'titulo'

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
