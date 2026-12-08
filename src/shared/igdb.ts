import type { DatosJuego } from './tipos'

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
  'involved_companies.company.name'
].join(',')

/** Escapa lo que va entre comillas en el lenguaje de consultas de IGDB (Apicalypse). */
function entreComillas(texto: string): string {
  return '"' + texto.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
}

/**
 * La consulta de búsqueda. Se quedan fuera las versiones de otro juego
 * (ediciones «GOTY», remasterizaciones marcadas como versión), para que no
 * salga el mismo juego cinco veces.
 */
export function consultaBusqueda(texto: string, limite = 20): string {
  const limpio = texto.replace(/[\r\n]+/g, ' ').trim()
  return `search ${entreComillas(limpio)}; fields ${CAMPOS}; where version_parent = null; limit ${limite};`
}

/** La consulta de un juego concreto, para refrescar sus datos. */
export function consultaPorId(ids: number[]): string {
  return `fields ${CAMPOS}; where id = (${ids.join(',')}); limit ${ids.length};`
}

interface PlataformaIgdb {
  name?: string
  abbreviation?: string
}
interface EmpresaIgdb {
  developer?: boolean
  company?: { name?: string }
}
export interface JuegoIgdb {
  id: number
  name?: string
  first_release_date?: number
  cover?: { image_id?: string }
  platforms?: PlataformaIgdb[]
  involved_companies?: EmpresaIgdb[]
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

/** Pasa un juego de IGDB a lo que GG guarda. */
export function interpretar(j: JuegoIgdb): DatosJuego {
  const anio = typeof j.first_release_date === 'number' ? new Date(j.first_release_date * 1000).getUTCFullYear() : null
  return {
    igdbId: j.id,
    titulo: (j.name ?? '').trim() || `Juego ${j.id}`,
    anio,
    estudios: unicos((j.involved_companies ?? []).filter((c) => c.developer).map((c) => c.company?.name?.trim())),
    plataformas: unicos((j.platforms ?? []).map(nombrePlataforma)),
    portadaId: j.cover?.image_id ?? null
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
