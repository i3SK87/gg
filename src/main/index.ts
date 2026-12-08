import { iniciarAbandono } from './abandono'
import { app, BrowserWindow, protocol, safeStorage, shell } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Estanteria } from './estanteria'
import { ESQUEMA, Portadas, idDeUrl } from './portadas'
import { registrarIpc } from './ipc'
import { iniciarActualizaciones } from './actualizaciones'
import { iniciarCalendario } from './calendario'
import type { Cifrador } from './credenciales'

const FONDO = '#0C0C0C'
const rutaIcono = join(__dirname, '../../resources/icon.ico')

let ventana: BrowserWindow | null = null
let estanteria: Estanteria | null = null

// Las portadas se sirven por un esquema propio: tiene que existir antes de `ready`.
protocol.registerSchemesAsPrivileged([
  { scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

/** DPAPI en Windows. Si no estuviera disponible, mejor no guardar el secreto que guardarlo en claro. */
const cifrador: Cifrador = {
  cifrar(texto) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('WINDOWS NO DEJA CIFRAR EL SECRETO AHORA MISMO.')
    return safeStorage.encryptString(texto).toString('base64')
  },
  descifrar(cifrado) {
    return safeStorage.decryptString(Buffer.from(cifrado, 'base64'))
  }
}

function crearVentana(): void {
  ventana = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 640,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: FONDO,
    title: 'GG',
    ...(existsSync(rutaIcono) ? { icon: rutaIcono } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  ventana.on('ready-to-show', () => ventana?.show())
  ventana.on('closed', () => {
    ventana = null
  })

  // Nada se abre dentro de la ventana: los enlaces de fuera van al navegador
  // solo por `enlace:abrir`, que tiene su lista.
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  ventana.webContents.on('will-navigate', (e) => e.preventDefault())

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void ventana.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void ventana.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!ventana) return
    if (ventana.isMinimized()) ventana.restore()
    ventana.focus()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.gg.desktop')
    const datos = app.getPath('userData')
    estanteria = new Estanteria(join(datos, 'gg.db'))
    const portadas = new Portadas(join(datos, 'portadas'))
    // Fuera las portadas de búsquedas anteriores que no se llegaron a apuntar.
    portadas.limpiar(estanteria.portadasEnUso())

    protocol.handle(ESQUEMA, async (peticion) => {
      const id = idDeUrl(peticion.url)
      const bytes = id ? await portadas.obtener(id) : null
      if (!bytes) return new Response(null, { status: 404 })
      return new Response(new Uint8Array(bytes), {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000, immutable' }
      })
    })

    const mostrarVentana = (): void => {
      if (!ventana) return crearVentana()
      if (ventana.isMinimized()) ventana.restore()
      ventana.show()
      ventana.focus()
    }
    registrarIpc(estanteria, cifrador, mostrarVentana)
    crearVentana()
    iniciarActualizaciones((e) => ventana?.webContents.send('actualizacion:cambio', e))
    iniciarCalendario(datos, estanteria, (e) => ventana?.webContents.send('calendario:cambio', e))
    iniciarAbandono(estanteria, mostrarVentana, () => ventana?.webContents.send('juegos:cambio'))

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) crearVentana()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('before-quit', () => {
    estanteria?.cerrar()
    estanteria = null
  })
}

// Por si algo intentara abrir una ventana nueva fuera de la principal.
app.on('web-contents-created', (_e, contenidos) => {
  contenidos.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
})
