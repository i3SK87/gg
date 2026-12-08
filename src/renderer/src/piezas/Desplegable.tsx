import { useEffect, useRef, useState } from 'react'

/** Un botón que abre una lista de opciones debajo. Se cierra al elegir, con Escape o pinchando fuera. */
export function Desplegable<T extends string | number>({
  rotulo,
  valor,
  opciones,
  activo,
  onElegir
}: {
  rotulo: string
  valor: T
  opciones: { id: T; nombre: string }[]
  /** Si hay algo elegido: entonces el botón se marca y dice qué. Si no, solo el rótulo. */
  activo: boolean
  onElegir: (v: T) => void
}): React.JSX.Element {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent): void => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [abierto])

  const actual = opciones.find((o) => o.id === valor)?.nombre ?? ''
  return (
    <div className="desplegable" ref={caja}>
      <button
        type="button"
        className="boton"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-current={activo ? 'true' : undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        {activo ? `${rotulo}: ${actual}` : rotulo}
      </button>
      {abierto && (
        <ul className="desplegable-lista" role="listbox" aria-label={rotulo}>
          {opciones.map((o) => (
            <li key={String(o.id)}>
              <button
                type="button"
                role="option"
                aria-selected={o.id === valor}
                className={o.id === valor ? 'elegida' : undefined}
                onClick={() => {
                  onElegir(o.id)
                  setAbierto(false)
                }}
              >
                {o.nombre}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
