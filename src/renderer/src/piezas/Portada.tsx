/** La portada en gris, que coge color al pasar el ratón. Llega del disco por `gg-portada://`. */
export function Portada({
  id,
  titulo,
  visor = true,
  alt = ''
}: {
  id: string | null
  titulo: string
  visor?: boolean
  alt?: string
}): React.JSX.Element {
  return (
    <div className="portada">
      {id ? (
        <img src={`gg-portada://portada/${id}.jpg`} alt={alt} loading="lazy" draggable={false} />
      ) : (
        <div className="sin-portada" aria-hidden="true">
          {titulo.toUpperCase()}
        </div>
      )}
      {visor && <span className="visor" aria-hidden="true" />}
    </div>
  )
}
