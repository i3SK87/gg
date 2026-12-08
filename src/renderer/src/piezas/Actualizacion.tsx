import { useEffect, useState } from 'react'
import type { EstadoActualizacion } from '@shared/tipos'

/** El aviso de versión nueva en la cabecera. Sin versión nueva, no pinta nada. */
export function Actualizacion(): React.JSX.Element | null {
  const [estado, setEstado] = useState<EstadoActualizacion | null>(null)

  useEffect(() => {
    const dejar = window.gg.actualizacion.alCambiar(setEstado)
    window.gg.actualizacion.estado().then(setEstado, () => undefined)
    return dejar
  }, [])

  if (!estado) return null
  switch (estado.fase) {
    case 'disponible':
      return (
        <button type="button" className="boton fuerte" onClick={() => void window.gg.actualizacion.descargar()}>
          ACTUALIZAR A {estado.version}
        </button>
      )
    case 'descargando':
      return (
        <span className="hud actualizando" role="status">
          BAJANDO {estado.porcentaje}%
        </span>
      )
    case 'lista':
      return (
        <button type="button" className="boton fuerte" onClick={() => void window.gg.actualizacion.instalar()}>
          REINICIAR CON LA {estado.version}
        </button>
      )
    case 'error':
      return (
        <button type="button" className="boton" title={estado.mensaje ?? undefined} onClick={() => void window.gg.actualizacion.descargar()}>
          REINTENTAR ACTUALIZACIÓN
        </button>
      )
    default:
      return null
  }
}
