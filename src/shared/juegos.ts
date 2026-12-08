import type { JuegoApuntado, Orden } from './tipos'

export const NOTA_MIN = 1
export const NOTA_MAX = 5

/** Una nota válida es un entero del 1 al 5. */
export function notaValida(nota: unknown): nota is number {
  return typeof nota === 'number' && Number.isInteger(nota) && nota >= NOTA_MIN && nota <= NOTA_MAX
}

const comparar = new Intl.Collator('es', { sensitivity: 'base', numeric: true }).compare

/**
 * Ordena la estantería sin tocar la lista que le pasan. Cada criterio desempata
 * por título, para que el orden no baile entre una carga y otra.
 */
export function ordenar(juegos: readonly JuegoApuntado[], orden: Orden): JuegoApuntado[] {
  const copia = [...juegos]
  const porTitulo = (a: JuegoApuntado, b: JuegoApuntado): number => comparar(a.titulo, b.titulo)
  switch (orden) {
    case 'recientes':
      return copia.sort((a, b) => b.apuntado.localeCompare(a.apuntado) || porTitulo(a, b))
    case 'nota':
      return copia.sort((a, b) => b.nota - a.nota || porTitulo(a, b))
    case 'anio':
      // Los que no tienen año, al final.
      return copia.sort((a, b) => (b.anio ?? -Infinity) - (a.anio ?? -Infinity) || porTitulo(a, b))
    case 'titulo':
      return copia.sort(porTitulo)
  }
}

/** «1 JUEGO», «38 JUEGOS». */
export function contarJuegos(n: number): string {
  return n === 1 ? '1 JUEGO' : `${n} JUEGOS`
}

/** La dirección de una portada de IGDB. `t_cover_big_2x` son 528 × 748. */
export function urlPortada(imageId: string): string {
  return `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${imageId}.jpg`
}
