import { PreciosTiendas, enlaceDeTienda } from './tiendas'
import type { DondeSeVende } from '@shared/tiendas'
import { ipcMain, shell } from 'electron'
import type { Estanteria } from './estanteria'
import { descargarActualizacion, estadoActualizacion, instalarActualizacion } from './actualizaciones'
import { ClienteIgdb, ErrorIgdb } from './igdbRed'
import {
  clientIdGuardado,
  guardarClaveGgDeals,
  guardarCuentaSteam,
  leerCuentaSteam,
  guardarCredenciales,
  leerClaveGgDeals,
  leerCredenciales,
  type Cifrador
} from './credenciales'
import { ErrorSteam, PreciosSteam } from './steam'
import { ErrorGgDeals, PreciosClaves } from './ggdeals'
import { iniciarRebajas } from './rebajas'
import { ErrorCuentaSteam, HorasSteam } from './steamHoras'
import { estadoValido, noHaSalido } from '@shared/juegos'
import {
  cancelarConexion,
  conectarCalendario,
  sincronizarCalendario,
  desconectarCalendario,
  estadoCalendario,
  pedirSincronizacion
} from './calendario'
import type { DatosJuego, EntradaApunte, EstadoCuentaSteam, HorasJugadas, EstadoGgDeals, EstadoIgdb, PrecioClaves, PrecioSteam, PrecioTienda, Resultado, Salida } from '@shared/tipos'

interface Sobre<T> {
  ok: boolean
  data?: T
  error?: string
}

/** Envuelve cada respuesta: la ventana recibe el dato o un error ya redactado. */
function atender<A extends unknown[], T>(canal: string, fn: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(canal, async (_e, ...args): Promise<Sobre<T>> => {
    try {
      return { ok: true, data: await fn(...(args as A)) }
    } catch (e) {
      const mensaje = e instanceof ErrorIgdb || e instanceof Error ? e.message : String(e)
      if (!(e instanceof ErrorIgdb || e instanceof ErrorSteam || e instanceof ErrorGgDeals || e instanceof ErrorCuentaSteam)) {
        console.error(`[${canal}]`, e)
      }
      return { ok: false, error: mensaje }
    }
  })
}

/** Solo se abren fuera las páginas que la propia app enlaza. */
const ENLACES_PERMITIDOS = new Set([
  'https://dev.twitch.tv/console/apps',
  'https://api-docs.igdb.com/#account-creation',
  'https://gg.deals/settings/',
  'https://steamcommunity.com/dev/apikey',
  'https://steamcommunity.com/my/edit/settings'
])

function texto(x: unknown, maximo: number): string {
  return typeof x === 'string' ? x.slice(0, maximo) : ''
}

const PRECISIONES = new Set(['dia', 'mes', 't1', 't2', 't3', 't4', 'anio', 'tbd'])

function salidaDe(x: unknown): Salida | null {
  const s = x as Partial<Salida> | null
  if (!s || typeof s !== 'object' || !PRECISIONES.has(String(s.precision))) return null
  const fecha = typeof s.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.fecha) ? s.fecha : null
  return { fecha, precision: s.precision as Salida['precision'] }
}

/** Lo que llega de la ventana se revisa: viene de fuera del proceso principal. */
function datosDe(x: unknown): DatosJuego {
  const d = (x ?? {}) as Partial<DatosJuego>
  const listaTextos = (l: unknown): string[] =>
    Array.isArray(l) ? l.filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 120)).slice(0, 40) : []
  return {
    igdbId: Number(d.igdbId),
    titulo: texto(d.titulo, 300).trim(),
    anio: typeof d.anio === 'number' && Number.isInteger(d.anio) ? d.anio : null,
    estudios: listaTextos(d.estudios),
    distribuidoras: listaTextos(d.distribuidoras),
    plataformas: listaTextos(d.plataformas),
    portadaId: typeof d.portadaId === 'string' && /^[a-z0-9_]{1,64}$/i.test(d.portadaId) ? d.portadaId : null,
    salida: salidaDe(d.salida)
  }
}

