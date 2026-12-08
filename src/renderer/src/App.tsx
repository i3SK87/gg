import { useCallback, useEffect, useState } from 'react'
import type { DatosJuego, EstadoIgdb, JuegoApuntado, Orden, Resultado } from '@shared/tipos'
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

  // Al volver de una ficha, los resultados tienen que enseñar la nota nueva.
  const marcarEnBusqueda = useCallback((igdbId: number, nota: number | null) => {
    setBusqueda((b) =>
      b.resultados ? { ...b, resultados: b.resultados.map((r) => (r.igdbId === igdbId ? { ...r, nota } : r)) } : b
    )
  }, [])

  const irABuscar = (): void => {
    if (igdb && !igdb.configurado) setPantalla({ v: 'conectar', vuelta: 'buscar' })
    else setPantalla({ v: 'buscar' })
  }

  const abrirApuntado = (j: JuegoApuntado): void => setPantalla({ v: 'ficha', ficha: { datos: j, apuntado: j, vuelta: 'estanteria' } })

  const abrirResultado = async (r: Resultado): Promise<void> => {
    const { nota: _nota, ...datos } = r
    let apuntado: JuegoApuntado | null = null
    if (r.nota !== null) {
      try {
        apuntado = await window.gg.juegos.obtener(r.igdbId)
      } catch {
        apuntado = null
      }
    }
    setPantalla({ v: 'ficha', ficha: { datos, apuntado, vuelta: 'buscar' } })
  }

  const cerrarFicha = (ficha: FichaAbierta, cambio?: { igdbId: number; nota: number | null }): void => {
    if (cambio) {
      marcarEnBusqueda(cambio.igdbId, cambio.nota)
      void recargar()
    }
    // Tras guardar, a la estantería; tras cancelar, a donde se estaba.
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
        <Estanteria juegos={juegos} orden={orden} onOrden={setOrden} onBuscar={irABuscar} onAbrir={abrirApuntado} />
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
