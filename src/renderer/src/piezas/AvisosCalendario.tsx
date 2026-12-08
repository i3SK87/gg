import { useEffect, useState } from 'react'
import type { EstadoCalendario } from '@shared/tipos'

/**
 * La línea de los avisos de estreno en Google Calendar, encima de la wishlist.
 * Sin las credenciales de Google Cloud en la carpeta de datos, o ya conectado y
 * al día, no pinta nada.
 */
export function AvisosCalendario(): React.JSX.Element | null {
  const [estado, setEstado] = useState<EstadoCalendario | null>(null)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    const dejar = window.gg.calendario.alCambiar(setEstado)
    window.gg.calendario.estado().then(setEstado, () => undefined)
    return dejar
  }, [])

  useEffect(() => setCopiado(false), [estado?.enlace])

  if (!estado || estado.fase === 'sin-credenciales') return null

  const copiar = (enlace: string): void => {
    void navigator.clipboard.writeText(enlace).then(() => setCopiado(true))
  }

  switch (estado.fase) {
    case 'desconectado':
      return (
        <div className="avisos">
          <span>AVISOS DE ESTRENO EN GOOGLE CALENDAR</span>
          <button type="button" className="boton" onClick={() => void window.gg.calendario.conectar().then(setEstado)}>
            CONECTAR CALENDAR
          </button>
          {estado.mensaje && <span className="aviso">{estado.mensaje}</span>}
        </div>
      )
    case 'conectando':
      return (
        <div className="avisos" role="status">
          <span>ESPERANDO PERMISO EN EL NAVEGADOR_</span>
          {estado.enlace && (
            <button type="button" className="boton" onClick={() => copiar(estado.enlace!)}>
              {copiado ? 'ENLACE COPIADO' : 'COPIAR ENLACE'}
            </button>
          )}
          <button type="button" className="boton" onClick={() => void window.gg.calendario.cancelar().then(setEstado)}>
            CANCELAR
          </button>
        </div>
      )
    // Conectado y al día (o subiendo), no se dice nada: no hay nada que hacer.
    case 'error':
      return (
        <div className="avisos">
          <span className="aviso">CALENDAR: {estado.mensaje}</span>
          <button type="button" className="boton" onClick={() => void window.gg.calendario.sincronizar().then(setEstado)}>
            REINTENTAR
          </button>
        </div>
      )
    default:
      return null
  }
}
