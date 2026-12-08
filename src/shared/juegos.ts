import type { Estado, Filtro, JuegoApuntado, Orden } from './tipos'

export const NOTA_MIN = 1
export const NOTA_MAX = 5

/** Una nota válida es un entero del 1 al 5. */
export function notaValida(nota: unknown): nota is number {
  return typeof nota === 'number' && Number.isInteger(nota) && nota >= NOTA_MIN && nota <= NOTA_MAX
}

/** Los estados, en el orden en que salen en pantalla, con su nombre. */
export const ESTADOS: { id: Estado; nombre: string }[] = [
  { id: 'completado', nombre: 'COMPLETADO' },
  { id: 'pendiente', nombre: 'PENDIENTE' },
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
  if (estado === 'completado') return 'obligatoria'
  if (estado === 'wishlist') return 'ninguna'
  return 'opcional'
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
export function ordenar(juegos: readonly JuegoApuntado[], orden: Orden): JuegoApuntado[] {
  const copia = [...juegos]
  const porTitulo = (a: JuegoApuntado, b: JuegoApuntado): number => comparar(a.titulo, b.titulo)
  switch (orden) {
    case 'recientes':
      return copia.sort((a, b) => b.apuntado.localeCompare(a.apuntado) || porTitulo(a, b))
    case 'nota':
      // Los que no tienen nota, al final.
      return copia.sort((a, b) => (b.nota ?? 0) - (a.nota ?? 0) || porTitulo(a, b))
    case 'anio':
      // Los que no tienen año, al final.
      return copia.sort((a, b) => (b.anio ?? -Infinity) - (a.anio ?? -Infinity) || porTitulo(a, b))
    case 'titulo':
      return copia.sort(porTitulo)
  }
}

export function filtrar(juegos: readonly JuegoApuntado[], filtro: Filtro): JuegoApuntado[] {
  return filtro === 'todo' ? [...juegos] : juegos.filter((j) => j.estado === filtro)
}

/** «1 JUEGO», «38 JUEGOS». */
export function contarJuegos(n: number): string {
  return n === 1 ? '1 JUEGO' : `${n} JUEGOS`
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
