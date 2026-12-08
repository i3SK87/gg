import { ipcMain, shell } from 'electron'
import type { Estanteria } from './estanteria'
import { descargarActualizacion, estadoActualizacion, instalarActualizacion } from './actualizaciones'
import { ClienteIgdb, ErrorIgdb } from './igdbRed'
import { clientIdGuardado, guardarCredenciales, leerCredenciales, type Cifrador } from './credenciales'
import { ErrorSteam, PreciosSteam } from './steam'
import { estadoValido } from '@shared/juegos'
import type { DatosJuego, EntradaApunte, EstadoIgdb, PrecioSteam, Resultado } from '@shared/tipos'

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
      if (!(e instanceof ErrorIgdb || e instanceof ErrorSteam)) console.error(`[${canal}]`, e)
      return { ok: false, error: mensaje }
    }
  })
}

/** Solo se abren fuera las páginas que la propia app enlaza. */
const ENLACES_PERMITIDOS = new Set(['https://dev.twitch.tv/console/apps', 'https://api-docs.igdb.com/#account-creation'])

function texto(x: unknown, maximo: number): string {
  return typeof x === 'string' ? x.slice(0, maximo) : ''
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
    plataformas: listaTextos(d.plataformas),
    portadaId: typeof d.portadaId === 'string' && /^[a-z0-9_]{1,64}$/i.test(d.portadaId) ? d.portadaId : null
  }
}

export function registrarIpc(estanteria: Estanteria, cifrador: Cifrador): ClienteIgdb {
  const igdb = new ClienteIgdb(() => leerCredenciales(estanteria, cifrador))
  const steam = new PreciosSteam()
  const steamEnMemoria = new Map<number, number | null>()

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
    return juego
  })
  atender('juegos:quitar', (id: number) => estanteria.quitar(Number(id)))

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

  // Precios de Steam por id de IGDB. El número de Steam se pregunta a IGDB la
  // primera vez y se guarda: en la base si el juego está apuntado, y en
  // memoria si no (una ficha abierta desde la búsqueda).
  atender('precios:steam', async (ids: number[]): Promise<Record<number, PrecioSteam>> => {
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
    const conSteam = limpios.map((id) => [id, steamDe(id) ?? null] as const)
    const precios = await steam.de(conSteam.flatMap(([, s]) => (s === null ? [] : [s])))
    const fuera: Record<number, PrecioSteam> = {}
    for (const [id, s] of conSteam) fuera[id] = s === null ? { tipo: 'no-esta' } : (precios.get(s) ?? { tipo: 'sin-precio', steamId: s })
    return fuera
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
  // Instant Gaming no deja leer su búsqueda desde fuera: se abre con el título.
  atender('enlace:instant', async (titulo: string) => {
    const q = texto(titulo, 200).trim()
    if (!q) throw new Error('ENLACE NO PERMITIDO.')
    await shell.openExternal(`https://www.instant-gaming.com/es/busquedas/?q=${encodeURIComponent(q)}`)
  })

  return igdb
}
