import { iniciarAbandono } from './abandono'
import { app, BrowserWindow, Menu, Tray, protocol, safeStorage, shell } from 'electron'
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
let bandeja: Tray | null = null
/** Solo se cierra de verdad al salir desde la bandeja, al actualizar o al apagar Windows. */
let saliendo = false

/** Arranca con Windows, escondida en la bandeja; abierta a mano, se ve. */
const EN_BANDEJA = '--bandeja'
const arrancaEscondida = process.argv.includes(EN_BANDEJA)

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

let mostrarAlCargar = true

function crearVentana(mostrar = true): void {
  mostrarAlCargar = mostrar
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

  ventana.on('ready-to-show', () => {
    if (mostrarAlCargar) ventana?.show()
  })
  // La X la esconde en la bandeja: GG sigue mirando rebajas y drops.
  ventana.on('close', (e) => {
    if (saliendo) return
    e.preventDefault()
    ventana?.hide()
  })
  ventana.on('session-end', () => {
    saliendo = true
  })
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
  // Abrir GG otra vez (desde Inicio, por ejemplo) saca la que ya está en la bandeja.
  app.on('second-instance', () => mostrar())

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

    const mostrarVentana = mostrar
    // Con Windows, escondida; si se instala o se abre a mano, se ve.
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: [EN_BANDEJA] })
    crearBandeja()
    registrarIpc(estanteria, cifrador, mostrarVentana, join(datos, 'instant-gaming.json'))
    // Escondida, la ventana no se crea hasta que se abre: no gasta memoria en la bandeja.
    if (!arrancaEscondida) crearVentana()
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
    saliendo = true
    estanteria?.cerrar()
    estanteria = null
  })
}

/** Saca la ventana: la crea si aún no existe (arrancó en la bandeja). */
function mostrar(): void {
  if (!ventana) return crearVentana()
  if (ventana.isMinimized()) ventana.restore()
  ventana.show()
  ventana.focus()
}

function crearBandeja(): void {
  bandeja = new Tray(rutaIcono)
  bandeja.setToolTip('GG')
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir GG', click: mostrar },
      { type: 'separator' },
      {
        label: 'Salir',
        click: () => {
          saliendo = true
          app.quit()
        }
      }
    ])
  )
  bandeja.on('click', mostrar)
}

// Por si algo intentara abrir una ventana nueva fuera de la principal.
app.on('web-contents-created', (_e, contenidos) => {
  contenidos.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
})
