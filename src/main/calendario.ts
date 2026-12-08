import { net, powerMonitor, safeStorage, shell } from 'electron'
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hoy } from '@shared/juegos'
import { cambiosPendientes, eventosDeseados, type EventoDeCalendario, type EventoSubido } from '@shared/calendario'
import type { EstadoCalendario } from '@shared/tipos'
import type { Estanteria } from './estanteria'

/**
 * Los estrenos de la wishlist, copiados a un calendario «GG» de Google
 * Calendar, para que el móvil avise el día que salen.
 *
 * Calcado de BONK. El permiso es `calendar.app.created`: deja crear calendarios
 * y tocar solo los que ha creado esta aplicación; los demás no los ve.
 *
 * El id y el secreto del cliente de Google Cloud viven en `google-oauth.json`,
 * en la carpeta de datos y no en el código, porque el repositorio es público.
 * El permiso concedido se guarda cifrado con DPAPI en `google-token.bin`.
 */

const AMBITO = 'https://www.googleapis.com/auth/calendar.app.created'
const API = 'https://www.googleapis.com/calendar/v3'
const NOMBRE_CALENDARIO = 'GG'

const ESPERA_TRAS_CAMBIO = 5_000
const PRIMERA = 15_000
const CADA = 6 * 60 * 60_000
const PLAZO_PERMISO = 5 * 60_000

interface Credenciales {
  client_id: string
  client_secret: string
}

interface Guardado {
  refreshToken: string
  calendarId: string | null
}

let carpeta = ''
let estanteria: Estanteria | null = null
let estado: EstadoCalendario = { fase: 'sin-credenciales', eventos: 0, mensaje: null, enlace: null }
let avisar: (nuevo: EstadoCalendario) => void = () => {}

let acceso: { token: string; caduca: number } | null = null
let enMarcha = false
let otraVez = false
let pendiente: NodeJS.Timeout | null = null
let servidor: Server | null = null

export function estadoCalendario(): EstadoCalendario {
  return estado
}

function poner(patch: Partial<EstadoCalendario>): void {
  estado = { ...estado, ...patch }
  avisar(estado)
}

const rutaCredenciales = (): string => join(carpeta, 'google-oauth.json')
const rutaToken = (): string => join(carpeta, 'google-token.bin')

function credenciales(): Credenciales | null {
  try {
    const leido = JSON.parse(readFileSync(rutaCredenciales(), 'utf8')) as Partial<Credenciales> & {
      installed?: Partial<Credenciales>
    }
    // Vale el JSON tal cual lo baja Google Cloud ({ installed: {...} }) o plano.
    const c = leido.installed ?? leido
    if (c.client_id && c.client_secret) return { client_id: c.client_id, client_secret: c.client_secret }
  } catch {
    // No está o no se entiende: es lo mismo que no tenerlo.
  }
  return null
}

function leerGuardado(): Guardado | null {
  if (!existsSync(rutaToken())) return null
  try {
    const leido = JSON.parse(safeStorage.decryptString(readFileSync(rutaToken()))) as Partial<Guardado>
    return leido.refreshToken ? { refreshToken: leido.refreshToken, calendarId: leido.calendarId ?? null } : null
  } catch (error) {
    console.error('[calendario]', error)
    return null
  }
}

function escribirGuardado(guardado: Guardado): void {
  writeFileSync(rutaToken(), safeStorage.encryptString(JSON.stringify(guardado)))
}

function legible(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error)
  if (/ENOTFOUND|ENETUNREACH|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK/.test(texto)) {
    return 'SIN CONEXIÓN CON GOOGLE. SE REINTENTA SOLO.'
  }
  return texto.toUpperCase()
}

class ErrorDeGoogle extends Error {
  constructor(
    readonly status: number,
    mensaje: string
  ) {
    super(mensaje)
  }
}

async function pedirToken(campos: Record<string, string>): Promise<{
  access_token: string
  expires_in: number
  refresh_token?: string
  scope?: string
}> {
  const respuesta = await net.fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(campos).toString()
  })
  const cuerpo = (await respuesta.json()) as Record<string, unknown>
  if (!respuesta.ok) throw new ErrorDeGoogle(respuesta.status, String(cuerpo.error ?? respuesta.status))
  return cuerpo as never
}