export function registrarIpc(estanteria: Estanteria, cifrador: Cifrador, mostrarVentana: () => void): ClienteIgdb {
  const igdb = new ClienteIgdb(() => leerCredenciales(estanteria, cifrador))
  const steam = new PreciosSteam()
  const steamEnMemoria = new Map<number, number | null>()
  const claves = new PreciosClaves(() => leerClaveGgDeals(estanteria, cifrador))

  const estado = (): EstadoIgdb => ({
    configurado: leerCredenciales(estanteria, cifrador) !== null,
    clientId: clientIdGuardado(estanteria)
  })

  atender('juegos:lista', () => estanteria.lista())
  atender('juegos:obtener', (id: number) => estanteria.obtener(Number(id)))
  atender('juegos:apuntar', (entrada: EntradaApunte) => {
    const juego = estanteria.apuntar({
      datos: datosDe(entrada?.datos),
      estado: estadoValido(entrada?.estado) ? entrada.estado : ('' as never),
      nota: entrada?.nota === null || entrada?.nota === undefined ? null : Number(entrada.nota),
      comentario: texto(entrada?.comentario, 20000)
    })
    // Si ya se miró su precio desde la búsqueda, el número de Steam se queda guardado.
    const steamId = steamEnMemoria.get(juego.igdbId)
    if (steamId !== undefined && estanteria.steamGuardado([juego.igdbId]).get(juego.igdbId) === undefined) {
      estanteria.ponerSteam(juego.igdbId, steamId)
    }
    pedirSincronizacion()
    return juego
  })
  atender('juegos:quitar', (id: number) => {
    const quitado = estanteria.quitar(Number(id))
    pedirSincronizacion()
    return quitado
  })

  // Las fechas de salida se mueven (retrasos): al abrir, se ponen al día las
  // de la wishlist que aún no han salido. Devuelve si ha cambiado alguna.
  // También rellena la distribuidora de los apuntados antes de que GG la guardara.
  atender('juegos:refrescar-salidas', async (): Promise<boolean> => {
    const ids = estanteria
      .lista()
      .filter((j) => j.estado === 'wishlist' && (j.salida === null || noHaSalido(j.salida)))
      .map((j) => j.igdbId)
    const sinDistribuidora = estanteria.sinDistribuidora()
    if ((!ids.length && !sinDistribuidora.length) || !leerCredenciales(estanteria, cifrador)) return false
    let cambio = false
    let salidas = false
    const pedidos = new Set([...ids, ...sinDistribuidora])
    const recibidos = new Set<number>()
    for (const d of await igdb.porIds([...pedidos])) {
      recibidos.add(d.igdbId)
      if (sinDistribuidora.includes(d.igdbId)) {
        estanteria.ponerDistribuidoras(d.igdbId, d.distribuidoras)
        cambio = true
      }
      if (!ids.includes(d.igdbId)) continue
      const antes = estanteria.obtener(d.igdbId)?.salida ?? null
      if (JSON.stringify(antes) !== JSON.stringify(d.salida)) {
        estanteria.ponerSalida(d.igdbId, d.salida)
        cambio = salidas = true
      }
    }
    // Los que IGDB ya no tiene, sin distribuidora, para no preguntar cada vez.
    for (const id of sinDistribuidora) if (!recibidos.has(id)) estanteria.ponerDistribuidoras(id, [])
    if (salidas) pedirSincronizacion()
    return cambio
  })

  atender('calendario:estado', () => estadoCalendario())
  atender('calendario:conectar', () => conectarCalendario())
  atender('calendario:cancelar', () => cancelarConexion())
  atender('calendario:sincronizar', () => sincronizarCalendario())
  atender('calendario:desconectar', () => desconectarCalendario())

  atender('igdb:estado', estado)
  atender('igdb:conectar', async (clientId: string, secret: string) => {
    const c = { clientId: texto(clientId, 200).trim(), secret: texto(secret, 200).trim() }
    if (!c.clientId || !c.secret) throw new Error('FALTAN EL IDENTIFICADOR O EL SECRETO.')
    await igdb.probar(c)
    guardarCredenciales(estanteria, cifrador, c)
    return estado()
  })
  atender('igdb:desconectar', () => {
    guardarCredenciales(estanteria, cifrador, null)
    igdb.olvidar()
    return estado()
  })
  atender('igdb:buscar', async (consulta: string): Promise<Resultado[]> => {
    const juegos = await igdb.buscar(texto(consulta, 200))
    const apuntes = estanteria.apuntes(juegos.map((j) => j.igdbId))
    return juegos.map((j) => ({ ...j, apunte: apuntes.get(j.igdbId) ?? null }))
  })

  /**
   * El número de Steam de cada juego (por id de IGDB), null si no está. Se
   * pregunta a IGDB la primera vez y se guarda: en la base si el juego está
   * apuntado, y en memoria si no (una ficha abierta desde la búsqueda).
   */
  const numerosSteam = async (ids: unknown): Promise<[number, number | null][]> => {
    const limpios = [...new Set((Array.isArray(ids) ? ids : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 500)
    const guardado = estanteria.steamGuardado(limpios)
    const steamDe = (id: number): number | null | undefined => guardado.get(id) ?? steamEnMemoria.get(id)
    const sinMirar = limpios.filter((id) => steamDe(id) === undefined)
    if (sinMirar.length) {
      for (const [id, steamId] of await igdb.steamIds(sinMirar)) {
        estanteria.ponerSteam(id, steamId)
        steamEnMemoria.set(id, steamId)
      }
    }
    return limpios.map((id) => [id, steamDe(id) ?? null])
  }
  const conNumero = (pares: [number, number | null][]): number[] => pares.flatMap(([, s]) => (s === null ? [] : [s]))

  const preciosSteam = async (ids: number[]): Promise<Record<number, PrecioSteam>> => {
    const pares = await numerosSteam(ids)
    const precios = await steam.de(conNumero(pares))
    const fuera: Record<number, PrecioSteam> = {}
    for (const [id, s] of pares) fuera[id] = s === null ? { tipo: 'no-esta' } : (precios.get(s) ?? { tipo: 'sin-precio', steamId: s })
    return fuera
  }
  atender('precios:steam', preciosSteam)

  // Tiendas de claves, vía GG.deals: también van por número de Steam.
  const preciosClaves = async (ids: number[]): Promise<Record<number, PrecioClaves>> => {
    const pares = await numerosSteam(ids)
    const precios = await claves.de(conNumero(pares))
    const fuera: Record<number, PrecioClaves> = {}
    for (const [id, s] of pares) fuera[id] = s === null ? { tipo: 'no-esta' } : (precios.get(s) ?? { tipo: 'no-esta' })
    return fuera
  }
  atender('precios:claves', preciosClaves)

  // GOG, Microsoft Store y la eShop de Nintendo, según dónde diga IGDB que se vende.
  const tiendas = new PreciosTiendas()
  const dondeEnMemoria = new Map<number, DondeSeVende>()
  atender('precios:tiendas', async (ids: number[]): Promise<Record<number, PrecioTienda[]>> => {
    const limpios = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500)
    const faltan = limpios.filter((id) => !dondeEnMemoria.has(id))
    if (faltan.length) for (const [id, d] of await igdb.tiendas(faltan)) dondeEnMemoria.set(id, d)
    const conocidos = new Map(limpios.flatMap((id) => (dondeEnMemoria.has(id) ? [[id, dondeEnMemoria.get(id)!] as const] : [])))
    return tiendas.de(conocidos)
  })
  iniciarRebajas(estanteria, { steam: preciosSteam, claves: preciosClaves }, mostrarVentana)

  // Horas jugadas, de la biblioteca de Steam.
  const horas = new HorasSteam(() => leerCuentaSteam(estanteria, cifrador))
  const estadoCuentaSteam = (): EstadoCuentaSteam => ({ configurado: leerCuentaSteam(estanteria, cifrador) !== null })
  atender('cuenta-steam:estado', estadoCuentaSteam)
  atender('cuenta-steam:conectar', async (clave: string, perfil: string) => {
    const k = texto(clave, 200).trim()
    if (!k || !texto(perfil, 300).trim()) throw new Error('FALTAN LA CLAVE O EL PERFIL.')
    const steamId = await horas.resolver(k, texto(perfil, 300))
    await horas.leer({ clave: k, steamId })
    guardarCuentaSteam(estanteria, cifrador, { clave: k, steamId })
    horas.olvidar()
    return estadoCuentaSteam()
  })
  atender('cuenta-steam:desconectar', () => {
    guardarCuentaSteam(estanteria, cifrador, null)
    horas.olvidar()
    return estadoCuentaSteam()
  })
  atender('horas:de', async (id: number): Promise<HorasJugadas> => {
    const [[, appid]] = await numerosSteam([id])
    // Primero si está en Steam: si no, da igual que la cuenta esté conectada.
    if (appid === null) return { tipo: 'no-esta' }
    if (!leerCuentaSteam(estanteria, cifrador)) return { tipo: 'sin-conectar' }
    const minutos = await horas.minutos(appid)
    return minutos === null ? { tipo: 'no-lo-tienes' } : { tipo: 'horas', minutos }
  })

  const estadoGgDeals = (): EstadoGgDeals => ({ configurado: leerClaveGgDeals(estanteria, cifrador) !== null })
  atender('ggdeals:estado', estadoGgDeals)
  atender('ggdeals:conectar', async (clave: string) => {
    const limpia = texto(clave, 200).trim()
    if (!limpia) throw new Error('FALTA LA CLAVE.')
    await claves.probar(limpia)
    guardarClaveGgDeals(estanteria, cifrador, limpia)
    claves.olvidar()
    return estadoGgDeals()
  })
  atender('ggdeals:desconectar', () => {
    guardarClaveGgDeals(estanteria, cifrador, null)
    claves.olvidar()
    return estadoGgDeals()
  })

  atender('actualizacion:estado', () => estadoActualizacion())
  atender('actualizacion:descargar', () => descargarActualizacion())
  atender('actualizacion:instalar', () => instalarActualizacion())

  atender('enlace:abrir', async (url: string) => {
    if (!ENLACES_PERMITIDOS.has(url)) throw new Error('ENLACE NO PERMITIDO.')
    await shell.openExternal(url)
  })
  atender('enlace:steam', async (steamId: number) => {
    const id = Number(steamId)
    if (!Number.isInteger(id) || id <= 0) throw new Error('ENLACE NO PERMITIDO.')
    await shell.openExternal(`https://store.steampowered.com/app/${id}/`)
  })
  atender('enlace:tienda', async (url: string) => {
    const u = texto(url, 300)
    if (!enlaceDeTienda(u)) throw new Error('ENLACE NO PERMITIDO.')
    await shell.openExternal(u)
  })
  atender('enlace:ggdeals', async (url: string) => {
    const u = texto(url, 300)
    if (!/^https:\/\/gg\.deals\/[a-z0-9/_-]+$/i.test(u)) throw new Error('ENLACE NO PERMITIDO.')
    await shell.openExternal(u)
  })
  return igdb
}
