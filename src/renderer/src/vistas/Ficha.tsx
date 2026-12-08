import { useEffect, useState } from 'react'
import { ESTADOS, admiteComentario, NOTA_MAX, noHaSalido, notaPedida, notaPermitida, textoJugado, textoSalida } from '@shared/juegos'
import type { Apunte, Estado, EstadoCuentaSteam, EstadoGgDeals, HorasJugadas, PrecioClaves, PrecioSteam, PrecioTienda } from '@shared/tipos'
import { NOMBRE_TIENDA } from '@shared/tiendas'
import type { FichaAbierta } from '../App'
import { Portada } from '../piezas/Portada'
import { ElegirNota } from '../piezas/Puntos'
import { ClavesLargo, PrecioLargo, TiendaLargo } from '../piezas/Precio'

/** El precio de Steam de un juego, pedido al abrir la ficha en la wishlist. */
/** Las horas jugadas, de tu biblioteca de Steam. */
/** Las horas jugadas. Se vuelven a pedir al conectar la cuenta de Steam. */
function useHoras(igdbId: number, activo: boolean, conectado: boolean): { horas: HorasJugadas | undefined; error: string | null } {
  const [horas, setHoras] = useState<HorasJugadas | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!activo) return
    setError(null)
    let vivo = true
    window.gg.cuentaSteam.horas(igdbId).then(
      (h) => vivo && setHoras(h),
      (e: Error) => vivo && setError(e.message)
    )
    return () => {
      vivo = false
    }
  }, [igdbId, activo, conectado])
  return { horas, error }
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

/** Los precios en GOG, Microsoft Store y la eShop de Nintendo. */
function usePreciosTiendas(igdbId: number, activo: boolean): { tiendas: PrecioTienda[] | undefined; error: string | null } {
  const [tiendas, setTiendas] = useState<PrecioTienda[] | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!activo || tiendas) return
    let vivo = true
    window.gg.precios.tiendas([igdbId]).then(
      (r) => vivo && setTiendas(r[igdbId] ?? []),
      (e: Error) => vivo && setError(e.message)
    )
    return () => {
      vivo = false
    }
  }, [igdbId, activo, tiendas])
  return { tiendas, error }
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
  steam,
  pausada = false,
  onCerrar,
  onInicio,
  onConectarGgDeals,
  onConectarSteam
}: {
  ficha: FichaAbierta
  ggdeals: EstadoGgDeals | null
  /** La cuenta de Steam para las horas jugadas. */
  steam: EstadoCuentaSteam | null
  onConectarSteam: () => void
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
  const estados = sinSalir ? ESTADOS.filter((e) => e.id === 'wishlist') : ESTADOS
  const [estado, setEstado] = useState<Estado>(sinSalir ? 'wishlist' : (apuntado?.estado ?? 'completado'))
  const [nota, setNota] = useState<number | null>(apuntado?.nota ?? null)
  const [comentario, setComentario] = useState(apuntado?.comentario ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Quitar pide una segunda pulsación. */
  const [confirmarQuitar, setConfirmarQuitar] = useState(false)

  const pedida = notaPedida(estado)
  // Sin completar, la nota no se ve ni se guarda, pero no se olvida por si se vuelve a COMPLETADO.
  const notaFinal = pedida === 'ninguna' ? null : nota
  const valida = notaPermitida(estado, notaFinal)
  const { precio, error: errorPrecio } = usePrecioSteam(datos.igdbId, estado === 'wishlist')
  // Las horas jugadas, de los que ya han salido y no están en la wishlist.
  const conHoras = !sinSalir && estado !== 'wishlist'
  const { horas, error: errorHoras } = useHoras(datos.igdbId, conHoras, !!steam?.configurado)
  const { tiendas, error: errorTiendas } = usePreciosTiendas(datos.igdbId, estado === 'wishlist')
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
      await window.gg.juegos.apuntar({ datos, estado, nota: notaFinal, comentario: admiteComentario(estado) ? comentario : '' })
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
                  <dt>FECHA</dt>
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
              {datos.distribuidoras.length > 0 && (
                <>
                  <dt>{datos.distribuidoras.length > 1 ? 'DISTRIBUIDORAS' : 'DISTRIBUIDORA'}</dt>
                  <dd>{datos.distribuidoras.join(', ')}</dd>
                </>
              )}
              {/* Solo si el juego está en Steam: hasta saberlo, la fila no sale. */}
              {conHoras && (errorHoras || (horas && horas.tipo !== 'no-esta')) && (
                <>
                  <dt>JUGADO</dt>
                  <dd>
                    {horas?.tipo === 'sin-conectar' ? (
                      <>
                        <span className="precio-nota">SIN CONECTAR</span>
                        <button type="button" className="boton aparte" onClick={onConectarSteam}>
                          CONECTAR STEAM
                        </button>
                      </>
                    ) : errorHoras || !horas ? (
                      <span className="precio-nota">{errorHoras}</span>
                    ) : horas.tipo === 'horas' ? (
                      textoJugado(horas.minutos)
                    ) : (
                      <span className="precio-nota">NO ESTÁ EN TU BIBLIOTECA DE STEAM</span>
                    )}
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
                {!tiendas && (
                  <div className="linea">
                    <span className="rotulo-tienda">TIENDAS</span>
                    <span className="precio-nota">{errorTiendas ?? 'MIRANDO_'}</span>
                  </div>
                )}
                {tiendas?.map((t) => (
                  <div className="linea" key={t.tienda}>
                    <span className="rotulo-tienda">{NOMBRE_TIENDA[t.tienda]}</span>
                    <TiendaLargo precio={t} />
                    <button type="button" className="boton aparte" onClick={() => abrir(() => window.gg.abrirTienda(t.url))}>
                      VER EN {NOMBRE_TIENDA[t.tienda]}
                    </button>
                  </div>
                ))}
                <div className="linea">
                  <span className="rotulo-tienda">GG.DEALS</span>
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

            {admiteComentario(estado) && (
              <label className="comentario">
                <span className="rotulo">COMENTARIO</span>
                <textarea rows={3} value={comentario} placeholder="QUÉ TE HA PARECIDO_" onChange={(e) => setComentario(e.target.value)} />
              </label>
            )}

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
