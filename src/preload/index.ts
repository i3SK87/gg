import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  EntradaApunte,
  EstadoActualizacion,
  EstadoCalendario,
  EstadoCuentaSteam,
  HorasJugadas,
  EstadoGgDeals,
  EstadoIgdb,
  JuegoApuntado,
  PrecioClaves,
  PrecioSteam,
  PrecioTienda,
  Resultado
} from '@shared/tipos'

interface Sobre<T> {
  ok: boolean
  data?: T
  error?: string
}

/** Desempaqueta la respuesta del proceso principal y convierte el fallo en una excepción normal. */
async function llamar<T>(canal: string, ...args: unknown[]): Promise<T> {
  const r = (await ipcRenderer.invoke(canal, ...args)) as Sobre<T>
  if (!r?.ok) throw new Error(r?.error ?? 'ERROR DESCONOCIDO')
  return r.data as T
}

const api = {
  juegos: {
    lista: () => llamar<JuegoApuntado[]>('juegos:lista'),
    obtener: (id: number) => llamar<JuegoApuntado | null>('juegos:obtener', id),
    apuntar: (entrada: EntradaApunte) => llamar<JuegoApuntado>('juegos:apuntar', entrada),
    quitar: (id: number) => llamar<boolean>('juegos:quitar', id),
    /** Pone al día las fechas de salida de la wishlist. true si ha cambiado alguna. */
    refrescarSalidas: () => llamar<boolean>('juegos:refrescar-salidas'),
    /** Avisa cuando el inventario cambia solo (lo que pasa a DROP). Devuelve la función que deja de escuchar. */
    alCambiar: (fn: () => void) => {
      const envoltorio = (): void => fn()
      ipcRenderer.on('juegos:cambio', envoltorio)
      return () => {
        ipcRenderer.removeListener('juegos:cambio', envoltorio)
      }
    }
  },
  igdb: {
    estado: () => llamar<EstadoIgdb>('igdb:estado'),
    conectar: (clientId: string, secret: string) => llamar<EstadoIgdb>('igdb:conectar', clientId, secret),
    desconectar: () => llamar<EstadoIgdb>('igdb:desconectar'),
    buscar: (texto: string) => llamar<Resultado[]>('igdb:buscar', texto)
  },
  precios: {
    /** Precio en Steam de cada juego, por id de IGDB. */
    steam: (igdbIds: number[]) => llamar<Record<number, PrecioSteam>>('precios:steam', igdbIds),
    /** Precio más bajo en tiendas de claves para España, por id de IGDB. */
    claves: (igdbIds: number[]) => llamar<Record<number, PrecioClaves>>('precios:claves', igdbIds),
    /** Precios en GOG, Microsoft Store y la eShop de Nintendo, por id de IGDB. */
    tiendas: (igdbIds: number[]) => llamar<Record<number, PrecioTienda[]>>('precios:tiendas', igdbIds)
  },
  cuentaSteam: {
    estado: () => llamar<EstadoCuentaSteam>('cuenta-steam:estado'),
    conectar: (clave: string, perfil: string) => llamar<EstadoCuentaSteam>('cuenta-steam:conectar', clave, perfil),
    desconectar: () => llamar<EstadoCuentaSteam>('cuenta-steam:desconectar'),
    /** Las horas jugadas a ese juego, de tu biblioteca de Steam. */
    horas: (igdbId: number) => llamar<HorasJugadas>('horas:de', igdbId)
  },
  ggdeals: {
    estado: () => llamar<EstadoGgDeals>('ggdeals:estado'),
    conectar: (clave: string) => llamar<EstadoGgDeals>('ggdeals:conectar', clave),
    desconectar: () => llamar<EstadoGgDeals>('ggdeals:desconectar')
  },
  actualizacion: {
    estado: () => llamar<EstadoActualizacion>('actualizacion:estado'),
    descargar: () => llamar<boolean>('actualizacion:descargar'),
    instalar: () => llamar<boolean>('actualizacion:instalar'),
    /** Escucha los cambios. Devuelve la función que deja de escuchar. */
    alCambiar: (fn: (e: EstadoActualizacion) => void) => {
      const envoltorio = (_e: IpcRendererEvent, estado: EstadoActualizacion): void => fn(estado)
      ipcRenderer.on('actualizacion:cambio', envoltorio)
      return () => {
        ipcRenderer.removeListener('actualizacion:cambio', envoltorio)
      }
    }
  },
  calendario: {
    estado: () => llamar<EstadoCalendario>('calendario:estado'),
    conectar: () => llamar<EstadoCalendario>('calendario:conectar'),
    cancelar: () => llamar<EstadoCalendario>('calendario:cancelar'),
    sincronizar: () => llamar<EstadoCalendario>('calendario:sincronizar'),
    desconectar: () => llamar<EstadoCalendario>('calendario:desconectar'),
    alCambiar: (fn: (e: EstadoCalendario) => void) => {
      const envoltorio = (_e: IpcRendererEvent, estado: EstadoCalendario): void => fn(estado)
      ipcRenderer.on('calendario:cambio', envoltorio)
      return () => {
        ipcRenderer.removeListener('calendario:cambio', envoltorio)
      }
    }
  },
  abrirEnlace: (url: string) => llamar<void>('enlace:abrir', url),
  abrirSteam: (steamId: number) => llamar<void>('enlace:steam', steamId),
  abrirGgDeals: (url: string) => llamar<void>('enlace:ggdeals', url),
  abrirTienda: (url: string) => llamar<void>('enlace:tienda', url)
}

export type ApiGG = typeof api

contextBridge.exposeInMainWorld('gg', api)
