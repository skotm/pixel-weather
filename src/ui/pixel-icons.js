// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app.
// The weather icons as pixel art (icon-art.js, drawn for atmos-weather-app): 16 × 16, each in
// its weather's colours, and for a night hour in the night's blue light (the
// moon, the stars and lightning as bright: they light themselves). Each is
// SVG squares; the page sizes it so a pixel of it is a whole number of the
// screen's (--px-icon, set by pixelIconSize) and src/app.js puts its corner on
// one of the screen's, so it stays crisp.
//
//   pixelIcon(name, { night }) → '<svg …>'   name: conditions.js's icon names (an unknown one: a cloud)
//   pixelIconSize(dpr) → the size in CSS pixels to show them at
import { ART, PALETTE, SELF_LIT } from './icon-art.js';

export const GRID = 16;
export const ICON_NAMES = Object.freeze(Object.keys(ART));

const NIGHT = [0.82, 0.86, 1];
const hex = c => `#${c.map(v => Math.round(Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;

const artOf = name => ART[name] || ART.cloudy;

/** An icon's pixels: GRID rows of GRID palette letters ('.' nothing). */
export function iconGrid(name) {
  return artOf(name).map(row => [...row]);
}

/** A letter's colour, by day or night. */
export function colourOf(letter, { night = false } = {}) {
  const day = PALETTE[letter];
  return day && hex(night && !SELF_LIT.includes(letter) ? day.map((v, i) => v * NIGHT[i]) : day);
}

const made = new Map();
export function pixelIcon(name, { night = false } = {}) {
  const key = ART[name] ? name : 'cloudy';
  const cached = `${key}${night ? ':night' : ''}`;
  if (made.has(cached)) return made.get(cached);
  // A path a colour, a square a pixel (runs along a row joined).
  const paths = {};
  artOf(key).forEach((row, y) => {
    let x = 0;
    while (x < GRID) {
      const letter = row[x];
      let end = x + 1;
      while (end < GRID && row[end] === letter) end++;
      if (letter !== '.') paths[letter] = `${paths[letter] || ''}M${x} ${y}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  const svg = `<svg class="px px-${key}${night ? ' px-night' : ''}" viewBox="0 0 ${GRID} ${GRID}" width="24" height="24" shape-rendering="crispEdges" aria-hidden="true">${
    Object.entries(paths).map(([letter, d]) => `<path fill="${colourOf(letter, { night })}" d="${d}"/>`).join('')}</svg>`;
  made.set(cached, svg);
  return svg;
}

/** An icon in the picture's inks (src/print) instead of its own colours: each pixel the ink as light as it is. */
export function inkIcon(name) {
  const inks = ['', '', ''];
  artOf(name).forEach((row, y) => [...row].forEach((letter, x) => {
    if (letter === '.') return;
    const [r, g, b] = PALETTE[letter], light = 0.3 * r + 0.59 * g + 0.11 * b;
    inks[light > 185 ? 2 : light > 120 ? 1 : 0] += `M${x} ${y}h1v1h-1z`;
  }));
  return `<svg class="px" viewBox="0 0 ${GRID} ${GRID}" shape-rendering="crispEdges" aria-hidden="true">${inks.map((d, k) => `<path style="fill:var(--ink-${k + 1}-px)" d="${d}"/>`).join('')}</svg>`;
}

/** The size to show icons at: a whole number of the screen's pixels a pixel of theirs, about 24 points. */
export function pixelIconSize(dpr = 1) {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return (GRID * Math.max(1, Math.round((24 * ratio) / GRID))) / ratio;
}