/** Un token de acceso que valga ahora. Si Google ya no reconoce el permiso, se olvida. */
async function tokenDeAcceso(): Promise<string> {
  if (acceso && acceso.caduca > Date.now() + 60_000) return acceso.token
  const cred = credenciales()
  const guardado = leerGuardado()
  if (!cred || !guardado) throw new Error('GG NO ESTÁ CONECTADO CON GOOGLE CALENDAR.')
  try {
    const t = await pedirToken({
      client_id: cred.client_id,
      client_secret: cred.client_secret,
      refresh_token: guardado.refreshToken,
      grant_type: 'refresh_token'
    })
    acceso = { token: t.access_token, caduca: Date.now() + t.expires_in * 1000 }
    return acceso.token
  } catch (error) {
    if (error instanceof ErrorDeGoogle && error.message === 'invalid_grant') {
      rmSync(rutaToken(), { force: true })
      acceso = null
      throw new Error('GOOGLE YA NO RECONOCE EL PERMISO. VUELVE A CONECTAR.')
    }
    throw error
  }
}

async function google<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const token = await tokenDeAcceso()
  const respuesta = await net.fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  })
  if (respuesta.status === 204) return undefined as T
  const texto = await respuesta.text()
  if (!respuesta.ok) {
    let mensaje = `GOOGLE RESPONDIÓ ${respuesta.status}`
    try {
      const leido = JSON.parse(texto) as { error?: { message?: string } }
      if (leido.error?.message) mensaje = `${mensaje}: ${leido.error.message}`
    } catch {
      // Sin cuerpo legible: con el código basta.
    }
    throw new ErrorDeGoogle(respuesta.status, mensaje)
  }
  return (texto ? JSON.parse(texto) : undefined) as T
}

const zona = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'

/** El calendario «GG»; si se borró a mano desde Google, se hace otro. */
async function calendario(guardado: Guardado): Promise<string> {
  if (guardado.calendarId) {
    try {
      await google('GET', `/calendars/${encodeURIComponent(guardado.calendarId)}`)
      return guardado.calendarId
    } catch (error) {
      if (!(error instanceof ErrorDeGoogle) || (error.status !== 404 && error.status !== 410)) throw error
    }
  }
  const creado = await google<{ id: string }>('POST', '/calendars', {
    summary: NOMBRE_CALENDARIO,
    description: 'Los estrenos de la wishlist de GG. Lo rehace GG solo.',
    timeZone: zona()
  })
  escribirGuardado({ ...guardado, calendarId: creado.id })
  return creado.id
}

interface EventoDeGoogle {
  id: string
  start?: { dateTime?: string; date?: string }
  extendedProperties?: { private?: Record<string, string> }
}

async function subidos(calendarId: string, diaDeHoy: string): Promise<EventoSubido[]> {
  const salida: EventoSubido[] = []
  let pagina: string | undefined
  const ayer = new Date(`${diaDeHoy}T00:00:00`)
  ayer.setDate(ayer.getDate() - 1)
  do {
    const query = new URLSearchParams({
      timeMin: ayer.toISOString(),
      singleEvents: 'true',
      maxResults: '2500',
      ...(pagina ? { pageToken: pagina } : {})
    })
    const r = await google<{ items?: EventoDeGoogle[]; nextPageToken?: string }>(
      'GET',
      `/calendars/${encodeURIComponent(calendarId)}/events?${query}`
    )
    for (const e of r.items ?? []) {
      const privado = e.extendedProperties?.private
      salida.push({
        id: e.id,
        firma: privado?.gg ? (privado.firma ?? '') : null,
        fecha: (e.start?.dateTime ?? e.start?.date ?? '').slice(0, 10)
      })
    }
    pagina = r.nextPageToken
  } while (pagina)
  return salida
}

