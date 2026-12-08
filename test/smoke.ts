/**
 * Prueba de humo del núcleo de GG. Corre en Node 24 pelado, sin Electron, sin
 * red (IGDB y Twitch van fingidos) y sobre carpetas temporales.
 *
 *   npm test
 */
import { mkdtempSync, readFileSync as leerArchivo, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queToca, textoAvisoDrop } from '../src/shared/abandono'
import { PreciosTiendas, enlaceDeTienda } from '../src/main/tiendas'
import {
  dondeSeVende,
  elegirGog,
  elegirNintendo,
  leerPreciosGog,
  leerPreciosMicrosoft,
  leerPreciosNintendo,
  masBarato,
  mismoJuego
} from '../src/shared/tiendas'
import { aniosDe, filtrarPorAnio, contarJuegos, dinero, filtrar, hoy, noHaSalido, porFechaDeSalida, notaPermitida, notaValida, ordenar, textoSalida, urlPortada } from '../src/shared/juegos'
import { esBajada, siguienteVisto, textoRebaja } from '../src/shared/rebajas'
import { cambiosPendientes, eventosDeseados, idDeEvento } from '../src/shared/calendario'
import { consultaBusqueda, consultaContiene, consultaPorId, juntarResultados, consultaSteam, interpretar, salidaDe, steamIdDe } from '../src/shared/igdb'
import { DatabaseSync } from 'node:sqlite'
import { PreciosSteam, leerPrecio } from '../src/main/steam'
import { PreciosInstant } from '../src/main/instantGaming'
import { candidatos, esUrlIg, leerFicha, leerMapa, mapasDeProductos, slugsDeTitulo } from '../src/shared/instantGaming'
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
    distribuidoras: [],
    plataformas: [],
    portadaId: null,
    salida: null,
    estado: 'completado',
    nota: 3,
    comentario: '',
    apuntado: '2026-01-01T00:00:00.000Z',
    actualizado: '2026-01-01T00:00:00.000Z',
    ...extra
  }
}

