import { Notification, powerMonitor } from 'electron'
import { join } from 'node:path'
import { queToca, textoAvisoDrop } from '@shared/abandono'
import type { Estanteria } from './estanteria'

/**
 * El vigilante de lo abandonado: al poco de abrir, cada hora y al volver de
 * suspender, mira lo que está EN PROCESO. A los 29 días avisa con una
 * notificación de Windows; a los 30 (y al menos un día después del aviso),
 * lo pasa a DROP. Solo con GG abierta, como los avisos de rebaja.
 */

const PRIMERA = 20_000
const CADA = 60 * 60_000
const rutaIcono = join(__dirname, '../../resources/icon.ico')

export function pasadaAbandono(
  estanteria: Estanteria,
  avisar: (texto: { titulo: string; cuerpo: string }) => void,
  ahora = new Date()
): boolean {
  let cambio = false
  for (const j of estanteria.enProceso()) {
    const toca = queToca(j.desde, j.avisado, ahora)
    if (toca === 'avisar') {
      avisar(textoAvisoDrop(j.titulo))
      estanteria.ponerAvisoDrop(j.igdbId, ahora)
    } else if (toca === 'dropear') {
      cambio = estanteria.dropear(j.igdbId, ahora) || cambio
    }
  }
  return cambio
}

export function iniciarAbandono(estanteria: Estanteria, alPulsar: () => void, alCambiar: () => void): void {
  const avisar = (texto: { titulo: string; cuerpo: string }): void => {
    if (!Notification.isSupported()) return
    const n = new Notification({ title: texto.titulo, body: texto.cuerpo, icon: rutaIcono })
    n.on('click', alPulsar)
    n.show()
  }
  const una = (): void => {
    try {
      if (pasadaAbandono(estanteria, avisar)) alCambiar()
    } catch (e) {
      console.error('[abandono]', e)
    }
  }
  setTimeout(una, PRIMERA)
  setInterval(una, CADA)
  powerMonitor.on('resume', () => setTimeout(una, PRIMERA))
}