async function subir(calendarId: string, evento: EventoDeCalendario, nuevo: boolean): Promise<void> {
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`
  if (!nuevo) {
    await google('PUT', `${base}/${evento.id}`, evento)
    return
  }
  try {
    await google('POST', base, evento)
  } catch (error) {
    // Ese id ya existió y se borró: Google lo guarda cancelado. Se resucita.
    if (error instanceof ErrorDeGoogle && error.status === 409) {
      await google('PUT', `${base}/${evento.id}`, { ...evento, status: 'confirmed' })
      return
    }
    throw error
  }
}

async function pasada(): Promise<void> {
  const guardado = leerGuardado()
  if (!guardado || !estanteria) {
    poner({ fase: credenciales() ? 'desconectado' : 'sin-credenciales' })
    return
  }
  poner({ fase: 'sincronizando', mensaje: null })
  const calendarId = await calendario(guardado)
  const diaDeHoy = hoy()
  const deseados = eventosDeseados(estanteria.lista(), diaDeHoy, zona())
  const { crear, cambiar, borrar } = cambiosPendientes(deseados, await subidos(calendarId, diaDeHoy), diaDeHoy)
  for (const evento of crear) await subir(calendarId, evento, true)
  for (const evento of cambiar) await subir(calendarId, evento, false)
  for (const id of borrar) {
    try {
      await google('DELETE', `/calendars/${encodeURIComponent(calendarId)}/events/${id}`)
    } catch (error) {
      if (!(error instanceof ErrorDeGoogle) || (error.status !== 404 && error.status !== 410)) throw error
    }
  }
  poner({ fase: 'al-dia', eventos: deseados.length, mensaje: null })
}

/** Pone el calendario al día. Si ya hay una pasada en marcha, se apunta otra. */
export async function sincronizarCalendario(): Promise<EstadoCalendario> {
  if (enMarcha) {
    otraVez = true
    return estado
  }
  enMarcha = true
  try {
    do {
      otraVez = false
      await pasada()
    } while (otraVez)
  } catch (error) {
    console.error('[calendario]', error)
    poner({ fase: leerGuardado() ? 'error' : 'desconectado', mensaje: legible(error) })
  } finally {
    enMarcha = false
  }
  return estado
}

/** Algo ha cambiado en el inventario: dentro de unos segundos, una pasada. */
export function pedirSincronizacion(): void {
  if (!existsSync(rutaToken())) return
  if (pendiente) clearTimeout(pendiente)
  pendiente = setTimeout(() => {
    pendiente = null
    void sincronizarCalendario()
  }, ESPERA_TRAS_CAMBIO)
}

function pagina(titulo: string, texto: string): string {
  return `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>GG</title>
<body style="font-family:Consolas,monospace;background:#0c0c0c;color:#e8e8e8;display:grid;place-items:center;height:100vh;margin:0;text-transform:uppercase;letter-spacing:.06em">
<div style="text-align:center;max-width:460px"><h1 style="font-weight:400">${titulo}</h1><p style="opacity:.7">${texto}</p></div></body></html>`
}

/**
 * Pedir permiso: el navegador abre la pantalla de Google y la respuesta vuelve
 * a un puerto local (127.0.0.1), con PKCE. Google no deja iniciar sesión dentro
 * de una ventana de Electron.
 */
export async function conectarCalendario(): Promise<EstadoCalendario> {
  const cred = credenciales()
  if (!cred) {
    poner({ fase: 'sin-credenciales' })
    return estado
  }
  servidor?.close()
  const verificador = randomBytes(32).toString('base64url')
  const reto = createHash('sha256').update(verificador).digest('base64url')
  const marca = randomBytes(16).toString('base64url')
  poner({ fase: 'conectando', mensaje: null, enlace: null })

  try {
    const codigo = await new Promise<{ code: string; redirect: string }>((resolver, rechazar) => {
      const srv = createServer((peticion, respuesta) => {
        const url = new URL(peticion.url ?? '/', 'http://127.0.0.1')
        if (url.pathname !== '/') {
          respuesta.writeHead(404).end()
          return
        }
        const error = url.searchParams.get('error')
        const code = url.searchParams.get('code')
        respuesta.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        if (url.searchParams.get('state') !== marca || (!code && !error)) {
          respuesta.end(pagina('Algo no cuadra', 'Esta respuesta no es la que esperaba GG. Vuelve a intentarlo.'))
          return
        }
        if (error || !code) {
          respuesta.end(pagina('Sin permiso', 'No se ha conectado nada. Puedes cerrar esta pestaña.'))
          rechazar(new Error('NO SE DIO PERMISO EN GOOGLE.'))
          return
        }
        respuesta.end(pagina('GG conectado', 'Puedes cerrar esta pestaña y volver a GG.'))
        const { port } = srv.address() as { port: number }
        resolver({ code, redirect: `http://127.0.0.1:${port}` })
      })
      servidor = srv
      const plazo = setTimeout(() => rechazar(new Error('SE ACABÓ EL TIEMPO PARA DAR PERMISO EN GOOGLE.')), PLAZO_PERMISO)
      srv.on('close', () => clearTimeout(plazo))
      srv.listen(0, '127.0.0.1', () => {
        const { port } = srv.address() as { port: number }
        const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth')
        auth.search = new URLSearchParams({
          client_id: cred.client_id,
          redirect_uri: `http://127.0.0.1:${port}`,
          response_type: 'code',
          scope: AMBITO,
          code_challenge: reto,
          code_challenge_method: 'S256',
          access_type: 'offline',
          prompt: 'consent',
          state: marca
        }).toString()
        poner({ enlace: auth.toString() })
        void shell.openExternal(auth.toString())
      })
    }).finally(() => {
      servidor?.close()
      servidor = null
      poner({ enlace: null })
    })

    const t = await pedirToken({
      client_id: cred.client_id,
      client_secret: cred.client_secret,
      code: codigo.code,
      code_verifier: verificador,
      redirect_uri: codigo.redirect,
      grant_type: 'authorization_code'
    })
    if (!t.refresh_token) throw new Error('GOOGLE NO DEVOLVIÓ UN PERMISO DURADERO. VUELVE A INTENTARLO.')
    if (t.scope && !t.scope.split(' ').includes(AMBITO)) {
      throw new Error('HACE FALTA MARCAR EL PERMISO DE CALENDARIOS EN LA PANTALLA DE GOOGLE.')
    }
    const anterior = leerGuardado()
    escribirGuardado({ refreshToken: t.refresh_token, calendarId: anterior?.calendarId ?? null })
    acceso = { token: t.access_token, caduca: Date.now() + t.expires_in * 1000 }
  } catch (error) {
    poner({ fase: leerGuardado() ? 'error' : 'desconectado', mensaje: legible(error) })
    return estado
  }
  return sincronizarCalendario()
}

