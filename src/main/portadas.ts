import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { urlPortada } from '@shared/juegos'

/**
 * Las portadas, guardadas en disco la primera vez que se piden. Así la
 * estantería se ve igual sin internet y no depende de que IGDB las cambie.
 * La ventana las pide como `gg-portada://portada/<image_id>`.
 */

export const ESQUEMA = 'gg-portada'

const ID_VALIDO = /^[a-z0-9_]{1,64}$/i

export function idDeUrl(url: string): string | null {
  try {
    const u = new URL(url)
    const id = decodeURIComponent(u.pathname.replace(/^\/+/, '')).replace(/\.jpg$/i, '')
    return ID_VALIDO.test(id) ? id : null
  } catch {
    return null
  }
}

export class Portadas {
  constructor(
    private carpeta: string,
    private pedir: typeof fetch = fetch
  ) {
    mkdirSync(carpeta, { recursive: true })
  }

  private ruta(id: string): string {
    return join(this.carpeta, `${id}.jpg`)
  }

  /** Los bytes de una portada: de disco si ya está, si no de IGDB (y se guarda). */
  async obtener(id: string): Promise<Buffer | null> {
    if (!ID_VALIDO.test(id)) return null
    const ruta = this.ruta(id)
    if (existsSync(ruta)) return readFileSync(ruta)
    try {
      const r = await this.pedir(urlPortada(id))
      if (!r.ok) return null
      const bytes = Buffer.from(await r.arrayBuffer())
      writeFileSync(ruta, bytes)
      return bytes
    } catch {
      return null
    }
  }

  /** Borra las que no son de ningún juego apuntado (las de búsquedas pasadas). */
  limpiar(enUso: Set<string>): number {
    let borradas = 0
    for (const nombre of readdirSync(this.carpeta)) {
      const id = nombre.replace(/\.jpg$/i, '')
      if (nombre.endsWith('.jpg') && !enUso.has(id)) {
        rmSync(join(this.carpeta, nombre), { force: true })
        borradas++
      }
    }
    return borradas
  }
}
