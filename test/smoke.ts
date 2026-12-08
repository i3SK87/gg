/**
 * Prueba de humo del núcleo de GG. Corre en Node 24 pelado, sin Electron, sin
 * red (IGDB y Twitch van fingidos) y sobre carpetas temporales.
 *
 *   npm test
 */
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { contarJuegos, dinero, filtrar, notaPermitida, notaValida, ordenar, urlPortada } from '../src/shared/juegos'
import { consultaBusqueda, consultaPorId, consultaSteam, interpretar, steamIdDe } from '../src/shared/igdb'
import { DatabaseSync } from 'node:sqlite'
import { PreciosSteam, leerPrecio } from '../src/main/steam'
import type { DatosJuego, JuegoApuntado } from '../src/shared/tipos'
import { Estanteria } from '../src/main/estanteria'
import { ClienteIgdb } from '../src/main/igdbRed'
import { Portadas, idDeUrl } from '../src/main/portadas'
import { clientIdGuardado, guardarCredenciales, leerCredenciales, type Cifrador } from '../src/main/credenciales'

let hechas = 0
let fallos = 0

function igual(real: unknown, esperado: unknown, que: string): void {
  hechas++
  const a = JSON.stringify(real)
  const b = JSON.stringify(esperado)
  if (a !== b) {
    fallos++
    console.error(`✗ ${que}\n    real:     ${a}\n    esperado: ${b}`)
  }
}

function cierto(x: unknown, que: string): void {
  igual(Boolean(x), true, que)
}

async function falla(fn: () => unknown, trozo: string, que: string): Promise<void> {
  hechas++
  try {
    await fn()
    fallos++
    console.error(`✗ ${que}: no ha fallado`)
  } catch (e) {
    const m = (e as Error).message
    if (!m.includes(trozo)) {
      fallos++
      console.error(`✗ ${que}: falló con «${m}», se esperaba «${trozo}»`)
    }
  }
}

const temporales: string[] = []
function carpeta(): string {
  const c = mkdtempSync(join(tmpdir(), 'gg-prueba-'))
  temporales.push(c)
  return c
}

function juego(igdbId: number, titulo: string, extra: Partial<JuegoApuntado> = {}): JuegoApuntado {
  return {
    igdbId,
    titulo,
    anio: 2020,
    estudios: [],
    plataformas: [],
    portadaId: null,
    estado: 'completado',
    nota: 3,
    comentario: '',
    apuntado: '2026-01-01T00:00:00.000Z',
    actualizado: '2026-01-01T00:00:00.000Z',
    ...extra
  }
}

function datos(igdbId: number, titulo: string, extra: Partial<DatosJuego> = {}): DatosJuego {
  return { igdbId, titulo, anio: 2019, estudios: ['Estudio'], plataformas: ['PC'], portadaId: 'co1abc', ...extra }
}

/** Un `fetch` falso que contesta por orden y apunta lo que se le pidió. */
function fetchFalso(respuestas: (() => Response)[]): { pedir: typeof fetch; llamadas: { url: string; init?: RequestInit }[] } {
  const llamadas: { url: string; init?: RequestInit }[] = []
  let i = 0
  const pedir = (async (url: string | URL | Request, init?: RequestInit) => {
    llamadas.push({ url: String(url), init })
    const r = respuestas[i++]
    if (!r) throw new Error('sin más respuestas fingidas')
    return r()
  }) as typeof fetch
  return { pedir, llamadas }
}

const json = (cuerpo: unknown, status = 200) => () => new Response(JSON.stringify(cuerpo), { status })
const caida = () => () => {
  throw new TypeError('fetch failed')
}

