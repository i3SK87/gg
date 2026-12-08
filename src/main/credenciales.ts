import type { Estanteria } from './estanteria'
import type { Credenciales } from './igdbRed'

/**
 * Dónde se guardan el identificador y el secreto de Twitch. El identificador
 * va tal cual; el secreto, cifrado con lo que pase quien llama (en la app,
 * `safeStorage`, que en Windows es DPAPI: solo tu usuario puede leerlo).
 */

export interface Cifrador {
  cifrar(texto: string): string
  descifrar(cifrado: string): string
}

const CLAVE_ID = 'igdb.clientId'
const CLAVE_SECRETO = 'igdb.secreto'

export function leerCredenciales(e: Estanteria, c: Cifrador): Credenciales | null {
  const clientId = e.ajuste(CLAVE_ID)
  const cifrado = e.ajuste(CLAVE_SECRETO)
  if (!clientId || !cifrado) return null
  try {
    return { clientId, secret: c.descifrar(cifrado) }
  } catch {
    return null
  }
}

export function guardarCredenciales(e: Estanteria, c: Cifrador, cred: Credenciales | null): void {
  e.ponerAjuste(CLAVE_ID, cred ? cred.clientId : null)
  e.ponerAjuste(CLAVE_SECRETO, cred ? c.cifrar(cred.secret) : null)
}

export function clientIdGuardado(e: Estanteria): string {
  return e.ajuste(CLAVE_ID) ?? ''
}

/** La clave de la API de GG.deals, cifrada igual que el secreto de Twitch. */
const CLAVE_GGDEALS = 'ggdeals.clave'

export function leerClaveGgDeals(e: Estanteria, c: Cifrador): string | null {
  const cifrado = e.ajuste(CLAVE_GGDEALS)
  if (!cifrado) return null
  try {
    return c.descifrar(cifrado) || null
  } catch {
    return null
  }
}

export function guardarClaveGgDeals(e: Estanteria, c: Cifrador, clave: string | null): void {
  e.ponerAjuste(CLAVE_GGDEALS, clave ? c.cifrar(clave) : null)
}
