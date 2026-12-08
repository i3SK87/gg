import { dinero } from './juegos'

/**
 * Los avisos de rebaja de la wishlist: qué cuenta como bajada y qué se dice.
 *
 * Se compara con el último precio visto, que se guarda siempre (también si
 * sube): así, cuando acaba una rebaja y vuelve otra, se avisa otra vez.
 */

export type Tienda = 'steam' | 'claves'

/**
 * Lo mínimo que tiene que bajar para avisar. En Steam, cualquier bajada: sus
 * precios solo se mueven con las rebajas. En las tiendas de claves el más
 * barato baila unos céntimos cada pocas horas: por debajo de un 5 % no se avisa.
 */
const MINIMO: Record<Tienda, number> = { steam: 0, claves: 0.05 }

/** Si de `antes` a `ahora` hay bajada que avisar (céntimos). Sin precio en alguno de los dos, no. */
export function esBajada(tienda: Tienda, antes: number | null, ahora: number | null): boolean {
  if (antes === null || ahora === null || antes <= 0) return false
  return ahora < antes && (antes - ahora) / antes >= MINIMO[tienda]
}

/** Lo que se guarda como último visto: si ahora no hay precio, se queda el de antes. */
export function siguienteVisto(antes: number | null, ahora: number | null): number | null {
  return ahora ?? antes
}

/** El aviso: «HADES II» y «STEAM: 24,50 € → 12,25 € (−50 %)». */
export function textoRebaja(
  titulo: string,
  tienda: Tienda,
  antes: number,
  ahora: number,
  moneda = 'EUR'
): { titulo: string; cuerpo: string } {
  const porcentaje = Math.round(((antes - ahora) / antes) * 100)
  const nombre = tienda === 'steam' ? 'STEAM' : 'GG.DEALS'
  return {
    titulo: `REBAJA · ${titulo.toUpperCase()}`,
    cuerpo: `${nombre}: ${dinero(antes, moneda)} → ${dinero(ahora, moneda)} (−${porcentaje} %)`
  }
}