function datos(igdbId: number, titulo: string, extra: Partial<DatosJuego> = {}): DatosJuego {
  return { igdbId, titulo, anio: 2019, estudios: ['Estudio'], distribuidoras: ['Distribuidora'], plataformas: ['PC'], portadaId: 'co1abc', salida: null, ...extra }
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
  igual(titulos(ordenar(lista, 'valoracion-mas')), ['Celeste', 'hades', 'Braid', 'Ábaco'], 'orden: valoración +, desempate por título')
  igual(titulos(ordenar(lista, 'valoracion-menos')), ['Ábaco', 'Braid', 'Celeste', 'hades'], 'orden: valoración −')
  igual(titulos(ordenar(lista, 'fecha')), ['hades', 'Celeste', 'Braid', 'Ábaco'], 'orden por defecto: fecha, lo más nuevo arriba y sin fecha al final')
  {
    const conFechas = [
      juego(1, 'Viejo', { anio: 2018 }),
      juego(2, 'Nuevo', { anio: 2026, salida: { fecha: '2026-05-01', precision: 'dia' } }),
      juego(3, 'Sin fecha', { anio: null, salida: { fecha: null, precision: 'tbd' } }),
      juego(4, 'Otro nuevo', { anio: 2026 })
    ]
    igual(aniosDe(conFechas), ['tba', 2026, 2018], 'años para elegir: TBA y del más nuevo al más viejo')
    igual(
      [titulos(filtrarPorAnio(conFechas, 2026)), titulos(filtrarPorAnio(conFechas, 'tba')), filtrarPorAnio(conFechas, 'todos').length],
      [['Nuevo', 'Otro nuevo'], ['Sin fecha'], 4],
      'filtro por año de salida'
    )
  }
  igual(titulos(ordenar(lista, 'a-z')), ['Ábaco', 'Braid', 'Celeste', 'hades'], 'orden: A-Z sin mirar tildes ni mayúsculas')
  igual(titulos(ordenar(lista, 'z-a')), ['hades', 'Celeste', 'Braid', 'Ábaco'], 'orden: Z-A')
  igual(lista[0].titulo, 'Celeste', 'ordenar no toca la lista original')

  // ── Estados ────────────────────────────────────────────
  igual(
    [notaPermitida('completado', 4), notaPermitida('completado', null), notaPermitida('wishlist', null), notaPermitida('wishlist', 3)],
    [true, false, true, false],
    'completado pide nota; wishlist no la admite'
  )
  igual(
    [notaPermitida('pendiente', null), notaPermitida('pendiente', 2), notaPermitida('drop', null), notaPermitida('drop', 3), notaPermitida('drop', 9)],
    [true, false, true, true, false],
    'EN PROCESO, sin nota; DROP, con nota o sin ella'
  )
  const mezcla = [
    juego(1, 'Celeste', { nota: 5 }),
    juego(2, 'Doom', { estado: 'wishlist', nota: null }),
    juego(3, 'Anthem', { estado: 'drop', nota: null }),
    juego(4, 'Hades', { estado: 'pendiente', nota: 4 })
  ]
  igual(titulos(filtrar(mezcla, 'wishlist')), ['Doom'], 'filtro por estado')
  igual(filtrar(mezcla, 'todo').length, 4, 'filtro todo')
  igual(titulos(ordenar(mezcla, 'valoracion-mas')), ['Celeste', 'Hades', 'Anthem', 'Doom'], 'valoración +: sin nota al final')
  igual(titulos(ordenar(mezcla, 'valoracion-menos')), ['Hades', 'Celeste', 'Anthem', 'Doom'], 'valoración −: sin nota también al final')
  igual(dinero(2450).replace(/\s/g, ' '), '24,50 €', 'precio en euros')

  // ── IGDB sin red ───────────────────────────────────────
  igual(
    consultaBusqueda('Hollow "Knight" \\ x\n'),
    'search "Hollow \\"Knight\\" \\\\ x"; fields name,first_release_date,cover.image_id,platforms.name,platforms.abbreviation,involved_companies.developer,involved_companies.publisher,involved_companies.company.name,release_dates.date,release_dates.date_format,release_dates.platform.name; where version_parent = null & game_type = (0,8,9,10,11) & involved_companies.publisher = true & (total_rating_count > 0 | hypes > 0) & game_status != (6,7); limit 200;',
    'consulta de búsqueda con comillas y barras escapadas'
  )
  cierto(
    consultaContiene('Pokémon  -').includes(
      'where (name ~ "Pokémon"* | name ~ *" Pokémon"* | alternative_names.name ~ "Pokémon"* | alternative_names.name ~ *" Pokémon"* | slug ~ "pokemon"* | slug ~ *"-pokemon"*) & version_parent = null'
    ),
    'segunda consulta: cada palabra en el título, los nombres alternativos o el slug; los signos sueltos no cuentan'
  )
  igual(
    juntarResultados([{ id: 1, name: 'A' }, { id: 2, name: 'B' }], [{ id: 2, name: 'B' }, { id: 3, name: 'C' }]).map((j) => j.id),
    [1, 2, 3],
    'las dos consultas juntas, sin repetir'
  )
  cierto(consultaPorId([5, 7]).endsWith('where id = (5,7); limit 2;'), 'consulta por id')

  // ── Fecha de salida ────────────────────────────────────
  const t = (iso: string) => Date.parse(iso + 'T00:00:00Z') / 1000
  igual(
    salidaDe([
      { date: t('2026-05-27'), date_format: 0, platform: { name: 'PlayStation 5' } },
      { date: t('2027-03-18'), date_format: 0, platform: { name: 'Nintendo Switch 2' } }
    ]),
    { fecha: '2027-03-18', precision: 'dia' },
    'manda la fecha en sus plataformas (Switch 2), no la de PS5'
  )
  igual(
    salidaDe([{ date: t('2026-05-27'), date_format: 0, platform: { name: 'PlayStation 5' } }]),
    { fecha: '2026-05-27', precision: 'dia' },
    'si no sale en las suyas, la primera de cualquiera'
  )
  igual(
    salidaDe([
      { date: t('2028-12-31'), date_format: 2, platform: { name: 'PC (Microsoft Windows)' } },
      { date: t('2028-06-30'), date_format: 4, platform: { name: 'PC (Microsoft Windows)' } }
    ]),
    { fecha: '2028-06-30', precision: 't2' },
    'la primera de sus fechas, con su precisión'
  )
  igual(salidaDe([{ date_format: 7, platform: { name: 'PC (Microsoft Windows)' } }]), { fecha: null, precision: 'tbd' }, 'sin fecha: TBD')
  igual([salidaDe([]), salidaDe(undefined)], [null, null], 'sin fechas en IGDB')
  igual(
    [
      textoSalida({ fecha: '2027-03-18', precision: 'dia' }),
      textoSalida({ fecha: '2026-11-30', precision: 'mes' }),
      textoSalida({ fecha: '2027-09-30', precision: 't3' }),
      textoSalida({ fecha: '2028-12-31', precision: 'anio' }),
      textoSalida({ fecha: null, precision: 'tbd' })
    ],
    ['18 MAR 2027', 'NOV 2026', 'T3 2027', '2028', 'TBA'],
    'fecha de salida en texto'
  )
  igual(
    [
      noHaSalido({ fecha: '2026-12-09', precision: 'dia' }, '2026-12-08'),
      noHaSalido({ fecha: '2026-12-08', precision: 'dia' }, '2026-12-08'),
      noHaSalido({ fecha: null, precision: 'tbd' }, '2026-12-08'),
      noHaSalido(null, '2026-12-08')
    ],
    [true, false, true, false],
    'si ha salido: el mismo día ya cuenta como salido; TBD no; sin datos, sí'
  )
  igual(hoy(new Date(2026, 11, 8, 23, 30)), '2026-12-08', 'hoy en hora local')

  // ── Tiendas oficiales: GOG, Microsoft Store, eShop ─────
  igual(
    [mismoJuego('The Witcher 3: Wild Hunt', 'The Witcher 3: Wild Hunt — Remastered'), mismoJuego('Hades', 'Hades II'), mismoJuego('Hades', 'HADES™'), mismoJuego('Mario Kart World', 'Mario Kart World – Nintendo Switch 2 Edition')],
    [true, false, true, true],
    'el título de tienda es ese juego, con o sin coletilla'
  )
  igual(
    dondeSeVende({
      id: 1,
      name: 'Celeste',
      platforms: [6, 130],
      external_games: [
        { uid: '1207664643', url: 'https://www.gog.com/en/game/celeste', external_game_source: 5 },
        { uid: 'BWMQL2RPWBHB', url: 'https://www.xbox.com/x', external_game_source: 11 },
        { uid: 'BWMQL2RPWBHB', external_game_source: 54 },
        { uid: '504230', external_game_source: 1 }
      ]
    }),
    { titulo: 'Celeste', pc: true, gog: [{ id: '1207664643', url: 'https://www.gog.com/es/game/celeste' }], microsoft: ['BWMQL2RPWBHB'], nintendo: 'switch' },
    'dónde se vende, según IGDB'
  )
  igual(dondeSeVende({ id: 2, name: 'X', platforms: [130, 508] }).nintendo, 'switch2', 'Switch 2 manda sobre Switch')
  const gogCrudo = { _embedded: { items: [{ _links: { self: { href: 'https://api.gog.com/api/products/1922826619/prices?countryCode=ES' } }, _embedded: { prices: [{ currency: { code: 'USD' }, finalPrice: '1 USD', basePrice: '1 USD' }, { currency: { code: 'EUR' }, basePrice: '4999 EUR', finalPrice: '3549 EUR' }] } }] } }
  igual([...leerPreciosGog(gogCrudo)], [['1922826619', { final: 3549, inicial: 4999 }]], 'GOG: precio en céntimos y en euros')
  igual(
    elegirGog({ products: [{ title: 'The Witcher 3: Wild Hunt — Songs of the Past' }, { title: 'The Witcher 3: Wild Hunt — Remastered', storeLink: 'https://www.gog.com/en/game/the_witcher_3_wild_hunt_game_of_the_year_edition', price: { finalMoney: { amount: '12.49' }, baseMoney: { amount: '49.99' } } }] }, 'The Witcher 3: Wild Hunt'),
    { final: 1249, inicial: 4999, url: 'https://www.gog.com/es/game/the_witcher_3_wild_hunt_game_of_the_year_edition' },
    'GOG por título: la edición que está a la venta'
  )
  const ms = (plataforma: string, lista: number, msrp: number, acciones = ['Purchase']) => ({ Actions: acciones, Conditions: { ClientConditions: { AllowedPlatforms: [{ PlatformName: plataforma }] } }, OrderManagementData: { Price: { CurrencyCode: 'EUR', ListPrice: lista, MSRP: msrp } } })
  igual(
    [...leerPreciosMicrosoft({ Products: [
      { ProductId: '9P8DL6W0JBB8', DisplaySkuAvailabilities: [{ Availabilities: [ms('Windows.Desktop', 0, 0), ms('Windows.Desktop', 12.49, 24.99), ms('Windows.Desktop', 24.99, 24.99, ['Details'])] }] },
      { ProductId: 'BR765873CQJD', DisplaySkuAvailabilities: [{ Availabilities: [ms('Windows.Xbox', 9.99, 39.99)] }] }
    ] })],
    [['9P8DL6W0JBB8', { final: 1249, inicial: 2499 }]],
    'Microsoft Store: solo la compra para PC'
  )
  const nin = { response: { docs: [
    { title: 'Hades II', nsuid_txt: ['1'], system_names_txt: ['Nintendo Switch 2'], url: '/es-es/Juegos/h2.html' },
    { title: 'Hades', nsuid_txt: ['70010000033132'], system_names_txt: ['Nintendo Switch'], url: '/es-es/Juegos/Hades-1821819.html' }
  ] } }
  igual(
    [elegirNintendo(nin, 'Hades', 'switch2'), elegirNintendo(nin, 'Celeste', 'switch')],
    [{ nsuid: '70010000033132', url: 'https://www.nintendo.com/es-es/Juegos/Hades-1821819.html' }, null],
    'eShop: el de ese título; en Switch 2 vale la versión de Switch'
  )
  igual(
    [...leerPreciosNintendo({ prices: [
      { title_id: 1, sales_status: 'onsale', regular_price: { currency: 'EUR', raw_value: '24.99' }, discount_price: { raw_value: '12.49' } },
      { title_id: 2, sales_status: 'onsale', regular_price: { currency: 'EUR', raw_value: '79.99' } },
      { title_id: 3, sales_status: 'not_found' }
    ] })],
    [['1', { final: 1249, inicial: 2499 }], ['2', { final: 7999, inicial: 7999 }]],
    'eShop: precio normal y rebajado'
  )
  igual(
    masBarato(
      { tipo: 'precio', steamId: 1, moneda: 'EUR', final: 2499, inicial: 2499, descuento: 0 },
      { tipo: 'precio', final: 1800, inicial: 3000, moneda: 'EUR', url: 'u' },
      [{ tienda: 'gog', final: 1249, inicial: 2499, moneda: 'EUR', url: 'u' }]
    ),
    { rotulo: 'GOG', final: 1249, inicial: 2499, moneda: 'EUR' },
    'la más barata de todas'
  )
  igual(
    [masBarato(undefined, { tipo: 'precio', final: 900, inicial: 1500, moneda: 'EUR', url: 'u' }, []), masBarato({ tipo: 'no-esta' }, { tipo: 'agotado', url: 'u' }, [])],
    [{ rotulo: 'INSTANT GAMING', final: 900, inicial: 1500, moneda: 'EUR' }, null],
    'la más barata: Instant Gaming (con su precio de antes), o ninguna; agotado no cuenta'
  )
  igual(
    [enlaceDeTienda('https://www.gog.com/es/game/celeste'), enlaceDeTienda('https://apps.microsoft.com/detail/9p8dl6w0jbb8?hl=es-ES&gl=ES'), enlaceDeTienda('https://www.nintendo.com/es-es/Juegos/Hades-1821819.html'), enlaceDeTienda('https://malo.com/es-es/x'), enlaceDeTienda('https://www.gog.com.malo.com/es/game/x')],
    [true, true, true, false, false],
    'solo se abren enlaces de las tiendas'
  )
  {
    const pedidas: string[] = []
    let caido = false
    const pedir = (async (url: string) => {
      pedidas.push(url)
      if (caido) throw new Error('sin red')
      if (url.includes('api.gog.com')) return new Response(JSON.stringify(gogCrudo))
      if (url.includes('searching.nintendo')) return new Response(JSON.stringify(nin))
      if (url.includes('api.ec.nintendo')) return new Response(JSON.stringify({ prices: [{ title_id: 70010000033132, sales_status: 'onsale', regular_price: { currency: 'EUR', raw_value: '24.99' } }] }))
      return new Response('{}', { status: 404 })
    }) as typeof fetch
    let ahora = 0
    const t = new PreciosTiendas(pedir, () => ahora)
    const donde = new Map([
      [10, { titulo: 'MindsEye', pc: true, gog: [{ id: '1922826619', url: 'https://www.gog.com/es/game/mindseye' }], microsoft: [], nintendo: null }],
      [11, { titulo: 'Hades', pc: false, gog: [], microsoft: [], nintendo: 'switch' as const }]
    ])
    const r = await t.de(donde)
    igual(
      [r[10].map((p) => p.tienda + p.final), r[11].map((p) => p.tienda + p.final)],
      [['gog3549'], ['nintendo2499']],
      'precios de cada tienda por juego'
    )
    const antes = pedidas.length
    await t.de(donde)
    igual(pedidas.length, antes, 'una hora sin volver a preguntar')
    ahora = 2 * 60 * 60 * 1000
    caido = true
    const sinRed = await t.de(donde)
    igual([sinRed[10], sinRed[11]], [[], []], 'sin red, sin precios y sin fallar')
    caido = false
    await t.de(donde)
    igual(pedidas.length > antes + 3, true, 'lo fallido se vuelve a pedir')
  }

  // ── Por precio ─────────────────────────────────────────
  {
    const j = (id: number, titulo: string) => ({ ...datos(id, titulo), estado: 'wishlist', nota: null, comentario: '', apuntado: '', actualizado: '' }) as unknown as Parameters<typeof ordenar>[0][number]
    const lista = [j(1, 'Caro'), j(2, 'Sin precio'), j(3, 'Barato'), j(4, 'Medio')]
    const precio: Record<number, number | null> = { 1: 6999, 2: null, 3: 999, 4: 2999 }
    const de = (x: { igdbId: number }) => precio[x.igdbId]
    igual(ordenar(lista, 'precio-menos', de).map((x) => x.titulo), ['Barato', 'Medio', 'Caro', 'Sin precio'], 'precio −: lo más barato primero, sin precio al final')
    igual(ordenar(lista, 'precio-mas', de).map((x) => x.titulo), ['Caro', 'Medio', 'Barato', 'Sin precio'], 'precio +: lo más caro primero, sin precio al final')
  }

  // ── Rebajas ────────────────────────────────────────────
  igual(
    [
      esBajada('steam', 2450, 1225),
      esBajada('steam', 2450, 2449),
      esBajada('steam', 2450, 2450),
      esBajada('steam', null, 1000),
      esBajada('steam', 2450, null),
      esBajada('claves', 1432, 1410),
      esBajada('claves', 1432, 1300)
    ],
    [true, true, false, false, false, false, true],
    'qué cuenta como bajada: en claves, desde un 5 %'
  )
  igual([siguienteVisto(2450, 1225), siguienteVisto(2450, null), siguienteVisto(null, null)], [1225, 2450, null], 'último precio visto')
  igual(
    textoRebaja('Hades II', 'steam', 2450, 1225),
    { titulo: 'REBAJA · HADES II', cuerpo: `STEAM: ${dinero(2450)} → ${dinero(1225)} (−50 %)` },
    'texto del aviso de rebaja'
  )

  // ── Avisos de estreno en Google Calendar ───────────────
  const ap = (igdbId: number, titulo: string, estado: JuegoApuntado['estado'], salida: JuegoApuntado['salida']): JuegoApuntado => ({
    ...datos(igdbId, titulo, { salida }),
    estado,
    nota: null,
    comentario: '',
    apuntado: '2026-12-01T00:00:00.000Z',
    actualizado: '2026-12-01T00:00:00.000Z'
  })
  const wishlistCal = [
    ap(1, 'GTA VI', 'wishlist', { fecha: '2026-11-19', precision: 'dia' }),
    ap(2, 'Hoy', 'wishlist', { fecha: '2026-12-08', precision: 'dia' }),
    ap(3, 'Futuro', 'wishlist', { fecha: '2027-03-18', precision: 'dia' }),
    ap(4, 'Solo año', 'wishlist', { fecha: '2028-12-31', precision: 'anio' }),
    ap(5, 'Sin fecha', 'wishlist', { fecha: null, precision: 'tbd' }),
    ap(6, 'Jugando', 'pendiente', { fecha: '2027-01-01', precision: 'dia' })
  ]
  const deseados = eventosDeseados(wishlistCal, '2026-12-08', 'Europe/Madrid')
  igual(deseados.map((e) => e.summary), ['Sale hoy: Hoy', 'Sale hoy: Futuro'], 'solo wishlist, con día exacto y de hoy en adelante')
  igual(
    [deseados[1].id, deseados[1].start, deseados[1].reminders.overrides],
    ['gg3d20270318', { dateTime: '2027-03-18T08:00:00', timeZone: 'Europe/Madrid' }, [{ method: 'popup', minutes: 0 }]],
    'el evento: id fijo, a las 8:00 y aviso al empezar'
  )
  cierto(/^[a-v0-9]{5,1024}$/.test(idDeEvento(1030300, '2027-03-18')), 'el id es válido para Google')
  const firma = deseados[1].extendedProperties.private.firma
  igual(
    cambiosPendientes(
      deseados,
      [
        { id: 'gg2d20261208', firma: 'otra', fecha: '2026-12-08' },
        { id: 'gg3d20270318', firma, fecha: '2027-03-18' },
        { id: 'gg9d20270101', firma: 'x', fecha: '2027-01-01' },
        { id: 'gg8d20261101', firma: 'x', fecha: '2026-11-01' },
        { id: 'amano', firma: null, fecha: '2027-02-02' }
      ],
      '2026-12-08'
    ),
    { crear: [], cambiar: [deseados[0]], borrar: ['gg9d20270101'] },
    'cambia lo distinto, borra lo que sobra de GG, deja lo pasado y lo apuntado a mano'
  )
  igual(
    porFechaDeSalida([
      datos(1, 'Viejo', { anio: 1998 }),
      datos(2, 'Sin datos', { anio: null }),
      datos(3, 'Nuevo', { anio: 2024, salida: { fecha: '2024-03-01', precision: 'dia' } }),
      datos(4, 'Por anunciar', { anio: null, salida: { fecha: null, precision: 'tbd' } }),
      datos(5, 'Futuro', { anio: 2028, salida: { fecha: '2028-12-31', precision: 'anio' } })
    ]).map((d) => d.titulo),
    ['Por anunciar', 'Futuro', 'Nuevo', 'Viejo', 'Sin datos'],
    'resultados del más nuevo al más viejo'
  )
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

  // ── Instant Gaming ─────────────────────────────────────
  {
    const loc = (id: number, slug: string): string => `<url><loc>https://www.instant-gaming.com/es/${id}-comprar-${slug}/</loc><lastmod>2026-10-29</lastmod></url>`
    const mapa = [
      loc(5972, 'hades-pc-mac-juego-steam'),
      loc(13290, 'hades-ii-pc-steam'),
      loc(19052, 'hades-ii-switch-2-nintendo-eshop'),
      loc(13300, 'hades-ii-switch-nintendo-eshop'),
      loc(13291, 'hades-ii-deluxe-edition-pc-steam'),
      loc(22881, 'hades-2-pc-steam-latin-america'),
      loc(1465, 's-t-a-l-k-e-r-shadow-of-chernobyl-pc-juego-steam'),
      loc(9187, 'assassin-s-creed-mirage-pc-juego-ubisoft-connect-europe'),
      loc(4860, 'zelda-switch-juego-nintendo-eshop-europe'),
      loc(7913, 'onimusha-pc-steam'),
      loc(22880, 'onimusha-pc-steam'),
      loc(23691, 'onimusha-pc-xbox-series-x-s-microsoft-store')
    ].join('')
    const productos = leerMapa(`<urlset>${mapa}</urlset>`)
    igual(productos.length, 12, 'mapa de Instant Gaming leído')
    igual(
      mapasDeProductos('<loc>https://www.instant-gaming.com/sitemap_ig_products_es.xml</loc><loc>https://www.instant-gaming.com/sitemap_ig_products_es_2.xml</loc><loc>https://www.instant-gaming.com/sitemap_ig_products_fr.xml</loc>'),
      ['https://www.instant-gaming.com/sitemap_ig_products_es.xml', 'https://www.instant-gaming.com/sitemap_ig_products_es_2.xml'],
      'del índice, solo los productos en español'
    )
    igual(
      [slugsDeTitulo('S.T.A.L.K.E.R.: Shadow of Chernobyl'), slugsDeTitulo("Assassin's Creed Mirage"), slugsDeTitulo('Pokémon Leyendas: Z-A')],
      [['s-t-a-l-k-e-r-shadow-of-chernobyl'], ['assassin-s-creed-mirage', 'assassins-creed-mirage'], ['pokemon-leyendas-z-a']],
      'títulos como los escribe Instant Gaming'
    )
    const ids = (t: string, c: 'pc' | 'switch2') => candidatos(productos, t, c).map((p) => p.id)
    igual(ids('Hades', 'pc'), [5972], 'Hades no es Hades II ni «hades-2»')
    igual(ids('Hades II', 'pc'), [13290], 'en PC, sin ediciones ni claves de Latinoamérica')
    igual(ids('Hades II', 'switch2'), [19052], 'en Switch 2, la de Switch 2 si la hay')
    igual(ids('Zelda', 'switch2'), [4860], 'si no, la de Switch')
    igual([ids('S.T.A.L.K.E.R.: Shadow of Chernobyl', 'pc'), ids("Assassin's Creed Mirage", 'pc')], [[1465], [9187]], 'títulos con puntos y apóstrofos')
    igual(ids('Onimusha', 'pc'), [7913, 22880, 23691], 'Steam primero, la ficha más antigua antes; luego las demás tiendas')
    igual(ids('Onimusha', 'switch2'), [], 'sin versión de Switch, nada')
    const ficha = (o: { precio: string; hay: boolean; retail?: string; regiones?: string[] }): string =>
      `<div itemprop="offers"><meta itemprop="availability" content="http://schema.org/${o.hay ? 'InStock' : 'OutOfStock'}" />` +
      `<meta itemprop="price" content="${o.precio}" data-price-eur="${o.precio}" />` +
      (o.regiones ?? []).map((r) => `<meta itemprop="eligibleRegion" content="${r}" />`).join('') +
      (o.retail ? `<div class="retail"> ${o.retail}&nbsp;€ </div><div class="discounted"> -41% </div>` : '') +
      `<div class="total">${o.precio}&nbsp;€</div></div><div class="retail"> 99&nbsp;€ </div>`
    igual(leerFicha(ficha({ precio: '40.99', hay: true, retail: '70', regiones: ['AD', 'ES'] })), { final: 4099, inicial: 7000, hay: true, enEspana: true }, 'ficha: precio, el de antes y España')
    igual(leerFicha(ficha({ precio: '35.99', hay: true, retail: '59,99', regiones: ['AR', 'MX'] })), { final: 3599, inicial: 5999, hay: true, enEspana: false }, 'ficha que no se activa en España')
    igual(leerFicha(ficha({ precio: '0.00', hay: false })), { final: null, inicial: null, hay: false, enEspana: true }, 'ficha agotada y sin precio')
    igual(leerFicha('<html>nada</html>'), null, 'página que no es una ficha')
    igual(
      [esUrlIg('https://www.instant-gaming.com/es/13290-comprar-hades-ii-pc-steam/'), esUrlIg('https://www.instant-gaming.com.malo.com/es/1-comprar-x/'), esUrlIg('https://www.instant-gaming.com/fr/1-acheter-x/')],
      [true, false, false],
      'solo se abren fichas de Instant Gaming en España'
    )

    // Con red fingida: el mapa se baja una vez y se guarda; de cada juego, la ficha más barata que vale.
    const paginas: Record<string, string> = {
      'https://www.instant-gaming.com/sitemap_ig.xml': '<loc>https://www.instant-gaming.com/sitemap_ig_products_es.xml</loc>',
      'https://www.instant-gaming.com/sitemap_ig_products_es.xml': `<urlset>${mapa}${Array.from({ length: 1000 }, (_, i) => loc(90000 + i, `relleno-${i}-pc-steam`)).join('')}</urlset>`,
      'https://www.instant-gaming.com/es/7913-comprar-onimusha-pc-steam/': ficha({ precio: '40.99', hay: true, retail: '70', regiones: ['ES'] }),
      'https://www.instant-gaming.com/es/22880-comprar-onimusha-pc-steam/': ficha({ precio: '30.00', hay: true, retail: '70', regiones: ['US'] }),
      'https://www.instant-gaming.com/es/23691-comprar-onimusha-pc-xbox-series-x-s-microsoft-store/': ficha({ precio: '38.50', hay: true, retail: '70', regiones: ['ES'] }),
      'https://www.instant-gaming.com/es/13290-comprar-hades-ii-pc-steam/': ficha({ precio: '16.20', hay: false, regiones: ['ES'] })
    }
    const pedidas: string[] = []
    let caido = false
    const pedir = (async (url: string | URL | Request) => {
      pedidas.push(String(url))
      if (caido) throw new TypeError('fetch failed')
      const p = paginas[String(url)]
      return new Response(p ?? 'no', { status: p ? 200 : 404 })
    }) as typeof fetch
    const ruta = join(mkdtempSync(join(tmpdir(), 'gg-ig-')), 'instant-gaming.json')
    let ahora = 1_000_000
    const ig = new PreciosInstant(ruta, pedir, () => ahora)
    const r = await ig.de(new Map([
      [1, { titulo: 'Onimusha', consola: 'pc' as const }],
      [2, { titulo: 'Hades II', consola: 'pc' as const }],
      [3, { titulo: 'No existe', consola: 'pc' as const }],
      [4, { titulo: 'Onimusha', consola: null }]
    ]))
    igual(
      r,
      {
        1: { tipo: 'precio', final: 3850, inicial: 7000, moneda: 'EUR', url: 'https://www.instant-gaming.com/es/23691-comprar-onimusha-pc-xbox-series-x-s-microsoft-store/' },
        2: { tipo: 'agotado', url: 'https://www.instant-gaming.com/es/13290-comprar-hades-ii-pc-steam/' },
        3: { tipo: 'no-esta' },
        4: { tipo: 'no-esta' }
      },
      'Instant Gaming: la más barata que se activa en España; agotado; no está; ni PC ni Switch 2'
    )
    igual((JSON.parse(leerArchivo(ruta, 'utf8')) as { productos: unknown[] }).productos.length, 1012, 'el mapa se guarda en disco')
    const antes = pedidas.length
    await ig.de(new Map([[1, { titulo: 'Onimusha', consola: 'pc' as const }]]))
    igual(pedidas.length, antes, 'dentro de la hora no se vuelve a preguntar')
    // Otro arranque, con el mapa guardado: no se vuelve a bajar.
    caido = true
    const ig2 = new PreciosInstant(ruta, pedir, () => ahora)
    await falla(() => ig2.de(new Map([[1, { titulo: 'Onimusha', consola: 'pc' as const }]])), 'NO CONTESTA', 'sin red, lo dice')
    igual(pedidas.filter((u) => u.includes('sitemap')).length, 2, 'el mapa guardado sirve en el siguiente arranque')
    caido = false
    ahora += 8 * 24 * 60 * 60 * 1000
    await new PreciosInstant(ruta, pedir, () => ahora).de(new Map([[1, { titulo: 'Onimusha', consola: 'pc' as const }]]))
    igual(pedidas.filter((u) => u.includes('sitemap')).length, 4, 'a la semana, el mapa se baja otra vez')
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
        { developer: false, publisher: true, company: { name: 'Distribuidora' } },
        { developer: true, company: { name: 'Team Cherry' } }
      ]
    }),
    {
      igdbId: 1030300,
      titulo: 'Hollow Knight: Silksong',
      anio: 2025,
      estudios: ['Team Cherry'],
      distribuidoras: ['Distribuidora'],
      plataformas: ['PC', 'Switch', 'PS5', 'Xbox Series', 'Algo raro'],
      portadaId: 'co9xyz',
      salida: null
    },
    'interpretar un juego completo'
  )
  igual(
    interpretar({ id: 9 }),
    { igdbId: 9, titulo: 'Juego 9', anio: null, estudios: [], distribuidoras: [], plataformas: [], portadaId: null, salida: null },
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
  await falla(() => e.apuntar({ datos: datos(11, 'X'), estado: 'wishlist', nota: 3, comentario: '' }), 'SOLO SE VALORAN', 'wishlist con nota, rechazado')
  igual(e.apuntar({ datos: datos(11, 'X'), estado: 'drop', nota: 2, comentario: '' }).nota, 2, 'drop con nota, guardado')
  await falla(() => e.apuntar({ datos: datos(11, 'X'), estado: 'drop', nota: 6, comentario: '' }), 'DEL 1 AL 5', 'drop con nota 6, rechazado')
  igual(e.quitar(11), true, 'el de DROP se quita')
  igual(e.apuntar({ datos: datos(12, 'Deseado'), estado: 'wishlist', nota: null, comentario: 'por qué' }).comentario, '', 'en la wishlist no se guarda comentario')
  igual(e.apuntar({ datos: datos(12, 'Deseado'), estado: 'pendiente', nota: null, comentario: 'qué tal' }).comentario, '', 'EN PROCESO tampoco')
  igual(e.apuntar({ datos: datos(12, 'Deseado'), estado: 'drop', nota: null, comentario: 'aburrido' }).comentario, 'aburrido', 'en DROP, sí')
  e.quitar(12)
  {
    // Un mes EN PROCESO: aviso el día 29 y DROP el 30.
    const dia = (n: number) => new Date(Date.parse('2026-01-01T10:00:00Z') + n * 86_400_000)
    const pendiente = { datos: datos(13, 'Largo'), estado: 'pendiente' as const, nota: null, comentario: '' }
    e.apuntar(pendiente, dia(0))
    const desde = () => e.enProceso().find((j) => j.igdbId === 13)
    igual(desde()?.desde, dia(0).toISOString(), 'EN PROCESO: se apunta desde cuándo')
    e.apuntar(pendiente, dia(10))
    igual(desde()?.desde, dia(0).toISOString(), 'guardarlo otra vez EN PROCESO no reinicia los días')
    e.ponerAvisoDrop(13, dia(29))
    igual(desde()?.avisado, dia(29).toISOString(), 'se apunta el aviso')
    igual([e.dropear(13, dia(30)), e.obtener(13)?.estado, e.dropear(13, dia(31))], [true, 'drop', false], 'pasa a DROP una vez')
    e.apuntar(pendiente, dia(40))
    igual([desde()?.desde, desde()?.avisado], [dia(40).toISOString(), null], 'al volver a EN PROCESO, los días empiezan de cero')
    e.quitar(13)
    igual(
      [
        queToca(dia(0).toISOString(), null, dia(28)),
        queToca(dia(0).toISOString(), null, dia(29)),
        queToca(dia(0).toISOString(), dia(29).toISOString(), dia(29.5)),
        queToca(dia(0).toISOString(), dia(29).toISOString(), dia(30)),
        queToca(dia(0).toISOString(), null, dia(45)),
        queToca(dia(0).toISOString(), dia(45).toISOString(), dia(45.5)),
        queToca(dia(0).toISOString(), dia(45).toISOString(), dia(46)),
        queToca(null, null, dia(100))
      ],
      ['nada', 'avisar', 'nada', 'dropear', 'avisar', 'nada', 'dropear', 'nada'],
      'aviso a los 29 días, DROP a los 30 y siempre un día entre aviso y DROP'
    )
    igual(textoAvisoDrop('Hades').titulo, 'SE VA A DROPEAR HADES', 'texto del aviso')
  }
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

  // Un juego que no ha salido solo va a la wishlist; la fecha se guarda y se pone al día.
  const futuro = { fecha: '2099-01-01', precision: 'dia' as const }
  await falla(
    () => e.apuntar({ datos: datos(30, 'GTA VII', { salida: futuro }), estado: 'pendiente', nota: null, comentario: '' }),
    'SOLO PUEDE IR A LA WISHLIST',
    'sin salir, fuera de la wishlist: rechazado'
  )
  e.apuntar({ datos: datos(30, 'GTA VII', { salida: futuro }), estado: 'wishlist', nota: null, comentario: '' })
  igual(e.obtener(30)?.salida, futuro, 'fecha de salida guardada')
  e.ponerSalida(30, { fecha: '2099-06-01', precision: 'mes' })
  igual(e.obtener(30)?.salida, { fecha: '2099-06-01', precision: 'mes' }, 'fecha de salida al día')
  e.quitar(30)

  // Los precios vistos se guardan y se leen.
  e.apuntar({ datos: datos(31, 'Rebajado'), estado: 'wishlist', nota: null, comentario: '' })
  igual(e.preciosVistos([31]).get(31), { steam: null, claves: null }, 'sin precios vistos al apuntar')
  e.ponerPreciosVistos(31, { steam: 2450, claves: 1432 })
  igual(e.preciosVistos([31, 999]).get(31), { steam: 2450, claves: 1432 }, 'precios vistos guardados')
  e.apuntar({ datos: datos(31, 'Rebajado'), estado: 'wishlist', nota: null, comentario: 'otra vez' })
  igual(e.preciosVistos([31]).get(31), { steam: 2450, claves: 1432 }, 'volver a apuntar no borra los precios vistos')
  e.quitar(31)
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
      [['pendiente', null], ['wishlist', null], ['drop', null], ['completado', 5]],
      'migración 3: jugando → pendiente, pendiente → wishlist; y la 6 quita la nota a lo no completado'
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
      json([juegoIgdb]),
      json([juegoIgdb]),
      json([])
    ])
    const c = new ClienteIgdb(() => cred, pedir)
    igual((await c.buscar('celeste')).map((j) => [j.titulo, j.anio]), [['Celeste', 2018]], 'buscar: las dos consultas, sin repetir')
    await c.buscar('celeste')
    igual(llamadas.length, 5, 'el token se reutiliza: un token para dos búsquedas de dos consultas')
    const cab = llamadas[1].init?.headers as Record<string, string>
    igual([cab['Client-ID'], cab.Authorization], ['id1', 'Bearer T1'], 'cabeceras de IGDB')
    igual(await c.buscar('   '), [], 'buscar nada no llama a nadie')
    igual(llamadas.length, 5, 'ni una llamada más')
  }
  {
    const { pedir, llamadas } = fetchFalso([
      json({ access_token: 'T1', expires_in: 5000000 }),
      json({ message: 'no' }, 401),
      json({ access_token: 'T2', expires_in: 5000000 }),
      json([juegoIgdb]),
      json([])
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

