import { useMemo } from 'react'
import { AvisosCalendario } from '../piezas/AvisosCalendario'
import { ESTADOS, aniosDe, contarJuegos, filtrar, filtrarPorAnio, noHaSalido, nombreEstado, ordenar, textoSalida } from '@shared/juegos'
import type { Filtro, FiltroAnio, JuegoApuntado, Orden, PrecioClaves, PrecioSteam, PrecioTienda } from '@shared/tipos'
import { Portada } from '../piezas/Portada'
import { Rotulo } from '../piezas/Rotulo'
import { Corazon } from '../piezas/Corazon'
import { Desplegable } from '../piezas/Desplegable'
import { Puntos } from '../piezas/Puntos'
import { MasBaratoCorto } from '../piezas/Precio'
import { enOferta } from '@shared/tiendas'
import { Actualizacion } from '../piezas/Actualizacion'

/**
 * Los órdenes, aparte del de por defecto (por fecha, lo más nuevo arriba).
 * Cada pulsación pasa al siguiente sentido, y la tercera vuelve al de por defecto.
 */
const ORDENES: [{ id: Orden; nombre: string }, { id: Orden; nombre: string }][] = [
  [
    { id: 'valoracion-mas', nombre: 'VALORACIÓN +' },
    { id: 'valoracion-menos', nombre: 'VALORACIÓN −' }
  ],
  [
    { id: 'a-z', nombre: 'A-Z' },
    { id: 'z-a', nombre: 'Z-A' }
  ]
]

// EN OFERTA va detrás de WISHLIST: es lo rebajado de la wishlist.
const FILTROS: { id: Filtro; nombre: string }[] = [
  { id: 'todo', nombre: 'TODO' },
  ...ESTADOS.flatMap((e): { id: Filtro; nombre: string }[] => (e.id === 'wishlist' ? [e, { id: 'oferta', nombre: 'EN OFERTA' }] : [e]))
]

