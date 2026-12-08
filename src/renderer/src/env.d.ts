/// <reference types="vite/client" />
import type { ApiGG } from '../../preload/index'

declare global {
  interface Window {
    gg: ApiGG
  }
}
