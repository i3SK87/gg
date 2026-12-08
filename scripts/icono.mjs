/**
 * El icono de GG, dibujado píxel a píxel: «GG» en letra de píxel blanca con el
 * borde rojo y cian de la interfaz, entre esquinas de visor, sobre negro.
 * No sigue la regla de color de la casa: GG tiene estilo propio a propósito.
 *
 *   node scripts/icono.mjs   →   resources/icon.ico y resources/icon.png
 *
 * PNG e ICO se escriben a mano con el zlib de Node, como en la casa.
 */
import { deflateSync, crc32 } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const LADO = 256

/** La G de 5 × 7, la misma idea que la letra de la interfaz. */
const G = ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.']

function lienzo(lado) {
  return new Float64Array(lado * lado * 4)
}

function pintar(c, lado, x, y, [r, g, b, a]) {
  if (x < 0 || y < 0 || x >= lado || y >= lado) return
  const i = (y * lado + x) * 4
  // «Encima» normal, con alfa.
  const ad = c[i + 3]
  const ao = a + ad * (1 - a)
  if (ao === 0) return
  c[i] = (r * a + c[i] * ad * (1 - a)) / ao
  c[i + 1] = (g * a + c[i + 1] * ad * (1 - a)) / ao
  c[i + 2] = (b * a + c[i + 2] * ad * (1 - a)) / ao
  c[i + 3] = ao
}

function rect(c, lado, x0, y0, w, h, color) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) pintar(c, lado, x, y, color)
}

function dentroRedondeado(x, y, lado, r) {
  const cx = Math.min(Math.max(x + 0.5, r), lado - r)
  const cy = Math.min(Math.max(y + 0.5, r), lado - r)
  return (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r
}

function dibujar() {
  const c = lienzo(LADO)
  // Fondo negro de la app, con las esquinas redondeadas de un icono de Windows.
  for (let y = 0; y < LADO; y++)
    for (let x = 0; x < LADO; x++) if (dentroRedondeado(x, y, LADO, 40)) pintar(c, LADO, x, y, [12, 12, 12, 1])

  // Líneas de barrido, muy suaves.
  for (let y = 0; y < LADO; y += 4)
    for (let x = 0; x < LADO; x++) if (dentroRedondeado(x, y, LADO, 40)) pintar(c, LADO, x, y, [255, 255, 255, 0.035])

  // Esquinas de visor.
  const gris = [140, 140, 140, 1]
  const m = 30
  const largo = 40
  const grueso = 8
  for (const [ex, ey] of [
    [m, m],
    [LADO - m - largo, m],
    [m, LADO - m - grueso],
    [LADO - m - largo, LADO - m - grueso]
  ])
    rect(c, LADO, ex, ey, largo, grueso, gris)
  for (const [ex, ey] of [
    [m, m],
    [LADO - m - grueso, m],
    [m, LADO - m - largo],
    [LADO - m - grueso, LADO - m - largo]
  ])
    rect(c, LADO, ex, ey, grueso, largo, gris)

  // «GG»: dos G de 5 × 7 con una columna de hueco, a 16 px la celda.
  const celda = 16
  const ancho = 11 * celda
  const alto = 7 * celda
  const x0 = Math.round((LADO - ancho) / 2)
  const y0 = Math.round((LADO - alto) / 2)
  const letra = (dx, color) => {
    for (const [desde] of [[0], [6]])
      G.forEach((fila, fy) =>
        [...fila].forEach((p, fx) => {
          if (p === '#') rect(c, LADO, x0 + (desde + fx) * celda + dx, y0 + fy * celda, celda, celda, color)
        })
      )
  }
  letra(-7, [255, 40, 80, 0.75])
  letra(7, [40, 200, 255, 0.75])
  letra(0, [232, 232, 232, 1])
  return c
}

/** Reduce por media de áreas: las tallas pequeñas salen del dibujo grande. */
function reducir(c, lado) {
  const f = LADO / lado
  const fuera = Buffer.alloc(lado * lado * 4)
  for (let y = 0; y < lado; y++)
    for (let x = 0; x < lado; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0
      for (let sy = Math.floor(y * f); sy < Math.floor((y + 1) * f); sy++)
        for (let sx = Math.floor(x * f); sx < Math.floor((x + 1) * f); sx++) {
          const i = (sy * LADO + sx) * 4
          const al = c[i + 3]
          r += c[i] * al
          g += c[i + 1] * al
          b += c[i + 2] * al
          a += al
          n++
        }
      const o = (y * lado + x) * 4
      fuera[o] = a ? Math.round(r / a) : 0
      fuera[o + 1] = a ? Math.round(g / a) : 0
      fuera[o + 2] = a ? Math.round(b / a) : 0
      fuera[o + 3] = Math.round((a / n) * 255)
    }
  return fuera
}

function trozo(tipo, contenido) {
  const cabecera = Buffer.alloc(8)
  cabecera.writeUInt32BE(contenido.length, 0)
  cabecera.write(tipo, 4, 'ascii')
  const suma = Buffer.alloc(4)
  suma.writeUInt32BE(crc32(Buffer.concat([Buffer.from(tipo, 'ascii'), contenido])) >>> 0, 0)
  return Buffer.concat([cabecera, contenido, suma])
}

function png(rgba, lado) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(lado, 0)
  ihdr.writeUInt32BE(lado, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const filas = Buffer.alloc(lado * (lado * 4 + 1))
  for (let y = 0; y < lado; y++) rgba.copy(filas, y * (lado * 4 + 1) + 1, y * lado * 4, (y + 1) * lado * 4)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', ihdr),
    trozo('IDAT', deflateSync(filas, { level: 9 })),
    trozo('IEND', Buffer.alloc(0))
  ])
}

function ico(imagenes) {
  const cabecera = Buffer.alloc(6)
  cabecera.writeUInt16LE(0, 0)
  cabecera.writeUInt16LE(1, 2)
  cabecera.writeUInt16LE(imagenes.length, 4)
  const entradas = []
  let desplazamiento = 6 + 16 * imagenes.length
  for (const { lado, datos } of imagenes) {
    const e = Buffer.alloc(16)
    e[0] = lado >= 256 ? 0 : lado
    e[1] = lado >= 256 ? 0 : lado
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(datos.length, 8)
    e.writeUInt32LE(desplazamiento, 12)
    desplazamiento += datos.length
    entradas.push(e)
  }
  return Buffer.concat([cabecera, ...entradas, ...imagenes.map((i) => i.datos)])
}

const salida = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources')
mkdirSync(salida, { recursive: true })
const grande = dibujar()
const imagenes = [16, 20, 24, 32, 40, 48, 64, 128, 256].map((lado) => ({ lado, datos: png(reducir(grande, lado), lado) }))
writeFileSync(join(salida, 'icon.ico'), ico(imagenes))
writeFileSync(join(salida, 'icon.png'), imagenes[imagenes.length - 1].datos)
console.log('icono → ' + salida)
