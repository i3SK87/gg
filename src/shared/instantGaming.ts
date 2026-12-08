/**
 * Instant Gaming, sin API: su mapa del sitio (público, lo anuncia su
 * robots.txt) da todos los productos, con el título y la plataforma en la
 * dirección («…/es/13290-comprar-hades-ii-pc-steam/»), y cada ficha trae el
 * precio, el de antes, si hay existencias y en qué países se activa la clave.
 * Aquí solo se lee; pedirlo va en `src/main/instantGaming.ts`.
 */

export interface ProductoIg {
  id: number
  /** Lo que va tras «comprar-»: título y plataforma. */
  slug: string
}

export const RAIZ_IG = 'https://www.instant-gaming.com/es/'

export function urlDe(p: ProductoIg): string {
  return `${RAIZ_IG}${p.id}-comprar-${p.slug}/`
}

/** Solo abre fichas de Instant Gaming en España. */
export function esUrlIg(url: string): boolean {
  return /^https:\/\/www\.instant-gaming\.com\/es\/\d+-comprar-[a-z0-9-]+\/$/.test(url)
}

/** Del índice del mapa, los trozos de productos en español. */
export function mapasDeProductos(indice: string): string[] {
  const fuera: string[] = []
  for (const m of indice.matchAll(/<loc>(https:\/\/www\.instant-gaming\.com\/sitemap_ig_products_es(?:_\d+)?\.xml)<\/loc>/g)) fuera.push(m[1])
  return fuera
}

/** De un trozo del mapa, sus productos. */
export function leerMapa(xml: string): ProductoIg[] {
  const fuera: ProductoIg[] = []
  for (const m of xml.matchAll(/<loc>https:\/\/www\.instant-gaming\.com\/es\/(\d+)-comprar-([a-z0-9-]+)\/<\/loc>/g)) {
    fuera.push({ id: Number(m[1]), slug: m[2] })
  }
  return fuera
}

