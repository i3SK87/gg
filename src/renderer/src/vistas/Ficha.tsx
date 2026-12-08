import { useEffect, useState } from 'react'
import { ESTADOS, NOTA_MAX, noHaSalido, notaPedida, notaPermitida, textoHoras, textoSalida } from '@shared/juegos'
import type { Apunte, Duracion, Estado, EstadoGgDeals, PrecioClaves, PrecioSteam } from '@shared/tipos'
import type { FichaAbierta } from '../App'
import { Portada } from '../piezas/Portada'
import { ElegirNota } from '../piezas/Puntos'
import { ClavesLargo, PrecioLargo } from '../piezas/Precio'

/** El precio de Steam de un juego, pedido al abrir la ficha en la wishlist. */
/** Cuánto se tarda en acabarlo. Sin datos o sin conexión, no se enseña nada. */
function useDuracion(igdbId: number, activo: boolean): Duracion | null {
  const [duracion, setDuracion] = useState<Duracion | null>(null)
  useEffect(() => {
    if (!activo) return
    let vivo = true
    window.gg.igdb.duracion(igdbId).then(
      (d) => vivo && setDuracion(d),
      () => undefined
    )
    return () => {
      vivo = false
    }
  }, [igdbId, activo])
  return duracion
}

function textoDuracion(d: Duracion): string {
  return [
    d.rapido !== null ? `RÁPIDO ${textoHoras(d.rapido)}` : null,
    d.normal !== null ? `NORMAL ${textoHoras(d.normal)}` : null,
    d.completo !== null ? `COMPLETO ${textoHoras(d.completo)}` : null
  ]
    .filter((x) => x !== null)
    .join(' · ')
}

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

/** El precio en tiendas de claves, si GG.deals está conectado. */
function usePrecioClaves(igdbId: number, activo: boolean): { precio: PrecioClaves | undefined; error: string | null } {
  const [precio, setPrecio] = useState<PrecioClaves | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!activo || precio) return
    let vivo = true
    setError(null)
    window.gg.precios.claves([igdbId]).then(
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
  ggdeals,
  pausada = false,
  onCerrar,
  onInicio,
  onConectarGgDeals
}: {
  ficha: FichaAbierta
  ggdeals: EstadoGgDeals | null
  /** Tapada por otra pantalla: no atiende a Escape. */
  pausada?: boolean
  onConectarGgDeals: () => void
  /** Con `cambio` si se guardó o se quitó algo; `apunte` null si se quitó. */
  onCerrar: (cambio?: { igdbId: number; apunte: Apunte | null }) => void
  onInicio: () => void
}): React.JSX.Element {
  const { datos, apuntado } = ficha
  // Un juego que no ha salido solo puede ir a la wishlist.
  const sinSalir = noHaSalido(datos.salida)
  const duracion = useDuracion(datos.igdbId, !sinSalir)
  const estados = sinSalir ? ESTADOS.filter((e) => e.id === 'wishlist') : ESTADOS
  const [estado, setEstado] = useState<Estado>(sinSalir ? 'wishlist' : (apuntado?.estado ?? 'completado'))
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
  const { precio: claves, error: errorClaves } = usePrecioClaves(datos.igdbId, estado === 'wishlist' && !!ggdeals?.configurado)

  useEffect(() => {
    if (pausada) return
    const alPulsar = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar, pausada])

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
          GITGUD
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
              {sinSalir && datos.salida ? (
                <>
                  <dt>SALE</dt>
                  <dd>{textoSalida(datos.salida)}</dd>
                </>
              ) : (
                datos.anio !== null && (
                  <>
                    <dt>AÑO</dt>
                    <dd>{datos.anio}</dd>
                  </>
                )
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
              {duracion && (
                <>
                  <dt>DURACIÓN</dt>
                  <dd>
                    {textoDuracion(duracion)}
                    <span className="votos">
                      {duracion.votos === 1 ? '1 VOTO' : `${duracion.votos} VOTOS`}
                    </span>
                  </dd>
                </>
              )}
            </dl>
          </div>

          <div className="valorar">
            <div className="linea">
              <span className="rotulo-corto">ESTADO</span>
              <div className="estados" role="group" aria-label="Estado">
                {estados.map((e) => (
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
                  <span className="rotulo-tienda">GG</span>
                  {ggdeals?.configurado ? (
                    <>
                      <ClavesLargo precio={claves} error={errorClaves} />
                      {claves && claves.tipo !== 'no-esta' && (
                        <button type="button" className="boton aparte" onClick={() => abrir(() => window.gg.abrirGgDeals(claves.url))}>
                          VER EN GG.DEALS
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="precio-nota">SIN CONECTAR</span>
                      <button type="button" className="boton aparte" onClick={onConectarGgDeals}>
                        CONECTAR GG.DEALS
                      </button>
                    </>
                  )}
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
