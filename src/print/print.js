// "Pixel weather" from chatcn (https://chatcn.dev/docs/components/pixel-weather),
// designed and built by Aaditya Chowdhury (@AadiChowdhury7), used in pixel-weather (ピクセル天気) under
// the chatcn License (https://chatcn.dev/docs/license): free to use and change
// inside an app; not open source, and not to be passed on as a component of its own.
// Here: cells put on a canvas, for painter.js.

export const pack = ([r, g, b], alpha = 255) => ((alpha << 24) | (b << 16) | (g << 8) | r) >>> 0

/** A drawing made of cells, shown at any size with every cell the same size as its neighbours. */
export function createPrint(out) {
  const cells = new OffscreenCanvas(1, 1)
  const between = new OffscreenCanvas(1, 1)
  const ctx = cells.getContext("2d")
  const outCtx = out.getContext("2d")
  const midCtx = between.getContext("2d")
  let image= null
  let px = new Uint32Array(0)
  return {
    /** The cells to fill, one packed colour each. */
    size(w, h) {
      if (!image || image.width !== w || image.height !== h) {
        cells.width = w
        cells.height = h
        image = new ImageData(w, h)
        px = new Uint32Array(image.data.buffer)
      }
      return px
    },
    /** Puts them on the page, `scale` device pixels to a cell. */
    show(scale) {
      if (!image || !ctx || !outCtx || !midCtx) return
      ctx.putImageData(image, 0, 0)
      const w = Math.max(1, Math.round(image.width * scale))
      const h = Math.max(1, Math.round(image.height * scale))
      if (out.width !== w || out.height !== h) {
        out.width = w
        out.height = h
      }
      // Uneven cells would show as stripes in the screen. So: whole steps up first, hard edged,
      // then down to size, which softens every edge by the same fraction of a pixel.
      const whole = Math.max(1, Math.ceil(scale - 0.01))
      let from = cells
      if (Math.abs(scale - whole) > 0.01 && scale > 1) {
        const mw = image.width * whole
        const mh = image.height * whole
        if (between.width !== mw || between.height !== mh) {
          between.width = mw
          between.height = mh
        }
        midCtx.imageSmoothingEnabled = false
        midCtx.clearRect(0, 0, mw, mh)
        midCtx.drawImage(cells, 0, 0, mw, mh)
        from = between
      }
      outCtx.imageSmoothingEnabled = from === between || scale < 1
      outCtx.clearRect(0, 0, w, h)
      outCtx.drawImage(from, 0, 0, w, h)
    },
  }
}
