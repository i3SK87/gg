import { readFileSync, writeFileSync } from 'node:fs'
import type { PrecioClaves } from '@shared/tipos'
import { type FichaIg, type ProductoIg, candidatos, leerFicha, leerMapa, mapasDeProductos, urlDe } from '@shared/instantGaming'

/**
 * Precios de Instant Gaming para España. Sin API ni clave: el mapa del sitio
 * se baja una vez por semana y se guarda en disco (unos 23.000 productos), y
 * de cada juego se miran como mucho tres fichas. Cada precio se guarda una
 * hora; lo que falla no se guarda, para volver a probar.
 */

type Pedir = typeof fetch

const INDICE = 'https://www.instant-gaming.com/sitemap_ig.xml'
const CABECERAS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GG', 'Accept-Language': 'es-ES,es;q=0.9' }
const VIGENCIA_MS = 60 * 60 * 1000
const MAPA_MS = 7 * 24 * 60 * 60 * 1000
/** Fichas que se miran por juego, como mucho. */
const POR_JUEGO = 3
/** Fichas que se piden a la vez. */
const A_LA_VEZ = 4

export class ErrorInstant extends Error {}

/** Lo que hace falta de un juego: su título y en qué lo juega (PC o Switch 2). */
export interface JuegoParaIg {
  titulo: string
  consola: 'pc' | 'switch2' | null
}

interface MapaGuardado {
  fecha: number
  productos: [number, string][]
}

export class PreciosInstant {
  private productos: ProductoIg[] | null = null
  private mapaHasta = 0
  private cargando: Promise<ProductoIg[]> | null = null
  private guardados = new Map<number, { precio: PrecioClaves; hasta: number }>()
  private fichas = new Map<string, { ficha: FichaIg | null; hasta: number }>()

  constructor(
    private rutaMapa: string,
    private pedir: Pedir = fetch,
    private ahora: () => number = Date.now
  ) {}

  private async texto(url: string): Promise<string> {
    const r = await this.pedir(url, { headers: CABECERAS })
    if (!r.ok) throw new Error(`${r.status}`)
    return r.text()
  }

  private async mapa(): Promise<ProductoIg[]> {
    if (this.productos && this.mapaHasta > this.ahora()) return this.productos
    this.cargando ??= this.cargarMapa().finally(() => {
      this.cargando = null
    })
    return this.cargando
  }

  private usar(g: MapaGuardado): ProductoIg[] {
    this.productos = g.productos.map(([id, slug]) => ({ id, slug }))
    this.mapaHasta = g.fecha + MAPA_MS
    return this.productos
  }

  private async cargarMapa(): Promise<ProductoIg[]> {
    let guardado: MapaGuardado | null = null
    try {
      guardado = JSON.parse(readFileSync(this.rutaMapa, 'utf8')) as MapaGuardado
    } catch {
      guardado = null
    }
    if (guardado && guardado.fecha + MAPA_MS > this.ahora()) return this.usar(guardado)
    try {
      const trozos = mapasDeProductos(await this.texto(INDICE))
      if (!trozos.length) throw new Error('sin mapa')
      const productos = (await Promise.all(trozos.map((u) => this.texto(u)))).flatMap(leerMapa)
      if (productos.length < 1000) throw new Error('mapa corto')
      const nuevo: MapaGuardado = { fecha: this.ahora(), productos: productos.map((p) => [p.id, p.slug]) }
      try {
        writeFileSync(this.rutaMapa, JSON.stringify(nuevo))
      } catch {
        // Sin disco, se queda en memoria.
      }
      return this.usar(nuevo)
    } catch {
      // Uno viejo es mejor que nada; se vuelve a probar dentro de una hora.
      if (guardado) {
        const p = this.usar(guardado)
        this.mapaHasta = this.ahora() + VIGENCIA_MS
        return p
      }
      throw new ErrorInstant('SIN CONEXIÓN CON INSTANT GAMING.')
    }
  }

  private async ficha(url: string): Promise<FichaIg | null> {
    const g = this.fichas.get(url)
    if (g && g.hasta > this.ahora()) return g.ficha
    const ficha = leerFicha(await this.texto(url))
    this.fichas.set(url, { ficha, hasta: this.ahora() + VIGENCIA_MS })
    return ficha
  }

  /** El precio de un juego: la ficha más barata con existencias y que se activa en España. */
  private async uno(productos: ProductoIg[], j: JuegoParaIg): Promise<PrecioClaves> {
    if (!j.consola || !j.titulo) return { tipo: 'no-esta' }
    let mejor: { final: number; inicial: number; url: string } | null = null
    let agotado: string | null = null
    for (const p of candidatos(productos, j.titulo, j.consola).slice(0, POR_JUEGO)) {
      const url = urlDe(p)
      const f = await this.ficha(url)
      if (!f || !f.enEspana) continue
      if (f.hay && f.final !== null) {
        if (!mejor || f.final < mejor.final) mejor = { final: f.final, inicial: f.inicial ?? f.final, url }
      } else {
        agotado ??= url
      }
    }
    if (mejor) return { tipo: 'precio', final: mejor.final, inicial: mejor.inicial, moneda: 'EUR', url: mejor.url }
    return agotado ? { tipo: 'agotado', url: agotado } : { tipo: 'no-esta' }
  }

  async de(juegos: Map<number, JuegoParaIg>): Promise<Record<number, PrecioClaves>> {
    const fuera: Record<number, PrecioClaves> = {}
    const faltan: [number, JuegoParaIg][] = []
    for (const [id, j] of juegos) {
      const g = this.guardados.get(id)
      if (g && g.hasta > this.ahora()) fuera[id] = g.precio
      else faltan.push([id, j])
    }
    if (!faltan.length) return fuera
    const productos = await this.mapa()
    let fallos = 0
    const cola = [...faltan]
    const trabajar = async (): Promise<void> => {
      for (let par = cola.shift(); par; par = cola.shift()) {
        const [id, j] = par
        try {
          const precio = await this.uno(productos, j)
          this.guardados.set(id, { precio, hasta: this.ahora() + VIGENCIA_MS })
          fuera[id] = precio
        } catch {
          fallos++
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, faltan.length) }, trabajar))
    // Si no ha salido ninguno, que se vea el fallo en vez de «MIRANDO_» para siempre.
    if (fallos === faltan.length) throw new ErrorInstant('INSTANT GAMING NO CONTESTA.')
    return fuera
  }
}
