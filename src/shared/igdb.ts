import type { DatosJuego, Salida } from './tipos'

/**
 * La parte de IGDB que no necesita red: montar la consulta y leer la
 * respuesta. Va aparte para poder probarla sin conexión.
 */

const CAMPOS = [
  'name',
  'first_release_date',
  'cover.image_id',
  'platforms.name',
  'platforms.abbreviation',
  'involved_companies.developer',
  'involved_companies.publisher',
  'involved_companies.company.name',
  'release_dates.date',
  'release_dates.date_format',
  'release_dates.platform.name'
].join(',')

/**
 * Los tipos de juego que salen al buscar: juego, remake, remaster, edición
 * ampliada y port. Fuera DLC, expansiones, lotes, mods, episodios y packs.
 */
const TIPOS_JUEGO = '0,8,9,10,11'

/**
 * Solo juegos oficiales. IGDB no tiene esa marca: se pide que el juego tenga
 * distribuidora y, además, votos o expectación. Así se van los juegos de fans,
 * las demakes y los hacks, que casi nunca cumplen las dos cosas.
 */
const OFICIAL = 'involved_companies.publisher = true & (total_rating_count > 0 | hypes > 0)'

/** Escapa lo que va entre comillas en el lenguaje de consultas de IGDB (Apicalypse). */
function entreComillas(texto: string): string {
  return '"' + texto.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
}

/**
 * La consulta de búsqueda. Se quedan fuera las versiones de otro juego
 * (ediciones «GOTY», remasterizaciones marcadas como versión), para que no
 * salga el mismo juego cinco veces.
 */
export function consultaBusqueda(texto: string, limite = 200): string {
  return `search ${entreComillas(limpiarBusqueda(texto))}; fields ${CAMPOS}; where ${FILTRO_BUSQUEDA}; limit ${limite};`
}

/**
 * La segunda consulta de cada búsqueda: los títulos que tienen todas las
 * palabras, en cualquier orden, cada una al principio de una palabra («hades»
 * no saca «Dark Shades»). La búsqueda de IGDB ordena por su relevancia y, en
 * las sagas largas («star wars» tiene más de cien), deja fuera juegos que sí
 * se llaman así; y con palabras sueltas («star wars racer») no encuentra nada.
 */
export function consultaContiene(texto: string, limite = 200): string {
  const palabras = limpiarBusqueda(texto).split(/\s+/).filter((p) => comoSlug(p)).slice(0, 8)
  // Cada palabra, en el título, en los nombres alternativos («Stalker: Clear Sky»
  // para «S.T.A.L.K.E.R.: Clear Sky») o en el slug, que va sin tildes ni signos
  // («pokemon» para «Pokémon»).
  const condiciones = palabras.map((p) => {
    const q = entreComillas(p)
    const conEspacio = entreComillas(' ' + p)
    const s = comoSlug(p)
    return (
      `(name ~ ${q}* | name ~ *${conEspacio}* | alternative_names.name ~ ${q}* | ` +
      `alternative_names.name ~ *${conEspacio}* | slug ~ "${s}"* | slug ~ *"-${s}"*)`
    )
  })
  return `fields ${CAMPOS}; where ${[...condiciones, FILTRO_BUSQUEDA].join(' & ')}; limit ${limite};`
}

