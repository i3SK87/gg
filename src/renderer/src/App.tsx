import { useCallback, useEffect, useState } from 'react'
import type {
  Apunte,
  DatosJuego,
  EstadoCuentaSteam,
  EstadoGgDeals,
  EstadoIgdb,
  Filtro,
  FiltroAnio,
  JuegoApuntado,
  Orden,
  PrecioClaves,
  PrecioSteam,
  PrecioTienda,
  Resultado
} from '@shared/tipos'
import { Estanteria } from './vistas/Estanteria'
import { Buscar, type EstadoBusqueda } from './vistas/Buscar'
import { Ficha } from './vistas/Ficha'
import { Conectar } from './vistas/Conectar'
import { ConectarGgDeals } from './vistas/ConectarGgDeals'
import { ConectarSteam } from './vistas/ConectarSteam'

/** Una ficha abierta: el juego, si ya estaba apuntado, y a dónde se vuelve. */
export interface FichaAbierta {
  datos: DatosJuego
  apuntado: JuegoApuntado | null
  vuelta: 'estanteria' | 'buscar'
}

type Pantalla =
  | { v: 'estanteria' }
  | { v: 'buscar' }
  | { v: 'ficha'; ficha: FichaAbierta }
  | { v: 'conectar'; vuelta: 'estanteria' | 'buscar' }

const BUSQUEDA_VACIA: EstadoBusqueda = { texto: '', resultados: null, error: null }