export function Estanteria({
  juegos,
  orden,
  filtro,
  anio,
  precios,
  claves,
  tiendas,
  onOrden,
  onFiltro,
  onAnio,
  onBuscar,
  onAbrir
}: {
  juegos: JuegoApuntado[] | null
  orden: Orden
  filtro: Filtro
  anio: FiltroAnio
  /** Precio de Steam de los de la wishlist, por id de IGDB. */
  precios: Record<number, PrecioSteam>
  /** Precio más bajo en tiendas de claves de la wishlist, por id de IGDB. */
  claves: Record<number, PrecioClaves>
  /** Precios en GOG, Microsoft Store y eShop de la wishlist, por id de IGDB. */
  tiendas: Record<number, PrecioTienda[]>
  onOrden: (o: Orden) => void
  onFiltro: (f: Filtro) => void
  onAnio: (a: FiltroAnio) => void
  onBuscar: () => void
  onAbrir: (j: JuegoApuntado) => void
}): React.JSX.Element {
  const delEstado = useMemo(() => {
    if (!juegos) return []
    if (filtro !== 'oferta') return filtrar(juegos, filtro)
    return juegos.filter((j) => j.estado === 'wishlist' && enOferta(precios[j.igdbId], tiendas[j.igdbId]))
  }, [juegos, filtro, precios, tiendas])
  // Lo que aún espera precio, para no decir «nada en oferta» antes de saberlo.
  const mirandoOfertas = filtro === 'oferta' && !!juegos?.some((j) => j.estado === 'wishlist' && (!precios[j.igdbId] || !tiendas[j.igdbId]))
  const anios = useMemo(() => aniosDe(delEstado), [delEstado])
  // Si el año elegido no está en este filtro, se ven todos.
  const anioReal: FiltroAnio = anio !== 'todos' && !anios.includes(anio) ? 'todos' : anio
  const visibles = useMemo(() => ordenar(filtrarPorAnio(delEstado, anioReal), orden), [delEstado, anioReal, orden])
  // VALORACIÓN, solo en COMPLETADO y DROP: lo único que se valora.
  const ordenes = ORDENES.filter(([uno]) => filtro === 'completado' || filtro === 'drop' || uno.id !== 'valoracion-mas')

  return (
    <>
      <header className="cabecera">
        <span className="logo hud">GITGUD</span>
        <button type="button" className="boton" onClick={onBuscar}>
          BUSCAR JUEGO
        </button>
        <span className="derecha cabecera-fin">
          <Actualizacion />
          {juegos && <span className="contador hud">{contarJuegos(visibles.length)}</span>}
        </span>
      </header>

      <main className="cuerpo">
        <div className="barra">
          <h1>INVENTARIO</h1>
          {delEstado.length > 1 && (
            <nav className="orden" aria-label="Orden">
              {anios.length > 1 && (
                <Desplegable<FiltroAnio>
                  rotulo="FECHA"
                  valor={anioReal}
                  activo={anioReal !== 'todos'}
                  opciones={[
                    { id: 'todos', nombre: 'TODAS' },
                    ...anios.map((a) => ({ id: a, nombre: a === 'tba' ? 'TBA' : String(a) }))
                  ]}
                  onElegir={onAnio}
                />
              )}
              {ordenes.map(([uno, otro]) => {
                const activo = orden === uno.id || orden === otro.id
                return (
                  <button
                    key={uno.id}
                    type="button"
                    className="boton"
                    aria-current={activo ? 'true' : undefined}
                    onClick={() => onOrden(orden === uno.id ? otro.id : orden === otro.id ? 'fecha' : uno.id)}
                  >
                    {orden === otro.id ? otro.nombre : uno.nombre}
                  </button>
                )
              })}
            </nav>
          )}
        </div>

        {juegos && juegos.length > 0 && (
          <nav className="filtro" aria-label="Estado">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                className="boton"
                aria-current={filtro === f.id ? 'true' : undefined}
                onClick={() => onFiltro(f.id)}
              >
                {f.nombre}
              </button>
            ))}
          </nav>
        )}

        {filtro === 'wishlist' && <AvisosCalendario />}

        {juegos && juegos.length === 0 && (
          <div className="vacio">
            <span>INVENTARIO VACÍO. BUSCA EL PRIMER JUEGO QUE QUIERAS APUNTAR.</span>
            <button type="button" className="boton fuerte" onClick={onBuscar}>
              BUSCAR JUEGO
            </button>
          </div>
        )}

        {juegos && juegos.length > 0 && visibles.length === 0 && filtro !== 'todo' && (
          <div className="vacio">
            <span>{filtro === 'oferta' ? (mirandoOfertas ? 'MIRANDO PRECIOS_' : 'NADA EN OFERTA.') : `NADA EN ${nombreEstado(filtro)}.`}</span>
          </div>
        )}

        {visibles.length > 0 && (
          <div className="rejilla">
            {visibles.map((j) => (
              <button key={j.igdbId} type="button" className="juego" onClick={() => onAbrir(j)}>
                <Portada id={j.portadaId} titulo={j.titulo}>
                  {j.estado === 'wishlist' && filtro !== 'wishlist' && filtro !== 'oferta' && <Corazon />}
                </Portada>
                <Rotulo texto={j.titulo} className="titulo" />
                {j.nota !== null && <Puntos nota={j.nota} />}
                {filtro === 'completado' && j.comentario.trim() && <span className="cita">«{j.comentario.trim()}»</span>}
                {filtro === 'todo' && j.estado !== 'wishlist' && <span className={`marca ${j.estado}`}>{nombreEstado(j.estado)}</span>}
                {j.salida && noHaSalido(j.salida) && <Rotulo texto={`FECHA: ${textoSalida(j.salida)}`} className="marca" />}
                {j.estado === 'wishlist' && <MasBaratoCorto steam={precios[j.igdbId]} claves={claves[j.igdbId]} tiendas={tiendas[j.igdbId]} />}
              </button>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
