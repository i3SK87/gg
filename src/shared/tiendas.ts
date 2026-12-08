import type { PrecioClaves, PrecioSteam, PrecioTienda, TiendaOficial } from './tipos'

/**
 * Precios en las tiendas oficiales de PC y Switch: GOG, Microsoft Store y la
 * eShop de Nintendo. Aquí solo se lee lo que contestan; pedirlo va en
 * `src/main/tiendas.ts`. Epic no tiene API pública.
 */

export const NOMBRE_TIENDA: Record<TiendaOficial, string> = {
  gog: 'GOG',
  microsoft: 'MS STORE',
  nintendo: 'ESHOP'
}

/** Dónde se vende un juego según IGDB. */
export interface DondeSeVende {
  titulo: string
  gog: { id: string; url: string }[]
  microsoft: string[]
  /** La consola de Nintendo más nueva en la que sale, si sale en alguna. */
  nintendo: 'switch2' | 'switch' | null
}

export const PLATAFORMA_SWITCH = 130
export const PLATAFORMA_SWITCH2 = 508
const FUENTE_GOG = 5
const FUENTE_MICROSOFT = 11

export function consultaTiendas(ids: number[]): string {
  return `fields name,platforms,external_games.uid,external_games.url,external_games.external_game_source; where id = (${ids.join(',')}); limit ${ids.length};`
}

export interface TiendasIgdb {
  id: number
  name?: string
  platforms?: number[]
  external_games?: { uid?: string; url?: string; external_game_source?: number }[]
}

const SLUG_GOG = /^https?:\/\/www\.gog\.com\/(?:[a-z]{2}\/)?game\/([a-z0-9_]+)/i

export function dondeSeVende(j: TiendasIgdb): DondeSeVende {
  const gog: DondeSeVende['gog'] = []
  const microsoft: string[] = []
  for (const e of j.external_games ?? []) {
    if (!e.uid) continue
    if (e.external_game_source === FUENTE_GOG) {
      const m = SLUG_GOG.exec(e.url ?? '')
      if (m && /^\d+$/.test(e.uid)) gog.push({ id: e.uid, url: `https://www.gog.com/es/game/${m[1]}` })
    } else if (e.external_game_source === FUENTE_MICROSOFT && /^[A-Z0-9]{12}$/i.test(e.uid) && !microsoft.includes(e.uid)) {
      microsoft.push(e.uid.toUpperCase())
    }
  }
  const p = j.platforms ?? []
  return {
    titulo: j.name ?? '',
    gog,
    microsoft,
    nintendo: p.includes(PLATAFORMA_SWITCH2) ? 'switch2' : p.includes(PLATAFORMA_SWITCH) ? 'switch' : null
  }
}

