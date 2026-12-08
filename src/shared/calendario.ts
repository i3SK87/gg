import type { JuegoApuntado } from './tipos'

/**
 * Los estrenos de la wishlist, como eventos de Google Calendar.
 *
 * Es para que el móvil avise el día que sale un juego que se quiere, aunque el
 * PC esté apagado: los avisos los dispara Google, así que basta con que los
 * eventos estén allí con su recordatorio puesto.
 *
 * Solo suben los juegos con día exacto de salida: «2028» o «T3 2027» no dicen
 * qué día avisar. Cuando IGDB concrete el día, la siguiente pasada lo sube.
 *
 * Aquí está lo que no habla con nadie; la red está en `src/main/calendario.ts`.
 * Calcado del calendario de las programadas de BONK.
 */

/**
 * La hora del evento, que es también la del aviso. No es de día entero porque
 * Google solo deja recordatorios antes del comienzo, y el de un evento de día
 * entero empieza a medianoche.
 */
export const HORA_DEL_AVISO = '08:00'
const DURACION_MIN = 30

/** Un aviso, al empezar el evento: las 8:00 del día del estreno. */
export const RECORDATORIOS_MIN = [0]

/** Marca los eventos como de GG, para no tocar nunca uno que no sea suyo. */
export const MARCA = 'gg'

export interface EventoDeCalendario {
  id: string
  summary: string
  description: string
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  /** No ocupa la agenda. */
  transparency: 'transparent'
  reminders: { useDefault: false; overrides: Array<{ method: 'popup'; minutes: number }> }
  extendedProperties: { private: { gg: string; firma: string } }
}

/**
 * El id del evento, sacado del juego y del día: el mismo juego el mismo día es
 * siempre el mismo evento. Google pide minúsculas de la «a» a la «v» y cifras;
 * «gg» y «d» están dentro.
 */
export function idDeEvento(igdbId: number, fecha: string): string {
  return `${MARCA}${igdbId}d${fecha.replace(/-/g, '')}`
}

function masMinutos(hora: string, minutos: number): string {
  const [h, m] = hora.split(':').map(Number)
  const total = h * 60 + m + minutos
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** Un resumen de lo que importa del evento: decide si hay que volver a subirlo. */
function firmaDe(partes: string[]): string {
  let h = 5381
  const texto = partes.join('\u0001')
  for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0
  return h.toString(36)
}

export function eventoDeEstreno(j: Pick<JuegoApuntado, 'igdbId' | 'titulo'>, fecha: string, zona: string): EventoDeCalendario {
  const summary = `Sale hoy: ${j.titulo}`
  const description = 'Está en tu wishlist de GG.\n\nLo pone GG: si lo quitas de la wishlist, el aviso se va solo.'
  const inicio = `${fecha}T${HORA_DEL_AVISO}:00`
  const fin = `${fecha}T${masMinutos(HORA_DEL_AVISO, DURACION_MIN)}:00`
  return {
    id: idDeEvento(j.igdbId, fecha),
    summary,
    description,
    start: { dateTime: inicio, timeZone: zona },
    end: { dateTime: fin, timeZone: zona },
    transparency: 'transparent',
    reminders: {
      useDefault: false,
      overrides: RECORDATORIOS_MIN.map((minutes) => ({ method: 'popup' as const, minutes }))
    },
    extendedProperties: {
      private: { gg: '1', firma: firmaDe([summary, description, inicio, fin, zona, RECORDATORIOS_MIN.join(',')]) }
    }
  }
}

/**
 * Lo que tiene que haber en el calendario: los juegos de la wishlist con día
 * exacto de salida, de hoy en adelante. El de hoy se queda: es justo el aviso
 * de las ocho.
 */
export function eventosDeseados(juegos: readonly JuegoApuntado[], hoy: string, zona: string): EventoDeCalendario[] {
  const salida: EventoDeCalendario[] = []
  for (const j of juegos) {
    const fecha = j.salida?.precision === 'dia' ? j.salida.fecha : null
    if (j.estado !== 'wishlist' || !fecha || fecha < hoy) continue
    salida.push(eventoDeEstreno(j, fecha, zona))
  }
  return salida
}

/** Lo que hay en Google: su id, su firma (null si no es de GG) y su día. */
export interface EventoSubido {
  id: string
  firma: string | null
  fecha: string
}

export interface Cambios {
  crear: EventoDeCalendario[]
  cambiar: EventoDeCalendario[]
  borrar: string[]
}

/**
 * Qué hay que tocar para que el calendario diga lo que dice GG. Solo se borra
 * de hoy en adelante y solo lo que lleva la marca de GG: lo apuntado a mano en
 * ese calendario no se toca.
 */
export function cambiosPendientes(deseados: EventoDeCalendario[], subidos: EventoSubido[], hoy: string): Cambios {
  const porId = new Map(subidos.map((e) => [e.id, e]))
  const quedan = new Set(deseados.map((e) => e.id))
  const crear: EventoDeCalendario[] = []
  const cambiar: EventoDeCalendario[] = []
  for (const evento of deseados) {
    const subido = porId.get(evento.id)
    if (!subido) crear.push(evento)
    else if (subido.firma !== evento.extendedProperties.private.firma) cambiar.push(evento)
  }
  const borrar = subidos.filter((e) => e.firma != null && e.fecha >= hoy && !quedan.has(e.id)).map((e) => e.id)
  return { crear, cambiar, borrar }
}
