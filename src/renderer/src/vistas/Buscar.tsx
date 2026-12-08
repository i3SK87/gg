import { useEffect, useRef, useState } from 'react'
import { noHaSalido, nombreEstado, textoSalida } from '@shared/juegos'
import type { Resultado } from '@shared/tipos'
import { Portada } from '../piezas/Portada'
import { Puntos } from '../piezas/Puntos'

/** Vive en App para que, al volver de una ficha, la búsqueda siga ahí. */
export interface EstadoBusqueda {
  texto: string
  /** null: aún no se ha buscado nada. */
  resultados: Resultado[] | null
  error: string | null
}

/** Tiempo sin teclear antes de preguntar a IGDB. */
const ESPERA_MS = 350

function meta(r: Resultado): string {
  const cuando = r.salida && noHaSalido(r.salida) ? `FECHA: ${textoSalida(r.salida)}` : (r.anio ?? null)
  return [cuando, r.estudios[0] ?? null].filter((x) => x !== null).join(' / ')
}

export function Buscar({
  estado,
  onEstado,
  onCerrar,
  onAbrir,
  onConectar
}: {
  estado: EstadoBusqueda
  onEstado: (e: EstadoBusqueda | ((e: EstadoBusqueda) => EstadoBusqueda)) => void
  onCerrar: () => void
  onAbrir: (r: Resultado) => void
  onConectar: () => void
}): React.JSX.Element {
  const [buscando, setBuscando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)
  /** Solo cuenta la respuesta de la última búsqueda lanzada. */
  const turno = useRef(0)
  const temporizador = useRef<number | undefined>(undefined)

  useEffect(() => {
    campo.current?.focus()
    campo.current?.select()
  }, [])

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar])

  useEffect(() => () => window.clearTimeout(temporizador.current), [])

  const lanzar = async (texto: string): Promise<void> => {
    window.clearTimeout(temporizador.current)
    const limpio = texto.trim()
    const mio = ++turno.current
    if (!limpio) {
      setBuscando(false)
      onEstado((e) => ({ ...e, resultados: null, error: null }))
      return
    }
    setBuscando(true)
    try {
      const resultados = await window.gg.igdb.buscar(limpio)
      if (mio === turno.current) onEstado((e) => ({ ...e, resultados, error: null }))
    } catch (err) {
      if (mio === turno.current) onEstado((e) => ({ ...e, error: (err as Error).message }))
    } finally {
      if (mio === turno.current) setBuscando(false)
    }
  }

  const alEscribir = (texto: string): void => {
    onEstado((e) => ({ ...e, texto }))
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => void lanzar(texto), ESPERA_MS)
  }

  let linea: string
  if (estado.error) linea = estado.error
  else if (buscando) linea = 'BUSCANDO_'
  else if (!estado.texto.trim() || estado.resultados === null) linea = 'ESPERANDO NOMBRE'
  else if (estado.resultados.length === 0) linea = 'SIN RESULTADOS. PRUEBA CON MENOS LETRAS'
  else linea = estado.resultados.length === 1 ? '1 RESULTADO' : `${estado.resultados.length} RESULTADOS`

  const faltaConectar = estado.error === 'FALTA CONECTAR CON IGDB.'

  return (
    <>
      <header className="cabecera">
        <button type="button" className="logo hud" aria-label="Volver al inventario" onClick={onCerrar}>
          GITGUD
        </button>
        <button type="button" className="boton derecha" onClick={onCerrar}>
          CERRAR
        </button>
      </header>

      <main className="cuerpo estrecho">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void lanzar(estado.texto)
          }}
        >
          <label className="campo-grande">
            <span className="rotulo hud">BUSCAR</span>
            <input
              ref={campo}
              type="search"
              value={estado.texto}
              placeholder="ESCRIBE EL NOMBRE_"
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => alEscribir(e.target.value)}
            />
          </label>
        </form>
        <p className={estado.error ? 'estado error' : 'estado'} role="status" aria-live="polite">
          {linea}
        </p>
        {faltaConectar && (
          <button type="button" className="boton fuerte" onClick={onConectar}>
            CONECTAR CON IGDB
          </button>
        )}

        {estado.resultados && estado.resultados.length > 0 && (
          <ul className="resultados">
            {estado.resultados.map((r) => (
              <li key={r.igdbId}>
                <button type="button" className="fila" onClick={() => onAbrir(r)}>
                  <Portada id={r.portadaId} titulo={r.titulo} visor={false} />
                  <span className="datos">
                    <span className="titulo">{r.titulo}</span>
                    {meta(r) && <span className="meta">{meta(r)}</span>}
                    {r.distribuidoras.length > 0 && (
                      <span className="sistemas">
                        {r.distribuidoras.length > 1 ? 'DISTRIBUIDORAS' : 'DISTRIBUIDORA'}: {r.distribuidoras.join(', ')}
                      </span>
                    )}
                  </span>
                  <span className="lado">
                    {r.apunte !== null ? (
                      <>
                        {r.apunte.nota !== null && <Puntos nota={r.apunte.nota} />}
                        <span>{r.apunte.estado === 'completado' ? 'EN INVENTARIO' : nombreEstado(r.apunte.estado)}</span>
                      </>
                    ) : (
                      <span className="boton fuerte">APUNTAR</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="credito">DATOS: IGDB.COM</p>
      </main>
    </>
  )
}
