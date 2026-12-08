import type { DatosJuego, Estado, Filtro, FiltroAnio, JuegoApuntado, Orden, Salida } from './tipos'

export const NOTA_MIN = 1
export const NOTA_MAX = 5

/** Lo que ocupa el comentario más largo que había al ponerlo (08/12/2026). */
export const COMENTARIO_MAX = 68

/** Una nota válida es un entero del 1 al 5. */
export function notaValida(nota: unknown): nota is number {
  return typeof nota === 'number' && Number.isInteger(nota) && nota >= NOTA_MIN && nota <= NOTA_MAX
}

/** Los estados, en el orden en que salen en pantalla, con su nombre. */
export const ESTADOS: { id: Estado; nombre: string }[] = [
  { id: 'pendiente', nombre: 'EN PROCESO' },
  { id: 'completado', nombre: 'COMPLETADO' },
  { id: 'wishlist', nombre: 'WISHLIST' },
  { id: 'drop', nombre: 'DROP' }
]

export function estadoValido(x: unknown): x is Estado {
  return ESTADOS.some((e) => e.id === x)
}

export function nombreEstado(e: Estado): string {
  return ESTADOS.find((x) => x.id === e)?.nombre ?? e.toUpperCase()
}

/** Qué nota admite cada estado. */
export function notaPedida(estado: Estado): 'obligatoria' | 'opcional' | 'ninguna' {
  // Lo acabado se valora siempre; lo abandonado, si quieres.
  if (estado === 'completado') return 'obligatoria'
  return estado === 'drop' ? 'opcional' : 'ninguna'
}

/** Solo se comenta lo acabado o abandonado: ni la wishlist ni lo que está EN PROCESO. */
export function admiteComentario(estado: Estado): boolean {
  return estado === 'completado' || estado === 'drop'
}

/** Si esa nota vale para ese estado. */
export function notaPermitida(estado: Estado, nota: unknown): boolean {
  switch (notaPedida(estado)) {
    case 'obligatoria':
      return notaValida(nota)
    case 'ninguna':
      return nota === null
    case 'opcional':
      return nota === null || notaValida(nota)
  }
}

const comparar = new Intl.Collator('es', { sensitivity: 'base', numeric: true }).compare

/**
 * Ordena el inventario sin tocar la lista que le pasan. Cada criterio desempata
 * por título, para que el orden no baile entre una carga y otra.
 */
export function ordenar(
  juegos: readonly JuegoApuntado[],
  orden: Orden,
  /** Para ordenar por precio: el de la tarjeta, en céntimos, o null si no tiene. */
  precioDe: (j: JuegoApuntado) => number | null = () => null
): JuegoApuntado[] {
  const copia = [...juegos]
  const porTitulo = (a: JuegoApuntado, b: JuegoApuntado): number => comparar(a.titulo, b.titulo)
  // En los dos sentidos, lo que no tiene nota o fecha va al final.
  const porNota = (signo: number) => (a: JuegoApuntado, b: JuegoApuntado): number =>
    (a.nota === null ? 1 : 0) - (b.nota === null ? 1 : 0) || signo * ((a.nota ?? 0) - (b.nota ?? 0)) || porTitulo(a, b)
  // Lo que no tiene precio, al final en los dos sentidos.
  const porPrecio = (signo: number) => (a: JuegoApuntado, b: JuegoApuntado): number => {
    const x = precioDe(a)
    const y = precioDe(b)
    return (x === null ? 1 : 0) - (y === null ? 1 : 0) || signo * ((x ?? 0) - (y ?? 0)) || porTitulo(a, b)
  }
  const porFecha = (signo: number) => (a: JuegoApuntado, b: JuegoApuntado): number => {
    const x = claveDeFecha(a)
    const y = claveDeFecha(b)
    return (x === SIN_FECHA ? 1 : 0) - (y === SIN_FECHA ? 1 : 0) || signo * x.localeCompare(y) || porTitulo(a, b)
  }
  switch (orden) {
    case 'valoracion-mas':
      return copia.sort(porNota(-1))
    case 'valoracion-menos':
      return copia.sort(porNota(1))
    case 'fecha':
      return copia.sort(porFecha(-1))
    case 'a-z':
      return copia.sort(porTitulo)
    case 'z-a':
      return copia.sort((a, b) => porTitulo(b, a))
    case 'precio-menos':
      return copia.sort(porPrecio(1))
    case 'precio-mas':
      return copia.sort(porPrecio(-1))
  }
}

