import { useMemo } from 'react'
import { contarJuegos, ordenar } from '@shared/juegos'
import type { JuegoApuntado, Orden } from '@shared/tipos'
import { Portada } from '../piezas/Portada'
import { Puntos } from '../piezas/Puntos'
import { Actualizacion } from '../piezas/Actualizacion'

const ORDENES: { id: Orden; nombre: string }[] = [
  { id: 'recientes', nombre: 'RECIENTES' },
  { id: 'nota', nombre: 'NOTA' },
  { id: 'anio', nombre: 'AÑO' },
  { id: 'titulo', nombre: 'TÍTULO' }
]

export function Estanteria({
  juegos,
  orden,
  onOrden,
  onBuscar,
  onAbrir
}: {
  juegos: JuegoApuntado[] | null
  orden: Orden
  onOrden: (o: Orden) => void
  onBuscar: () => void
  onAbrir: (j: JuegoApuntado) => void
}): React.JSX.Element {
  const ordenados = useMemo(() => (juegos ? ordenar(juegos, orden) : []), [juegos, orden])

  return (
    <>
      <header className="cabecera">
        <span className="logo hud">GG</span>
        <button type="button" className="boton" onClick={onBuscar}>
          BUSCAR JUEGO
        </button>
        <span className="derecha cabecera-fin">
          <Actualizacion />
          {juegos && <span className="contador hud">{contarJuegos(juegos.length)}</span>}
        </span>
      </header>

      <main className="cuerpo">
        <div className="barra">
          <h1>ESTANTERÍA</h1>
          {ordenados.length > 1 && (
            <nav className="orden" aria-label="Orden">
              {ORDENES.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="boton"
                  aria-current={orden === o.id ? 'true' : undefined}
                  onClick={() => onOrden(o.id)}
                >
                  {o.nombre}
                </button>
              ))}
            </nav>
          )}
        </div>

        {juegos && juegos.length === 0 && (
          <div className="vacio">
            <span>ESTANTERÍA VACÍA. BUSCA EL PRIMER JUEGO QUE QUIERAS APUNTAR.</span>
            <button type="button" className="boton fuerte" onClick={onBuscar}>
              BUSCAR JUEGO
            </button>
          </div>
        )}

        {ordenados.length > 0 && (
          <div className="rejilla">
            {ordenados.map((j) => (
              <button key={j.igdbId} type="button" className="juego" onClick={() => onAbrir(j)}>
                <Portada id={j.portadaId} titulo={j.titulo} />
                <span className="titulo">{j.titulo}</span>
                <Puntos nota={j.nota} />
              </button>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
