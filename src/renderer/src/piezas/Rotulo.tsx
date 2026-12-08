import { useLayoutEffect, useRef, useState } from 'react'

/**
 * Un texto en una sola línea. Si no cabe, se desliza de un lado a otro, como
 * un rótulo, en vez de partirse en varias líneas.
 */
export function Rotulo({
  texto,
  className,
  children
}: {
  /** El texto, y el aviso al pasar el ratón. */
  texto: string
  className?: string
  /** Si el texto lleva partes con otro estilo (la rebaja en blanco); si no, sale `texto`. */
  children?: React.ReactNode
}): React.JSX.Element {
  const caja = useRef<HTMLSpanElement>(null)
  const dentro = useRef<HTMLSpanElement>(null)
  const [sobra, setSobra] = useState(0)

  useLayoutEffect(() => {
    const medir = (): void => {
      if (!caja.current || !dentro.current) return
      setSobra(Math.max(0, Math.ceil(dentro.current.scrollWidth - caja.current.clientWidth)))
    }
    medir()
    const observador = new ResizeObserver(medir)
    if (caja.current) observador.observe(caja.current)
    return () => observador.disconnect()
  }, [texto])

  return (
    <span ref={caja} className={`rotulo-movil${sobra > 0 ? ' se-mueve' : ''}${className ? ` ${className}` : ''}`} title={texto}>
      <span
        ref={dentro}
        style={
          sobra > 0
            ? ({ '--sobra': `-${sobra}px`, '--tiempo': `${Math.max(4, sobra / 22 + 3)}s` } as React.CSSProperties)
            : undefined
        }
      >
        {children ?? texto}
      </span>
    </span>
  )
}
