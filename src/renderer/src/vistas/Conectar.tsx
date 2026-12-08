import { useState } from 'react'
import type { EstadoIgdb } from '@shared/tipos'

const CONSOLA = 'https://dev.twitch.tv/console/apps'

export function Conectar({
  estado,
  onConectado,
  onCerrar
}: {
  estado: EstadoIgdb | null
  onConectado: (e: EstadoIgdb) => void
  onCerrar: () => void
}): React.JSX.Element {
  const [clientId, setClientId] = useState(estado?.clientId ?? '')
  const [secreto, setSecreto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const conectar = async (): Promise<void> => {
    setOcupado(true)
    setError(null)
    try {
      onConectado(await window.gg.igdb.conectar(clientId, secreto))
    } catch (e) {
      setError((e as Error).message)
      setOcupado(false)
    }
  }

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

      <main className="cuerpo estrecho conectar">
        <h1 className="hud">CONECTAR CON IGDB</h1>
        <p>GG saca año, estudio, sistemas y portada de IGDB. Para preguntarle hace falta una aplicación de Twitch, que es gratis y se hace una vez:</p>
        <ol className="pasos">
          <li>
            <span>
              Entra en{' '}
              <button type="button" className="enlace" onClick={() => void window.gg.abrirEnlace(CONSOLA)}>
                dev.twitch.tv/console/apps
              </button>{' '}
              con tu cuenta de Twitch. Tiene que tener la verificación en dos pasos puesta.
            </span>
          </li>
          <li>
            <span>
              Pulsa <b>Register Your Application</b>. Name: el que quieras. OAuth Redirect URLs: <b>http://localhost</b>. Category:{' '}
              <b>Application Integration</b>. Client Type: <b>Confidential</b>.
            </span>
          </li>
          <li>
            <span>
              Ábrela con <b>Manage</b>, copia el <b>Client ID</b> y pulsa <b>New Secret</b>. Pega los dos aquí.
            </span>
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
            <span className="rotulo">ID DE CLIENTE</span>
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          <label className="campo">
            <span className="rotulo">SECRETO</span>
            <input type="password" value={secreto} onChange={(e) => setSecreto(e.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          {error && (
            <p className="aviso" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          <div className="acciones">
            <button type="submit" className="boton fuerte" disabled={ocupado || !clientId.trim() || !secreto.trim()}>
              {ocupado ? 'COMPROBANDO_' : 'CONECTAR'}
            </button>
          </div>
          <p style={{ fontSize: 18 }}>El secreto se guarda cifrado con tu usuario de Windows y solo sale hacia Twitch.</p>
        </form>
      </main>
    </>
  )
}