export function App(): React.JSX.Element {
  const [pantalla, setPantalla] = useState<Pantalla>({ v: 'estanteria' })
  const [juegos, setJuegos] = useState<JuegoApuntado[] | null>(null)
  const [orden, setOrden] = useState<Orden>('fecha')
  // Se abre en EN PROCESO: lo que se está jugando.
  const [filtro, setFiltro] = useState<Filtro>('pendiente')
  const [anio, setAnio] = useState<FiltroAnio>('todos')
  const cambiarFiltro = (f: Filtro): void => {
    setFiltro(f)
    // La valoración solo existe en COMPLETADO.
    if (f !== 'completado') setOrden((o) => (o === 'valoracion-mas' || o === 'valoracion-menos' ? 'fecha' : o))
  }
  const [precios, setPrecios] = useState<Record<number, PrecioSteam>>({})
  const [claves, setClaves] = useState<Record<number, PrecioClaves>>({})
  const [tiendas, setTiendas] = useState<Record<number, PrecioTienda[]>>({})
  const [ggdeals, setGgdeals] = useState<EstadoGgDeals | null>(null)
  const [cuentaSteam, setCuentaSteam] = useState<EstadoCuentaSteam | null>(null)
  /** Las pantallas de conectar se abren encima de la ficha, que sigue montada debajo. */
  const [conectando, setConectando] = useState<null | 'ggdeals' | 'steam'>(null)
  const [igdb, setIgdb] = useState<EstadoIgdb | null>(null)
  const [busqueda, setBusqueda] = useState<EstadoBusqueda>(BUSQUEDA_VACIA)
  const [fallo, setFallo] = useState<string | null>(null)

  const recargar = useCallback(async () => {
    try {
      setJuegos(await window.gg.juegos.lista())
    } catch (e) {
      setFallo((e as Error).message)
    }
  }, [])

  useEffect(() => {
    void recargar()
    // Si se ha movido alguna fecha de salida de la wishlist, se vuelve a cargar.
    window.gg.juegos.refrescarSalidas().then(
      (cambio) => cambio && void recargar(),
      () => {}
    )
    window.gg.igdb.estado().then(setIgdb, (e: Error) => setFallo(e.message))
    window.gg.ggdeals.estado().then(setGgdeals, () => setGgdeals({ configurado: false }))
    window.gg.cuentaSteam.estado().then(setCuentaSteam, () => setCuentaSteam({ configurado: false }))
  }, [recargar])

  // Lo que pasa solo a DROP tras un mes EN PROCESO.
  useEffect(() => window.gg.juegos.alCambiar(() => void recargar()), [recargar])

  // Precio de Steam de los de la wishlist. Si falla (sin internet, sin IGDB), la
  // rejilla sale sin precio; la ficha enseña el porqué.
  useEffect(() => {
    const ids = (juegos ?? []).filter((j) => j.estado === 'wishlist' && !precios[j.igdbId]).map((j) => j.igdbId)
    if (!ids.length) return
    let vivo = true
    window.gg.precios.steam(ids).then(
      (r) => vivo && setPrecios((p) => ({ ...p, ...r })),
      () => {}
    )
    return () => {
      vivo = false
    }
  }, [juegos, precios])

  // Lo mismo en tiendas de claves, si GG.deals está conectado.
  useEffect(() => {
    if (!ggdeals?.configurado) return
    const ids = (juegos ?? []).filter((j) => j.estado === 'wishlist' && !claves[j.igdbId]).map((j) => j.igdbId)
    if (!ids.length) return
    let vivo = true
    window.gg.precios.claves(ids).then(
      (r) => vivo && setClaves((p) => ({ ...p, ...r })),
      () => {}
    )
    return () => {
      vivo = false
    }
  }, [juegos, claves, ggdeals])

  // Y en GOG, Microsoft Store y la eShop de Nintendo.
  useEffect(() => {
    const ids = (juegos ?? []).filter((j) => j.estado === 'wishlist' && !tiendas[j.igdbId]).map((j) => j.igdbId)
    if (!ids.length) return
    let vivo = true
    window.gg.precios.tiendas(ids).then(
      (r) => vivo && setTiendas((p) => ({ ...p, ...r })),
      () => {}
    )
    return () => {
      vivo = false
    }
  }, [juegos, tiendas])

  // Al volver de una ficha, los resultados tienen que enseñar el apunte nuevo.
  const marcarEnBusqueda = useCallback((igdbId: number, apunte: Apunte | null) => {
    setBusqueda((b) =>
      b.resultados ? { ...b, resultados: b.resultados.map((r) => (r.igdbId === igdbId ? { ...r, apunte } : r)) } : b
    )
  }, [])

  const irABuscar = (): void => {
    if (igdb && !igdb.configurado) setPantalla({ v: 'conectar', vuelta: 'buscar' })
    else setPantalla({ v: 'buscar' })
  }

  const abrirApuntado = (j: JuegoApuntado): void => setPantalla({ v: 'ficha', ficha: { datos: j, apuntado: j, vuelta: 'estanteria' } })

  const abrirResultado = async (r: Resultado): Promise<void> => {
    const { apunte: _apunte, ...datos } = r
    let apuntado: JuegoApuntado | null = null
    if (r.apunte !== null) {
      try {
        apuntado = await window.gg.juegos.obtener(r.igdbId)
      } catch {
        apuntado = null
      }
    }
    setPantalla({ v: 'ficha', ficha: { datos, apuntado, vuelta: 'buscar' } })
  }

  const cerrarFicha = (ficha: FichaAbierta, cambio?: { igdbId: number; apunte: Apunte | null }): void => {
    if (cambio) {
      marcarEnBusqueda(cambio.igdbId, cambio.apunte)
      void recargar()
    }
    // Tras guardar, al inventario; tras cancelar, a donde se estaba.
    setPantalla(cambio ? { v: 'estanteria' } : { v: ficha.vuelta })
  }

  return (
    <div className="app">
      <div className="crt" aria-hidden="true" />
      {fallo && pantalla.v === 'estanteria' && (
        <p className="aviso" role="alert" style={{ maxWidth: 1200, margin: '16px auto 0', padding: '0 40px' }}>
          {fallo}
        </p>
      )}
      {pantalla.v === 'estanteria' && (
        <Estanteria
          juegos={juegos}
          orden={orden}
          filtro={filtro}
          anio={anio}
          precios={precios}
          claves={claves}
          tiendas={tiendas}
          onOrden={setOrden}
          onFiltro={cambiarFiltro}
          onAnio={setAnio}
          onBuscar={irABuscar}
          onAbrir={abrirApuntado}
        />
      )}
      {pantalla.v === 'buscar' && (
        <Buscar
          estado={busqueda}
          onEstado={setBusqueda}
          onCerrar={() => setPantalla({ v: 'estanteria' })}
          onAbrir={(r) => void abrirResultado(r)}
          onConectar={() => setPantalla({ v: 'conectar', vuelta: 'buscar' })}
        />
      )}
      {pantalla.v === 'ficha' && (
        <div hidden={conectando !== null}>
        <Ficha
          key={pantalla.ficha.datos.igdbId}
          ficha={pantalla.ficha}
          ggdeals={ggdeals}
          steam={cuentaSteam}
          pausada={conectando !== null}
          onConectarGgDeals={() => setConectando('ggdeals')}
          onConectarSteam={() => setConectando('steam')}
          onCerrar={(cambio) => cerrarFicha(pantalla.ficha, cambio)}
          onInicio={() => setPantalla({ v: 'estanteria' })}
        />
        </div>
      )}
      {pantalla.v === 'ficha' && conectando === 'ggdeals' && (
        <ConectarGgDeals
          onConectado={(e) => {
            setGgdeals(e)
            setConectando(null)
          }}
          onCerrar={() => setConectando(null)}
        />
      )}
      {pantalla.v === 'ficha' && conectando === 'steam' && (
        <ConectarSteam
          onConectado={(e) => {
            setCuentaSteam(e)
            setConectando(null)
          }}
          onCerrar={() => setConectando(null)}
        />
      )}
      {pantalla.v === 'conectar' && (
        <Conectar
          estado={igdb}
          onConectado={(e) => {
            setIgdb(e)
            setPantalla({ v: pantalla.vuelta })
          }}
          onCerrar={() => setPantalla({ v: 'estanteria' })}
        />
      )}
    </div>
  )
}
