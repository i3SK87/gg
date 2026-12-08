import { dinero } from '@shared/juegos'
import { masBarato } from '@shared/tiendas'
import type { PrecioClaves, PrecioSteam, PrecioTienda } from '@shared/tipos'
import { Rotulo } from './Rotulo'

/** Solo el precio más barato de todas las tiendas, en una línea, para la rejilla. */
export function MasBaratoCorto({
  steam,
  claves,
  tiendas
}: {
  steam: PrecioSteam | undefined
  claves: PrecioClaves | undefined
  tiendas: PrecioTienda[] | undefined
}): React.JSX.Element | null {
  const mejor = masBarato(steam, claves, tiendas)
  // Sin precio en ninguna tienda (lo normal en lo que aún no tiene fecha), nada.
  if (!mejor) return null
  const descuento = mejor.inicial > mejor.final ? Math.round((1 - mejor.final / mejor.inicial) * 100) : 0
  const base = `${mejor.rotulo} ${dinero(mejor.final, mejor.moneda)}`
  return (
    <Rotulo className="precio-corto" texto={descuento > 0 ? `${base} −${descuento}%` : base}>
      {base}
      {descuento > 0 && <span className="descuento"> −{descuento}%</span>}
    </Rotulo>
  )
}

/** El precio de una tienda oficial con el de antes tachado si hay rebaja, para la ficha. */
export function TiendaLargo({ precio }: { precio: PrecioTienda }): React.JSX.Element {
  const descuento = precio.inicial > precio.final ? Math.round((1 - precio.final / precio.inicial) * 100) : 0
  return (
    <span className="precio hud">
      {dinero(precio.final, precio.moneda)}
      {descuento > 0 && (
        <>
          <span className="descuento">−{descuento}%</span>
          <s className="antes">{dinero(precio.inicial, precio.moneda)}</s>
        </>
      )}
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

/** El precio más bajo en tiendas de claves, para la ficha. */
export function ClavesLargo({ precio, error }: { precio: PrecioClaves | undefined; error: string | null }): React.JSX.Element {
  if (error) return <span className="precio-nota">{error}</span>
  if (!precio) return <span className="precio-nota">MIRANDO_</span>
  if (precio.tipo === 'no-esta') return <span className="precio-nota">NO ESTÁ EN GG.DEALS</span>
  if (precio.tipo === 'sin-ofertas') return <span className="precio-nota">SIN OFERTAS</span>
  return <span className="precio hud">{dinero(precio.actual, precio.moneda)}</span>
}
