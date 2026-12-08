import { useState } from 'react'
import type { EstadoGgDeals } from '@shared/tipos'

const AJUSTES = 'https://gg.deals/settings/'

export function ConectarGgDeals({
  onConectado,
  onCerrar
}: {
  onConectado: (e: EstadoGgDeals) => void
  onCerrar: () => void
}): React.JSX.Element {
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const conectar = async (): Promise<void> => {
    setOcupado(true)
    setError(null)
    try {
      onConectado(await window.gg.ggdeals.conectar(clave))
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

  return (
    <>
      <header className="cabecera">
        <button type="button" className="logo hud" aria-label="Volver" onClick={onCerrar}>
          GITGUD
        </button>
        <button type="button" className="boton derecha" onClick={onCerrar}>
          CERRAR
        </button>
      </header>

      <main className="cuerpo estrecho conectar">
        <h1 className="hud">CONECTAR GG.DEALS</h1>
        <p>
          GG.deals compara las tiendas de claves (Instant Gaming, G2A, Gamivo…) y GG enseña la más barata. Solo cuenta las claves que
          se activan en España: EU y GLOBAL. Hace falta una clave de su API, que es gratis:
        </p>
        <ol className="pasos">
          <li>
            <span>Entra en gg.deals con tu cuenta, o créate una.</span>
          </li>
          <li>
            <span>
              Abre{' '}
              <button type="button" className="enlace" onClick={() => void window.gg.abrirEnlace(AJUSTES)}>
                gg.deals/settings
              </button>
              , busca el apartado de la <b>API</b> y genera tu clave.
            </span>
          </li>
          <li>
            <span>Cópiala y pégala aquí.</span>
          </li>
        </ol>

        <form
          className="campos"
          onSubmit={(e) => {
            e.preventDefault()
            void conectar()
          }}
        >
          <label className="campo">
            <span className="rotulo">CLAVE DE LA API</span>
            <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          {error && (
            <p className="aviso" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          <div className="acciones">
            <button type="submit" className="boton fuerte" disabled={ocupado || !clave.trim()}>
              {ocupado ? 'COMPROBANDO_' : 'CONECTAR'}
            </button>
          </div>
          <p style={{ fontSize: 18 }}>La clave se guarda cifrada con tu usuario de Windows y solo sale hacia GG.deals.</p>
        </form>
      </main>
    </>
  )
}
