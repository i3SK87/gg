import { Notification, powerMonitor } from 'electron'
import { join } from 'node:path'
import { esBajada, siguienteVisto, textoRebaja, type Tienda } from '@shared/rebajas'
import type { PrecioClaves, PrecioSteam } from '@shared/tipos'
import type { Estanteria } from './estanteria'

/**
 * El vigilante de rebajas: mira los precios de la wishlist al poco de abrir,
 * cada seis horas y al volver de suspender, y avisa con una notificación de
 * Windows cuando baja alguno. Solo con GG abierta, como los avisos de BONK.
 *
 * La primera vez que ve un juego solo apunta su precio: no hay con qué
 * compararlo.
 */

const PRIMERA = 30_000
const CADA = 6 * 60 * 60_000
const rutaIcono = join(__dirname, '../../resources/icon.ico')

interface Fuentes {
  steam: (ids: number[]) => Promise<Record<number, PrecioSteam>>
  claves: (ids: number[]) => Promise<Record<number, PrecioClaves>>
}

let enMarcha = false

async function pasada(estanteria: Estanteria, fuentes: Fuentes, alPulsar: () => void): Promise<void> {
  if (enMarcha) return
  enMarcha = true
  try {
    const wishlist = estanteria.lista().filter((j) => j.estado === 'wishlist')
    if (!wishlist.length) return
    const ids = wishlist.map((j) => j.igdbId)
    // Cada tienda por su lado: si GG.deals no está conectado, Steam sigue.
    const [steam, claves] = await Promise.all([
      fuentes.steam(ids).catch(() => null),
      fuentes.claves(ids).catch(() => null)
    ])
    const vistos = estanteria.preciosVistos(ids)
    for (const j of wishlist) {
      const antes = vistos.get(j.igdbId) ?? { steam: null, claves: null }
      const ps = steam?.[j.igdbId]
      const pc = claves?.[j.igdbId]
      const ahora: Record<Tienda, number | null> = {
        steam: steam ? (ps?.tipo === 'precio' ? ps.final : null) : antes.steam,
        claves: claves ? (pc?.tipo === 'precio' ? pc.actual : null) : antes.claves
      }
      for (const tienda of ['steam', 'claves'] as const) {
        if (esBajada(tienda, antes[tienda], ahora[tienda])) {
          const moneda = tienda === 'steam' ? (ps?.tipo === 'precio' ? ps.moneda : 'EUR') : pc?.tipo === 'precio' ? pc.moneda : 'EUR'
          avisar(textoRebaja(j.titulo, tienda, antes[tienda]!, ahora[tienda]!, moneda), alPulsar)
        }
      }
      estanteria.ponerPreciosVistos(j.igdbId, {
        steam: siguienteVisto(antes.steam, ahora.steam),
        claves: siguienteVisto(antes.claves, ahora.claves)
      })
    }
  } catch (e) {
    console.error('[rebajas]', e)
  } finally {
    enMarcha = false
  }
}

function avisar(texto: { titulo: string; cuerpo: string }, alPulsar: () => void): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title: texto.titulo, body: texto.cuerpo, icon: rutaIcono })
  n.on('click', alPulsar)
  n.show()
}

export function iniciarRebajas(estanteria: Estanteria, fuentes: Fuentes, alPulsar: () => void): void {
  const una = (): void => void pasada(estanteria, fuentes, alPulsar)
  setTimeout(una, PRIMERA)
  setInterval(una, CADA)
  powerMonitor.on('resume', () => setTimeout(una, PRIMERA))
}
