import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { EntradaApunte, EstadoActualizacion, EstadoIgdb, JuegoApuntado, PrecioSteam, Resultado } from '@shared/tipos'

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
    quitar: (id: number) => llamar<boolean>('juegos:quitar', id)
  },
  igdb: {
    estado: () => llamar<EstadoIgdb>('igdb:estado'),
    conectar: (clientId: string, secret: string) => llamar<EstadoIgdb>('igdb:conectar', clientId, secret),
    desconectar: () => llamar<EstadoIgdb>('igdb:desconectar'),
    buscar: (texto: string) => llamar<Resultado[]>('igdb:buscar', texto)
  },
  precios: {
    /** Precio en Steam de cada juego, por id de IGDB. */
    steam: (igdbIds: number[]) => llamar<Record<number, PrecioSteam>>('precios:steam', igdbIds)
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
  abrirEnlace: (url: string) => llamar<void>('enlace:abrir', url),
  abrirSteam: (steamId: number) => llamar<void>('enlace:steam', steamId),
  /** Abre la búsqueda de Instant Gaming con ese título. */
  abrirInstant: (titulo: string) => llamar<void>('enlace:instant', titulo)
}

export type ApiGG = typeof api

contextBridge.exposeInMainWorld('gg', api)