function normal(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[\u0300-\u036f™®©]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Si un título de tienda es ese juego: igual, o con una coletilla tras un
 * guion («— Remastered», «– Nintendo Switch 2 Edition»). «Hades II» no es «Hades».
 */
export function mismoJuego(buscado: string, encontrado: string): boolean {
  const b = normal(buscado)
  if (!b) return false
  return normal(encontrado) === b || normal(encontrado.split(/\s[—–-]\s/)[0]) === b
}

function centimos(x: unknown): number | null {
  const n = typeof x === 'number' ? x : typeof x === 'string' ? Number.parseFloat(x.replace(',', '.')) : NaN
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}

export interface Importe {
  final: number
  inicial: number
}

/** La respuesta de `api.gog.com/products/prices`: precios en céntimos («3549 EUR»). */
export function leerPreciosGog(cuerpo: unknown): Map<string, Importe> {
  const fuera = new Map<string, Importe>()
  const items = (cuerpo as { _embedded?: { items?: unknown[] } })?._embedded?.items ?? []
  for (const it of items as { _links?: { self?: { href?: string } }; _embedded?: { prices?: { currency?: { code?: string }; basePrice?: string; finalPrice?: string }[] } }[]) {
    const id = /products\/(\d+)\/prices/.exec(it?._links?.self?.href ?? '')?.[1]
    const p = it?._embedded?.prices?.find((x) => x.currency?.code === 'EUR')
    const final = Number.parseInt(p?.finalPrice ?? '', 10)
    const inicial = Number.parseInt(p?.basePrice ?? '', 10)
    if (id && Number.isFinite(final) && final > 0) fuera.set(id, { final, inicial: Number.isFinite(inicial) && inicial >= final ? inicial : final })
  }
  return fuera
}

/** El primer resultado del catálogo de GOG que sea ese juego (o una edición suya) y tenga precio. */
export function elegirGog(cuerpo: unknown, titulo: string): (Importe & { url: string }) | null {
  const productos = (cuerpo as { products?: unknown[] })?.products ?? []
  for (const p of productos as { title?: string; storeLink?: string; price?: { finalMoney?: { amount?: string }; baseMoney?: { amount?: string } } }[]) {
    if (!p?.title || !mismoJuego(titulo, p.title)) continue
    const final = centimos(p.price?.finalMoney?.amount)
    const inicial = centimos(p.price?.baseMoney?.amount)
    const slug = SLUG_GOG.exec(p.storeLink ?? '')?.[1]
    if (final && slug) return { final, inicial: inicial && inicial >= final ? inicial : final, url: `https://www.gog.com/es/game/${slug}` }
  }
  return null
}

/** Microsoft Store: el precio de compra para PC (Windows.Desktop), en euros. */
export function leerPreciosMicrosoft(cuerpo: unknown): Map<string, Importe> {
  const fuera = new Map<string, Importe>()
  type Disponible = {
    Actions?: string[]
    Conditions?: { ClientConditions?: { AllowedPlatforms?: { PlatformName?: string }[] } }
    OrderManagementData?: { Price?: { CurrencyCode?: string; ListPrice?: number; MSRP?: number } }
  }
  const productos = (cuerpo as { Products?: unknown[] })?.Products ?? []
  for (const p of productos as { ProductId?: string; DisplaySkuAvailabilities?: { Availabilities?: Disponible[] }[] }[]) {
    let mejor: Importe | null = null
    for (const s of p?.DisplaySkuAvailabilities ?? []) {
      for (const a of s?.Availabilities ?? []) {
        const precio = a?.OrderManagementData?.Price
        const pc = (a?.Conditions?.ClientConditions?.AllowedPlatforms ?? []).some((x) => x.PlatformName === 'Windows.Desktop')
        if (!a?.Actions?.includes('Purchase') || !pc || precio?.CurrencyCode !== 'EUR') continue
        const final = centimos(precio.ListPrice)
        const inicial = centimos(precio.MSRP)
        if (!final || !inicial) continue
        if (!mejor || inicial > mejor.inicial) mejor = { final, inicial: Math.max(inicial, final) }
      }
    }
    if (p?.ProductId && mejor) fuera.set(p.ProductId.toUpperCase(), mejor)
  }
  return fuera
}

/** De la búsqueda de Nintendo España, la ficha de ese juego en la consola buena. */
export function elegirNintendo(cuerpo: unknown, titulo: string, consola: 'switch2' | 'switch'): { nsuid: string; url: string } | null {
  const docs = ((cuerpo as { response?: { docs?: unknown[] } })?.response?.docs ?? []) as {
    title?: string
    nsuid_txt?: string[]
    system_names_txt?: string[]
    url?: string
  }[]
  const de = (sistema: string): { nsuid: string; url: string } | null => {
    for (const d of docs) {
      const nsuid = d?.nsuid_txt?.[0]
      if (!d?.title || !nsuid || !/^\d+$/.test(nsuid) || !d.system_names_txt?.includes(sistema) || !mismoJuego(titulo, d.title)) continue
      if (!/^\/es-es\/[\w%/.,()-]+$/.test(d.url ?? '')) continue
      return { nsuid, url: `https://www.nintendo.com${d.url}` }
    }
    return null
  }
  // Switch 2 juega a lo de Switch: si no hay versión de Switch 2, vale la otra.
  return consola === 'switch2' ? (de('Nintendo Switch 2') ?? de('Nintendo Switch')) : de('Nintendo Switch')
}

/** La API de precios de Nintendo: el normal y, si hay rebaja, el rebajado. */
export function leerPreciosNintendo(cuerpo: unknown): Map<string, Importe> {
  const fuera = new Map<string, Importe>()
  const precios = (cuerpo as { prices?: unknown[] })?.prices ?? []
  for (const p of precios as { title_id?: number | string; sales_status?: string; regular_price?: { currency?: string; raw_value?: string }; discount_price?: { raw_value?: string } }[]) {
    if (p?.sales_status !== 'onsale' || p.regular_price?.currency !== 'EUR') continue
    const inicial = centimos(p.regular_price.raw_value)
    const rebajado = centimos(p.discount_price?.raw_value)
    if (!inicial) continue
    fuera.set(String(p.title_id), { final: rebajado && rebajado < inicial ? rebajado : inicial, inicial })
  }
  return fuera
}

/** El precio más barato de todos los que se saben, para el inventario. */
export function masBarato(
  steam: PrecioSteam | undefined,
  claves: PrecioClaves | undefined,
  tiendas: PrecioTienda[] | undefined
): { rotulo: string; final: number; inicial: number; moneda: string } | null {
  const opciones: { rotulo: string; final: number; inicial: number; moneda: string }[] = []
  if (steam?.tipo === 'precio' && steam.final > 0) opciones.push({ rotulo: 'STEAM', final: steam.final, inicial: steam.inicial, moneda: steam.moneda })
  for (const t of tiendas ?? []) opciones.push({ rotulo: NOMBRE_TIENDA[t.tienda], final: t.final, inicial: t.inicial, moneda: t.moneda })
  if (claves?.tipo === 'precio') opciones.push({ rotulo: 'GG.DEALS', final: claves.actual, inicial: claves.actual, moneda: claves.moneda })
  // En empate gana la primera: las tiendas oficiales antes que las de claves.
  return opciones.reduce<(typeof opciones)[number] | null>((a, b) => (a === null || b.final < a.final ? b : a), null)
}

/**
 * Si está en oferta: el precio más barato, el que sale en la tarjeta, está rebajado.
 * Si lo más barato es una clave (sin precio de antes), no cuenta.
 */
export function enOferta(steam: PrecioSteam | undefined, claves: PrecioClaves | undefined, tiendas: PrecioTienda[] | undefined): boolean {
  const mejor = masBarato(steam, claves, tiendas)
  return mejor !== null && mejor.inicial > mejor.final
}
