import { useCallback, useEffect, useState } from 'react'
import type { Apunte, DatosJuego, EstadoIgdb, Filtro, JuegoApuntado, Orden, PrecioSteam, Resultado } from '@shared/tipos'
import { Estanteria } from './vistas/Estanteria'
import { Buscar, type EstadoBusqueda } from './vistas/Buscar'
import { Ficha } from './vistas/Ficha'
import { Conectar } from './vistas/Conectar'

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
  const [orden, setOrden] = useState<Orden>('recientes')
  const [filtro, setFiltro] = useState<Filtro>('todo')
  const [precios, setPrecios] = useState<Record<number, PrecioSteam>>({})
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
    window.gg.igdb.estado().then(setIgdb, (e: Error) => setFallo(e.message))
  }, [recargar])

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
          precios={precios}
          onOrden={setOrden}
          onFiltro={setFiltro}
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
        <Ficha
          key={pantalla.ficha.datos.igdbId}
          ficha={pantalla.ficha}
          onCerrar={(cambio) => cerrarFicha(pantalla.ficha, cambio)}
          onInicio={() => setPantalla({ v: 'estanteria' })}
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
