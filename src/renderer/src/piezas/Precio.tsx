import { dinero } from '@shared/juegos'
import type { PrecioClaves, PrecioSteam } from '@shared/tipos'

/** El precio de Steam en una línea, para la rejilla del inventario. */
export function PrecioCorto({ precio }: { precio: PrecioSteam | undefined }): React.JSX.Element | null {
  if (!precio) return null
  if (precio.tipo === 'no-esta') return <span className="precio-corto">NO ESTÁ EN STEAM</span>
  if (precio.tipo === 'sin-precio') return <span className="precio-corto">STEAM: SIN PRECIO</span>
  return (
    <span className="precio-corto">
      STEAM {dinero(precio.final, precio.moneda)}
      {precio.descuento > 0 && <span className="descuento"> −{precio.descuento}%</span>}
    </span>
  )
}

/** El precio de Steam con el de antes tachado si hay rebaja, para la ficha. */
export function PrecioLargo({
  precio,
  error
}: {
  precio: PrecioSteam | undefined
  error: string | null
}): React.JSX.Element {
  if (error) return <span className="precio-nota">{error}</span>
  if (!precio) return <span className="precio-nota">MIRANDO_</span>
  if (precio.tipo === 'no-esta') return <span className="precio-nota">NO ESTÁ EN STEAM</span>
  if (precio.tipo === 'sin-precio') return <span className="precio-nota">SIN PRECIO</span>
  return (
    <span className="precio hud">
      {dinero(precio.final, precio.moneda)}
      {precio.descuento > 0 && (
        <>
          <span className="descuento">−{precio.descuento}%</span>
          <s className="antes">{dinero(precio.inicial, precio.moneda)}</s>
        </>
      )}
    </span>
  )
}

/** El precio más bajo en tiendas de claves, en una línea, para la rejilla. */
export function ClavesCorto({ precio }: { precio: PrecioClaves | undefined }): React.JSX.Element | null {
  if (!precio || precio.tipo !== 'precio') return null
  return <span className="precio-corto">CLAVES {dinero(precio.actual, precio.moneda)}</span>
}

/** El precio más bajo en tiendas de claves, para la ficha. */
export function ClavesLargo({ precio, error }: { precio: PrecioClaves | undefined; error: string | null }): React.JSX.Element {
  if (error) return <span className="precio-nota">{error}</span>
  if (!precio) return <span className="precio-nota">MIRANDO_</span>
  if (precio.tipo === 'no-esta') return <span className="precio-nota">NO ESTÁ EN GG.DEALS</span>
  if (precio.tipo === 'sin-ofertas') return <span className="precio-nota">SIN OFERTAS</span>
  return <span className="precio hud">{dinero(precio.actual, precio.moneda)}</span>
}
