import type { PrecioSteam } from '@shared/tipos'

/**
 * Precios de la tienda de Steam de España. La consulta es pública y no pide
 * claves; con `filters=price_overview` admite muchos juegos de una vez. Los
 * precios se guardan en memoria una hora para no preguntar en cada pantalla.
 */

type Pedir = typeof fetch

const URL = 'https://store.steampowered.com/api/appdetails'
const VIGENCIA_MS = 60 * 60 * 1000
/** Steam corta las consultas muy largas: de 50 en 50 va sobrado. */
const TANDA = 50

interface RespuestaSteam {
  success?: boolean
  data?: { price_overview?: { currency?: string; initial?: number; final?: number; discount_percent?: number } } | unknown[]
}

/** Lee lo que Steam dice de un juego. */
export function leerPrecio(steamId: number, r: RespuestaSteam | undefined): PrecioSteam {
  const p = r?.success && r.data && !Array.isArray(r.data) ? r.data.price_overview : undefined
  if (!p || typeof p.final !== 'number') return { tipo: 'sin-precio', steamId }
  return {
    tipo: 'precio',
    steamId,
    moneda: p.currency || 'EUR',
    final: p.final,
    inicial: typeof p.initial === 'number' ? p.initial : p.final,
    descuento: typeof p.discount_percent === 'number' ? p.discount_percent : 0
  }
}

export class ErrorSteam extends Error {}

export class PreciosSteam {
  private guardados = new Map<number, { precio: PrecioSteam; hasta: number }>()

  constructor(
    private pedir: Pedir = fetch,
    private ahora: () => number = Date.now
  ) {}

  async de(steamIds: number[]): Promise<Map<number, PrecioSteam>> {
    const fuera = new Map<number, PrecioSteam>()
    const faltan: number[] = []
    for (const id of new Set(steamIds)) {
      const g = this.guardados.get(id)
      if (g && g.hasta > this.ahora()) fuera.set(id, g.precio)
      else faltan.push(id)
    }
    for (let i = 0; i < faltan.length; i += TANDA) {
      const tanda = faltan.slice(i, i + TANDA)
      const q = new URLSearchParams({ appids: tanda.join(','), cc: 'es', l: 'spanish', filters: 'price_overview' })
      let r: Response
      try {
        r = await this.pedir(`${URL}?${q}`)
      } catch {
        throw new ErrorSteam('SIN CONEXIÓN CON STEAM.')
      }
      if (!r.ok) throw new ErrorSteam(`STEAM HA FALLADO (${r.status}).`)
      const datos = ((await r.json()) ?? {}) as Record<string, RespuestaSteam>
      for (const id of tanda) {
        const precio = leerPrecio(id, datos[String(id)])
        this.guardados.set(id, { precio, hasta: this.ahora() + VIGENCIA_MS })
        fuera.set(id, precio)
      }
    }
    return fuera
  }
}
