/**
 * Lo que lleva más de un mes EN PROCESO pasa solo a DROP. El día antes, GG
 * avisa con una notificación. Aquí solo se decide qué toca; lo hace
 * `src/main/abandono.ts`.
 */

export const DIAS_EN_PROCESO = 30
const DIA = 24 * 60 * 60 * 1000

/**
 * Qué toca con un juego EN PROCESO desde `desde`: nada, avisar (le queda un
 * día) o dropearlo. Entre el aviso y el drop pasa al menos un día, aunque GG
 * haya estado cerrada cuando tocaba avisar.
 */
export function queToca(desde: string | null, avisado: string | null, ahora: Date): 'nada' | 'avisar' | 'dropear' {
  const inicio = desde ? Date.parse(desde) : NaN
  if (!Number.isFinite(inicio)) return 'nada'
  const t = ahora.getTime()
  if (t < inicio + (DIAS_EN_PROCESO - 1) * DIA) return 'nada'
  const aviso = avisado ? Date.parse(avisado) : NaN
  if (!Number.isFinite(aviso)) return 'avisar'
  return t >= Math.max(inicio + DIAS_EN_PROCESO * DIA, aviso + DIA) ? 'dropear' : 'nada'
}

export function textoAvisoDrop(titulo: string): { titulo: string; cuerpo: string } {
  return {
    titulo: `SE VA A DROPEAR ${titulo.toUpperCase()}`,
    cuerpo: `LLEVA CASI ${DIAS_EN_PROCESO} DÍAS EN PROCESO. MAÑANA PASA A DROP.`
  }
}
