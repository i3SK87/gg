import { useState } from 'react'
import type { EstadoCuentaSteam } from '@shared/tipos'

const CLAVE = 'https://steamcommunity.com/dev/apikey'
const PRIVACIDAD = 'https://steamcommunity.com/my/edit/settings'

export function ConectarSteam({
  onConectado,
  onCerrar
}: {
  onConectado: (e: EstadoCuentaSteam) => void
  onCerrar: () => void
}): React.JSX.Element {
  const [clave, setClave] = useState('')
  const [perfil, setPerfil] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const conectar = async (): Promise<void> => {
    setOcupado(true)
    setError(null)
    try {
      onConectado(await window.gg.cuentaSteam.conectar(clave, perfil))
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
        <h1 className="hud">CONECTAR STEAM</h1>
        <p>
          GG lee de tu biblioteca de Steam las horas que llevas en cada juego. Los de Switch 2 no tienen de dónde sacarlas. Hace falta
          una clave de la API web de Steam, que es gratis:
        </p>
        <ol className="pasos">
          <li>
            <span>
              Abre{' '}
              <button type="button" className="enlace" onClick={() => void window.gg.abrirEnlace(CLAVE)}>
                steamcommunity.com/dev/apikey
              </button>{' '}
              con tu cuenta. En «nombre de dominio» pon <b>localhost</b>, acepta las condiciones y regístrala.
            </span>
          </li>
          <li>
            <span>
              En tu{' '}
              <button type="button" className="enlace" onClick={() => void window.gg.abrirEnlace(PRIVACIDAD)}>
                privacidad de Steam
              </button>
              , los <b>detalles de juegos</b> tienen que estar en público. Si no, Steam no da las horas.
            </span>
          </li>
          <li>
            <span>Pega aquí la clave y la dirección de tu perfil.</span>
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
          <label className="campo">
            <span className="rotulo">TU PERFIL</span>
            <input
              type="text"
              value={perfil}
              placeholder="STEAMCOMMUNITY.COM/ID/…_"
              onChange={(e) => setPerfil(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          {error && (
            <p className="aviso" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          <div className="acciones">
            <button type="submit" className="boton fuerte" disabled={ocupado || !clave.trim() || !perfil.trim()}>
              {ocupado ? 'COMPROBANDO_' : 'CONECTAR'}
            </button>
          </div>
          <p style={{ fontSize: 18 }}>La clave se guarda cifrada con tu usuario de Windows y solo sale hacia Steam.</p>
        </form>
      </main>
    </>
  )
}