/** La fecha para ordenar: «TBD» arriba, después la fecha o el año, y sin nada al final. */
const SIN_FECHA = '0000-00-00'
function claveDeFecha(d: DatosJuego): string {
  if (d.salida?.precision === 'tbd') return '9999-99-99'
  return d.salida?.fecha ?? (d.anio !== null ? `${d.anio}-12-31` : SIN_FECHA)
}

/**
 * Los resultados de búsqueda, del más nuevo al más viejo. Los que aún no
 * tienen fecha («TBD») van arriba, y los que IGDB no fecha, al final.
 */
export function porFechaDeSalida<T extends DatosJuego>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => claveDeFecha(b).localeCompare(claveDeFecha(a)) || comparar(a.titulo, b.titulo))
}

export function filtrar(juegos: readonly JuegoApuntado[], filtro: Filtro): JuegoApuntado[] {
  return filtro === 'todo' ? [...juegos] : juegos.filter((j) => j.estado === filtro)
}

/** El año de salida de un juego, o null si aún no tiene fecha (TBA). */
export function anioDeSalida(d: DatosJuego): number | null {
  if (d.salida?.precision === 'tbd') return null
  if (d.salida?.fecha) return Number(d.salida.fecha.slice(0, 4))
  return d.anio
}

/** Los años que hay en una lista, para elegir: TBA arriba y luego del más nuevo al más viejo. */
export function aniosDe(juegos: readonly DatosJuego[]): (number | 'tba')[] {
  const anios = new Set<number>()
  let tba = false
  for (const j of juegos) {
    const a = anioDeSalida(j)
    if (a === null) tba = true
    else anios.add(a)
  }
  return [...(tba ? (['tba'] as const) : []), ...[...anios].sort((a, b) => b - a)]
}

/** Los juegos de ese año de salida. */
export function filtrarPorAnio<T extends DatosJuego>(juegos: readonly T[], anio: FiltroAnio): T[] {
  if (anio === 'todos') return [...juegos]
  return juegos.filter((j) => (anio === 'tba' ? anioDeSalida(j) === null : anioDeSalida(j) === anio))
}

/** «1 JUEGO», «38 JUEGOS». */
export function contarJuegos(n: number): string {
  return n === 1 ? '1 JUEGO' : `${n} JUEGOS`
}

/** Hoy en AAAA-MM-DD, en hora local. */
export function hoy(ahora = new Date()): string {
  const d = new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60000)
  return d.toISOString().slice(0, 10)
}

/** Si un juego aún no ha salido: fecha posterior a hoy, o sin fecha («TBD»). */
export function noHaSalido(salida: Salida | null | undefined, diaDeHoy = hoy()): boolean {
  if (!salida) return false
  if (salida.precision === 'tbd') return true
  return salida.fecha !== null && salida.fecha > diaDeHoy
}

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']

/** «19 NOV 2026», «NOV 2026», «T3 2027», «2028», «SIN FECHA». */
export function textoSalida(s: Salida): string {
  if (s.precision === 'tbd' || !s.fecha) return 'TBA'
  const [a, m, d] = s.fecha.split('-').map(Number)
  switch (s.precision) {
    case 'dia':
      return `${d} ${MESES[m - 1]} ${a}`
    case 'mes':
      return `${MESES[m - 1]} ${a}`
    case 'anio':
      return String(a)
    default:
      return `${s.precision.toUpperCase()} ${a}`
  }
}

/** «24,50 €», a partir de céntimos. */
export function dinero(centimos: number, moneda = 'EUR'): string {
  try {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency: moneda }).format(centimos / 100)
  } catch {
    return `${(centimos / 100).toFixed(2).replace('.', ',')} ${moneda}`
  }
}

/** La dirección de una portada de IGDB. `t_cover_big_2x` son 528 × 748. */
export function urlPortada(imageId: string): string {
  return `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${imageId}.jpg`
}
