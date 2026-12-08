import { useEffect, useState } from 'react'
import { NOTA_MAX } from '@shared/juegos'
import type { FichaAbierta } from '../App'
import { Portada } from '../piezas/Portada'
import { ElegirNota } from '../piezas/Puntos'

export function Ficha({
  ficha,
  onCerrar,
  onInicio
}: {
  ficha: FichaAbierta
  /** Con `cambio` si se guardó o se quitó algo. */
  onCerrar: (cambio?: { igdbId: number; nota: number | null }) => void
  onInicio: () => void
}): React.JSX.Element {
  const { datos, apuntado } = ficha
  const [nota, setNota] = useState<number | null>(apuntado?.nota ?? null)
  const [comentario, setComentario] = useState(apuntado?.comentario ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Quitar pide una segunda pulsación. */
  const [confirmarQuitar, setConfirmarQuitar] = useState(false)

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar])

  const guardar = async (): Promise<void> => {
    if (nota === null) return
    setOcupado(true)
    setError(null)
    try {
      await window.gg.juegos.apuntar({ datos, nota, comentario })
      onCerrar({ igdbId: datos.igdbId, nota })
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

  const quitar = async (): Promise<void> => {
    if (!confirmarQuitar) {
      setConfirmarQuitar(true)
      return
    }
    setOcupado(true)
    try {
      await window.gg.juegos.quitar(datos.igdbId)
      onCerrar({ igdbId: datos.igdbId, nota: null })
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

  return (
    <>
      <header className="cabecera">
        <button type="button" className="logo hud" aria-label="Volver a la estantería" onClick={onInicio}>
          GG
        </button>
        <button type="button" className="boton derecha" onClick={() => onCerrar()}>
          VOLVER
        </button>
      </header>

      <main className="ficha">
        <Portada id={datos.portadaId} titulo={datos.titulo} alt={`Portada de ${datos.titulo}`} />

        <div className="lado">
          <div>
            <h1>{datos.titulo}</h1>
            <dl>
              {datos.anio !== null && (
                <>
                  <dt>AÑO</dt>
                  <dd>{datos.anio}</dd>
                </>
              )}
              {datos.estudios.length > 0 && (
                <>
                  <dt>{datos.estudios.length > 1 ? 'ESTUDIOS' : 'ESTUDIO'}</dt>
                  <dd>{datos.estudios.join(', ')}</dd>
                </>
              )}
              {datos.plataformas.length > 0 && (
                <>
                  <dt>SISTEMAS</dt>
                  <dd>{datos.plataformas.join(', ')}</dd>
                </>
              )}
            </dl>
          </div>

          <div className="valorar">
            <div className="linea">
              <span className="rotulo-corto">NOTA</span>
              <ElegirNota
                nota={nota}
                onCambio={(n) => {
                  setNota(n)
                  setConfirmarQuitar(false)
                }}
              />
              <span className="nota-texto hud">{nota === null ? 'SIN NOTA' : `${nota}/${NOTA_MAX}`}</span>
            </div>

            <label className="comentario">
              <span className="rotulo">COMENTARIO</span>
              <textarea
                rows={3}
                value={comentario}
                placeholder="QUÉ TE HA PARECIDO_"
                onChange={(e) => setComentario(e.target.value)}
              />
            </label>

            {error && (
              <p className="aviso" role="alert">
                {error}
              </p>
            )}

            <div className="acciones">
              <button type="button" className="boton fuerte" disabled={nota === null || ocupado} onClick={() => void guardar()}>
                {apuntado ? 'GUARDAR' : 'APUNTAR'}
              </button>
              <button type="button" className="boton" onClick={() => onCerrar()}>
                CANCELAR
              </button>
              {nota === null && !apuntado && <span className="rotulo-corto" style={{ width: 'auto' }}>ELIGE UNA NOTA</span>}
              {apuntado && (
                <button type="button" className="boton peligro aparte" disabled={ocupado} onClick={() => void quitar()}>
                  {confirmarQuitar ? '¿SEGURO? QUITAR' : 'QUITAR'}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  )
}