/** Una palabra como va en los slugs de IGDB: minúsculas, sin tildes ni signos. */
function comoSlug(p: string): string {
  return p
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function limpiarBusqueda(texto: string): string {
  return texto.replace(/[\r\n]+/g, ' ').trim()
}

/** Fuera también los cancelados (6) y los rumores (7). */
const FILTRO_BUSQUEDA = `version_parent = null & game_type = (${TIPOS_JUEGO}) & ${OFICIAL} & game_status != (6,7)`

/** Junta los resultados de las dos consultas, sin repetir juegos. */
export function juntarResultados(...listas: JuegoIgdb[][]): JuegoIgdb[] {
  const vistos = new Map<number, JuegoIgdb>()
  for (const lista of listas) for (const j of lista) if (j && typeof j.id === 'number' && !vistos.has(j.id)) vistos.set(j.id, j)
  return [...vistos.values()]
}

/** La consulta de un juego concreto, para refrescar sus datos. */
export function consultaPorId(ids: number[]): string {
  return `fields ${CAMPOS}; where id = (${ids.join(',')}); limit ${ids.length};`
}

interface PlataformaIgdb {
  name?: string
  abbreviation?: string
}
interface FechaIgdb {
  date?: number
  /** 0 día, 1 mes, 2 año, 3–6 trimestre 1–4, 7 sin fecha. */
  date_format?: number
  platform?: { name?: string }
}
interface EmpresaIgdb {
  developer?: boolean
  publisher?: boolean
  company?: { name?: string }
}
export interface JuegoIgdb {
  id: number
  name?: string
  first_release_date?: number
  cover?: { image_id?: string }
  platforms?: PlataformaIgdb[]
  involved_companies?: EmpresaIgdb[]
  release_dates?: FechaIgdb[]
}

/**
 * Nombres cortos para las plataformas que IGDB abrevia raro o no abrevia.
 * El resto va con su abreviatura, o con el nombre si no la tiene.
 */
const PLATAFORMAS: Record<string, string> = {
  'PC (Microsoft Windows)': 'PC',
  'Xbox One': 'Xbox One',
  'Xbox Series X|S': 'Xbox Series',
  'Nintendo Switch': 'Switch',
  'Nintendo Switch 2': 'Switch 2',
  'PlayStation 5': 'PS5',
  'PlayStation 4': 'PS4',
  'PlayStation 3': 'PS3',
  'PlayStation 2': 'PS2',
  PlayStation: 'PS1',
  'Mac': 'Mac',
  'Linux': 'Linux',
  'Android': 'Android',
  'iOS': 'iOS',
  'Google Stadia': 'Stadia',
  'Web browser': 'Navegador'
}

function nombrePlataforma(p: PlataformaIgdb): string | null {
  if (p.name && PLATAFORMAS[p.name]) return PLATAFORMAS[p.name]
  return p.abbreviation || p.name || null
}

function unicos(lista: (string | null | undefined)[]): string[] {
  const vistos = new Set<string>()
  const fuera: string[] = []
  for (const x of lista) {
    if (!x || vistos.has(x)) continue
    vistos.add(x)
    fuera.push(x)
  }
  return fuera
}

/** Las plataformas en las que juega: su fecha manda sobre la de las demás. */
const SUS_PLATAFORMAS = new Set(['PC (Microsoft Windows)', 'Nintendo Switch 2'])

const PRECISIONES: Salida['precision'][] = ['dia', 'mes', 'anio', 't1', 't2', 't3', 't4', 'tbd']

/**
 * La fecha de salida: la primera en PC o Switch 2 y, si no sale en ninguna,
 * la primera en cualquier plataforma. Sin fechas con día, mes o año, «TBD».
 */
export function salidaDe(fechas: FechaIgdb[] | undefined): Salida | null {
  const todas = fechas ?? []
  if (!todas.length) return null
  const suyas = todas.filter((f) => SUS_PLATAFORMAS.has(f.platform?.name ?? ''))
  const lista = suyas.length ? suyas : todas
  const conFecha = lista.filter((f) => typeof f.date === 'number' && f.date_format !== 7)
  if (!conFecha.length) return { fecha: null, precision: 'tbd' }
  const primera = conFecha.reduce((a, b) => (b.date! < a.date! ? b : a))
  return {
    fecha: new Date(primera.date! * 1000).toISOString().slice(0, 10),
    precision: PRECISIONES[primera.date_format ?? 0] ?? 'dia'
  }
}

/** Pasa un juego de IGDB a lo que GG guarda. */
export function interpretar(j: JuegoIgdb): DatosJuego {
  const anio = typeof j.first_release_date === 'number' ? new Date(j.first_release_date * 1000).getUTCFullYear() : null
  return {
    igdbId: j.id,
    titulo: (j.name ?? '').trim() || `Juego ${j.id}`,
    anio,
    estudios: unicos((j.involved_companies ?? []).filter((c) => c.developer).map((c) => c.company?.name?.trim())),
    distribuidoras: unicos((j.involved_companies ?? []).filter((c) => c.publisher).map((c) => c.company?.name?.trim())),
    plataformas: unicos((j.platforms ?? []).map(nombrePlataforma)),
    portadaId: j.cover?.image_id ?? null,
    salida: salidaDe(j.release_dates)
  }
}

/**
 * La consulta del número de Steam. IGDB lo da en las tiendas enlazadas
 * (`external_games`) y en las webs del juego; se leen las dos direcciones,
 * que es lo que menos cambia entre versiones de la API.
 */
export function consultaSteam(ids: number[]): string {
  return `fields external_games.url,websites.url; where id = (${ids.join(',')}); limit ${ids.length};`
}

export interface EnlacesIgdb {
  id: number
  external_games?: { url?: string }[]
  websites?: { url?: string }[]
}

const STEAM = /^https?:\/\/store\.steampowered\.com\/app\/(\d+)/i

/** El número del juego en Steam, o null si IGDB no lo tiene ahí. */
export function steamIdDe(j: EnlacesIgdb): number | null {
  for (const e of [...(j.external_games ?? []), ...(j.websites ?? [])]) {
    const m = STEAM.exec(e.url ?? '')
    if (m) return Number(m[1])
  }
  return null
}

