import { DatabaseSync } from 'node:sqlite'
import { admiteComentario, estadoValido, hoy, noHaSalido, notaPermitida } from '@shared/juegos'
import type { Apunte, EntradaApunte, Estado, JuegoApuntado, Salida } from '@shared/tipos'

/**
 * El inventario en SQLite (`node:sqlite`, sin nada nativo que compilar). No
 * sabe nada de Electron: las pruebas lo abren en una carpeta temporal.
 */

const MIGRACIONES: string[] = [
  // 1: el inventario y los ajustes.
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
   );`,
  // 2: el estado de cada juego (lo de antes queda como completado), la nota
  // opcional según el estado, y el número de Steam, que se pregunta a IGDB la
  // primera vez que hace falta (steam_mirado).
  `CREATE TABLE juegos_2 (
     igdb_id      INTEGER PRIMARY KEY,
     titulo       TEXT NOT NULL,
     anio         INTEGER,
     estudios     TEXT NOT NULL DEFAULT '[]',
     plataformas  TEXT NOT NULL DEFAULT '[]',
     portada_id   TEXT,
     estado       TEXT NOT NULL DEFAULT 'completado'
                  CHECK (estado IN ('completado', 'jugando', 'pendiente', 'drop')),
     nota         INTEGER CHECK (nota IS NULL OR nota BETWEEN 1 AND 5),
     comentario   TEXT NOT NULL DEFAULT '',
     apuntado     TEXT NOT NULL,
     actualizado  TEXT NOT NULL,
     steam_id     INTEGER,
     steam_mirado INTEGER NOT NULL DEFAULT 0
   );
   INSERT INTO juegos_2 (igdb_id, titulo, anio, estudios, plataformas, portada_id, estado, nota, comentario, apuntado, actualizado)
     SELECT igdb_id, titulo, anio, estudios, plataformas, portada_id, 'completado', nota, comentario, apuntado, actualizado FROM juegos;
   DROP TABLE juegos;
   ALTER TABLE juegos_2 RENAME TO juegos;`,
  // 3: «jugando» pasa a llamarse «pendiente», y el «pendiente» de antes
  // (lo que se quiere jugar), «wishlist».
  `CREATE TABLE juegos_3 (
     igdb_id      INTEGER PRIMARY KEY,
     titulo       TEXT NOT NULL,
     anio         INTEGER,
     estudios     TEXT NOT NULL DEFAULT '[]',
     plataformas  TEXT NOT NULL DEFAULT '[]',
     portada_id   TEXT,
     estado       TEXT NOT NULL DEFAULT 'completado'
                  CHECK (estado IN ('completado', 'pendiente', 'wishlist', 'drop')),
     nota         INTEGER CHECK (nota IS NULL OR nota BETWEEN 1 AND 5),
     comentario   TEXT NOT NULL DEFAULT '',
     apuntado     TEXT NOT NULL,
     actualizado  TEXT NOT NULL,
     steam_id     INTEGER,
     steam_mirado INTEGER NOT NULL DEFAULT 0
   );
   INSERT INTO juegos_3
     SELECT igdb_id, titulo, anio, estudios, plataformas, portada_id,
            CASE estado WHEN 'pendiente' THEN 'wishlist' WHEN 'jugando' THEN 'pendiente' ELSE estado END,
            nota, comentario, apuntado, actualizado, steam_id, steam_mirado
     FROM juegos;
   DROP TABLE juegos;
   ALTER TABLE juegos_3 RENAME TO juegos;`,
  // 4: la fecha de salida, en JSON ({ fecha, precision }), para los que no han salido.
  `ALTER TABLE juegos ADD COLUMN salida TEXT;`,
  // 5: el último precio visto de la wishlist, en céntimos, para avisar de las rebajas.
  `ALTER TABLE juegos ADD COLUMN visto_steam INTEGER;
   ALTER TABLE juegos ADD COLUMN visto_claves INTEGER;`,
  // 6: solo se valoran los completados; fuera las notas de los demás.
  `UPDATE juegos SET nota = NULL WHERE estado <> 'completado';`,
  // 7: la distribuidora (NULL: aún no se ha preguntado a IGDB).
  `ALTER TABLE juegos ADD COLUMN distribuidoras TEXT;`,
  // 8: desde cuándo está EN PROCESO y cuándo se avisó de que se va a dropear.
  `ALTER TABLE juegos ADD COLUMN en_proceso_desde TEXT;
   ALTER TABLE juegos ADD COLUMN aviso_drop TEXT;
   UPDATE juegos SET en_proceso_desde = actualizado WHERE estado = 'pendiente';`,
  // 9: fuera las horas jugadas, y con ellas la cuenta de Steam que las leía.
  `DELETE FROM ajustes WHERE clave IN ('steam.clave', 'steam.id');`,
  // 10: Instant Gaming en lugar de GG.deals: fuera su clave, y visto_claves
  // vuelve a empezar (ahora guarda el último precio visto en Instant Gaming).
  `DELETE FROM ajustes WHERE clave = 'ggdeals.clave';
   UPDATE juegos SET visto_claves = NULL;`
]

interface Fila {
  igdb_id: number
  titulo: string
  anio: number | null
  estudios: string
  distribuidoras: string | null
  plataformas: string
  portada_id: string | null
  estado: Estado
  nota: number | null
  comentario: string
  apuntado: string
  actualizado: string
  steam_id: number | null
  steam_mirado: number
  salida: string | null
}

function lista(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function leerSalida(json: string | null): Salida | null {
  if (!json) return null
  try {
    const s = JSON.parse(json) as Salida
    return s && typeof s.precision === 'string' ? { fecha: typeof s.fecha === 'string' ? s.fecha : null, precision: s.precision } : null
  } catch {
    return null
  }
}

function aJuego(f: Fila): JuegoApuntado {
  return {
    igdbId: f.igdb_id,
    titulo: f.titulo,
    anio: f.anio,
    estudios: lista(f.estudios),
    distribuidoras: lista(f.distribuidoras ?? '[]'),
    plataformas: lista(f.plataformas),
    portadaId: f.portada_id,
    salida: leerSalida(f.salida),
    estado: f.estado,
    nota: f.nota,
    comentario: f.comentario,
    apuntado: f.apuntado,
    actualizado: f.actualizado
  }
}

function marcas(ids: number[]): string {
  return ids.map(() => '?').join(',')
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

  /** Cómo están apuntados los que ya están, para marcar los resultados de una búsqueda. */
  apuntes(ids: number[]): Map<number, Apunte> {
    const fuera = new Map<number, Apunte>()
    if (!ids.length) return fuera
    const filas = this.db
      .prepare(`SELECT igdb_id, estado, nota FROM juegos WHERE igdb_id IN (${marcas(ids)})`)
      .all(...ids) as unknown as Pick<Fila, 'igdb_id' | 'estado' | 'nota'>[]
    for (const f of filas) fuera.set(f.igdb_id, { estado: f.estado, nota: f.nota })
    return fuera
  }

  /**
   * El número de Steam guardado de cada juego: un número, null si no está en
   * Steam, o undefined si aún no se ha preguntado a IGDB (o no está apuntado).
   */
  steamGuardado(ids: number[]): Map<number, number | null | undefined> {
    const fuera = new Map<number, number | null | undefined>()
    for (const id of ids) fuera.set(id, undefined)
    if (!ids.length) return fuera
    const filas = this.db
      .prepare(`SELECT igdb_id, steam_id, steam_mirado FROM juegos WHERE igdb_id IN (${marcas(ids)})`)
      .all(...ids) as unknown as Pick<Fila, 'igdb_id' | 'steam_id' | 'steam_mirado'>[]
    for (const f of filas) if (f.steam_mirado) fuera.set(f.igdb_id, f.steam_id)
    return fuera
  }

  /** El último precio visto de cada juego (céntimos), para las rebajas. */
  preciosVistos(ids: number[]): Map<number, { steam: number | null; claves: number | null }> {
    const fuera = new Map<number, { steam: number | null; claves: number | null }>()
    if (!ids.length) return fuera
    const filas = this.db
      .prepare(`SELECT igdb_id, visto_steam, visto_claves FROM juegos WHERE igdb_id IN (${ids.map(() => '?').join(',')})`)
      .all(...ids) as { igdb_id: number; visto_steam: number | null; visto_claves: number | null }[]
    for (const f of filas) fuera.set(f.igdb_id, { steam: f.visto_steam, claves: f.visto_claves })
    return fuera
  }

  ponerPreciosVistos(igdbId: number, p: { steam: number | null; claves: number | null }): void {
    this.db.prepare('UPDATE juegos SET visto_steam = ?, visto_claves = ? WHERE igdb_id = ?').run(p.steam, p.claves, igdbId)
  }

  /** Lo que está EN PROCESO, con desde cuándo y si ya se avisó del drop. */
  enProceso(): { igdbId: number; titulo: string; desde: string | null; avisado: string | null }[] {
    const filas = this.db
      .prepare("SELECT igdb_id, titulo, en_proceso_desde, aviso_drop FROM juegos WHERE estado = 'pendiente'")
      .all() as unknown as { igdb_id: number; titulo: string; en_proceso_desde: string | null; aviso_drop: string | null }[]
    return filas.map((f) => ({ igdbId: f.igdb_id, titulo: f.titulo, desde: f.en_proceso_desde, avisado: f.aviso_drop }))
  }

  ponerAvisoDrop(igdbId: number, ahora = new Date()): void {
    this.db.prepare('UPDATE juegos SET aviso_drop = ? WHERE igdb_id = ?').run(ahora.toISOString(), igdbId)
  }

  /** Pasa a DROP un juego que sigue EN PROCESO. Devuelve si lo ha hecho. */
  dropear(igdbId: number, ahora = new Date()): boolean {
    return (
      this.db
        .prepare(
          `UPDATE juegos SET estado = 'drop', nota = NULL, en_proceso_desde = NULL, aviso_drop = NULL, actualizado = ?
           WHERE igdb_id = ? AND estado = 'pendiente'`
        )
        .run(ahora.toISOString(), igdbId).changes > 0
    )
  }

  /** Los juegos de los que aún no se sabe la distribuidora. */
  sinDistribuidora(): number[] {
    return (this.db.prepare('SELECT igdb_id FROM juegos WHERE distribuidoras IS NULL').all() as unknown as { igdb_id: number }[]).map((f) => f.igdb_id)
  }

  ponerDistribuidoras(igdbId: number, distribuidoras: string[]): void {
    this.db.prepare('UPDATE juegos SET distribuidoras = ? WHERE igdb_id = ?').run(JSON.stringify(distribuidoras), igdbId)
  }

  /** Pone al día la fecha de salida (los retrasos), sin tocar nada más. */
  ponerSalida(igdbId: number, salida: Salida | null): void {
    this.db.prepare('UPDATE juegos SET salida = ? WHERE igdb_id = ?').run(salida ? JSON.stringify(salida) : null, igdbId)
  }

  /** Apunta lo que IGDB dice del juego en Steam, para no volver a preguntar. */
  ponerSteam(igdbId: number, steamId: number | null): void {
    this.db.prepare('UPDATE juegos SET steam_id = ?, steam_mirado = 1 WHERE igdb_id = ?').run(steamId, igdbId)
  }

  /**
   * Apunta un juego o, si ya estaba, le cambia estado, nota, comentario y
   * datos. La fecha en que se apuntó no se mueve al editar.
   */
  apuntar(entrada: EntradaApunte, ahora = new Date()): JuegoApuntado {
    const { datos, estado, nota } = entrada
    if (!estadoValido(estado)) throw new Error('ESTADO DESCONOCIDO.')
    if (!notaPermitida(estado, nota)) {
      throw new Error(
        estado === 'completado'
          ? 'UN JUEGO COMPLETADO NECESITA NOTA, DEL 1 AL 5.'
          : estado === 'drop'
            ? 'LA NOTA VA DEL 1 AL 5.'
            : 'SOLO SE VALORAN LOS JUEGOS COMPLETADOS O DROPEADOS.'
      )
    }
    if (!Number.isInteger(datos.igdbId) || datos.igdbId <= 0) throw new Error('Ese juego no tiene un id de IGDB válido.')
    if (estado !== 'wishlist' && noHaSalido(datos.salida, hoy(ahora))) {
      throw new Error('UN JUEGO QUE NO HA SALIDO SOLO PUEDE IR A LA WISHLIST.')
    }
    const iso = ahora.toISOString()
    this.db
      .prepare(
        `INSERT INTO juegos (igdb_id, titulo, anio, estudios, distribuidoras, plataformas, portada_id, salida, estado, nota, comentario, apuntado, actualizado, en_proceso_desde)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (igdb_id) DO UPDATE SET
           -- Los días EN PROCESO cuentan desde que entró; editarlo sin cambiar de estado no los reinicia.
           en_proceso_desde = CASE WHEN excluded.estado <> 'pendiente' THEN NULL
                                   WHEN juegos.estado = 'pendiente' THEN juegos.en_proceso_desde
                                   ELSE excluded.en_proceso_desde END,
           aviso_drop = CASE WHEN excluded.estado = 'pendiente' AND juegos.estado = 'pendiente' THEN juegos.aviso_drop ELSE NULL END,
           titulo = excluded.titulo, anio = excluded.anio, estudios = excluded.estudios,
           distribuidoras = COALESCE(excluded.distribuidoras, juegos.distribuidoras),
           plataformas = excluded.plataformas, portada_id = excluded.portada_id, salida = excluded.salida,
           estado = excluded.estado, nota = excluded.nota, comentario = excluded.comentario,
           actualizado = excluded.actualizado`
      )
      .run(
        datos.igdbId,
        datos.titulo,
        datos.anio,
        JSON.stringify(datos.estudios),
        // Vacía puede ser que aún no se sepa: no pisa lo que ya hubiera.
        datos.distribuidoras.length ? JSON.stringify(datos.distribuidoras) : null,
        JSON.stringify(datos.plataformas),
        datos.portadaId,
        datos.salida ? JSON.stringify(datos.salida) : null,
        estado,
        nota,
        // Ni en la wishlist ni EN PROCESO se comenta.
        admiteComentario(estado) ? entrada.comentario.trim() : '',
        iso,
        iso,
        estado === 'pendiente' ? iso : null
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
