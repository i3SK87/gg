import { type DondeSeVende, type TiendasIgdb, consultaTiendas, dondeSeVende } from '@shared/tiendas'
import { consultaBusqueda, consultaContiene, consultaPorId, juntarResultados, consultaSteam, interpretar, steamIdDe, type EnlacesIgdb, type JuegoIgdb } from '@shared/igdb'
import { porFechaDeSalida } from '@shared/juegos'
import type { DatosJuego } from '@shared/tipos'

/**
 * La conversación con IGDB. Pide un token de aplicación a Twitch con el
 * identificador y el secreto, lo guarda en memoria mientras vale y con él
 * consulta la API. Es lo único de GG que sale a internet, junto con las
 * portadas.
 */

export interface Credenciales {
  clientId: string
  secret: string
}

type Pedir = typeof fetch

const URL_TOKEN = 'https://id.twitch.tv/oauth2/token'
const URL_API = 'https://api.igdb.com/v4/'

export class ErrorIgdb extends Error {}

export class ClienteIgdb {
  private token: { valor: string; caduca: number; de: string } | null = null

  constructor(
    private credenciales: () => Credenciales | null,
    private pedir: Pedir = fetch
  ) {}

  /** Olvida el token: al cambiar las credenciales, o si IGDB lo rechaza. */
  olvidar(): void {
    this.token = null
  }

  private async pedirToken(c: Credenciales): Promise<string> {
    const cuerpo = new URLSearchParams({ client_id: c.clientId, client_secret: c.secret, grant_type: 'client_credentials' })
    let r: Response
    try {
      r = await this.pedir(URL_TOKEN, { method: 'POST', body: cuerpo })
    } catch {
      throw new ErrorIgdb('SIN CONEXIÓN CON TWITCH. MIRA QUE HAYA INTERNET.')
    }
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      throw new ErrorIgdb('TWITCH NO ACEPTA ESE IDENTIFICADOR Y SECRETO.')
    }
    if (!r.ok) throw new ErrorIgdb(`TWITCH HA FALLADO (${r.status}). PRUEBA DENTRO DE UN RATO.`)
    const datos = (await r.json()) as { access_token?: string; expires_in?: number }
    if (!datos.access_token) throw new ErrorIgdb('TWITCH NO HA DEVUELTO TOKEN.')
    // Se renueva un minuto antes de que caduque.
    this.token = { valor: datos.access_token, caduca: Date.now() + ((datos.expires_in ?? 3600) - 60) * 1000, de: c.clientId }
    return datos.access_token
  }

  private async tokenVigente(c: Credenciales): Promise<string> {
    if (this.token && this.token.de === c.clientId && this.token.caduca > Date.now()) return this.token.valor
    return this.pedirToken(c)
  }

  /** Comprueba unas credenciales antes de guardarlas. */
  async probar(c: Credenciales): Promise<void> {
    this.olvidar()
    await this.pedirToken(c)
  }

  private async consultar<T = JuegoIgdb>(cuerpo: string, reintento = true, recurso = 'games'): Promise<T[]> {
    const c = this.credenciales()
    if (!c) throw new ErrorIgdb('FALTA CONECTAR CON IGDB.')
    const token = await this.tokenVigente(c)
    let r: Response
    try {
      r = await this.pedir(URL_API + recurso, {
        method: 'POST',
        headers: { 'Client-ID': c.clientId, Authorization: `Bearer ${token}`, Accept: 'application/json' },
        body: cuerpo
      })
    } catch {
      throw new ErrorIgdb('SIN CONEXIÓN CON IGDB. MIRA QUE HAYA INTERNET.')
    }
    if (r.status === 401 && reintento) {
      // El token ha caducado antes de tiempo o lo han revocado: uno nuevo y otra vez.
      this.olvidar()
      return this.consultar<T>(cuerpo, false, recurso)
    }
    if (r.status === 429) throw new ErrorIgdb('DEMASIADAS BÚSQUEDAS SEGUIDAS. ESPERA UN SEGUNDO.')
    if (!r.ok) throw new ErrorIgdb(`IGDB HA FALLADO (${r.status}). PRUEBA DENTRO DE UN RATO.`)
    const datos = (await r.json()) as unknown
    return Array.isArray(datos) ? (datos as T[]) : []
  }

  async buscar(texto: string): Promise<DatosJuego[]> {
    if (!texto.trim()) return []
    const buscados = await this.consultar(consultaBusqueda(texto))
    const contienen = await this.consultar(consultaContiene(texto))
    return porFechaDeSalida(juntarResultados(buscados, contienen).map(interpretar))
  }

  /** Los datos al día de unos juegos concretos (para ver si se ha movido la fecha de salida). */
  async porIds(igdbIds: number[]): Promise<DatosJuego[]> {
    const fuera: DatosJuego[] = []
    for (let i = 0; i < igdbIds.length; i += 500) {
      fuera.push(...(await this.consultar(consultaPorId(igdbIds.slice(i, i + 500)))).map(interpretar))
    }
    return fuera
  }

  /** El número de Steam de cada juego (null si no está en Steam). De 500 en 500, el máximo de IGDB. */
  /** Dónde se vende cada juego (GOG, Microsoft Store, Switch), para los precios. */
  async tiendas(igdbIds: number[]): Promise<Map<number, DondeSeVende>> {
    const fuera = new Map<number, DondeSeVende>()
    for (let i = 0; i < igdbIds.length; i += 500) {
      for (const j of await this.consultar<TiendasIgdb>(consultaTiendas(igdbIds.slice(i, i + 500)))) fuera.set(j.id, dondeSeVende(j))
    }
    return fuera
  }

  async steamIds(igdbIds: number[]): Promise<Map<number, number | null>> {
    const fuera = new Map<number, number | null>()
    for (let i = 0; i < igdbIds.length; i += 500) {
      const tanda = igdbIds.slice(i, i + 500)
      const juegos = await this.consultar<EnlacesIgdb>(consultaSteam(tanda))
      for (const id of tanda) fuera.set(id, null)
      for (const j of juegos) fuera.set(j.id, steamIdDe(j))
    }
    return fuera
  }
}
