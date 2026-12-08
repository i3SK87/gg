import type { PrecioTienda } from '@shared/tipos'
import {
  type DondeSeVende,
  elegirGog,
  elegirNintendo,
  leerPreciosGog,
  leerPreciosMicrosoft,
  leerPreciosNintendo
} from '@shared/tiendas'

/**
 * Precios para España en GOG, Microsoft Store (versión de PC) y la eShop de
 * Nintendo. Son APIs públicas sin clave. Si una tienda falla, ese juego sale
 * sin ella y no se guarda, para volver a probar la próxima vez.
 */

type Pedir = typeof fetch

const VIGENCIA_MS = 60 * 60 * 1000
const CABECERAS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GG' }

export class PreciosTiendas {
  private guardados = new Map<number, { precios: PrecioTienda[]; hasta: number }>()

  constructor(
    private pedir: Pedir = fetch,
    private ahora: () => number = Date.now
  ) {}

  private async json(url: string): Promise<unknown> {
    const r = await this.pedir(url, { headers: CABECERAS })
    if (!r.ok) throw new Error(`${r.status}`)
    return r.json()
  }

  async de(juegos: Map<number, DondeSeVende>): Promise<Record<number, PrecioTienda[]>> {
    const fuera: Record<number, PrecioTienda[]> = {}
    const faltan: [number, DondeSeVende][] = []
    for (const [id, donde] of juegos) {
      const g = this.guardados.get(id)
      if (g && g.hasta > this.ahora()) fuera[id] = g.precios
      else faltan.push([id, donde])
    }
    if (!faltan.length) return fuera

    const precios = new Map<number, PrecioTienda[]>(faltan.map(([id]) => [id, []]))
    const fallidos = new Set<number>()
    const poner = (id: number, p: PrecioTienda): void => void precios.get(id)!.push(p)

    await Promise.all([
      this.gog(faltan, poner, fallidos),
      this.microsoft(faltan, poner, fallidos),
      this.nintendo(faltan, poner, fallidos)
    ])

    for (const [id] of faltan) {
      const lista = precios.get(id)!
      if (!fallidos.has(id)) this.guardados.set(id, { precios: lista, hasta: this.ahora() + VIGENCIA_MS })
      fuera[id] = lista
    }
    return fuera
  }

  private async gog(juegos: [number, DondeSeVende][], poner: (id: number, p: PrecioTienda) => void, fallidos: Set<number>): Promise<void> {
    const conGog = juegos.filter(([, d]) => d.gog.length)
    if (!conGog.length) return
    const ids = [...new Set(conGog.flatMap(([, d]) => d.gog.map((g) => g.id)))]
    const leidos = new Map<string, { final: number; inicial: number }>()
    try {
      for (let i = 0; i < ids.length; i += 50) {
        const q = new URLSearchParams({ ids: ids.slice(i, i + 50).join(','), countryCode: 'ES', currency: 'EUR' })
        for (const [k, v] of leerPreciosGog(await this.json(`https://api.gog.com/products/prices?${q}`))) leidos.set(k, v)
      }
    } catch {
      for (const [id] of conGog) fallidos.add(id)
      return
    }
    for (const [id, d] of conGog) {
      const vendido = d.gog.find((g) => leidos.has(g.id))
      if (vendido) {
        poner(id, { tienda: 'gog', ...leidos.get(vendido.id)!, moneda: 'EUR', url: vendido.url })
        continue
      }
      // El número que guarda IGDB puede ser de una edición retirada (The
      // Witcher 3 se vende ahora como «Remastered»): se busca por título.
      try {
        const q = new URLSearchParams({ query: `like:${d.titulo}`, productType: 'in:game,pack', countryCode: 'ES', currencyCode: 'EUR', locale: 'es-ES', limit: '10' })
        const elegido = elegirGog(await this.json(`https://catalog.gog.com/v1/catalog?${q}`), d.titulo)
        if (elegido) poner(id, { tienda: 'gog', final: elegido.final, inicial: elegido.inicial, moneda: 'EUR', url: elegido.url })
      } catch {
        fallidos.add(id)
      }
    }
  }

