import type { PrecioClaves } from '@shared/tipos'

/**
 * Precios de las tiendas de claves según GG.deals, por número de Steam. Se
 * piden con la región `es`: GG.deals solo cuenta entonces las claves que se
 * activan en España (EU y GLOBAL), no las de Norteamérica u otras regiones.
 * La API permite 100 juegos por minuto y 1.000 por hora: cada precio se
 * guarda una hora en memoria.
 */

type Pedir = typeof fetch

const URL = 'https://api.gg.deals/v1/prices/by-steam-app-id/'
const REGION = 'es'
const VIGENCIA_MS = 60 * 60 * 1000
/** El máximo que admite la API por consulta. */
const TANDA = 100

export class ErrorGgDeals extends Error {}

interface JuegoGgDeals {
  url?: string
  prices?: {
    currentKeyshops?: string | null
    currentRetail?: string | null
    currency?: string
  }
}

function centimos(x: string | null | undefined): number | null {
  if (typeof x !== 'string') return null
  const n = Number.parseFloat(x)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

/** La página del juego en GG.deals, en su versión de España. */
export function urlEspana(url: string): string {
  return url.replace(/^https:\/\/gg\.deals\/(?![a-z]{2}\/)/, `https://gg.deals/${REGION}/`)
}

/** Lee lo que GG.deals dice de un juego. */
export function leerPrecioClaves(j: JuegoGgDeals | null | undefined): PrecioClaves {
  if (!j || typeof j.url !== 'string' || !j.url.startsWith('https://gg.deals/')) return { tipo: 'no-esta' }
  const url = urlEspana(j.url)
  const actual = centimos(j.prices?.currentKeyshops)
  const oficial = centimos(j.prices?.currentRetail)
  const moneda = j.prices?.currency || 'EUR'
  if (actual === null) return { tipo: 'sin-ofertas', oficial, moneda, url }
  return { tipo: 'precio', actual, oficial, moneda, url }
}

export class PreciosClaves {
  private guardados = new Map<number, { precio: PrecioClaves; hasta: number }>()

  constructor(
    private clave: () => string | null,
    private pedir: Pedir = fetch,
    private ahora: () => number = Date.now
  ) {}

  /** Olvida lo guardado: al cambiar de clave. */
  olvidar(): void {
    this.guardados.clear()
  }

  /** Comprueba una clave antes de guardarla, con un juego cualquiera (Portal 2). */
  async probar(clave: string): Promise<void> {
    await this.consultar([620], clave)
  }

  private async consultar(steamIds: number[], clave: string): Promise<Record<string, JuegoGgDeals | null>> {
    const q = new URLSearchParams({ ids: steamIds.join(','), key: clave, region: REGION })
    let r: Response
    try {
      r = await this.pedir(`${URL}?${q}`)
    } catch {
      throw new ErrorGgDeals('SIN CONEXIÓN CON GG.DEALS.')
    }
    if (r.status === 429) throw new ErrorGgDeals('GG.DEALS: DEMASIADAS CONSULTAS. PRUEBA DENTRO DE UN RATO.')
    if (r.status === 400 || r.status === 401 || r.status === 403) throw new ErrorGgDeals('GG.DEALS NO ACEPTA ESA CLAVE.')
    if (!r.ok) throw new ErrorGgDeals(`GG.DEALS HA FALLADO (${r.status}).`)
    const cuerpo = (await r.json().catch(() => null)) as { success?: boolean; data?: Record<string, JuegoGgDeals | null> } | null
    if (!cuerpo?.success || !cuerpo.data || typeof cuerpo.data !== 'object') throw new ErrorGgDeals('GG.DEALS NO ACEPTA ESA CLAVE.')
    return cuerpo.data
  }

  async de(steamIds: number[]): Promise<Map<number, PrecioClaves>> {
    const fuera = new Map<number, PrecioClaves>()
    const faltan: number[] = []
    for (const id of new Set(steamIds)) {
      const g = this.guardados.get(id)
      if (g && g.hasta > this.ahora()) fuera.set(id, g.precio)
      else faltan.push(id)
    }
    if (!faltan.length) return fuera
    const clave = this.clave()
    if (!clave) throw new ErrorGgDeals('FALTA CONECTAR GG.DEALS.')
    for (let i = 0; i < faltan.length; i += TANDA) {
      const tanda = faltan.slice(i, i + TANDA)
      const datos = await this.consultar(tanda, clave)
      for (const id of tanda) {
        const precio = leerPrecioClaves(datos[String(id)])
        this.guardados.set(id, { precio, hasta: this.ahora() + VIGENCIA_MS })
        fuera.set(id, precio)
      }
    }
    return fuera
  }
}