async function principal(): Promise<void> {
  // ── Notas y orden ──────────────────────────────────────
  igual([0, 1, 3, 5, 6, 2.5, '3', null].map(notaValida), [false, true, true, true, false, false, false, false], 'notas válidas: enteros del 1 al 5')
  igual([contarJuegos(0), contarJuegos(1), contarJuegos(38)], ['0 JUEGOS', '1 JUEGO', '38 JUEGOS'], 'contar juegos')
  igual(urlPortada('co1abc'), 'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg', 'url de portada')

  const lista = [
    juego(1, 'Celeste', { nota: 5, anio: 2018, apuntado: '2026-03-01T00:00:00.000Z' }),
    juego(2, 'Ábaco', { nota: 3, anio: null, apuntado: '2026-05-01T00:00:00.000Z' }),
    juego(3, 'hades', { nota: 5, anio: 2020, apuntado: '2026-04-01T00:00:00.000Z' }),
    juego(4, 'Braid', { nota: 4, anio: 2008, apuntado: '2026-04-01T00:00:00.000Z' })
  ]
  const titulos = (l: JuegoApuntado[]) => l.map((j) => j.titulo)
  igual(titulos(ordenar(lista, 'recientes')), ['Ábaco', 'Braid', 'hades', 'Celeste'], 'orden: recientes, desempate por título')
  igual(titulos(ordenar(lista, 'nota')), ['Celeste', 'hades', 'Braid', 'Ábaco'], 'orden: nota')
  igual(titulos(ordenar(lista, 'anio')), ['hades', 'Celeste', 'Braid', 'Ábaco'], 'orden: año, sin año al final')
  igual(titulos(ordenar(lista, 'titulo')), ['Ábaco', 'Braid', 'Celeste', 'hades'], 'orden: título sin mirar tildes ni mayúsculas')
  igual(lista[0].titulo, 'Celeste', 'ordenar no toca la lista original')

  // ── Estados ────────────────────────────────────────────
  igual(
    [notaPermitida('completado', 4), notaPermitida('completado', null), notaPermitida('wishlist', null), notaPermitida('wishlist', 3)],
    [true, false, true, false],
    'completado pide nota; wishlist no la admite'
  )
  igual(
    [notaPermitida('pendiente', null), notaPermitida('pendiente', 2), notaPermitida('drop', null), notaPermitida('drop', 6)],
    [true, true, true, false],
    'pendiente y drop: nota opcional'
  )
  const mezcla = [
    juego(1, 'Celeste', { nota: 5 }),
    juego(2, 'Doom', { estado: 'wishlist', nota: null }),
    juego(3, 'Anthem', { estado: 'drop', nota: null }),
    juego(4, 'Hades', { estado: 'pendiente', nota: 4 })
  ]
  igual(titulos(filtrar(mezcla, 'wishlist')), ['Doom'], 'filtro por estado')
  igual(filtrar(mezcla, 'todo').length, 4, 'filtro todo')
  igual(titulos(ordenar(mezcla, 'nota')), ['Celeste', 'Hades', 'Anthem', 'Doom'], 'orden por nota: sin nota al final')
  igual(dinero(2450).replace(/\s/g, ' '), '24,50 €', 'precio en euros')

  // ── IGDB sin red ───────────────────────────────────────
  igual(
    consultaBusqueda('Hollow "Knight" \\ x\n'),
    'search "Hollow \\"Knight\\" \\\\ x"; fields name,first_release_date,cover.image_id,platforms.name,platforms.abbreviation,involved_companies.developer,involved_companies.company.name; where version_parent = null; limit 20;',
    'consulta de búsqueda con comillas y barras escapadas'
  )
  cierto(consultaPorId([5, 7]).endsWith('where id = (5,7); limit 2;'), 'consulta por id')
  igual(consultaSteam([5]), 'fields external_games.url,websites.url; where id = (5); limit 1;', 'consulta de Steam')
  igual(
    [
      steamIdDe({ id: 1, external_games: [{ url: 'https://www.gog.com/game/x' }, { url: 'https://store.steampowered.com/app/1145360' }] }),
      steamIdDe({ id: 2, websites: [{ url: 'https://store.steampowered.com/app/367520/Hollow_Knight/' }] }),
      steamIdDe({ id: 3, websites: [{ url: 'https://supergiantgames.com' }] }),
      steamIdDe({ id: 4 })
    ],
    [1145360, 367520, null, null],
    'número de Steam desde tiendas o webs'
  )

  // ── Precios de Steam ───────────────────────────────────
  igual(
    leerPrecio(7, { success: true, data: { price_overview: { currency: 'EUR', initial: 2450, final: 1225, discount_percent: 50 } } }),
    { tipo: 'precio', steamId: 7, moneda: 'EUR', final: 1225, inicial: 2450, descuento: 50 },
    'precio rebajado'
  )
  igual(leerPrecio(7, { success: true, data: [] }), { tipo: 'sin-precio', steamId: 7 }, 'en Steam sin precio')
  igual(leerPrecio(7, { success: false }), { tipo: 'sin-precio', steamId: 7 }, 'Steam no lo encuentra')
  {
    let reloj = 0
    const { pedir, llamadas } = fetchFalso([
      json({ '1': { success: true, data: { price_overview: { currency: 'EUR', initial: 999, final: 999, discount_percent: 0 } } }, '2': { success: true, data: [] } }),
      json({ '1': { success: true, data: { price_overview: { currency: 'EUR', initial: 999, final: 499, discount_percent: 50 } } } })
    ])
    const p = new PreciosSteam(pedir, () => reloj)
    const a = await p.de([1, 2, 1])
    igual([a.get(1)?.tipo, a.get(2)?.tipo], ['precio', 'sin-precio'], 'precios de dos juegos')
    cierto(llamadas[0].url.includes('appids=1%2C2') && llamadas[0].url.includes('cc=es'), 'una sola consulta, en la tienda de España')
    await p.de([1])
    igual(llamadas.length, 1, 'dentro de la hora no se vuelve a preguntar')
    reloj = 61 * 60 * 1000
    const b = await p.de([1])
    igual([llamadas.length, (b.get(1) as { final: number }).final], [2, 499], 'pasada la hora, precio nuevo')
    await falla(() => new PreciosSteam(fetchFalso([caida()]).pedir).de([1]), 'SIN CONEXIÓN CON STEAM', 'Steam sin internet')
  }

  igual(
    interpretar({
      id: 1030300,
      name: ' Hollow Knight: Silksong ',
      first_release_date: 1756944000, // 4 de septiembre de 2025
      cover: { image_id: 'co9xyz' },
      platforms: [
        { name: 'PC (Microsoft Windows)', abbreviation: 'PC' },
        { name: 'Nintendo Switch', abbreviation: 'Switch' },
        { name: 'PlayStation 5', abbreviation: 'PS5' },
        { name: 'Xbox Series X|S', abbreviation: 'Series X|S' },
        { name: 'Algo raro' },
        { name: 'PC (Microsoft Windows)' }
      ],
      involved_companies: [
        { developer: true, company: { name: 'Team Cherry' } },
        { developer: false, company: { name: 'Distribuidora' } },
        { developer: true, company: { name: 'Team Cherry' } }
      ]
    }),
    {
      igdbId: 1030300,
      titulo: 'Hollow Knight: Silksong',
      anio: 2025,
      estudios: ['Team Cherry'],
      plataformas: ['PC', 'Switch', 'PS5', 'Xbox Series', 'Algo raro'],
      portadaId: 'co9xyz'
    },
    'interpretar un juego completo'
  )
  igual(
    interpretar({ id: 9 }),
    { igdbId: 9, titulo: 'Juego 9', anio: null, estudios: [], plataformas: [], portadaId: null },
    'interpretar un juego sin nada'
  )

  // ── La estantería ──────────────────────────────────────
  const dir = carpeta()
  const ruta = join(dir, 'gg.db')
  let e = new Estanteria(ruta)
  igual(e.lista(), [], 'estantería nueva, vacía')

  const primero = e.apuntar({ datos: datos(10, 'Outer Wilds'), estado: 'completado', nota: 5, comentario: '  Lo mejor.  ' }, new Date('2026-12-01T10:00:00Z'))
  igual([primero.titulo, primero.nota, primero.comentario, primero.apuntado], ['Outer Wilds', 5, 'Lo mejor.', '2026-12-01T10:00:00.000Z'], 'apuntar')
  igual(primero.plataformas, ['PC'], 'las listas vuelven como listas')

  const editado = e.apuntar(
    { datos: datos(10, 'Outer Wilds', { plataformas: ['PC', 'PS5'] }), estado: 'completado', nota: 4, comentario: 'Otra vez' },
    new Date('2026-12-05T10:00:00Z')
  )
  igual(
    [editado.nota, editado.comentario, editado.apuntado, editado.actualizado, editado.plataformas],
    [4, 'Otra vez', '2026-12-01T10:00:00.000Z', '2026-12-05T10:00:00.000Z', ['PC', 'PS5']],
    'editar no mueve la fecha en que se apuntó'
  )
  igual(e.lista().length, 1, 'editar no duplica')

  await falla(() => e.apuntar({ datos: datos(11, 'X'), estado: 'completado', nota: 6, comentario: '' }), 'DEL 1 AL 5', 'nota 6, rechazada')
  await falla(() => e.apuntar({ datos: datos(11, 'X'), estado: 'completado', nota: null, comentario: '' }), 'NECESITA NOTA', 'completado sin nota, rechazado')
  await falla(() => e.apuntar({ datos: datos(11, 'X'), estado: 'wishlist', nota: 3, comentario: '' }), 'NO LLEVA NOTA', 'wishlist con nota, rechazado')
  await falla(() => e.apuntar({ datos: datos(11, 'X'), estado: 'roto' as never, nota: null, comentario: '' }), 'ESTADO', 'estado raro, rechazado')
  await falla(() => e.apuntar({ datos: datos(0, 'X'), estado: 'completado', nota: 3, comentario: '' }), 'id de IGDB', 'id 0, rechazado')

  e.apuntar({ datos: datos(20, 'Hades', { portadaId: 'co2hds' }), estado: 'pendiente', nota: null, comentario: '' })
  e.apuntar({ datos: datos(21, 'Doom'), estado: 'wishlist', nota: null, comentario: '' })
  igual([e.obtener(20)?.estado, e.obtener(20)?.nota, e.obtener(21)?.estado], ['pendiente', null, 'wishlist'], 'pendiente sin nota y wishlist')
  igual(
    [...e.apuntes([10, 20, 30]).entries()],
    [[10, { estado: 'completado', nota: 4 }], [20, { estado: 'pendiente', nota: null }]],
    'apuntes de los que ya están'
  )
  igual([...e.apuntes([]).entries()], [], 'apuntes de nada')
  igual([...e.steamGuardado([21, 99]).entries()], [[21, undefined], [99, undefined]], 'Steam sin mirar')
  e.ponerSteam(21, 2280)
  e.ponerSteam(20, null)
  igual([...e.steamGuardado([20, 21]).entries()], [[20, null], [21, 2280]], 'Steam guardado: número o que no está')
  e.apuntar({ datos: datos(21, 'Doom'), estado: 'completado', nota: 5, comentario: '' })
  igual(e.steamGuardado([21]).get(21), 2280, 'editar no olvida el número de Steam')
  e.quitar(21)
  igual([...e.portadasEnUso()].sort(), ['co1abc', 'co2hds'], 'portadas en uso')

  e.ponerAjuste('a', '1')
  e.ponerAjuste('a', '2')
  igual(e.ajuste('a'), '2', 'ajuste sobrescrito')
  e.ponerAjuste('a', null)
  igual(e.ajuste('a'), null, 'ajuste borrado')

  igual(e.quitar(20), true, 'quitar')
  igual(e.quitar(20), false, 'quitar lo que ya no está')
  e.cerrar()

  // Al abrir otra vez, la migración no se repite y los datos siguen ahí.
  e = new Estanteria(ruta)
  igual(e.lista().map((j) => j.titulo), ['Outer Wilds'], 'reabrir conserva el inventario')

  // Una base de la 0.1 (versión 1) pasa a la 2 con todo completado.
  {
    const vieja = join(carpeta(), 'gg.db')
    const db = new DatabaseSync(vieja)
    db.exec(`CREATE TABLE juegos (igdb_id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, anio INTEGER, estudios TEXT NOT NULL DEFAULT '[]',
      plataformas TEXT NOT NULL DEFAULT '[]', portada_id TEXT, nota INTEGER NOT NULL CHECK (nota BETWEEN 1 AND 5),
      comentario TEXT NOT NULL DEFAULT '', apuntado TEXT NOT NULL, actualizado TEXT NOT NULL);
      CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      INSERT INTO juegos VALUES (7, 'Braid', 2008, '[]', '["PC"]', NULL, 4, 'Bien', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
      INSERT INTO ajustes VALUES ('igdb.clientId', 'abc');
      PRAGMA user_version = 1;`)
    db.close()
    const m = new Estanteria(vieja)
    const b = m.obtener(7)
    igual([b?.titulo, b?.estado, b?.nota, b?.comentario, b?.plataformas], ['Braid', 'completado', 4, 'Bien', ['PC']], 'migración: lo de antes, completado')
    igual(m.ajuste('igdb.clientId'), 'abc', 'migración: los ajustes siguen')
    m.cerrar()
  }

  // Una base de la 0.2 (versión 2): «jugando» pasa a «pendiente» y «pendiente» a «wishlist».
  {
    const v2 = join(carpeta(), 'gg.db')
    const db = new DatabaseSync(v2)
    db.exec(`CREATE TABLE juegos (igdb_id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, anio INTEGER, estudios TEXT NOT NULL DEFAULT '[]',
      plataformas TEXT NOT NULL DEFAULT '[]', portada_id TEXT,
      estado TEXT NOT NULL DEFAULT 'completado' CHECK (estado IN ('completado', 'jugando', 'pendiente', 'drop')),
      nota INTEGER CHECK (nota IS NULL OR nota BETWEEN 1 AND 5), comentario TEXT NOT NULL DEFAULT '',
      apuntado TEXT NOT NULL, actualizado TEXT NOT NULL, steam_id INTEGER, steam_mirado INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      INSERT INTO juegos VALUES (1, 'A', NULL, '[]', '[]', NULL, 'jugando', 3, '', 'x', 'x', NULL, 0);
      INSERT INTO juegos VALUES (2, 'B', NULL, '[]', '[]', NULL, 'pendiente', NULL, '', 'x', 'x', 1145360, 1);
      INSERT INTO juegos VALUES (3, 'C', NULL, '[]', '[]', NULL, 'drop', NULL, '', 'x', 'x', NULL, 0);
      INSERT INTO juegos VALUES (4, 'D', NULL, '[]', '[]', NULL, 'completado', 5, '', 'x', 'x', NULL, 0);
      PRAGMA user_version = 2;`)
    db.close()
    const m = new Estanteria(v2)
    igual(
      m.lista().sort((x, y) => x.igdbId - y.igdbId).map((j) => [j.estado, j.nota]),
      [['pendiente', 3], ['wishlist', null], ['drop', null], ['completado', 5]],
      'migración 3: jugando → pendiente, pendiente → wishlist'
    )
    igual(m.steamGuardado([2]).get(2), 1145360, 'migración 3: el número de Steam sigue')
    m.cerrar()
  }

  // ── Credenciales ───────────────────────────────────────
  const cifrador: Cifrador = {
    cifrar: (t) => 'x' + Buffer.from(t).toString('base64'),
    descifrar: (c) => {
      if (!c.startsWith('x')) throw new Error('no es mío')
      return Buffer.from(c.slice(1), 'base64').toString()
    }
  }
  igual(leerCredenciales(e, cifrador), null, 'sin credenciales')
  guardarCredenciales(e, cifrador, { clientId: 'id1', secret: 's3cr3t' })
  igual(leerCredenciales(e, cifrador), { clientId: 'id1', secret: 's3cr3t' }, 'credenciales guardadas y leídas')
  cierto(!JSON.stringify(e.ajuste('igdb.secreto')).includes('s3cr3t'), 'el secreto no se guarda en claro')
  igual(clientIdGuardado(e), 'id1', 'id guardado')
  e.ponerAjuste('igdb.secreto', 'basura')
  igual(leerCredenciales(e, cifrador), null, 'un secreto que no se descifra cuenta como que no hay')
  guardarCredenciales(e, cifrador, null)
  igual([e.ajuste('igdb.clientId'), e.ajuste('igdb.secreto')], [null, null], 'desconectar borra las dos')
  e.cerrar()

  // ── Cliente de IGDB con red fingida ────────────────────
  const cred = { clientId: 'id1', secret: 's' }
  const juegoIgdb = { id: 5, name: 'Celeste', first_release_date: 1516838400 }

  {
    const { pedir, llamadas } = fetchFalso([
      json({ access_token: 'T1', expires_in: 5000000 }),
      json([juegoIgdb]),
      json([juegoIgdb])
    ])
    const c = new ClienteIgdb(() => cred, pedir)
    igual((await c.buscar('celeste')).map((j) => [j.titulo, j.anio]), [['Celeste', 2018]], 'buscar')
    await c.buscar('celeste')
    igual(llamadas.length, 3, 'el token se reutiliza: un token para dos búsquedas')
    const cab = llamadas[1].init?.headers as Record<string, string>
    igual([cab['Client-ID'], cab.Authorization], ['id1', 'Bearer T1'], 'cabeceras de IGDB')
    igual(await c.buscar('   '), [], 'buscar nada no llama a nadie')
    igual(llamadas.length, 3, 'ni una llamada más')
  }
  {
    const { pedir, llamadas } = fetchFalso([
      json({ access_token: 'T1', expires_in: 5000000 }),
      json({ message: 'no' }, 401),
      json({ access_token: 'T2', expires_in: 5000000 }),
      json([juegoIgdb])
    ])
    const c = new ClienteIgdb(() => cred, pedir)
    igual((await c.buscar('celeste')).length, 1, 'un 401 pide token nuevo y reintenta')
    igual((llamadas[3].init?.headers as Record<string, string>).Authorization, 'Bearer T2', 'con el token nuevo')
  }
  {
    const { pedir } = fetchFalso([json({ access_token: 'T1' }), json({}, 401), json({ access_token: 'T2' }), json({}, 401)])
    const c = new ClienteIgdb(() => cred, pedir)
    await falla(() => c.buscar('x'), 'IGDB HA FALLADO (401)', 'dos 401 seguidos: se rinde')
  }
  await falla(() => new ClienteIgdb(() => null, fetchFalso([]).pedir).buscar('x'), 'FALTA CONECTAR', 'sin credenciales')
  await falla(
    () => new ClienteIgdb(() => cred, fetchFalso([json({ status: 400 }, 400)]).pedir).probar(cred),
    'NO ACEPTA',
    'credenciales malas'
  )
  await falla(() => new ClienteIgdb(() => cred, fetchFalso([caida()]).pedir).probar(cred), 'SIN CONEXIÓN CON TWITCH', 'sin internet')
  await falla(
    () => new ClienteIgdb(() => cred, fetchFalso([json({ access_token: 'T' }), json([], 429)]).pedir).buscar('x'),
    'DEMASIADAS',
    'límite de IGDB'
  )

  // ── Portadas ───────────────────────────────────────────
  igual(
    [idDeUrl('gg-portada://portada/co1abc.jpg'), idDeUrl('gg-portada://portada/../x.jpg'), idDeUrl('gg-portada://portada/a%2Fb.jpg'), idDeUrl('basura')],
    // El «..» lo resuelve la propia URL: queda «x», un id normal y dentro de la carpeta.
    ['co1abc', 'x', null, null],
    'ids de portada: solo letras, números y guion bajo'
  )
  {
    const dirP = join(carpeta(), 'portadas')
    const { pedir, llamadas } = fetchFalso([() => new Response(new Uint8Array([1, 2, 3])), () => new Response(null, { status: 404 })])
    const p = new Portadas(dirP, pedir)
    igual([...((await p.obtener('co1abc')) ?? [])], [1, 2, 3], 'portada bajada')
    igual([...((await p.obtener('co1abc')) ?? [])], [1, 2, 3], 'portada de disco')
    igual(llamadas.length, 1, 'la segunda vez no se baja')
    igual(await p.obtener('co404'), null, 'portada que no existe')
    igual(await p.obtener('../fuera'), null, 'id raro, ni se pide')
    igual(llamadas.length, 2, 'el id raro no ha llamado a nadie')
    writeFileSync(join(dirP, 'co2hds.jpg'), 'x')
    writeFileSync(join(dirP, 'otra-cosa.txt'), 'x')
    igual(p.limpiar(new Set(['co1abc'])), 1, 'limpiar borra la que sobra')
    igual(readdirSync(dirP).sort(), ['co1abc.jpg', 'otra-cosa.txt'], 'y deja lo demás')
  }
}

principal()
  .catch((e) => {
    fallos++
    console.error('✗ la prueba ha reventado:', e)
  })
  .finally(() => {
    for (const c of temporales) rmSync(c, { recursive: true, force: true })
    if (fallos) {
      console.error(`\n${fallos} de ${hechas} comprobaciones han fallado.`)
      process.exit(1)
    }
    console.log(`${hechas} comprobaciones, todas bien.`)
  })

