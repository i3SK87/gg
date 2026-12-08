/**
 * Las horas jugadas, de tu biblioteca de Steam.
 *
 * Sale de la API web de Steam (`GetOwnedGames`), que pide una clave propia y
 * tu número de cuenta (SteamID64). Solo funciona si los «detalles de juegos»
 * del perfil son públicos: si no, Steam contesta vacío.
 *
 * Los juegos de Switch 2 no tienen de dónde sacarlas.
 */

type Pedir = typeof fetch

export interface CuentaSteam {
  clave: string
  steamId: string
}

export class ErrorCuentaSteam extends Error {}

const API = 'https://api.steampowered.com'
/** Las horas se mueven mientras juegas: diez minutos de memoria bastan. */
const VIDA = 10 * 60_000

/** Lo que se pega en «perfil»: el número, la dirección del perfil o el nombre de la dirección. */
export function leerPerfil(texto: string): { tipo: 'id'; id: string } | { tipo: 'nombre'; nombre: string } | null {
  const t = texto.trim()
  if (/^\d{17}$/.test(t)) return { tipo: 'id', id: t }
  const porNumero = /steamcommunity\.com\/profiles\/(\d{17})/i.exec(t)
  if (porNumero) return { tipo: 'id', id: porNumero[1] }
  const porNombre = /steamcommunity\.com\/id\/([^/?#\s]+)/i.exec(t)
  if (porNombre) return { tipo: 'nombre', nombre: porNombre[1] }
  if (/^[\w-]{2,32}$/.test(t)) return { tipo: 'nombre', nombre: t }
  return null
}

export class HorasSteam {
  private biblioteca: { cuando: number; de: string; minutos: Map<number, number> } | null = null

  constructor(
    private cuenta: () => CuentaSteam | null,
    private pedir: Pedir = fetch,
    private ahora: () => number = Date.now
  ) {}

  olvidar(): void {
    this.biblioteca = null
  }

  private async llamar<T>(ruta: string): Promise<T> {
    let r: Response
    try {
      r = await this.pedir(`${API}${ruta}`)
    } catch {
      throw new ErrorCuentaSteam('SIN CONEXIÓN CON STEAM.')
    }
    if (r.status === 401 || r.status === 403) throw new ErrorCuentaSteam('STEAM NO ACEPTA ESA CLAVE.')
    if (r.status === 429) throw new ErrorCuentaSteam('STEAM: DEMASIADAS CONSULTAS. PRUEBA DENTRO DE UN RATO.')
    if (!r.ok) throw new ErrorCuentaSteam(`STEAM HA FALLADO (${r.status}).`)
    return (await r.json()) as T
  }

  /** El SteamID64 de lo que se haya pegado como perfil. */
  async resolver(clave: string, texto: string): Promise<string> {
    const perfil = leerPerfil(texto)
    if (!perfil) throw new ErrorCuentaSteam('ESE PERFIL NO SE ENTIENDE. PEGA LA DIRECCIÓN DE TU PERFIL DE STEAM.')
    if (perfil.tipo === 'id') return perfil.id
    const q = new URLSearchParams({ key: clave, vanityurl: perfil.nombre })
    const r = await this.llamar<{ response?: { success?: number; steamid?: string } }>(`/ISteamUser/ResolveVanityURL/v1/?${q}`)
    if (r.response?.success !== 1 || !r.response.steamid) throw new ErrorCuentaSteam('NO HAY NINGÚN PERFIL DE STEAM CON ESE NOMBRE.')
    return r.response.steamid
  }

  /** Los minutos jugados de cada juego de la biblioteca, por número de Steam. */
  async leer(c: CuentaSteam): Promise<Map<number, number>> {
    const q = new URLSearchParams({ key: c.clave, steamid: c.steamId, include_played_free_games: '1', format: 'json' })
    const r = await this.llamar<{ response?: { game_count?: number; games?: { appid: number; playtime_forever?: number }[] } }>(
      `/IPlayerService/GetOwnedGames/v1/?${q}`
    )
    // Con el perfil privado, Steam contesta sin «game_count».
    if (typeof r.response?.game_count !== 'number') {
      throw new ErrorCuentaSteam('TU PERFIL NO ENSEÑA SUS JUEGOS: PON LOS DETALLES DE JUEGOS EN PÚBLICO.')
    }
    return new Map((r.response.games ?? []).map((g) => [g.appid, g.playtime_forever ?? 0]))
  }

  /** Minutos jugados a ese juego, o null si no está en tu biblioteca. */
  async minutos(appid: number): Promise<number | null> {
    const c = this.cuenta()
    if (!c) throw new ErrorCuentaSteam('FALTA CONECTAR TU CUENTA DE STEAM.')
    if (!this.biblioteca || this.biblioteca.de !== c.steamId || this.ahora() - this.biblioteca.cuando > VIDA) {
      this.biblioteca = { cuando: this.ahora(), de: c.steamId, minutos: await this.leer(c) }
    }
    return this.biblioteca.minutos.get(appid) ?? null
  }
}
