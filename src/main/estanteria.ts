import { DatabaseSync } from 'node:sqlite'
import { notaValida } from '@shared/juegos'
import type { EntradaApunte, JuegoApuntado } from '@shared/tipos'

/**
 * La estantería en SQLite (`node:sqlite`, sin nada nativo que compilar). No
 * sabe nada de Electron: las pruebas la abren en una carpeta temporal.
 */

const MIGRACIONES: string[] = [
  // 1: la estantería y los ajustes.
  `CREATE TABLE juegos (
     igdb_id     INTEGER PRIMARY KEY,
     titulo      TEXT NOT NULL,
     anio        INTEGER,
     estudios    TEXT NOT NULL DEFAULT '[]',
     plataformas TEXT NOT NULL DEFAULT '[]',
     portada_id  TEXT,
     nota        INTEGER NOT NULL CHECK (nota BETWEEN 1 AND 5),
     comentario  TEXT NOT NULL DEFAULT '',
     apuntado    TEXT NOT NULL,
     actualizado TEXT NOT NULL
   );
   CREATE TABLE ajustes (
     clave TEXT PRIMARY KEY,
     valor TEXT NOT NULL
   );`
]

interface Fila {
  igdb_id: number
  titulo: string
  anio: number | null
  estudios: string
  plataformas: string
  portada_id: string | null
  nota: number
  comentario: string
  apuntado: string
  actualizado: string
}

function lista(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function aJuego(f: Fila): JuegoApuntado {
  return {
    igdbId: f.igdb_id,
    titulo: f.titulo,
    anio: f.anio,
    estudios: lista(f.estudios),
    plataformas: lista(f.plataformas),
    portadaId: f.portada_id,
    nota: f.nota,
    comentario: f.comentario,
    apuntado: f.apuntado,
    actualizado: f.actualizado
  }
}

export class Estanteria {
  private db: DatabaseSync

  constructor(ruta: string) {
    this.db = new DatabaseSync(ruta)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    this.migrar()
  }

  private migrar(): void {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number }
    for (let v = version; v < MIGRACIONES.length; v++) {
      this.db.exec('BEGIN')
      try {
        this.db.exec(MIGRACIONES[v])
        this.db.exec(`PRAGMA user_version = ${v + 1}`)
        this.db.exec('COMMIT')
      } catch (e) {
        this.db.exec('ROLLBACK')
        throw e
      }
    }
  }

  lista(): JuegoApuntado[] {
    const filas = this.db.prepare('SELECT * FROM juegos').all() as unknown as Fila[]
    return filas.map(aJuego)
  }

  obtener(igdbId: number): JuegoApuntado | null {
    const f = this.db.prepare('SELECT * FROM juegos WHERE igdb_id = ?').get(igdbId) as unknown as Fila | undefined
    return f ? aJuego(f) : null
  }

  /** Las notas de los que ya están, para marcar los resultados de una búsqueda. */
  notas(ids: number[]): Map<number, number> {
    const fuera = new Map<number, number>()
    if (!ids.length) return fuera
    const marcas = ids.map(() => '?').join(',')
    const filas = this.db.prepare(`SELECT igdb_id, nota FROM juegos WHERE igdb_id IN (${marcas})`).all(...ids) as unknown as {
      igdb_id: number
      nota: number
    }[]
    for (const f of filas) fuera.set(f.igdb_id, f.nota)
    return fuera
  }

  /**
   * Apunta un juego o, si ya estaba, le cambia nota, comentario y datos. La
   * fecha en que se apuntó no se mueve al editar.
   */
  apuntar(entrada: EntradaApunte, ahora = new Date()): JuegoApuntado {
    const { datos, nota } = entrada
    if (!notaValida(nota)) throw new Error('La nota tiene que ser un número entero del 1 al 5.')
    if (!Number.isInteger(datos.igdbId) || datos.igdbId <= 0) throw new Error('Ese juego no tiene un id de IGDB válido.')
    const iso = ahora.toISOString()
    this.db
      .prepare(
        `INSERT INTO juegos (igdb_id, titulo, anio, estudios, plataformas, portada_id, nota, comentario, apuntado, actualizado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (igdb_id) DO UPDATE SET
           titulo = excluded.titulo, anio = excluded.anio, estudios = excluded.estudios,
           plataformas = excluded.plataformas, portada_id = excluded.portada_id,
           nota = excluded.nota, comentario = excluded.comentario, actualizado = excluded.actualizado`
      )
      .run(
        datos.igdbId,
        datos.titulo,
        datos.anio,
        JSON.stringify(datos.estudios),
        JSON.stringify(datos.plataformas),
        datos.portadaId,
        nota,
        entrada.comentario.trim(),
        iso,
        iso
      )
    return this.obtener(datos.igdbId)!
  }

  quitar(igdbId: number): boolean {
    return this.db.prepare('DELETE FROM juegos WHERE igdb_id = ?').run(igdbId).changes > 0
  }

  /** Las portadas que siguen en uso, para limpiar las que sobran en disco. */
  portadasEnUso(): Set<string> {
    const filas = this.db.prepare('SELECT portada_id FROM juegos WHERE portada_id IS NOT NULL').all() as unknown as {
      portada_id: string
    }[]
    return new Set(filas.map((f) => f.portada_id))
  }

  ajuste(clave: string): string | null {
    const f = this.db.prepare('SELECT valor FROM ajustes WHERE clave = ?').get(clave) as { valor: string } | undefined
    return f?.valor ?? null
  }

  ponerAjuste(clave: string, valor: string | null): void {
    if (valor === null) this.db.prepare('DELETE FROM ajustes WHERE clave = ?').run(clave)
    else this.db.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor').run(clave, valor)
  }

  cerrar(): void {
    this.db.close()
  }
}