/** Dejar de esperar el permiso (se cerró la pestaña de Google sin contestar). */
export function cancelarConexion(): EstadoCalendario {
  servidor?.close()
  servidor = null
  poner({ fase: leerGuardado() ? 'al-dia' : credenciales() ? 'desconectado' : 'sin-credenciales', enlace: null, mensaje: null })
  return estado
}

/** Quitar el permiso. El calendario «GG» se queda en Google con lo que tenía. */
export async function desconectarCalendario(): Promise<EstadoCalendario> {
  const guardado = leerGuardado()
  rmSync(rutaToken(), { force: true })
  acceso = null
  if (guardado) {
    try {
      await net.fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(guardado.refreshToken)}`, {
        method: 'POST'
      })
    } catch (error) {
      console.error('[calendario]', error)
    }
  }
  poner({ fase: credenciales() ? 'desconectado' : 'sin-credenciales', eventos: 0, mensaje: null })
  return estado
}

/** Una pasada al poco de abrir, otra cada seis horas y otra al volver de suspender. */
export function iniciarCalendario(
  datos: string,
  inventario: Estanteria,
  notificar: (estado: EstadoCalendario) => void
): void {
  carpeta = datos
  estanteria = inventario
  avisar = notificar
  const conectado = leerGuardado() != null
  estado = { ...estado, fase: conectado ? 'al-dia' : credenciales() ? 'desconectado' : 'sin-credenciales' }
  if (conectado) setTimeout(() => void sincronizarCalendario(), PRIMERA)
  setInterval(() => {
    if (existsSync(rutaToken())) void sincronizarCalendario()
  }, CADA)
  powerMonitor.on('resume', () => pedirSincronizacion())
}
