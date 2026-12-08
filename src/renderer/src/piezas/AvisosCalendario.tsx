import { useEffect, useState } from 'react'
import type { EstadoCalendario } from '@shared/tipos'

function avisos(n: number): string {
  return n === 1 ? '1 ESTRENO' : `${n} ESTRENOS`
}

/**
 * La línea de los avisos de estreno en Google Calendar, encima de la wishlist.
 * Sin las credenciales de Google Cloud en la carpeta de datos, no pinta nada.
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
    case 'sincronizando':
      return (
        <div className="avisos" role="status">
          <span>CALENDAR: SUBIENDO_</span>
        </div>
      )
    case 'al-dia':
      return (
        <div className="avisos">
          <span>CALENDAR: {avisos(estado.eventos)} CON AVISO A LAS 8:00</span>
          <button type="button" className="boton" onClick={() => void window.gg.calendario.desconectar().then(setEstado)}>
            DESCONECTAR
          </button>
        </div>
      )
    case 'error':
      return (
        <div className="avisos">
          <span className="aviso">CALENDAR: {estado.mensaje}</span>
          <button type="button" className="boton" onClick={() => void window.gg.calendario.sincronizar().then(setEstado)}>
            REINTENTAR
          </button>
          <button type="button" className="boton" onClick={() => void window.gg.calendario.desconectar().then(setEstado)}>
            DESCONECTAR
          </button>
        </div>
      )
    default:
      return null
  }
}
