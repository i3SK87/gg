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
import { enOferta, masBarato } from '@shared/tiendas'
import { Actualizacion } from '../piezas/Actualizacion'

/**
 * Los órdenes, aparte del de por defecto (por fecha, lo más nuevo arriba).
 * Cada pulsación pasa al siguiente sentido, y la tercera vuelve al de por defecto.
 */
/** Cada orden, en sus dos sentidos; `reposo` es lo que dice el botón sin elegir, si no es el primer sentido. */
type Sentido = { id: Orden; nombre: string; reposo?: string }
const ORDENES: [Sentido, Sentido][] = [
  [
    { id: 'valoracion-mas', nombre: 'VALORACIÓN +' },
    { id: 'valoracion-menos', nombre: 'VALORACIÓN −' }
  ],
  // Lo más barato primero: lo que se busca en la wishlist.
  [
    { id: 'precio-menos', nombre: 'PRECIO: MENOR', reposo: 'PRECIO' },
    { id: 'precio-mas', nombre: 'PRECIO: MAYOR' }
  ],
  [
    { id: 'a-z', nombre: 'A-Z' },
    { id: 'z-a', nombre: 'Z-A' }
  ]
]

const FILTROS: { id: Filtro; nombre: string }[] = [{ id: 'todo', nombre: 'TODO' }, ...ESTADOS]

export function Estanteria({
  juegos,
  orden,
  filtro,
  anio,
  ofertas,
  precios,
  claves,
  tiendas,
  onOrden,
  onFiltro,
  onAnio,
  onOfertas,
  onBuscar,
  onAbrir
}: {
  juegos: JuegoApuntado[] | null
  orden: Orden
  filtro: Filtro
  anio: FiltroAnio
  /** En WISHLIST, solo lo rebajado. */
  ofertas: boolean
  /** Precio de Steam de los de la wishlist, por id de IGDB. */
  precios: Record<number, PrecioSteam>
  /** Precio más bajo en tiendas de claves de la wishlist, por id de IGDB. */
  claves: Record<number, PrecioClaves>
  /** Precios en GOG, Microsoft Store y eShop de la wishlist, por id de IGDB. */
  tiendas: Record<number, PrecioTienda[]>
  onOrden: (o: Orden) => void
  onFiltro: (f: Filtro) => void
  onAnio: (a: FiltroAnio) => void
  onOfertas: (o: boolean) => void
  onBuscar: () => void
  onAbrir: (j: JuegoApuntado) => void
}): React.JSX.Element {
  const delEstado = useMemo(() => (juegos ? filtrar(juegos, filtro) : []), [juegos, filtro])
  // EN OFERTA: en la wishlist, lo que sale rebajado en su tarjeta.
  const soloOfertas = ofertas && filtro === 'wishlist'
  const enLista = useMemo(
    () => (soloOfertas ? delEstado.filter((j) => enOferta(precios[j.igdbId], claves[j.igdbId], tiendas[j.igdbId])) : delEstado),
    [soloOfertas, delEstado, precios, claves, tiendas]
  )
  // Lo que aún espera precio, para no decir «nada en oferta» antes de saberlo.
  const mirandoOfertas = soloOfertas && delEstado.some((j) => !precios[j.igdbId] || !tiendas[j.igdbId])
  const anios = useMemo(() => aniosDe(enLista), [enLista])
  // Si el año elegido no está en este filtro, se ven todos.
  const anioReal: FiltroAnio = anio !== 'todos' && !anios.includes(anio) ? 'todos' : anio
  const visibles = useMemo(
    () =>
      ordenar(filtrarPorAnio(enLista, anioReal), orden, (j) => masBarato(precios[j.igdbId], claves[j.igdbId], tiendas[j.igdbId])?.final ?? null),
    [enLista, anioReal, orden, precios, claves, tiendas]
  )
  // VALORACIÓN, solo en COMPLETADO y DROP (lo único que se valora); PRECIO, solo en WISHLIST.
  const ordenes = ORDENES.filter(([uno]) =>
    uno.id === 'valoracion-mas' ? filtro === 'completado' || filtro === 'drop' : uno.id === 'precio-menos' ? filtro === 'wishlist' : true
  )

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
                    {orden === otro.id ? otro.nombre : orden === uno.id ? uno.nombre : (uno.reposo ?? uno.nombre)}
                  </button>
                )
              })}
              {filtro === 'wishlist' && (
                <button type="button" className="boton" aria-current={ofertas ? 'true' : undefined} onClick={() => onOfertas(!ofertas)}>
                  EN OFERTA
                </button>
              )}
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
            <span>{soloOfertas ? (mirandoOfertas ? 'MIRANDO PRECIOS_' : 'NADA EN OFERTA.') : `NADA EN ${nombreEstado(filtro)}.`}</span>
          </div>
        )}

        {visibles.length > 0 && (
          <div className="rejilla">
            {visibles.map((j) => (
              <button key={j.igdbId} type="button" className="juego" onClick={() => onAbrir(j)}>
                <Portada id={j.portadaId} titulo={j.titulo}>
                  {j.estado === 'wishlist' && filtro !== 'wishlist' && <Corazon />}
                </Portada>
                <Rotulo texto={j.titulo} className="titulo" />
                {j.nota !== null && <Puntos nota={j.nota} />}
                {(filtro === 'completado' || filtro === 'drop') && j.comentario.trim() && <span className="cita">«{j.comentario.trim()}»</span>}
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
