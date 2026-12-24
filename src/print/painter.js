// "Pixel weather" from chatcn (https://chatcn.dev/docs/components/pixel-weather),
// designed and built by Aaditya Chowdhury (@AadiChowdhury7), used in pixel-weather (ピクセル天気) under
// the chatcn License (https://chatcn.dev/docs/license): free to use and change
// inside an app; not open source, and not to be passed on as a component of its own.
// Here: a worker that paints the picture (the scene, the new inks rolling out from the light),
// so the hours follow the hand however long it takes. From card.js:
//   { canvas }                              its canvas, once
//   { hourly, options }                     the day (scene.js createDay)
//   { size: { cells, rows, up, cell, scale } }  its shape: `up` rows of more sky, and dark under it to `rows`
//   { frame: { h, t, rainT, flash, bolt, invert, tint } } → { drawn: size, tint } when it's painted
import { CW, K, LAND, X0, createDay, createScene, lightAt, paletteAt, screen, widen } from './scene.js';
import { createPrint, pack } from './print.js';

let print = null, scene = null, day = null, size = null, front = null, frontAt = '';
// The ordered screen, by row: it repeats every 8 rows of pairs of cells.
const SCREEN_ROWS = Array.from({ length: 8 }, (_, y) =>
  Array.from({ length: 8 }, (_, x) => screen(x, y) * 0.4));

function paint({ h, t, rainT, flash, bolt, invert }) {
  if (!scene) {
    widen(size.cells, size.up);
    scene = createScene();
    front = new Uint8Array(CW * size.rows);
    frontAt = '';
  }
  const P = paletteAt(day, h), { idx } = scene, { rows } = size;
  scene.render(day, P, { h, t, rainT, flash, bolt });
  // The front of new inks rolls out from the light.
  const light = lightAt(day.solar(h)), lx = X0 + light.x * K, ly = light.y * K + size.up, low = Math.min(1, (LAND * 1.4) / rows) * 1.1, reach = P.wave * 1.4, narrow = (138 * K) / CW;
  const whole = P.wave <= 0 ? P.a : P.wave >= 1 ? P.b : null;
  const a = P.a.map(v => pack(v)), b = P.b.map(v => pack(v)), plain = whole === P.a ? a : b;
  a[0] = b[0] = pack(P.mix[0]); // the darkest fades instead: the ground under the days stays one colour
  const px = print.size(CW, rows);
  // Where the front has been only changes with the hour.
  const line = `${P.wave}|${lx}|${ly}`;
  if (!whole && line !== frontAt) {
    frontAt = line;
    for (let y = 0; y < rows; y++) {
      const dy = (y - ly) * low;
      const scr = SCREEN_ROWS[(y >> 1) & 7];
      for (let x = 0; x < CW; x++) {
        const dx = (x - lx) * narrow;
        front[y * CW + x] = reach - Math.sqrt(dx * dx + dy * dy) / (170 * K) > scr[(x >> 1) & 7] ? 1 : 0;
      }
    }
  }
  const drawn = idx.length;
  // One flat loop per case, so the per-cell work is a lookup and a store.
  if (whole && !invert) {
    for (let i = 0; i < drawn; i++) px[i] = plain[idx[i]];
    px.fill(plain[0], drawn);
  } else if (whole) {
    for (let i = 0; i < drawn; i++) px[i] = plain[3 - idx[i]];
    px.fill(plain[3], drawn);
  } else if (!invert) {
    for (let i = 0; i < drawn; i++) px[i] = (front[i] ? b : a)[idx[i]];
    for (let i = drawn; i < px.length; i++) px[i] = (front[i] ? b : a)[0];
  } else {
    for (let i = 0; i < drawn; i++) px[i] = (front[i] ? b : a)[3 - idx[i]];
    for (let i = drawn; i < px.length; i++) px[i] = (front[i] ? b : a)[3];
  }
  print.show(size.scale);
}

self.onmessage = ({ data }) => {
  if (data.canvas) print = createPrint(data.canvas);
  if (data.hourly) day = createDay(data.hourly, data.options);
  if (data.size) {
    // The scene is made for it when it's next painted: only once for all the sizes a drag of the edge sends.
    if (!size || ['cells', 'rows', 'up'].some(k => size[k] !== data.size[k])) scene = null;
    size = data.size;
  }
  if (data.frame) {
    paint(data.frame);
    self.postMessage({ drawn: size, tint: data.frame.tint });
  }
};
