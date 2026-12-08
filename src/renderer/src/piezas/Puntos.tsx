import { NOTA_MAX } from '@shared/juegos'

/** Un redondel de píxel, 7 × 7: lleno, o solo el aro. */
const LLENO = 'M2 0h3v1h-3zM1 1h5v1h-5zM0 2h7v3h-7zM1 5h5v1h-5zM2 6h3v1h-3z'
const ARO = 'M2 0h3v1h-3zM1 1h1v1h-1zM5 1h1v1h-1zM0 2h1v3h-1zM6 2h1v3h-1zM1 5h1v1h-1zM5 5h1v1h-1zM2 6h3v1h-3z'

export function Redondel({ lleno, tam }: { lleno: boolean; tam: number }): React.JSX.Element {
  return (
    <svg width={tam} height={tam} viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true">
      <path fill={lleno ? 'var(--blanco)' : 'var(--vacio)'} d={lleno ? LLENO : ARO} />
    </svg>
  )
}

/** La nota en cinco redondeles, solo para mirar. */
export function Puntos({ nota, tam = 12 }: { nota: number; tam?: number }): React.JSX.Element {
  return (
    <span className="puntos" role="img" aria-label={`Nota: ${nota} de ${NOTA_MAX}`}>
      {Array.from({ length: NOTA_MAX }, (_, i) => (
        <Redondel key={i} lleno={i < nota} tam={tam} />
      ))}
    </span>
  )
}

/** La nota en cinco redondeles que se pulsan. Pulsar la que ya está la quita. */
export function ElegirNota({ nota, onCambio }: { nota: number | null; onCambio: (n: number | null) => void }): React.JSX.Element {
  return (
    <div className="elegir-nota" role="group" aria-label="Tu nota">
      {Array.from({ length: NOTA_MAX }, (_, i) => {
        const n = i + 1
        const lleno = nota !== null && n <= nota
        return (
          <button
            key={n}
            type="button"
            className="punto"
            aria-label={`Nota ${n} de ${NOTA_MAX}`}
            aria-pressed={nota === n}
            onClick={() => onCambio(nota === n ? null : n)}
          >
            <Redondel lleno={lleno} tam={28} />
          </button>
        )
      })}
    </div>
  )
}
