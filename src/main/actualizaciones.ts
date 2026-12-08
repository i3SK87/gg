/**
 * Traerse la versión nueva sin salir de GG, como BONK y CLAC.
 *
 * 20 segundos después de abrir se mira si en las releases de
 * `github.com/i3SK87/gg` hay una más nueva. Si la hay, sale un botón en la
 * cabecera, y **la descarga no empieza hasta que se pulsa**. Bajada, otro botón
 * reinicia; si no se pulsa, se instala sola al salir.
 *
 * El actualizador lee el «latest.yml» de la release y comprueba que el sha512
 * de lo descargado es el que dice: sin firma de código, esa es la garantía.
 */
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { EstadoActualizacion } from '@shared/tipos'

const PRIMERA = 20_000

let estado: EstadoActualizacion = { fase: 'ociosa', version: null, porcentaje: 0, mensaje: null }
let avisar: (nuevo: EstadoActualizacion) => void = () => {}

export function estadoActualizacion(): EstadoActualizacion {
  return estado
}

function poner(cambios: Partial<EstadoActualizacion>): void {
  estado = { ...estado, ...cambios }
  avisar(estado)
}

function legible(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error)
  if (/ENOTFOUND|ENETUNREACH|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET/.test(texto)) return 'SIN CONEXIÓN CON GITHUB.'
  if (/sha512|checksum/i.test(texto)) return 'LA DESCARGA NO CUADRA CON LA RELEASE. NO SE HA INSTALADO NADA.'
  return 'NO SE HA PODIDO ACTUALIZAR.'
}

export function iniciarActualizaciones(notificar: (e: EstadoActualizacion) => void): void {
  avisar = notificar
  // Sin empaquetar no hay nada que actualizar ni «app-update.yml» que leer.
  if (!app.isPackaged) return

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-not-available', () => poner({ fase: 'ociosa', version: null, porcentaje: 0, mensaje: null }))
  autoUpdater.on('update-available', (info) => poner({ fase: 'disponible', version: info.version, porcentaje: 0, mensaje: null }))
  autoUpdater.on('download-progress', (p) => poner({ fase: 'descargando', porcentaje: Math.min(100, Math.round(p.percent)) }))
  autoUpdater.on('update-downloaded', (info) => poner({ fase: 'lista', version: info.version, porcentaje: 100, mensaje: null }))
  autoUpdater.on('error', (error) => {
    console.error('[actualización]', error)
    // Al mirar en segundo plano un fallo no se enseña: solo si se estaba bajando.
    if (estado.fase === 'descargando') poner({ fase: 'error', mensaje: legible(error) })
    else if (estado.fase !== 'lista' && estado.fase !== 'disponible') poner({ fase: 'ociosa' })
  })

  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => undefined)
  }, PRIMERA)
}

/** El botón «ACTUALIZAR». El progreso llega por los eventos. */
export function descargarActualizacion(): boolean {
  if (estado.fase !== 'disponible' && estado.fase !== 'error') return false
  poner({ fase: 'descargando', porcentaje: 0, mensaje: null })
  autoUpdater.downloadUpdate().catch(() => undefined)
  return true
}

/** El botón «REINICIAR». El `setImmediate` deja que el puente conteste antes de cerrar. */
export function instalarActualizacion(): boolean {
  if (estado.fase !== 'lista') return false
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
  return true
}
