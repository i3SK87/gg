import { useState } from 'react'

/**
 * La portada en gris, que coge color al pasar el ratón. Llega del disco por
 * `gg-portada://`. Si no hay, o no se puede bajar, sale el título en su lugar.
 */
export function Portada({
  id,
  titulo,
  visor = true,
  alt = '',
  children
}: {
  id: string | null
  titulo: string
  visor?: boolean
  alt?: string
  /** Lo que va encima de la portada, como el corazón de la wishlist. */
  children?: React.ReactNode
}): React.JSX.Element {
  const [rota, setRota] = useState(false)
  return (
    <div className="portada">
      {id && !rota ? (
        <img src={`gg-portada://portada/${id}.jpg`} alt={alt} loading="lazy" draggable={false} onError={() => setRota(true)} />
      ) : (
        <div className="sin-portada" aria-hidden="true">
          {titulo.toUpperCase()}
        </div>
      )}
      {visor && <span className="visor" aria-hidden="true" />}
      {children}
    </div>
  )
}
