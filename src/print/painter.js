// "Pixel weather" from chatcn (https://chatcn.dev/docs/components/pixel-weather),
// designed and built by Aaditya Chowdhury (@AadiChowdhury7), used in pixel-weather (ピクセル天気) under
// the chatcn License (https://chatcn.dev/docs/license): free to use and change
// inside an app; not open source, and not to be passed on as a component of its own.
// Here: a worker that paints the picture (the scene, the new inks rolling out from the light),
// so the hours follow the hand however long it takes. From card.js:
//   { canvas }                              its canvas, once
//   { hourly, options }                     the day (scene.js createDay)
//   { size: { cells, rows, up, cell, scale } }  its shape: `up` rows of more sky, and dark under it to `rows`
//   { frame: { h, t, rainT, flash, bolt, invert, tint } } → { drawn: size, tint, skyTop } when it's painted
//     skyTop: the top row's average colour as painted, for the band
//     iOS takes the status-bar colour from (card.js createTopEdge)
import { CW, K, LAND, STRIP, X0, createDay, createScene, lightAt, paletteAt, screen, temperatureStrip, widen } from './scene.js';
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
  drawStrip(px, P, h, invert);
  print.show(size.scale);
  // The top row's average colour as actually painted — dither, the
  // front of new inks, cloud, the milky band and all — weighted
  // toward the middle, where the status bar's island sits. Estimating
  // it from the palette alone drifted at dawn and dusk, when the top
  // row is brighter than its base tone.
  const aRgb = P.a.map((c, k) => (k === 0 ? P.mix[0] : c));
  const bRgb = P.b.map((c, k) => (k === 0 ? P.mix[0] : c));
  const sum = [0, 0, 0];
  let weight = 0;
  for (let x = 0; x < CW; x++) {
    const w = 1 - 0.5 * Math.abs(((x + 0.5) / CW) * 2 - 1);
    const c = (whole ? (whole === P.a ? aRgb : bRgb) : front[x] ? bRgb : aRgb)[invert ? 3 - idx[x] : idx[x]];
    sum[0] += c[0] * w; sum[1] += c[1] * w; sum[2] += c[2] * w;
    weight += w;
  }
  return sum.map(v => Math.round(v / weight));
}

// The temperature strip in the ground under the land (scene.js
// temperatureStrip): bars an hour, and the sun or moon riding over the
// hour on screen. Its base sits 38 cells above the foot, leaving room
// under it for the axis labels and the source line (card.js), plus
// footExtra cells where a home bar overlaps the foot (a PWA).
function drawStrip(px, P, h, invert) {
  const { rows } = size;
  const inks = P.mix.map(v => pack(v));
  const ink = k => inks[invert ? 3 - k : k];
  const put = (x, y, k) => {
    if (x >= 0 && x < CW && y >= 0 && y < rows) px[y * CW + x] = ink(k);
  };
  const base = rows - 38 - (size.footExtra ?? 0);
  const { bars, thumb } = temperatureStrip(day, h);
  for (const bar of bars) {
    for (let j = 0; j < bar.height; j++) {
      for (let k = 0; k < STRIP.bar; k++) {
        if (!bar.falls || ((j + k) & 1) === 0 || j === bar.height - 1) {
          put(X0 + bar.x + k, base - j, bar.ink);
        }
      }
    }
  }
  // The thumb: what is falling, else the sun by day and a crescent by night.
  const cx = Math.round(X0 + thumb.x - 0.5), cy = base - 16;
  const R = 4.6 * K;
  if (thumb.condition === 'rain' || thumb.condition === 'storm') {
    for (let y = -11; y <= 8; y++) {
      const half = y < -2 ? Math.max(0, (y + 11) / 3) : Math.sqrt(Math.max(0, 36 - (y - 2) ** 2));
      for (let x = -8; x <= 8; x++) if (Math.abs(x) <= half) put(cx + x, cy + y, 3);
    }
  } else if (thumb.condition === 'snow') {
    for (let d = -8; d <= 8; d++) {
      put(cx + d, cy, 3); put(cx, cy + d, 3);
      put(cx + d, cy + d, 3); put(cx + d, cy - d, 3);
    }
  } else {
    for (let y = -11; y <= 8; y++) {
      for (let x = -9; x <= 9; x++) {
        if (Math.hypot(x, y) > R + 1.4 * K) continue;
        let k = Math.hypot(x, y) <= R ? 3 : 0;
        if (k && thumb.night > 0.5 && Math.hypot(x - 2.6 * K, y + 1.8 * K) < R * 0.82) k = 0;
        put(cx + x, cy + y, k);
      }
    }
  }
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
    const skyTop = paint(data.frame);
    self.postMessage({ drawn: size, tint: data.frame.tint, skyTop });
  }
};
