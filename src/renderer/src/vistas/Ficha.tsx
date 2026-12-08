import { useEffect, useState } from 'react'
import { ESTADOS, NOTA_MAX, notaPedida, notaPermitida } from '@shared/juegos'
import type { Apunte, Estado, PrecioSteam } from '@shared/tipos'
import type { FichaAbierta } from '../App'
import { Portada } from '../piezas/Portada'
import { ElegirNota } from '../piezas/Puntos'
import { PrecioLargo } from '../piezas/Precio'

/** El precio de Steam de un juego, pedido al abrir la ficha en la wishlist. */
function usePrecioSteam(igdbId: number, activo: boolean): { precio: PrecioSteam | undefined; error: string | null } {
  const [precio, setPrecio] = useState<PrecioSteam | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!activo || precio) return
    let vivo = true
    window.gg.precios.steam([igdbId]).then(
      (r) => vivo && setPrecio(r[igdbId]),
      (e: Error) => vivo && setError(e.message)
    )
    return () => {
      vivo = false
    }
  }, [igdbId, activo, precio])
  return { precio, error }
}

export function Ficha({
  ficha,
  onCerrar,
  onInicio
}: {
  ficha: FichaAbierta
  /** Con `cambio` si se guardó o se quitó algo; `apunte` null si se quitó. */
  onCerrar: (cambio?: { igdbId: number; apunte: Apunte | null }) => void
  onInicio: () => void
}): React.JSX.Element {
  const { datos, apuntado } = ficha
  const [estado, setEstado] = useState<Estado>(apuntado?.estado ?? 'completado')
  const [nota, setNota] = useState<number | null>(apuntado?.nota ?? null)
  const [comentario, setComentario] = useState(apuntado?.comentario ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Quitar pide una segunda pulsación. */
  const [confirmarQuitar, setConfirmarQuitar] = useState(false)

  const pedida = notaPedida(estado)
  // En la wishlist la nota no se ve ni se guarda, pero no se olvida por si se vuelve atrás.
  const notaFinal = pedida === 'ninguna' ? null : nota
  const valida = notaPermitida(estado, notaFinal)
  const { precio, error: errorPrecio } = usePrecioSteam(datos.igdbId, estado === 'wishlist')

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar])

  const guardar = async (): Promise<void> => {
    if (!valida) return
    setOcupado(true)
    setError(null)
    try {
      await window.gg.juegos.apuntar({ datos, estado, nota: notaFinal, comentario })
      onCerrar({ igdbId: datos.igdbId, apunte: { estado, nota: notaFinal } })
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
      onCerrar({ igdbId: datos.igdbId, apunte: null })
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

  const abrir = (fn: () => Promise<void>): void => {
    fn().catch((e: Error) => setError(e.message))
  }

  return (
    <>
      <header className="cabecera">
        <button type="button" className="logo hud" aria-label="Volver al inventario" onClick={onInicio}>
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
              <span className="rotulo-corto">ESTADO</span>
              <div className="estados" role="group" aria-label="Estado">
                {ESTADOS.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className="boton"
                    aria-current={estado === e.id ? 'true' : undefined}
                    onClick={() => {
                      setEstado(e.id)
                      setConfirmarQuitar(false)
                    }}
                  >
                    {e.nombre}
                  </button>
                ))}
              </div>
            </div>

            {pedida !== 'ninguna' && (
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
            )}

            {estado === 'wishlist' && (
              <div className="precios">
                <div className="linea">
                  <span className="rotulo-tienda">STEAM</span>
                  <PrecioLargo precio={precio} error={errorPrecio} />
                  {precio && precio.tipo !== 'no-esta' && (
                    <button type="button" className="boton aparte" onClick={() => abrir(() => window.gg.abrirSteam(precio.steamId))}>
                      VER EN STEAM
                    </button>
                  )}
                </div>
                <div className="linea">
                  <span className="rotulo-tienda">INSTANT GAMING</span>
                  <button type="button" className="boton aparte" onClick={() => abrir(() => window.gg.abrirInstant(datos.titulo))}>
                    BUSCAR EN INSTANT GAMING
                  </button>
                </div>
              </div>
            )}

            <label className="comentario">
              <span className="rotulo">COMENTARIO</span>
              <textarea
                rows={3}
                value={comentario}
                placeholder={estado === 'wishlist' ? 'POR QUÉ LO QUIERES JUGAR_' : 'QUÉ TE HA PARECIDO_'}
                onChange={(e) => setComentario(e.target.value)}
              />
            </label>

            {error && (
              <p className="aviso" role="alert">
                {error}
              </p>
            )}

            <div className="acciones">
              <button type="button" className="boton fuerte" disabled={!valida || ocupado} onClick={() => void guardar()}>
                {apuntado ? 'GUARDAR' : 'APUNTAR'}
              </button>
              <button type="button" className="boton" onClick={() => onCerrar()}>
                CANCELAR
              </button>
              {!valida && pedida === 'obligatoria' && (
                <span className="rotulo-corto" style={{ width: 'auto' }}>
                  COMPLETADO NECESITA NOTA
                </span>
              )}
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