/** Un título como lo escribe Instant Gaming: «S.T.A.L.K.E.R. 2» → «s-t-a-l-k-e-r-2». */
export function slugsDeTitulo(titulo: string): string[] {
  const limpio = titulo
    .normalize('NFD')
    .replace(/[̀-ͯ™®©]/g, '')
    .toLowerCase()
  const trozos = (t: string): string =>
    t
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .join('-')
  // «Assassin's Creed»: unas veces «assassin-s-creed» y otras «assassins-creed».
  return [...new Set([trozos(limpio), trozos(limpio.replace(/['’]/g, ''))])].filter(Boolean)
}

/**
 * Lo que puede ir tras el título: solo plataforma, tienda y región. Las de
 * varias palabras se juntan antes («switch-2» → «switch2»), para que un «2»
 * suelto no se tome por plataforma: «hades-2-pc» no es «Hades».
 */
const JUNTAR: [RegExp, string][] = [
  [/(^|-)switch-2(?=-|$)/g, '$1switch2'],
  [/(^|-)series-x-s(?=-|$)/g, '$1seriesxs'],
  [/(^|-)xbox-one(?=-|$)/g, '$1xboxone'],
  [/(^|-)windows-1[01](?=-|$)/g, '$1windows'],
  [/(^|-)us-canada(?=-|$)/g, '$1uscanada'],
  [/(^|-)us-ca(?=-|$)/g, '$1uscanada'],
  [/(^|-)latin-america(?=-|$)/g, '$1latinamerica'],
  [/(^|-)estados-unidos(?=-|$)/g, '$1usa'],
  [/(^|-)battle-net(?=-|$)/g, '$1battlenet'],
  [/(^|-)epic-games(?=-|$)/g, '$1epic'],
  [/(^|-)ubisoft-connect(?=-|$)/g, '$1ubisoft'],
  [/(^|-)ea-app(?=-|$)/g, '$1ea'],
  [/(^|-)microsoft-store(?=-|$)/g, '$1microsoft'],
  [/(^|-)nintendo-eshop(?=-|$)/g, '$1eshop']
]
const PLATAFORMA = new Set([
  'pc', 'mac', 'juego', 'steam', 'epic', 'gog', 'ubisoft', 'ea', 'origin', 'battlenet', 'rockstar', 'microsoft',
  'xbox', 'xboxone', 'seriesxs', 'windows', 'switch', 'switch2', 'eshop', 'europe', 'global', 'uscanada', 'latinamerica', 'usa'
])
/** Regiones donde la clave no se activa en España: ni se miran. */
const FUERA_DE_EUROPA = ['uscanada', 'latinamerica', 'usa']

function plataformaDe(resto: string): string[] | null {
  let r = resto
  for (const [re, por] of JUNTAR) r = r.replace(re, por)
  const t = r.split('-').filter(Boolean)
  return t.length && t.every((x) => PLATAFORMA.has(x)) ? t : null
}

/**
 * Las fichas de ese juego para la consola en que lo juega, de la más
 * probable a la menos: en PC, primero Steam; en Switch 2, primero la versión
 * de Switch 2 y, si no hay, la de Switch. Sin ediciones (Deluxe, Gold…): el
 * resto de la dirección tiene que ser solo plataforma.
 */
export function candidatos(productos: readonly ProductoIg[], titulo: string, consola: 'pc' | 'switch2'): ProductoIg[] {
  const titulos = slugsDeTitulo(titulo)
  const puntuados: [ProductoIg, number][] = []
  for (const p of productos) {
    const t = titulos.find((x) => p.slug.startsWith(x + '-'))
    if (!t) continue
    const plataforma = plataformaDe(p.slug.slice(t.length + 1))
    if (!plataforma) continue
    const europa = plataforma.includes('europe') || plataforma.includes('global')
    if (!europa && FUERA_DE_EUROPA.some((x) => plataforma.includes(x))) continue
    let puntos: number
    if (consola === 'pc') {
      if (!plataforma.includes('pc') || plataforma.includes('switch') || plataforma.includes('switch2')) continue
      puntos = plataforma.includes('steam') ? 0 : 1
    } else {
      if (plataforma.includes('switch2')) puntos = 0
      else if (plataforma.includes('switch')) puntos = 1
      else continue
    }
    puntuados.push([p, puntos])
  }
  // A igualdad, la ficha más antigua: suele ser la de Europa.
  puntuados.sort((a, b) => a[1] - b[1] || a[0].id - b[0].id)
  // En Switch 2, la versión de Switch solo si no hay de Switch 2. En PC, Steam
  // primero pero las demás tiendas también valen (por si Steam está agotado).
  const fuera = consola === 'switch2' && puntuados[0]?.[1] === 0 ? puntuados.filter(([, n]) => n === 0) : puntuados
  return fuera.map(([p]) => p)
}

export interface FichaIg {
  /** En céntimos; null si no tiene precio. */
  final: number | null
  inicial: number | null
  hay: boolean
  /** Si la clave se activa en España. Sin lista de países, se da por buena. */
  enEspana: boolean
}

function importe(texto: string | undefined): number | null {
  if (!texto) return null
  const limpio = texto.replace(/&nbsp;|\s|€/g, '').replace(',', '.')
  const n = Number.parseFloat(limpio)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null
}

/** De la ficha de un producto, su precio y si se puede comprar desde España. */
export function leerFicha(html: string): FichaIg | null {
  const oferta = html.indexOf('itemprop="offers"')
  if (oferta < 0) return null
  const bloque = html.slice(oferta, oferta + 30_000)
  const final = importe(/itemprop="price" content="([\d.]+)"/.exec(bloque)?.[1])
  const hay = /itemprop="availability" content="https?:\/\/schema\.org\/InStock"/.test(bloque)
  // El precio de antes es el primer «retail» tras el precio: los que vienen
  // después son de otros juegos (recomendados).
  const tras = bloque.indexOf('itemprop="price"')
  const retail = /class="retail">\s*([^<]+)</.exec(bloque.slice(tras))?.[1]
  const inicial = importe(retail)
  const regiones = [...html.matchAll(/itemprop="eligibleRegion" content="([A-Z]{2})"/g)].map((m) => m[1])
  return {
    final,
    inicial: inicial && final && inicial > final ? inicial : final,
    hay: hay && final !== null,
    enEspana: !regiones.length || regiones.includes('ES')
  }
}