  private async microsoft(juegos: [number, DondeSeVende][], poner: (id: number, p: PrecioTienda) => void, fallidos: Set<number>): Promise<void> {
    const conMs = juegos.filter(([, d]) => d.microsoft.length)
    if (!conMs.length) return
    const ids = [...new Set(conMs.flatMap(([, d]) => d.microsoft))]
    const leidos = new Map<string, { final: number; inicial: number }>()
    try {
      for (let i = 0; i < ids.length; i += 20) {
        const q = new URLSearchParams({ bigIds: ids.slice(i, i + 20).join(','), market: 'ES', languages: 'es-es', fieldsTemplate: 'details' })
        for (const [k, v] of leerPreciosMicrosoft(await this.json(`https://displaycatalog.mp.microsoft.com/v7.0/products?${q}`))) leidos.set(k, v)
      }
    } catch {
      for (const [id] of conMs) fallidos.add(id)
      return
    }
    for (const [id, d] of conMs) {
      const vendido = d.microsoft.find((m) => leidos.has(m))
      if (vendido) poner(id, { tienda: 'microsoft', ...leidos.get(vendido)!, moneda: 'EUR', url: `https://apps.microsoft.com/detail/${vendido.toLowerCase()}?hl=es-ES&gl=ES` })
    }
  }

  private async nintendo(juegos: [number, DondeSeVende][], poner: (id: number, p: PrecioTienda) => void, fallidos: Set<number>): Promise<void> {
    const conSwitch = juegos.filter(([, d]) => d.nintendo !== null)
    if (!conSwitch.length) return
    // Nintendo no da números a IGDB: se busca cada juego por su título, de cuatro en cuatro.
    const fichas = new Map<number, { nsuid: string; url: string }>()
    for (let i = 0; i < conSwitch.length; i += 4) {
      await Promise.all(
        conSwitch.slice(i, i + 4).map(async ([id, d]) => {
          try {
            const q = new URLSearchParams({ q: d.titulo, fq: 'type:GAME', rows: '10', wt: 'json', fl: 'title,nsuid_txt,system_names_txt,url' })
            const f = elegirNintendo(await this.json(`https://searching.nintendo-europe.com/es/select?${q}`), d.titulo, d.nintendo!)
            if (f) fichas.set(id, f)
          } catch {
            fallidos.add(id)
          }
        })
      )
    }
    if (!fichas.size) return
    const nsuids = [...new Set([...fichas.values()].map((f) => f.nsuid))]
    const leidos = new Map<string, { final: number; inicial: number }>()
    try {
      for (let i = 0; i < nsuids.length; i += 50) {
        const q = new URLSearchParams({ country: 'ES', lang: 'es', ids: nsuids.slice(i, i + 50).join(',') })
        for (const [k, v] of leerPreciosNintendo(await this.json(`https://api.ec.nintendo.com/v1/price?${q}`))) leidos.set(k, v)
      }
    } catch {
      for (const id of fichas.keys()) fallidos.add(id)
      return
    }
    for (const [id, f] of fichas) {
      const p = leidos.get(f.nsuid)
      if (p) poner(id, { tienda: 'nintendo', ...p, moneda: 'EUR', url: f.url })
    }
  }
}

/** Las direcciones de tienda que se dejan abrir desde la ficha. */
export function enlaceDeTienda(url: string): boolean {
  return (
    /^https:\/\/www\.gog\.com\/es\/game\/[a-z0-9_]+$/i.test(url) ||
    /^https:\/\/apps\.microsoft\.com\/detail\/[a-z0-9]{12}\?hl=es-ES&gl=ES$/.test(url) ||
    /^https:\/\/www\.nintendo\.com\/es-es\/[\w%/.,()-]+$/.test(url)
  )
}
