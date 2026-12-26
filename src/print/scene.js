// "Pixel weather" from chatcn (https://chatcn.dev/docs/components/pixel-weather),
// designed and built by Aaditya Chowdhury (@AadiChowdhury7), used in pixel-weather (ピクセル天気) under
// the chatcn License (https://chatcn.dev/docs/license): free to use and change
// inside an app; not open source, and not to be passed on as a component of its own.
// Here: its scene with its types taken off, and as wide as the window: `widen`
// sets how many cells across, the land running on past the picture's own 276.

/*
 * The landscape behind the pixel weather widget: a lake, a mountain, a cottage and the sky, printed
 * in four inks through an ordered 8 by 8 screen. Everything is a pure function of the forecast, the
 * hour and a stepped clock, so the same hour always draws the same picture. No dependencies, no
 * DOM: it fills arrays of cells, and the component puts them on a canvas.
 *
 * Shapes are laid out in units (138 across) and sampled per cell, `K` cells to a unit. The inks are
 * hand picked sets, never blended: between two of them the new set arrives as a dithered front.
 */

/* -------------------------------------------------------------------------------------------------
 * Small maths
 * -----------------------------------------------------------------------------------------------*/

/** A read that is known to be in range. */
const at = (a, i) => a[i]

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The 8 by 8 ordered screen, 0 to 1. */
const BAYER = (() => {
  // Each bit of x and y picks a quarter: the finest bit weighs most.
  const quarter = (x, y) => (y ? (x ? 1 : 3) : x ? 2 : 0)
  return Float32Array.from({ length: 64 }, (_, i) => {
    const x = i & 7
    const y = i >> 3
    let v = 0
    for (let bit = 0; bit < 3; bit++) v = v * 4 + quarter((x >> bit) & 1, (y >> bit) & 1)
    return (v + 0.5) / 64
  })
})()
export const screen = (x, y) => BAYER[(y & 7) * 8 + (x & 7)]

function random(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
// Written out flat (the same arithmetic as smooth/lerp above): this runs
// millions of times a frame while the picture is dragged.
const noise = (x, y) => {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const tu = fx < 0 ? 0 : fx > 1 ? 1 : fx
  const tv = fy < 0 ? 0 : fy > 1 ? 1 : fy
  const u = tu * tu * (3 - 2 * tu)
  const v = tv * tv * (3 - 2 * tv)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)
  const ab = a + (b - a) * u
  const cd = c + (d - c) * u
  return ab + (cd - ab) * v
}
const fbm = (x, y) =>
  noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15

// fbm over a whole rectangle of the picture (the storm bank, the fog, the
// mist): neighbouring cells share the same lattice corners, so the hashes
// are laid out once in grids and read back. Same hashes, same sums, so
// the same picture; only the repeated hashing goes.
function fbmField(x0, x1, y0, y1) {
  const octaves = [1, 2.1, 4.3].map((scale) => {
    const xi0 = Math.floor(x0 * scale)
    const xi1 = Math.floor(x1 * scale) + 1
    const yi0 = Math.floor(y0 * scale)
    const yi1 = Math.floor(y1 * scale) + 1
    const w = xi1 - xi0 + 1
    const grid = new Float64Array(w * (yi1 - yi0 + 1))
    for (let yi = yi0; yi <= yi1; yi++)
      for (let xi = xi0; xi <= xi1; xi++) grid[(yi - yi0) * w + xi - xi0] = hash(xi, yi)
    return { scale, xi0, yi0, w, grid }
  })
  const sample = (o, x, y) => {
    const X = x * o.scale
    const Y = y * o.scale
    const xi = Math.floor(X)
    const yi = Math.floor(Y)
    const fx = X - xi
    const fy = Y - yi
    const tu = fx < 0 ? 0 : fx > 1 ? 1 : fx
    const tv = fy < 0 ? 0 : fy > 1 ? 1 : fy
    const u = tu * tu * (3 - 2 * tu)
    const v = tv * tv * (3 - 2 * tv)
    const j = (yi - o.yi0) * o.w + xi - o.xi0
    const g = o.grid
    const a = g[j]
    const b = g[j + 1]
    const c = g[j + o.w]
    const d = g[j + o.w + 1]
    const ab = a + (b - a) * u
    const cd = c + (d - c) * u
    return ab + (cd - ab) * v
  }
  return (x, y) =>
    sample(octaves[0], x, y) * 0.55 +
    sample(octaves[1], x, y) * 0.3 +
    sample(octaves[2], x, y) * 0.15
}

/** A smooth line through points given as a flat list: x, y, x, y. */
const ridge = (p) => (x) => {
  let i = 0
  while (i < p.length - 4 && x > at(p, i + 2)) i += 2
  const x0 = at(p, i)
  const x1 = at(p, i + 2)
  const k = smooth(x0, x1, x) * 0.35 + clamp((x - x0) / (x1 - x0), 0, 1) * 0.65
  return lerp(at(p, i + 1), at(p, i + 3), k)
}
/** The same list read as values that ease from one to the next. */
const keyed = (p) => (x) => {
  for (let i = 0; i < p.length - 2; i += 2)
    if (x <= at(p, i + 2))
      return lerp(at(p, i + 1), at(p, i + 3), smooth(at(p, i), at(p, i + 2), x))
  return at(p, p.length - 1)
}

/* -------------------------------------------------------------------------------------------------
 * Inks
 * -----------------------------------------------------------------------------------------------*/

/** What a set of inks does with the picture, in this order. */

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)

function hexToLab(x) {
  const [r, g, b] = [0, 2, 4].map((i) =>
    toLinear(Number.parseInt(x.slice(i, i + 2), 16) / 255),
)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
function labToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.round(255 * clamp(toGamma(clamp(c, 0, 1)), 0, 1)))
}
const mixLab = (a, b, t) => a.map((v, i) => lerp(v, at(b, i), t))

function inks(hexes, ...tone) {
  const lab = hexes.split(" ").map(hexToLab)
  const ground = lab[4]
  const light = ground[0] > 0.5
  const shadow = mixLab(ground, lab[light ? 1 : 0], light ? 0.26 : 0.6)
  return { lab, rgb: [...lab, shadow].map(labToRgb), tone }
}

// A clear day, on a day that runs from 6 to 20. Real days are stretched onto it.
const NIGHT = "0a1526 17375a 5b8fa8 f7e6b4 14293f"
const CLEAR_DAY= [
  [0, inks(NIGHT, 0.04, 1.95, 1.75, 0.62, 0, 0.06, 0, 10, 1.1, 1.4, 1)],
  [
    4.2,
    inks("0c1a30 1b4268 6a9db3 f8e4b9 1b3850", 0.2, 2, 1.6, 0.6, 0.03, 0.1, 0.2, 12, 1.3, 1.7, 1),
  ],
  [
    5.6,
    inks(
      "14233c 2f5d7e e79a86 ffe2bb 6f8796",
      0.75,
      2.15,
      1.6,
      0.46,
      0.05,
      0.2,
      0.8,
      14,
      1.7,
      2.1,
      0.8,
),
  ],
  [
    7,
    inks("26304a c5545a f9a47c ffeac4 f5cba9", 1, 2.3, 1.5, 0.68, 0.1, 0.2, 0.9, 10, 2.5, 2.6, 1.1),
  ],
  [
    8.2,
    inks(
      "1c4049 4f9585 f5c389 fff1cb f3dcb0",
      1,
      2.45,
      1.45,
      0.78,
      0.1,
      0.24,
      0.9,
      11,
      2.7,
      2.7,
      1,
),
  ],
  [
    9.6,
    inks("133e49 168a94 86cfc2 fff2ce f0e4ba", 1, 2.5, 1.5, 0.95, 0.1, 0.22, 0.8, 10, 3, 2.7, 1),
  ],
  [
    12,
    inks("10394c 1576a8 78c4cb fff6da ebe2c0", 1, 2.4, 1.6, 1, 0.05, 0.15, 0.75, 9, 3.1, 2.6, 0.9),
  ],
  [
    15.2,
    inks("15414c 1c7f93 8accbd fff3cf ede3bb", 1, 2.45, 1.55, 0.95, 0.08, 0.2, 0.8, 10, 3, 2.6, 1),
  ],
  [
    17.7,
    inks(
      "1a3138 2c7a74 ecb559 fff1c0 efcf93",
      1,
      2.4,
      1.3,
      0.75,
      0.05,
      0.15,
      0.9,
      12,
      2.5,
      2.4,
      1.1,
),
  ],
  [
    19,
    inks("2b1a20 a9372b f3923a ffe196 f1b871", 1, 2.3, 1.3, 0.56, 0, 0.12, 1, 12, 2.3, 2.4, 1.2),
  ],
  [
    20.3,
    inks("141c2e 30506f e07a66 ffd9a2 c98873", 0.7, 2.35, 1.7, 0.42, 0, 0.08, 0.6, 14, 1.6, 2, 0.9),
  ],
  [
    21.5,
    inks("0b1628 193b60 5f94ad f9e6b2 172e47", 0.08, 2, 1.75, 0.62, 0, 0.06, 0, 10, 1.2, 1.5, 1),
  ],
  [24, inks(NIGHT, 0.04, 1.95, 1.75, 0.62, 0, 0.06, 0, 10, 1.1, 1.4, 1)],
]
// What the weather puts over it by day.
const OVERCAST = inks(
  "17394a 2b7293 86b9bb fbf0d4 d9d5b9",
  1,
  2.3,
  1.5,
  0.92,
  0.05,
  0.2,
  0.7,
  10,
  2.8,
  2.5,
  0.8,
)
const WET = inks(
  "13222b 35575f 82a39b eae7c8 93a79c",
  0.8,
  1.92,
  1,
  0.66,
  0.05,
  0.3,
  0.3,
  10,
  1.9,
  2,
  0.3,
)
const DRYING = inks(
  "14272c 36625e 9bae86 f3eabd aeb78f",
  0.85,
  2.3,
  1,
  0.72,
  0.05,
  0.25,
  0.5,
  12,
  2,
  2,
  0.5,
)
const SNOWY = inks(
  "1a2c40 4b6d8c a9c4d3 fbf8ee cddae2",
  0.8,
  2.1,
  1.1,
  0.8,
  0.12,
  0.3,
  0.3,
  10,
  2.2,
  2.4,
  0.3,
)
const FOGGY = inks(
  "22313a 5a757f b3c1bd f4f0df c8cfc8",
  0.9,
  2.2,
  1.1,
  0.7,
  0.12,
  0.4,
  0.3,
  12,
  2.2,
  2.4,
  0.3,
)

/* -------------------------------------------------------------------------------------------------
 * The day: a forecast turned into curves
 * -----------------------------------------------------------------------------------------------*/

/** How much of each kind of weather there is at a moment, 0 to 1. */

// windX is the signed eastward part of the wind (-1 to 1, positive blows
// to the right); it rides along with the levels so it eases between hours
// the same way. Hours may carry their own wind (0 to 1) and windX,
// independent of the condition: the stronger of the two winds wins.
const LEVELS = ["storm", "rain", "bolt", "snow", "fog", "wind", "windX"]

function levelsOf(hour) {
  const v= { storm: 0, rain: 0, bolt: 0, snow: 0, fog: 0, wind: 0, windX: 0 }
  const c = hour.condition ?? "clear"
  const i = clamp(hour.intensity ?? (c === "rain" || c === "snow" ? 0.75 : 1), 0, 1)
  if (c === "partly-cloudy") v.storm = 0.18 * i
  else if (c === "cloudy") v.storm = 0.82 * i
  else if (c === "rain") {
    v.storm = lerp(0.75, 1, i)
    v.rain = i
  } else if (c === "storm") {
    v.storm = 1
    v.rain = i
    v.bolt = 1
  } else if (c === "snow") {
    v.storm = lerp(0.6, 0.9, i)
    v.snow = i
  } else if (c === "fog") v.fog = i
  else if (c === "wind") {
    v.storm = 0.12 * i
    v.wind = i
  }
  if (Number.isFinite(hour.wind)) v.wind = Math.max(v.wind, clamp(hour.wind, 0, 1))
  // A windy hour with no direction given keeps the old rightward drift.
  v.windX = Number.isFinite(hour.windX)
    ? clamp(hour.windX, -1, 1)
    : c === "wind" ? 1 : 0
  return v
}

/** Reads "6:12", "06:12" or an ISO date time, in the place's own time, as hours. */
function parseTime(v, or) {
  if (typeof v === "number") return Number.isFinite(v) ? v : or
  const m = v ? /(\d{1,2}):(\d{2})/.exec(v) : null
  return m ? Number(m[1]) + Number(m[2]) / 60 : or
}

const SUNRISE = 6
const SUNSET = 20 + 2 / 60

export function createDay(
  hourly,
  options= {},
) {
  // A forecast that is still streaming in, or has holes: an hour without a number takes the one
  // before it, or the first there is.
  const known = (h) => Number.isFinite(h?.temp)
  let before = hourly.find(known)?.temp ?? 0
  const hours = hourly.slice(0, 25).map((h) => {
    if (known(h)) before = h.temp
    return { ...h, temp: before }
  })
  if (!hours.length) hours.push({ temp: 0 })
  const last = hours.length - 1
  const sunrise = clamp(parseTime(options.sunrise, SUNRISE), 0.5, 21)
  // In a northern June the sun sets after midnight.
  const set = parseTime(options.sunset, SUNSET)
  const sunset = clamp(set < sunrise ? set + 24 : set, sunrise + 2, 23.5)

  const levels = hours.map(levelsOf)
  const span = (h) => {
    const a = clamp(Math.floor(h), 0, Math.max(0, last - 1))
    return { a, b: Math.min(last, a + 1), f: clamp(h - a, 0, 1) }
  }
  const temp = (h) => {
    const { a, b, f } = span(h)
    return lerp((hours[a]).temp, (hours[b]).temp, f)
  }
  const levelsAt = (h) => {
    const { a, b, f } = span(h)
    const out = {}
    // Weather arrives a little after the hour turns, then quickly.
    const k = smooth(0.25, 1, f)
    for (const n of LEVELS) out[n] = lerp((levels[a])[n], (levels[b])[n], k)
    return out
  }

  const marks = [
    [0, 0],
    [sunrise, SUNRISE],
    [sunset, SUNSET],
    [24, 24],
  ]
  const warp = (from, to) => (v) => {
    let i = 0
    while (i < 2 && v > (marks[i + 1])[from]) i++
    const p = marks[i]
    const q = marks[i + 1]
    return p[to] + ((v - p[from]) / (q[from] - p[from])) * (q[to] - p[to])
  }
  const solar = warp(0, 1)


  return {
    hours,
    last,
    bars: Math.min(24, hours.length),
    sunrise,
    sunset,
    // The hours before this day, so what drifts goes on over midnight.
    from: options.from ?? 0,
    temp,
    levels: levelsAt,
    // A couple of hours of snow whiten everything, and it stays for the day. Yesterday's goes by the morning.
    settled: (h) => {
      let sum = 0
      levels.forEach((l, i) => {
        if (l.snow && i <= h) sum += l.snow * (i === 0 ? 1.5 : Math.min(1, h - i))
      })
      return Math.max(clamp(sum / 1.5, 0, 1), (options.snowed ?? 0) * (1 - smooth(1, 6, h)))
    },
    solar,
    stops: createStops(levels, levelsAt, solar, warp(1, 0)),
  }
}

/** The day's ink sets in order: the clear day, with the weather's own sets laid over it. */
function createStops(
  levels,
  levelsAt,
  solar,
  clock,
) {
  let stops= CLEAR_DAY.map(([h, set]) => ({ ...set, h: clock(h) }))
  // No pink sky under a storm.
  stops = stops.filter((s) => {
    const H = solar(s.h)
    const edge = Math.abs(H - 5.6) < 0.05 || Math.abs(H - 20.3) < 0.05
    return !edge || levelsAt(s.h).storm < 0.55
  })
  const cover = (from, to, add) => {
    stops = stops.filter((s) => s.h < from || s.h > to || s.h === 0 || s.h === 24)
    stops.push(...add.filter((s) => s.h > 0.1 && s.h < 23.9))
  }
  const byDay = (h) => solar(h) > 6.6 && solar(h) < 19.6
  const falls = levels.map((l, h) => byDay(h) && Math.max(l.rain, l.snow) > 0.1)
  const each = (on, done) => {
    for (let s = 0; s < on.length; s++) {
      if (!on[s]) continue
      let e = s
      // A dry hour between two showers is not a new sky.
      while (on[e + 1] || on[e + 2]) e++
      done(s, e)
      s = e
    }
  }
  const hold = (set) => (s, e) =>
    cover(
      s - 0.7,
      e + 0.7,
      (s === e ? [s] : [s, e]).map((h) => ({ ...set, h })),
)

  // Grey hours right beside rain are the clouding over and the clearing, which rain brings itself.
  each(
    levels.map((l, h) => byDay(h) && l.storm > 0.6 && !falls[h - 1] && !falls[h] && !falls[h + 1]),
    hold(OVERCAST),
)
  each(
    levels.map((l, h) => byDay(h) && solar(h) > 8.6 && l.fog > 0.5),
    hold(FOGGY),
)
  each(falls, (s, e) => {
    const from = s - 1.4
    const to = e > s ? e + 0.5 : e + 1.2
    const kind = (h) => ((levels[h]?.snow ?? 0) > (levels[h]?.rain ?? 0) ? SNOWY : WET)
    const add= []
    if (byDay(from)) add.push({ ...OVERCAST, h: from })
    const end = Math.max(s, e - 1)
    for (let h = s; h <= end; h++)
      if (h === s || h === end || kind(h) !== kind(h - 1)) add.push({ ...kind(h), h })
    if (byDay(to)) add.push({ ...(kind(end) === SNOWY ? OVERCAST : DRYING), h: to })
    cover(from - 0.3, to + 0.3, add)
  })
  return stops
    .sort((a, b) => a.h - b.h)
    .filter((s, i, all) => !i || s.h - (all[i - 1]).h > 0.05)
}

export function paletteAt(day, h) {
  const { stops } = day
  let i = 0
  while (i < stops.length - 2 && h > (stops[i + 1]).h) i++
  const a = stops[i]
  const b = stops[i + 1]
  const k = (h - a.h) / (b.h - a.h)
  const t = smooth(0, 1, k)
  return {
    a: a.rgb,
    b: b.rgb,
    wave: smooth(0.16, 0.84, k),
    mix: a.lab.map((l, n) => labToRgb(mixLab(l, b.lab[n], t))),
    tone: a.tone.map((v, n) => lerp(v, at(b.tone, n), t)),
  }
}

/* -------------------------------------------------------------------------------------------------
 * Sun, moon and the light of the day. `H` is always a solar hour.
 * -----------------------------------------------------------------------------------------------*/

const fairAt = keyed([
  0, 0, 6, 0.2, 8, 0.4, 10, 0.85, 12, 1, 14, 1, 17, 0.9, 19.5, 0.75, 21, 0.12, 24, 0,
])
export const nightAt = (H) => 1 - smooth(4.6, 6.4, H) * (1 - smooth(19.4, 21, H))
const lampAt = (H, gloom) =>
  clamp(1 - smooth(5.8, 6.6, H) + smooth(0.05, 0.9, gloom) + smooth(18.4, 19.2, H), 0, 1)
const sunAt = (H)=> {
  const t = (H - 6) / 14
  return {
    x: lerp(8, 90, t) + 10 * Math.sin(Math.PI * clamp(t, 0, 1)),
    y: 62 - 43 * Math.sin(Math.PI * clamp(t, -0.2, 1.2)),
    up: t > -0.1 && t < 1.1,
  }
}
const moonAt = (H)=> {
  const t = ((H < 12 ? H + 24 : H) - 18.6) / 11.4
  return {
    x: lerp(14, 88, t),
    y: 64 - 40 * Math.sin(Math.PI * clamp(t, -0.2, 1.2)),
    up: t > -0.05 && t < 1.05,
  }
}
/** Where the light stands, in units: each new set of inks spreads out from here. */
export const lightAt = (H)=> (H > 5 && H < 20.6 ? sunAt(H) : moonAt(H))

/* -------------------------------------------------------------------------------------------------
 * The land, which never changes
 * -----------------------------------------------------------------------------------------------*/

/** Cells per unit. */
export const K = 2
const UNITS = 138
const SHORE = 71
/** Cells across the picture, and how many of them are left of the part the composition was made in (276 across). */
export let CW = UNITS * K
export let X0 = 0
/** Cells down the composition, and of more sky over it in a tall window. */
export const LAND = 108 * K
let UP = 0
/** Cells down the whole picture. */
export let SH = LAND
let WATER = SHORE * K
/** Makes the picture this many cells wide, with this much more sky; scenes are created again after it. */
export function widen(cells, up = 0) {
  if (cells === CW && up === UP) return
  CW = cells
  UP = up
  SH = LAND + up
  WATER = SHORE * K + up
  X0 = Math.floor((cells - UNITS * K) / 2)
  shared = null
}
const unit = (cell) => (cell + 0.5) / K - 0.5
const across = (cell) => unit(cell - X0)
const down = (cell) => unit(cell - UP)

const FAR = ridge([
  -170, 50, -142, 40, -120, 49, -98, 57, -76, 48, -58, 42, -38, 52, -22, 58, -10, 60, 8, 59, 20, 58, 28, 52.5, 35, 44, 41, 37.5, 47, 31, 54, 37, 61, 46, 70, 53, 82, 59, 94,
  59, 106, 52, 119, 45, 130, 50, 150, 57, 172, 51, 190, 41, 206, 48, 228, 58, 252, 46, 280, 39, 310, 52,
])
const PEAKS = [47, 119]
const MID = ridge([
  -170, 60, -130, 55, -90, 61, -50, 57, -10, 58, 6, 60.5, 20, 63.5, 36, 65, 52, 67.5, 70, 67.5, 88, 65, 104, 61, 120, 56, 150, 50, 180, 55, 220, 51, 260, 57, 310, 50,
])
const NEAR = ridge([40, 90, 72, 72.5, 82, 70.6, 96, 69, 112, 66, 124, 62, 150, 57, 175, 63, 210, 59, 250, 64, 310, 58])
const HOUSE_X = 89
const HOUSE_Y = SHORE - 15

/** What a cell is made of. Sky, then nearer and nearer. */
const M = {
  SKY: 0,
  FAR: 1,
  MID: 2,
  NEAR: 3,
  TREE: 4,
  WALL: 6,
  SIDE: 7,
  ROOF: 8,
  GLASS: 9,
  WOOD: 10,
  WATER: 12,
}

/** The far treeline: a row of tiny spires, each its own height. */
const spires = (x, pitch, lo, hi, seed) => {
  let best = 0
  const n0 = Math.floor(x / pitch)
  for (let n = n0 - 1; n <= n0 + 1; n++) {
    const c = (n + 0.5 + (hash(n, seed) - 0.5) * 0.7) * pitch
    const ht = lerp(lo, hi, hash(n, seed + 7) ** 1.6)
    best = Math.max(best, ht * (1 - Math.abs(x - c) / (pitch * 0.85)))
  }
  return best
}

// x, foot, height, width.
const PINES = [
  113, 68, 17, 4, 119, 67, 21, 5, 126, 67, 18, 4.4, 132, 66, 24, 5.6, 137, 67, 19, 5, 84, 70, 12, 3,
  80, 71, 8, 2.4, 109, 69, 11, 2.8, 122, 69, 12, 3, 129, 70, 11, 3, 116, 70, 9, 2.6, 77.5, 71, 5,
  1.7, 135, 71, 10, 3,
]
const SMALL_PINES = [
  1, 69, 7, 2, 5, 70, 5, 1.6, 8, 70, 3.5, 1.2, 23.5, 70, 4, 1.3, 26, 70, 6, 1.8, 30, 70, 9, 2.4, 35,
  70, 7, 2, 39, 70, 4, 1.4, 41.5, 70, 3, 1, 58, 70, 4, 1.2, 60.5, 70, 3, 1,
]

function buildLand() {
  const mat = new Uint8Array(CW * SH)
  const base = new Float32Array(CW * SH) // tone before light
  const turn = new Float32Array(CW * SH) // how much the face turns to the right
  const put = (x, y, m, b, n = 0) => {
    if (x < 0 || y < 0 || x >= CW || y >= SH) return
    const i = y * CW + x
    mat[i] = m
    base[i] = b
    turn[i] = n
  }
  for (let x = 0; x < CW; x++) {
    const ux = across(x)
    const far = FAR(ux) + (noise(ux / 3.2, 7) - 0.5) * 3 + (noise(ux / 1.1, 19) - 0.5) * 1.3
    const mid = MID(ux) - spires(ux, 1.7, 0.6, 3.4, 91)
    const near = NEAR(ux) + (noise(ux / 4, 33) - 0.5) * 1.4 - spires(ux, 1.3, 0.1, 1.3, 41)
    const slope = (MID(ux + 3) - MID(ux - 3)) / 6
    for (let y = 0; y < SH; y++) {
      const uy = down(y)
      if (y >= WATER) {
        put(x, y, M.WATER, 1)
        continue
      }
      if (uy >= far) {
        const d = uy - far
        const p = Math.abs(ux - PEAKS[1]) < Math.abs(ux - PEAKS[0]) ? PEAKS[1] : PEAKS[0]
        const zig =
          (noise(uy / 4.5, p) - 0.5) * 13 +
          (noise(ux / 7, uy / 9 + p) - 0.5) * 16 +
          (noise(uy / 1.4, p + 3) - 0.5) * 2.6
        const side = clamp((ux - p + zig - d * 0.15) / 1.8, -1, 1)
        const gully = (fbm(ux / 5 + uy / 7, uy / 11) - 0.5) * 0.8
        // Fine rock ribs running down the slope, leaning away from the summit.
        const lean = ux < p ? 0.55 : -0.55
        const rib = (noise((ux + uy * lean) / 1.25, uy / 6 + p) - 0.5) * 0.75
        const cap =
          7.5 +
          (noise(ux / 2.1, 51) - 0.5) * 9 +
          (noise((ux + uy * lean) / 0.9, 12) - 0.5) * 5 +
          side * 1.5
        const snow = p === 47 && d < cap
        put(
          x,
          y,
          M.FAR,
          snow ? 2.45 + rib * 0.35 : 1.5 + d * 0.014 + gully * 0.4 + rib * 0.45,
          side * (snow ? 1.15 : 0.75) + gully * 0.9 + rib * 0.6,
)
      }
      if (uy >= mid) {
        const d = uy - mid
        const tex =
          (noise(ux / 1.1, uy * 1.1) - 0.5) * 0.7 +
          (noise(ux * 1.7, uy * 1.4) - 0.5) * 0.4 +
          (d < 1.6 ? -0.25 : 0)
        const face = slope * 1.6 + (fbm(ux / 5, uy / 3) - 0.5) * 1.7
        put(x, y, M.MID, 1.1 + clamp(d * 0.03, 0, 0.35) + tex * 0.7, clamp(face, -1, 1))
      }
      if (uy >= near) {
        const d = uy - near
        const tex =
          (noise(ux / 1.6, uy / 0.9) - 0.5) * 0.9 + (noise(ux * 1.6, uy * 1.6) - 0.5) * 0.4
        const face = 0.25 + (fbm(ux / 6, uy / 3 + 9) - 0.5) * 1.7
        put(x, y, M.NEAR, 1.15 - d * 0.035 + tex * 0.6, clamp(face, -1, 1))
      }
      // The shore line: a dark lip.
      if (y >= WATER - 1 && (mat[y * CW + x]) !== M.SKY)
        put(x, y, mat[y * CW + x], 0.15)
    }
  }

  // Boughs droop in tiers, ragged at the tips, brighter along each tier's upper edge.
  const pine = (ux, foot, uh, uw, dark) => {
    const at0 = Math.round(ux * K)
    const px = at0 + X0
    const by = Math.round(foot * K) + UP
    const h = Math.round(uh * K)
    const w = uw * K
    const r = random(at0 * 131 + h * 17)
    const T = h > 26 ? 6 : 4
    for (let j = 0; j < h; j++) {
      const t = j / (h - 1)
      const tier = (j % T) / T
      const reach = Math.max(0, (t * 0.8 + tier * 0.27 - 0.03) * w)
      const l = Math.round(reach * (0.82 + r() * 0.28))
      const q = Math.round(reach * (0.82 + r() * 0.28))
      for (let k = -l; k <= q; k++) {
        const e = k < 0 ? k / Math.max(1, l) : k / Math.max(1, q)
        const droop = (tier * T - Math.abs(e) * 1.6 + T) % T
        const b = 0.2 - dark + (droop < 1.2 ? 0.34 : 0) + (r() - 0.5) * 0.34
        put(px + k, by - h + j, M.TREE, b, e)
      }
    }
    for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) put(px + k, by + j - 1, M.TREE, 0)
  }
  const plant = (list, dark) => {
    for (let i = 0; i < list.length; i += 4)
      pine(at(list, i), at(list, i + 1), at(list, i + 2), at(list, i + 3), dark)
  }
  plant(PINES, 0)
  plant(SMALL_PINES, 0.1)
  // Past the composition's own edges the woods run on: thin on the left, thick on the right.
  const woods = random(41)
  for (let u = 141; u < 310; u += 2.5 + woods() * 5) pine(u, 67 + woods() * 4, 9 + woods() * 15, 2.6 + woods() * 2.8, 0)
  for (let u = -4; u > -170; u -= 3 + woods() * 9) pine(u, 69 + woods() * 1.5, 3 + woods() ** 2 * 14, 1.2 + woods() * 2.4, 0.1)

  for (let j = 0; j < 28; j++)
    for (let i = 0; i < 43; i++) {
      const c = cottage(i, j)
      if (c) put(X0 + HOUSE_X * K + i, HOUSE_Y * K + UP + j, c[0], c[1])
    }
  // The jetty.
  for (let x = 74 * K; x < 90 * K; x++) {
    put(X0 + x, WATER, M.WOOD, x % 4 === 0 ? 0.5 : 1.6)
    put(X0 + x, WATER + 1, M.WOOD, 0.3)
  }
  for (const u of [74.5, 78, 81.5, 85, 88.5])
    for (let j = 2; j < 6; j++) put(X0 + Math.round(u * K), WATER + j, M.WOOD, 0)
  return { mat, base, turn }
}

/** One cell of the cottage, on its plot of 43 by 28: what it is made of, and its tone. */
function cottage(i, j) {
  const a = (i + 0.5) / 2
  const b = (j + 0.5) / 2
  if (i >= 29 && i < 33 && j >= 19 && j < 26) return [M.WOOD, i === 32 && j === 22 ? 2.4 : 0.5]
  // Windows with glazing bars, and a round one up in the gable.
  if (Math.hypot(i - 9.5, j - 12) < 1.6) return [M.GLASS, 0.4]
  for (const wx of [7, 22, 35])
    if (i >= wx && i < wx + 5 && j >= 18 && j < 23)
      return i === wx + 2 || j === 20 ? [M.SIDE, 1.6] : [M.GLASS, 0.4]
  if (b >= 13) return a > 0.4 && a < 20.8 ? [M.ROOF, 0.1] : null
  if (b >= 8) {
    if (a > 1 && a < 9) return [M.WALL, j % 3 === 1 ? 2.5 : 2.85]
    if (a >= 9 && a < 20) return [M.SIDE, j === 16 ? 1.3 : j % 3 === 1 ? 1.85 : 2.25]
    return null
  }
  const gable = (b - 1.6) * 0.8 - Math.abs(a - 5)
  if (gable > 0) return gable < 1 ? [M.ROOF, 0.12] : [M.WALL, 2.75]
  if (b >= 2 && a >= 5 + (b - 1.6) * 0.8 && a < 18.2 + (b - 2) * 0.55) {
    if (b > 7.4) return [M.ROOF, 0.1]
    if (b < 2.6) return [M.ROOF, 1.3]
    if (j % 3 === 0) return [M.ROOF, 0.3]
    if ((i + (Math.floor(j / 3) % 2) * 3) % 6 === 0) return [M.ROOF, 0.35]
    return [M.ROOF, 0.82 + (hash(i >> 1, j) - 0.5) * 0.4]
  }
  if (b < 1 && a > 14.5 && a < 18) return [M.ROOF, 0.35]
  if (b < 4 && a > 15 && a < 17.5) return [M.SIDE, (a < 16.2 ? 2 : 1.2) - (j % 3 === 2 ? 0.35 : 0)]
  return null
}

/**
 * The bank in front, over the water in solid ink, and its reeds. The bank
 * itself never moves, so it stays a mask; the reeds are kept as stems —
 * root, height, lean — and drawn afresh each frame, so the wind can bend
 * them (see render). At no wind they land cell for cell where the mask
 * always put them.
 */
function buildBank() {
  const b = new Uint8Array(CW * SH)
  const top = (u) =>
    105.2 -
    smooth(40, -8, u) * 9 -
    smooth(100, 150, u) * 4 +
    (noise(u / 5, 3) - 0.5) * 2.4 +
    (noise(u / 1.2, 5) - 0.5) * 0.9
  for (let x = 0; x < CW; x++)
    for (let y = Math.max(0, Math.round(top(across(x)) * K) + UP); y < SH; y++) b[y * CW + x] = 1
  const r = random(8)
  const reeds = []
  const reed = (u, uh, lean, thick = 0, head = false)=> {
    reeds.push({
      u,
      y0: Math.round(top(u) * K) + UP,
      h: Math.round(uh * K),
      lean,
      thick,
      head,
      // Its own phase in the sway, hashed from where it stands so the
      // random draws that placed the reeds keep their old order.
      ph: hash(Math.round(u * K), Math.round(uh * K)) * 6.28,
    })
  }
  for (let n = 0; n < 64; n++) reed(r() * 46, 2.5 + r() * 7.5, (r() - 0.5) * 6, 0.45)
  for (let n = 0; n < 26; n++) reed(44 + r() * 54, 0.8 + r() * 2, (r() - 0.5) * 2)
  for (let n = 0; n < 42; n++) reed(97 + r() * 41, 1.5 + r() * 5.5, (r() - 0.5) * 5, 0.4)
  for (let n = 0; n < 150; n++) reed(-4 - r() * 166, 1.5 + r() * 6.5, (r() - 0.5) * 5, 0.45)
  for (let n = 0; n < 150; n++) reed(139 + r() * 170, 1.5 + r() * 5.5, (r() - 0.5) * 5, 0.4)
  // Bulrushes: x, height, lean. The head rides on the tip.
  const rushes = [9, 18, 2, 14, 23, 3, 20, 16, -2, 27, 12, 2, 5, 14, -1.5, 128, 13, -2, 133, 10, 2]
  for (let i = 0; i < rushes.length; i += 3)
    reed(at(rushes, i), at(rushes, i + 1), at(rushes, i + 2), 0.6, true)
  return { bank: b, reeds }
}

/* -------------------------------------------------------------------------------------------------
 * The things that move
 * -----------------------------------------------------------------------------------------------*/

// x at 13:00, base row, drift (units an hour), scale, seed.
const CLOUDS = (
  [
    [6, 45, 5.5, 1.15, 3],
    [62, 42, 1.6, 0.8, 5],
    [100, 51, 3.2, 0.9, 9],
    [130, 49, 5, 1, 12],
    [-34, 43, 4.6, 1, 21],
    [-74, 47, 4, 0.9, 27],
  ]
).map(([x, y, drift, s, seed]) => {
  const r = random(seed)
  const n = 7
  const puffs= [] // x, y, radius
  const top = 0.3 + r() * 0.4
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1)
    const hump = Math.max(0, 1 - Math.abs(u - top) * 2.1)
    puffs.push([
      (u - 0.5) * 36 * s + (r() - 0.5) * 3,
      -(hump * 5.5 + r() * 1.5) * s,
      (2.4 + hump * 3.6 + r() * 2) * s,
    ])
  }
  // Small billows riding on the big ones.
  for (let i = 0; i < 12; i++) {
    const p = puffs[Math.floor(r() * n)]
    const an = -Math.PI * (0.1 + r() * 0.8)
    puffs.push([
      p[0] + Math.cos(an) * p[2] * 0.8,
      p[1] + Math.sin(an) * p[2] * 0.8,
      p[2] * (0.28 + r() * 0.2),
    ])
  }
  return { x, y, drift, s, seed, puffs }
})

// The same clouds again either side of the composition.
const WIDE_CLOUDS = [-168, 0, 168].flatMap((x) => CLOUDS.map((c) => ({ ...c, x: c.x + x })))

const BIRDS = [70, 34, 63, 31, 59, 36, 52, 33, 47, 38]
const WINGS_UP = [-4, -3, -3, -2, -2, -1, -1, -1, 0, 0, 1, -1, 2, -1, 3, -2, 4, -3, 0, 1]
const WINGS_DOWN = [-4, 2, -3, 1, -2, 0, -1, 0, 0, 0, 1, 0, 2, 0, 3, 1, 4, 2, 0, 1]

// A drawn bolt: straight runs, hard kicks, tapering to the ridge. Cells as x, y, width.
const BOLT = (() => {
  const out= []
  const line = (p, w0, w1) => {
    const n = p.length / 2 - 1
    for (let k = 0; k < n; k++) {
      const x0 = at(p, k * 2) * K
      const y0 = at(p, k * 2 + 1) * K
      const x1 = at(p, k * 2 + 2) * K
      const y1 = at(p, k * 2 + 3) * K
      const steps = Math.ceil(Math.max(Math.abs(y1 - y0), Math.abs(x1 - x0)))
      for (let j = 0; j <= steps; j++) {
        const f = j / steps
        const w = Math.round(lerp(w0, w1, (k + f) / n))
        out.push(Math.round(lerp(x0, x1, f)), Math.round(lerp(y0, y1, f)), Math.max(1, w))
      }
    }
  }
  line([67, 12, 60, 21, 58, 25, 65, 25.5, 58, 34, 54, 39, 61, 39.5, 54, 50, 49, 57], 7, 1)
  line([57, 40, 66, 51, 64, 51.5, 68, 57], 3, 1)
  line([60, 22, 50, 30, 51, 31, 43, 37], 2, 1)
  return out
})()

const BOAT = [
  "LL......................RR",
  "LLh....ss......ss.....hhRR",
  ".hhhhhhhhhhhhhhhhhhhhhhhh.",
  "..mmmmmmmmmmmmmmmmmmmmmm..",
  "...hhhhhhhhhhhhhhhhhhhh...",
  "....kkkkkkkkkkkkkkkkkk....",
]
const SMOKE = 12

let shared= null

// What never changes with the hour, worked out once for a size instead of
// every frame: each cell's place in units, the milky band's strength, and
// where the mist lies. The values are the very ones the frame used to
// compute inline, so the picture is unchanged; only the work moves.
function buildStatic(land) {
  const { mat } = land
  const uxOf = new Float64Array(CW)
  const uyOf = new Float64Array(SH)
  for (let x = 0; x < CW; x++) uxOf[x] = across(x)
  for (let y = 0; y < SH; y++) uyOf[y] = down(y)
  const bandPre = new Float64Array(CW * WATER)
  for (let y = 0; y < WATER; y++) {
    const uy = uyOf[y]
    for (let x = 0; x < CW; x++) {
      const i = y * CW + x
      if (mat[i] !== M.SKY) continue
      const ux = uxOf[x]
      const band = Math.exp(-(((ux * 0.62 + uy * 1.1 - 78) / 13) ** 2))
      bandPre[i] = band * (fbm(ux / 7, uy / 5) - 0.28) * 1.15
    }
  }
  const mistBase = new Float64Array(CW * SH)
  for (let y = 52 * K + UP; y < WATER; y++) {
    const uy = uyOf[y]
    const shore = Math.exp(-(((uy - 67) / 3.2) ** 2)) * 0.85
    for (let x = 0; x < CW; x++) {
      const i = y * CW + x
      if (mat[i] > M.TREE) continue
      const ux = uxOf[x]
      const above = Math.exp(-(((uy - 60 - Math.sin(ux / 17) * 1.5) / 2) ** 2)) * 0.5
      mistBase[i] = shore + above * smooth(90, 40, ux)
    }
  }
  return { uxOf, uyOf, bandPre, mistBase }
}

// The moon's glow round a cell: the moon moves a whole cell at a time and
// the cells sit on a quarter-unit grid, so the same few distances come
// round all night. Cached by distance, the same exp as before.
const moonGlow = new Map()
function moonGlowAt(dx, dy) {
  const key = Math.abs(Math.round(dx * 4)) * 4096 + Math.abs(Math.round(dy * 4))
  let glow = moonGlow.get(key)
  if (glow === undefined) {
    glow = Math.exp(-(Math.hypot(dx, dy) - 7.45) / 8)
    moonGlow.set(key, glow)
  }
  return glow
}

export function createScene() {
  // The land is the same on every card, so a page full of them builds it once.
  if (!shared) {
    const land = buildLand()
    shared = { land, ...buildBank(), ...buildStatic(land) }
  }
  const { land, bank, reeds, uxOf, uyOf, bandPre, mistBase } = shared
  // Where the reeds stand this frame, and the cells to clear after it.
  const reedMask = new Uint8Array(CW * SH)
  const reedCells = []
  const { mat, base, turn } = land
  const tone = new Float32Array(CW * SH)
  const still = new Float32Array(CW * SH)
  const moved = new Float32Array(CW * SH)
  const kept= {
    day: null,
    h: 0,
    flash: 0,
    t: 0,
  }
  const idx = new Uint8Array(CW * SH)
  // The storm bank's bottoms, refilled each frame rather than reallocated.
  const stormLayers = [0, 1, 2].map(() => ({ bottom: new Float64Array(CW), dark: 0, drift: 0, roll: null }))
  const stormCoverBuf = new Float64Array(CW)
  const r = random(77)
  const wide = CW / (UNITS * K), tall = SH / LAND
  const stars = Array.from({ length: Math.round(190 * wide * (52 * K + UP) / (52 * K)) }, () => ({
    x: Math.floor(r() * CW),
    y: Math.floor(r() * (52 * K + UP)),
    m: r(),
    ph: r(),
  }))
  const drops = Array.from({ length: Math.round(400 * wide * tall) }, (_, i) => ({
    x: ((i * 0.61803) % 1) * (CW + 40 * K),
    y: r() * SH,
    v: (74 + r() * 24) * K,
    near: r() > 0.55,
  }))
  const rings = Array.from({ length: Math.round(32 * wide) }, (_, i) => ({
    x: 4 + ((i * 0.61803) % 1) * (CW / K - 8),
    y: SHORE + 3 + ((i + r()) / Math.round(32 * wide)) * 31,
    ph: r(),
    per: 0.6 + r() * 0.3,
  }))
  const flakes = Array.from({ length: Math.round(420 * wide * tall) }, (_, i) => ({
    x: ((i * 0.61803) % 1) * CW,
    y: r() * SH,
    v: (7 + r() * 9) * K,
    sway: r() * 6.28,
    size: r(),
  }))
  // Gusts: short streaks that only show once the wind is well up (see
  // render). Their own seed, so nothing else in the picture moves.
  const gr = random(913)
  const gusts = Array.from({ length: Math.round(30 * wide) }, () => ({
    x: gr(),
    y: (16 + gr() * 58) * K,
    len: 0.6 + gr() * 0.8,
    v: 0.75 + gr() * 0.6,
    ph: gr(),
  }))
  // Motes: what the wind carries — leaves, dust, seeds — drifting the
  // whole picture over, sky to shore. Their own seed likewise. The phase
  // is kept and advanced by the time between frames, so the drift speeds
  // up and slows down with the wind instead of jumping when it changes.
  const mr = random(417)
  const motes = Array.from({ length: Math.min(240, Math.round(84 * wide)) }, () => ({
    x: mr(),
    y: 0.03 + mr() * 0.95,
    v: 0.55 + mr() * 0.9,
    ph: mr() * 6.28,
    bob: 0.8 + mr() * 1.6,
    amp: (1.5 + mr() * 3.5) * K,
    size: mr(),
    near: mr() > 0.55,
  }))
  let motePhase = 0, moteT = null

  /**
   * Fills `idx` with an ink (0 darkest to 3 lightest) for every cell of the landscape.
   */
  function render(day, P, state) {
    const { h, t, rainT, flash, bolt } = state
    const H = day.solar(h)
    const [top, horizon, curve, gain, lift, haze, glow, halo, cloud, mistTone, glitter] = P.tone
    const { storm: sto, rain, snow, wind, windX, fog } = day.levels(h)
    // Discs move a whole cell at a time, so they stay round.
    const snap = (b) => ({ x: Math.round(b.x * K) / K, y: Math.round(b.y * K) / K, up: b.up })
    const sun = snap(sunAt(H))
    const moon = snap(moonAt(H))
    const night = nightAt(H)
    // A little mist lies on the lake through every night.
    const mist = Math.max(fog, 0.15 * (H > 8.4 ? smooth(8.4, 24, H) : 1 - smooth(4.6, 6.4, H)))
    // Fog that stays into the day swallows more than the shore.
    const murk = fog * smooth(8.4, 9.6, H) * (1 - smooth(18.4, 20, H))
    const lamp = lampAt(H, Math.max(rain, snow, murk))
    const fair = fairAt(H) * (1 - smooth(0.55, 1, sto)) * (1 - murk)
    const daylight = 1 - night
    const lit = daylight * (1 - sto * 0.85) * (1 - murk * 0.7)
    const lx = clamp((sun.x - 66) / 40, -1, 1)
    const mlx = clamp((moon.x - 66) / 40, -1, 1)
    const sunR = 8.2 + (1 - clamp((58 - sun.y) / 34, 0, 1)) * 2.4
    const moonR = 7.45
    const skyOn = (1 - sto) * (1 - murk * 0.8)
    const low = 1 - night * 0.62
    const dim = Math.max(night, smooth(18.3, 19, H))
    const settled = day.settled(h)
    const white = settled * (1 - night * 0.45)

    // Rain falls between two steps of everything else: then only the rain is new.
    const same = kept.day === day && kept.h === h && kept.flash === flash
    if (same && kept.t === t) tone.set(moved)
    else {
      // The sky and the land only change with the hour. While the card rests, they are kept.
      if (same) tone.set(still)
      else {
        // The storm bank's three bottoms, by column, before anything is
        // drawn: once the storm is a third in, a layer lands whole, so a
        // sky cell under it is painted by the bank alone and whatever was
        // there before (sky, sun, fair cloud, the layer above) never
        // shows. Those cells are skipped below, not drawn and covered.
        let stormPlan = null
        let stormCover = null
        if (sto > 0.01) {
          stormPlan = stormLayers
          for (let k = 0; k < 3; k++) {
            const bot0 = lerp(-18 - k * 4, k === 0 ? 45 : k === 1 ? 32 : 18, sto)
            const dark = k === 0 ? 1 : k === 1 ? 0.62 : 0.22
            const w = k === 0 ? 7.2 : k === 1 ? 10.5 : 14
            const drift = (day.from + h) * (3 + k * 3)
            const bottom = stormLayers[k].bottom
            for (let x = 0; x < CW; x++) {
              const ux = uxOf[x]
              const q = (ux + drift) / w + k * 1.7
              const belly =
                Math.sqrt(Math.abs(Math.sin(q + Math.sin(q * 0.37) * 1.2))) * (3 + k * 1.2)
              const rag =
                (noise((ux + drift) / 20, 2 + k) - 0.5) * 12 +
                (noise((ux + drift) / 1.8, 8 + k) - 0.5) * 1.6
              bottom[x] = bot0 + belly + rag
            }
            stormLayers[k].dark = dark
            stormLayers[k].drift = drift
            stormLayers[k].roll = fbmField(
              (uxOf[0] + drift) / 10,
              (uxOf[CW - 1] + drift) / 10,
              uyOf[0] / 4 + k * 5,
              uyOf[WATER - 1] / 4 + k * 5,
            )
          }
          if (sto >= 0.3) {
            // The deepest any layer reaches in a column: under it, the
            // bank has the last word.
            stormCover = stormCoverBuf
            for (let x = 0; x < CW; x++)
              stormCover[x] = Math.max(
                stormPlan[0].bottom[x],
                stormPlan[1].bottom[x],
                stormPlan[2].bottom[x],
              )
          }
        }
        const covered = (x, y) => stormCover !== null && y < stormCover[x] * K + UP
        const murkDrift = (day.from + h) * 5
        const murkField =
          murk > 0
            ? fbmField(
                (uxOf[0] + murkDrift) / 16,
                (uxOf[CW - 1] + murkDrift) / 16,
                uyOf[0] / 5,
                uyOf[WATER - 1] / 5,
              )
            : null
        for (let y = 0; y < WATER; y++) {
          const uy = uyOf[y]
          const v = clamp((uy - 21) / 45, 0, 1)
          const sky = lerp(top, horizon, v ** (curve * 0.82))
          const bandFade = 1 - v * 0.6
          // The sun's ring fades in from uy -10 down; above that it adds
          // exactly nothing, disc included (the sun never stands so high).
          const sunHere = sun.up && skyOn > 0 && uy > -10
          const sunFade = smooth(4, 26, uy + 14)
          for (let x = 0; x < CW; x++) {
            const ux = uxOf[x]
            const i = y * CW + x
            const m = mat[i]
            if (m === M.SKY && covered(x, y)) continue
            const b = base[i]
            const n = turn[i]
            let o = sky
            // Light round the sun, in wide soft rings.
            if (m <= M.FAR && sunHere) {
              const d = Math.hypot(ux - sun.x, uy - sun.y)
              if (d < sunR) o = lerp(o, 3.2, smooth(0, 0.6, skyOn))
              else {
                const ring = Math.exp(-(d - sunR) / halo) * glow * skyOn * clamp(2.22 - o, 0, 1)
                o += ring * sunFade
              }
            }
            if (m === M.SKY) {
              if (night > 0.02) {
                // The milky band (its strength is kept from buildStatic), then the moon.
                o += bandPre[i] * night * bandFade
                if (moon.up) {
                  const dx = ux - moon.x
                  const dy = uy - moon.y
                  const d = dx * dx + dy * dy < 64 ? Math.hypot(dx, dy) : Infinity
                  if (d < moonR) {
                    const sea =
                      Math.hypot(dx + 2.2, dy + 1.8) < 2.3 ||
                      Math.hypot(dx + 0.2, dy + 3) < 1.5 ||
                      Math.hypot(dx - 2.6, dy - 1.6) < 1.7 ||
                      Math.hypot(dx - 1.6, dy + 3.6) < 1 ||
                      Math.hypot(dx + 1.6, dy - 3.6) < 0.9 ||
                      Math.hypot(dx - 4.6, dy + 1.4) < 0.7
                    const face = sea ? 2.05 + (fbm(dx + 20, dy + 20) - 0.5) * 0.7 : 3.2
                    o = lerp(o, face, smooth(0.15, 0.7, night))
                  } else o += moonGlowAt(dx, dy) * 0.95 * night
                }
              }
            } else if (m === M.FAR) {
              const behind = Math.min(o, 2.4)
              o = (b + n * lx * 0.62 * lit + n * mlx * 0.35 * night) * gain + lift
              if (b > 2.2) o = lerp(o, 1.5 * gain, sto * 0.8 * (1 - settled))
              else o = Math.min(o, behind - 0.42 - sto * 0.25)
              if (white > 0) o += white * (0.75 + n * 0.45)
              o = lerp(o, lerp(sky, horizon, 0.4), haze * (0.45 + 0.55 * smooth(34, 68, uy)))
            } else if (m === M.MID) {
              o = (b + n * lx * 0.5 * lit) * gain * low + lift * 0.7
              o = lerp(o, horizon * 0.8, haze * 0.34)
              if (white > 0) o += white * (0.55 + n * 0.5)
            } else if (m === M.NEAR) {
              o = (b + n * lx * 0.45 * lit + lit * 0.12) * gain * low + lift * 0.35
              if (white > 0) o += white * (1.25 + n * 0.35)
            } else if (m === M.TREE) {
              o = b + n * lx * 0.55 * lit + (lit - 0.6) * 0.12
              // Snow lies along the upper edge of every bough.
              if (white > 0) o += white * (b > 0.4 ? 1.9 : b > 0.27 ? 0.5 : 0)
            } else if (m === M.WALL) {
              o = lerp(b - Math.max(0, lx) * 0.6 * lit - sto * 0.35, 1, dim)
            } else if (m === M.SIDE) {
              o = lerp(b + Math.max(0, lx) * 0.5 * lit - sto * 0.35, 0.8, dim)
            } else if (m === M.GLASS) o = lerp(0.3, 3.2, lamp)
            else {
              o = b * lerp(1, 0.6, night)
              if (white > 0 && m === M.ROOF && b > 0.25) o = lerp(o, b < 0.36 ? 2.25 : 2.75, white)
            }
            // Fog takes the far things first. The top stays dark enough to read the type on.
            if (murk > 0) {
              const deep = m === M.SKY ? 0.62 : m === M.FAR ? 0.86 : m === M.MID ? 0.66 : 0.3
              const drifts = 0.72 + 0.5 * murkField((ux + murkDrift) / 16, uy / 5)
              o = lerp(o, mistTone, clamp(murk * deep * drifts * smooth(18, 46, uy), 0, 0.92))
            }
            if (flash > 0) o += flash * (m === M.SKY ? 0.9 : 0.35 + Math.max(0, -n) * 0.9)
            tone[i] = o
          }
        }

        // Fair weather clouds, sliding with the hour, faster downwind.
        if (fair > 0.01)
          for (const c of WIDE_CLOUDS) {
            const ox = c.x + (h - 13) * (c.drift + wind * windX * 7)
            const x0 = Math.max(0, X0 + Math.floor((ox - 25 * c.s) * K))
            const x1 = Math.min(CW - 1, X0 + Math.ceil((ox + 25 * c.s) * K))
            const y0 = Math.max(0, Math.floor((c.y - 18 * c.s) * K) + UP)
            const topLit = lerp(cloud, cloud - 0.9, sto)
            for (let y = y0; y <= Math.min(WATER - 1, Math.round(c.y * K) + UP); y++) {
              const ly = uyOf[y] - c.y
              for (let x = x0; x <= x1; x++) {
                const i = y * CW + x
                if ((mat[i]) !== M.SKY || covered(x, y)) continue
                const px = uxOf[x] - ox
                let best = 0
                let shade = 0
                for (const p of c.puffs) {
                  const dx = (px - p[0]) / p[2]
                  // Too far across to beat what's found, whatever the height.
                  if (dx * dx >= 1 - best) continue
                  const dy = (ly - p[1]) / p[2]
                  const q = 1 - dx * dx - dy * dy
                  if (q > best) {
                    best = q
                    shade = -dy * 0.62 + dx * lx * 0.55
                  }
                }
                if (best <= 0) continue
                // A cloud comes and goes through the screen, edge first.
                if (fair * (0.35 + Math.min(1, best * 2.2)) < screen(x + 5, y + 3)) continue
                const under = smooth(-5 * c.s, 0.5, ly) * lerp(0.95, 0.35, sto)
                const wisp = (fbm(px / 2.6 + c.seed, ly / 1.5) - 0.5) * 0.7
                tone[i] = clamp(topLit + shade * 0.75 + wisp - under, 0, 3.1) + flash * 0.6
              }
            }
          }

        // The storm bank comes down from the top. Its bottoms were worked
        // out above; a layer only paints where no later layer covers it.
        if (stormPlan) {
          const land = smooth(0, 0.3, sto)
          for (let k = 0; k < 3; k++) {
            const { bottom, dark, drift, roll: rollField } = stormPlan[k]
            for (let x = 0; x < CW; x++) {
              const ux = uxOf[x]
              const edge = bottom[x]
              let y = 0
              if (stormCover && k < 2) {
                const later = Math.max(stormPlan[k + 1].bottom[x], stormPlan[2].bottom[x])
                y = Math.max(0, Math.ceil(later * K + UP))
              }
              for (; y < Math.min(WATER, edge * K + UP); y++) {
                const i = y * CW + x
                if ((mat[i]) !== M.SKY) continue
                const uy = uyOf[y]
                const roll = rollField((ux + drift) / 10, uy / 4 + k * 5)
                let o = dark + (roll - 0.45) * 0.75 + smooth(9, 0, edge - uy) * 0.62
                o += flash * (0.5 + roll * 0.9)
                tone[i] = lerp(tone[i], o, land)
              }
            }
          }
          // Rain shafts lean across the far slopes.
          if (rain > 0.02)
            for (let y = 42 * K + UP; y < WATER; y++)
              for (let x = 0; x < CW; x++) {
                const i = y * CW + x
                if ((mat[i]) !== M.SKY) continue
                const q = Math.sin((uxOf[x] + uyOf[y] * 0.5 + (day.from + h) * 9) / 8.5)
                if (q > 0.1)
                  tone[i] =
                    (tone[i]) +
                    Math.min(1.95 - (tone[i]), (q - 0.1) * 0.6) * rain
              }
        }
        still.set(tone)
      }

      const starry = night * clamp(1 - sto * 1.3, 0, 1) * (1 - fog * 0.6)
      if (starry > 0.02)
        for (const s of stars) {
          const ux = uxOf[s.x]
          const uy = uyOf[s.y]
          // None under the type, and none in the moon's own light.
          if (s.y < 25 * K && s.x < 66 * K) continue
              if (s.y < 25 * K && s.x > CW - 46 * K) continue
          const i = s.y * CW + s.x
          if ((mat[i]) !== M.SKY || s.m > starry * 1.15 - 0.1) continue
          if (Math.hypot(ux - moon.x, uy - moon.y) < moonR + 3) continue
          const twinkle = (s.ph + t / 2.4) % 1
          tone[i] = s.m < 0.22 ? 3.2 : twinkle < 0.16 ? 1.4 : s.m < 0.6 ? 2.9 : 2.1
          if (s.m >= 0.1) continue
          const arm = s.m < 0.04 ? 2 : 1
          for (let a = 1; a <= arm; a++)
            for (let q = 0; q < 4; q++) {
              const x = s.x + (q === 0 ? a : q === 1 ? -a : 0)
              const y = s.y + (q === 2 ? a : q === 3 ? -a : 0)
              const j = y * CW + x
              if (x < 0 || x >= CW || y < 0 || (mat[j]) !== M.SKY) continue
              tone[j] = Math.max(tone[j], a < arm ? 3 : 2)
            }
        }

      // A few birds, early and late.
      const early = smooth(5.8, 6.8, H) * (1 - smooth(8.4, 9.6, H))
      const late = smooth(17.4, 18.4, H) * (1 - smooth(20, 20.6, H))
      if (lit * (1 - snow) * (early + late) > 0.4)
        for (let n = 0; n < BIRDS.length / 2; n++) {
          const px = X0 + Math.floor((((at(BIRDS, n * 2) + t * 16.25) % 156) - 9) * K)
          const py = Math.round((at(BIRDS, n * 2 + 1) + Math.sin(t * 2.618 + n) * 1.2) * K) + UP
          const wings = Math.floor(t * 6 + n * 1.7) % 4 < 2 ? WINGS_UP : WINGS_DOWN
          for (let q = 0; q < wings.length; q += 2) {
            const x = px + at(wings, q)
            const y = py + at(wings, q + 1)
            if (x >= 0 && x < CW && (mat[y * CW + x]) === M.SKY) tone[y * CW + x] = 0
          }
        }

      // Chimney smoke, while the lamps are on. Wind lays it flat, downwind:
      // with no wind it keeps its old gentle rightward lean.
      const smoke = clamp(lamp * (1 - rain * 0.6) + mist * 0.5, 0, 1)
      if (smoke > 0.05)
        for (let n = 0; n < SMOKE; n++) {
          const a = (n / SMOKE + t / 2.4) % 1
          const px = X0 +
            (HOUSE_X + 16.2 + Math.sin(a * 5 + n) * (0.6 + a * 1.5) + a * (7 + wind * windX * 14)) * K
          const py = (HOUSE_Y - 0.6 - a * 17 * (1 - wind * 0.55)) * K + UP
          const rad = (0.5 + a * 2.5) * K
          const x0 = Math.max(0, Math.floor(px - rad))
          const x1 = Math.min(CW - 1, px + rad)
          for (let y = Math.max(0, Math.floor(py - rad)); y <= py + rad; y++)
            for (let x = x0; x <= x1; x++) {
              if ((x - px) ** 2 + (y - py) ** 2 > rad * rad) continue
              const i = y * CW + x
              if ((mat[i]) < M.WALL) tone[i] = (tone[i]) + (1 - a) * 0.6 * smoke
            }
        }

      // Mist lies on the far shore. Where it lies is kept from
      // buildStatic; only its drift is new each hour.
      if (mist > 0.02) {
        const mistDrift = (day.from + h) * 5
        const mistField = fbmField(
          (uxOf[0] + mistDrift) / 12,
          (uxOf[CW - 1] + mistDrift) / 12,
          uyOf[52 * K + UP] / 2.5,
          uyOf[WATER - 1] / 2.5,
        )
        for (let y = 52 * K + UP; y < WATER; y++) {
          const uy = uyOf[y]
          for (let x = 0; x < CW; x++) {
            const i = y * CW + x
            if ((mat[i]) > M.TREE) continue
            const ux = uxOf[x]
            const n = 0.55 + 0.6 * mistField((ux + mistDrift) / 12, uy / 2.5)
            const lie = mistBase[i] * n * mist
            tone[i] = lerp(tone[i], mistTone, clamp(lie, 0, 0.9))
          }
        }
      }

      // Gusts: short streaks running sideways once the wind is well up
      // (about 8 m/s and more), kept faint so they read as air, not rain.
      // The motes below carry the wind the rest of the time.
      const gust = smooth(0.55, 0.8, wind) * Math.abs(windX)
      if (gust > 0.02) {
        const dir = Math.sign(windX)
        const span = CW + 32 * K
        const pn = Math.round(gusts.length * (0.35 + 0.65 * gust))
        for (let pi = 0; pi < pn; pi++) {
          const p = gusts[pi]
          const len = Math.round((3 + wind * 7) * p.len * K)
          const speed = (16 + wind * 44) * p.v * K
          const head = ((p.x * span + dir * t * speed) % span + span) % span - 16 * K
          const y = Math.round(p.y) + UP + Math.round(Math.sin(t * 2.1 + p.ph * 6.28) * K)
          if (y < 0 || y >= WATER) continue
          // Each gust breathes in and out along its run.
          const breathe = 0.55 + 0.45 * Math.sin(t * 1.7 + p.ph * 12.56)
          for (let j = 0; j < len; j++) {
            const x = Math.round(head - dir * j)
            if (x < 0 || x >= CW) continue
            const i = y * CW + x
            if ((mat[i]) > M.TREE) continue
            const fade = 1 - j / len
            tone[i] = tone[i] + (2.6 - tone[i]) * 0.22 * gust * breathe * fade
          }
        }
      }

      // The lake.
      const bySun = sun.up && daylight > 0.3
      const lightX = bySun ? sun.x : moon.x
      const lightK = bySun ? daylight * skyOn * glitter : moon.up ? night * 0.95 * (1 - sto) : 0
      for (let y = WATER; y < SH; y++) {
        const n = y - WATER // rows of cells
        const d = n / K
        const u = n / (SH - WATER)
        const amp = (0.4 + d * 0.085) * (1 + wind * 0.9)
        const row = n + (Math.floor(t * 2.5 + 1e-6) % 24)
        const wob =
          Math.sin(d * 1.15 + t * 5.235) * 0.6 +
          Math.sin(d * 0.47 - t * 2.618 + 1) * 0.9 +
          Math.sin(n * 1.9 + t * 5.235) * 0.45
        // The reflection is squeezed, so the whole sky fits.
        const sy = clamp(WATER - 1 - Math.round(n * 1.55), 0, WATER - 1)
        for (let x = 0; x < CW; x++) {
          const i = y * CW + x
          if ((mat[i]) !== M.WATER) {
            tone[i] = (base[i]) * lerp(1, 0.6, night)
            continue
          }
          const ux = uxOf[x]
          const chop =
            Math.sin(ux * 0.33 + d * 0.9 + t * 2.618) * 0.5 +
            Math.sin(ux * 0.17 - d * 0.6 - t * 5.235) * 0.5
          const sx = clamp(Math.round(x + (wob + chop * 0.9) * amp * K), 0, CW - 1)
          let o = tone[sy * CW + sx]
          // Calm reflections near the shore, broken towards us.
          o = lerp(o, lerp(horizon, top, u), 0.16 + u * 0.14) - 0.22 - u * 0.2
          // Glints: hair thin near the shore, longer and thicker towards us.
          const glint =
            noise(ux / (5 + u * 4) + row * 3.7, n * (0.8 - u * 0.35)) +
            Math.sin(d * 2.1 + ux * 0.05 + t * 2.618) * 0.12
          if (glint > 0.76 - wind * 0.1) o += 0.42 * (1 - rain * 0.7)
          else if (glint < 0.2) o -= 0.27 * (1 - rain * 0.7)
          // The light's broken path.
          if (lightK > 0.02) {
            const dx = Math.abs(ux - lightX + wob * 1.2) / (2.2 + d * 0.4)
            if (dx < 1.5) {
              const band = Math.sin(n * (1.9 - u * 0.5) - t * 5.235 + Math.sin(ux * 0.8 + d) * 1.2)
              const kk = (1.35 - dx) * lightK
              if ((band * 0.5 + 0.5) * kk > 0.36) o = Math.max(o, 2.1 + kk * 1.1)
            }
          }
          tone[i] = o + flash * 0.5
        }
      }

      moved.set(tone)
      Object.assign(kept, { day, h, flash, t })
    }

    // Rain rings on the water.
    if (rain > 0.02)
      for (let pi = 0, pn = Math.round(rings.length * rain); pi < pn; pi++) {
        const p = rings[pi]
        const cycle = Math.floor(rainT / p.per + p.ph)
        const a = (rainT / p.per + p.ph) % 1
        const cx = (p.x + cycle * 37) % (CW / K)
        const near = (p.y - SHORE) / 34
        const rx = (0.8 + a * (2.2 + near * 6)) * K
        const ry = rx * (0.26 + near * 0.1)
        const steps = Math.ceil(rx * 5)
        for (let q = 0; q < steps; q++) {
          const an = (q / steps) * Math.PI * 2
          const x = Math.round(cx * K + Math.cos(an) * rx)
          const y = Math.round(p.y * K + Math.sin(an) * ry) + UP
          if (x < 0 || x >= CW || y < WATER + 2 || y >= SH) continue
          const i = y * CW + x
          if ((mat[i]) === M.WATER) tone[i] = Math.max(tone[i], 3.2 - a * 1.5)
        }
        if (a < 0.2) {
          const x = Math.round(clamp(cx * K, 1, CW - 2))
          const y = Math.round(p.y * K) + UP - (a < 0.1 ? 4 : 2)
          tone[y * CW + x] = 3
          tone[(y + 1) * CW + x] = 3
          tone[(y + 1) * CW + x + (a < 0.1 ? 1 : -1)] = 2.6
        }
      }

    // The rowing boat, tugging at its mooring.
    const by = WATER + 8 * K + (Math.max(rain, wind) > 0.4 && Math.sin(t * 5.235) > 0 ? 1 : 0)
    const bx = X0 + 51 * K
    const wood = lerp(2.9, 1.5, Math.max(night, sto * 0.6))
    const parts= {
      h: wood,
      m: wood * 0.55,
      s: wood * 0.75,
      k: 0.2,
      L: lerp(2.6, 1.3, night),
      R: lerp(2.6, 1.3, night),
    }
    BOAT.forEach((line, j) => {
      for (let k = 0; k < line.length; k++) {
        const part = parts[line[k] ]
        if (part !== undefined) tone[(by + j) * CW + bx + k] = part
      }
    })
    for (let j = 0; j < 3; j++)
      for (let k = 4 + j; k < 22 - j; k++) {
        const sway = Math.round(Math.sin(t * 5.235 + k * 0.5 + j) * 1.2)
        const i = (by + 6 + j) * CW + bx + k + sway
        if (j < 2 || k % 3) tone[i] = Math.min(tone[i], 0.5 + j * 0.3)
      }

    // The reeds in front, bent by the wind. Each stem keeps its root and
    // its old lean; the wind adds a lean of its own, downwind, growing
    // with the square of the height so the tip travels furthest, and a
    // sway on top whose phase runs along the bank, so a gust is seen
    // travelling through the grass. Both vanish at no wind, and the
    // stems land where they always did. A north or south wind bends
    // nothing sideways. Taller stems bend more; the bulrush heads ride
    // on their tips.
    for (const i of reedCells) reedMask[i] = 0
    reedCells.length = 0
    const reedSet = (cx, y) => {
      const x = cx + X0
      if (x < 0 || x >= CW || y < 0 || y >= SH) return
      const i = y * CW + x
      if (!reedMask[i]) {
        reedMask[i] = 1
        reedCells.push(i)
      }
    }
    const bend = wind * windX
    for (const reed of reeds) {
      const uh = reed.h / K
      // The gust breathing along the bank, and the stem's own sway.
      const gust = 0.78 + 0.22 * Math.sin(t * 0.9 - reed.u * 0.07)
      const sway =
        Math.sin(t * (1.7 + wind * 2.4) - reed.u * 0.32 + reed.ph) *
        bend *
        (0.35 + uh * 0.14)
      const extra = bend * gust * (1.6 + uh * 0.5) + sway
      const lean = reed.lean + extra
      for (let j = -1; j < reed.h; j++) {
        const xx = Math.round((reed.u + lean * (Math.max(0, j) / reed.h) ** 2) * K)
        reedSet(xx, reed.y0 - j)
        if (j < reed.h * reed.thick) reedSet(xx + 1, reed.y0 - j)
      }
      if (reed.head) {
        const tx = Math.round((reed.u + lean) * K)
        const ty = reed.y0 - reed.h
        for (let j = 0; j < 10; j++)
          for (let k = -1; k < 2; k++) if (k === 0 || (j > 0 && j < 9)) reedSet(tx + k, ty + j)
        for (let j = 1; j < 4; j++) reedSet(tx, ty - j)
      }
    }

    // To ink. The ramp is tightened round each ink, so flats stay flat.
    for (let y = 0; y < SH; y++) {
      const screenRow = (y & 7) * 8
      for (let x = 0; x < CW; x++) {
        const i = y * CW + x
        if (bank[i] || reedMask[i]) {
          // Snow settles on the bank and on the tips of the reeds.
          const open = settled > 0 && y > 0 && !(bank[i - CW] || reedMask[i - CW])
          idx[i] = open && settled * 0.9 > BAYER[screenRow + (x & 7)] ? (night > 0.5 ? 2 : 3) : 0
          continue
        }
        const v = clamp(tone[i], 0, 3)
        const f = Math.floor(v)
        const fr = clamp((v - f - 0.06) / 0.88, 0, 1)
        idx[i] = Math.min(3, f + (fr > BAYER[screenRow + (x & 7)] ? 1 : 0))
      }
    }

    // Nothing falls over the type: the place name on the left, the temperature on the right.
    const clear = (x) => (x < 66 * K ? 25 : x > CW - 46 * K ? 25 : 0) * K
    if (rain > 0.02)
      for (let pi = 0, pn = Math.round(drops.length * rain); pi < pn; pi++) {
        const p = drops[pi]
        const y = Math.floor((p.y + rainT * p.v) % SH)
        // The slant: calm rain leans as it always did, wind pushes it over.
        const slant = 0.34 - wind * windX * 0.55
        for (let j = 0; j < (p.near ? 11 : 6); j++) {
          const yy = y - j
          const xx = Math.round(p.x - 14 * K - yy * slant)
          if (yy < clear(xx) || yy >= SH - 1 || xx < 0 || xx >= CW) continue
          const i = yy * CW + xx
          if (!(bank[i] || reedMask[i])) idx[i] = Math.min(3, (idx[i]) + (p.near ? 2 : 1))
        }
      }
    if (snow > 0.02)
      for (let pi = 0, pn = Math.round(flakes.length * snow); pi < pn; pi++) {
        const p = flakes[pi]
        const y = Math.floor((p.y + t * p.v) % SH)
        // Flakes drift downwind as they fall.
        const drift = wind * windX * (10 + p.v * 1.6) * t
        const x = Math.round(((p.x + Math.sin(t * 1.3 + p.sway) * 5 + drift) % CW + CW) % CW)
        if (y < clear(x)) continue
        // The near ones are small crosses, the far ones a single cell.
        const size = p.size > 0.86 ? 3 : p.size > 0.5 ? 2 : 1
        for (let j = 0; j < size; j++)
          for (let k = 0; k < size; k++) {
            if (size === 3 && j !== 1 && k !== 1) continue
            if (y + j < SH - 1 && x + k < CW) idx[(y + j) * CW + x + k] = size === 1 ? 2 : 3
          }
      }

    // Motes on the wind: a few from about 3 m/s, more and faster as it
    // rises, bobbing as they go. Rain and snow already show the wind, so
    // the motes mostly stand down for them, and fog thins them out. A
    // north or south wind carries nothing sideways, so none show.
    const moteDt = moteT === null || t < moteT || t - moteT > 0.5 ? 0 : t - moteT
    moteT = t
    motePhase += moteDt * windX * (8 + wind * 48) * K
    const moteAmt =
      Math.pow(clamp((wind - 0.07) / 0.78, 0, 1), 0.8) *
      Math.abs(windX) *
      (1 - Math.max(rain, snow) * 0.85) *
      (1 - fog * 0.5)
    if (moteAmt > 0.01) {
      const dir = Math.sign(windX)
      const span = CW + 24
      for (let pi = 0, pn = Math.round(motes.length * moteAmt); pi < pn; pi++) {
        const p = motes[pi]
        const x = Math.round(((p.x * span + motePhase * p.v) % span + span) % span - 12)
        const y = Math.round(
          p.y * SH +
            Math.sin(t * p.bob + p.ph) * p.amp * (0.5 + wind) +
            Math.sin(t * 0.31 + p.ph * 2) * K,
        )
        if (y < clear(x) || y >= SH - 1 || x < -2 || x >= CW) continue
        // Stretched a little along the drift: a pair far off, three or
        // four nearer (the tail cell only in a stronger wind), and the
        // nearest a slim leaf that tips as it flutters. The head is the
        // brightest; the tail lifts the ink by one.
        const tip = Math.sin(t * 3 + p.ph * 3) > 0 ? 1 : -1
        const cells =
          p.size < 0.45
            ? [[0, 0], [-dir, 0, 1]]
            : p.size < 0.8
              ? [[0, 0], [-dir, 0], [-2 * dir, 0, 1], ...(wind > 0.65 ? [[-3 * dir, 0, 1]] : [])]
              : [[0, 0], [-dir, 0], [-2 * dir, tip], [-3 * dir, tip, 1]]
        for (const [dx, dy, lift] of cells) {
          const xx = x + dx, yy = y + dy
          if (xx < 0 || xx >= CW || yy < 0 || yy >= SH) continue
          const i = yy * CW + xx
          if (!(bank[i] || reedMask[i])) idx[i] = Math.min(3, (idx[i]) + (lift ?? (p.near ? 2 : 1)))
        }
      }
    }

    if (bolt)
      for (let q = 0; q < BOLT.length; q += 3)
        for (let k = 0; k < at(BOLT, q + 2); k++) idx[(at(BOLT, q + 1) + UP) * CW + X0 + at(BOLT, q) + k] = 3
  }

  return { idx, render }
}

/* -------------------------------------------------------------------------------------------------
 * The temperature strip under the land: a bar an hour, the hour on screen
 * riding over them as the sun or the moon (or what is falling). Restored
 * from the original component; the geometry is in cells, relative to the
 * composition's own left edge, and painter.js puts it on the canvas.
 * -----------------------------------------------------------------------------------------------*/

/** Where the first bar stands, the pitch and width of a bar, in cells. */
export const STRIP = { x0: 10 * K, pitch: 5 * K, bar: 3 * K };

/** How high an hour's bar rises, in units: the day's low is the floor. */
export function stripRise(temps) {
  const low = Math.min(...temps)
  const range = Math.max(14, Math.max(...temps) - low)
  return temps.map((temp) => ((temp - low) / range) * 12.04)
}

/**
 * The strip at hour `h` (fractional while it travels): 24 bars, each
 * { x, height, ink, falls } in cells, and the thumb { x, night, condition }
 * riding over the hour on screen. Bars near the thumb swell a little and
 * duck under it, as in the original.
 */
export function temperatureStrip(day, h) {
  const temps = day.hours.slice(0, day.bars).map((hour) => hour.temp)
  const rises = stripRise(temps)
  const thumbX = STRIP.x0 + STRIP.bar / 2 + clamp(h, 0, day.bars - 1) * STRIP.pitch
  const bars = temps.map((temp, i) => {
    const x = STRIP.x0 + STRIP.pitch * i
    const dist = (x + STRIP.bar / 2 - thumbX) / STRIP.pitch
    const swell = Math.exp(-dist * dist * 0.42) * 2.2
    const duck = clamp((Math.abs(dist) - 0.95) / 0.6, 0, 1)
    const condition = day.hours[i].condition
    return {
      x,
      height: Math.round(Math.max(2, 2.6 + rises[i] + swell) * duck * K),
      ink: i < h ? 2 : 1,
      falls: condition === "rain" || condition === "snow" || condition === "storm",
    }
  })
  const at = clamp(Math.round(h), 0, day.last)
  return {
    bars,
    thumb: {
      x: thumbX,
      night: nightAt(day.solar(clamp(h, 0, 23.999))),
      condition: day.hours[at].condition ?? "clear",
    },
  }
}

/* -------------------------------------------------------------------------------------------------
 * Words
 * -----------------------------------------------------------------------------------------------*/

export function hourLabel(h, clock) {
  const n = ((Math.round(h) % 24) + 24) % 24
  if (clock === 24) return `${String(n).padStart(2, "0")}:00`
  if (n === 0) return "Midnight"
  if (n === 12) return "Noon"
  return n < 12 ? `${n} am` : `${n - 12} pm`
}
function timeLabel(v, clock) {
  const m = Math.round(v * 60)
  const h = Math.floor(m / 60) % 24
  const mm = String(m % 60).padStart(2, "0")
  if (clock === 24) return `${String(h).padStart(2, "0")}:${mm}`
  return `${h % 12 || 12}:${mm} ${h < 12 ? "am" : "pm"}`
}

/** What an hour is like, in two or three words. */
export function conditionLabel(day, hour, clock) {
  const h = clamp(Math.round(hour), 0, day.last)
  const { label, condition = "clear", intensity: i = 0.75 } = day.hours[h]
  if (label) return label
  if (condition === "storm") return "Thunderstorm"
  if (condition === "rain") return i < 0.45 ? "Light rain" : i > 0.85 ? "Heavy rain" : "Rain"
  if (condition === "snow") return i < 0.45 ? "Light snow" : i > 0.85 ? "Heavy snow" : "Snow"
  if (condition === "fog") return h > 3 && h < 10 ? "Morning mist" : i < 0.5 ? "Mist" : "Fog"
  if (condition === "cloudy") return "Cloudy"
  if (condition === "wind") return "Windy"
  if (h <= day.sunset && h > day.sunset - 1.6) return `Sunset ${timeLabel(day.sunset, clock)}`
  if (condition === "partly-cloudy") return "Partly cloudy"
  if (nightAt(day.solar(h)) > 0.55) return "Clear night"
  return h < day.sunrise || h > day.sunset ? "Clear" : "Sunny"
}

/**
 * A WMO weather code, the kind most public forecasts send, as a condition and how
 * strong it is. Spread it into an hour: `{ temp, ...fromWeatherCode(code) }`.
 */
export function fromWeatherCode(code)

  {
  const is = (condition, intensity = 1) => ({ condition, intensity })
  if (code >= 95) return is("storm", code === 95 ? 0.8 : 1)
  if (code >= 85) return is("snow", code === 85 ? 0.5 : 1)
  if (code >= 80) return is("rain", code === 80 ? 0.5 : code === 81 ? 0.75 : 1)
  if (code >= 71) return is("snow", code === 73 ? 0.7 : code === 75 ? 1 : 0.4)
  if (code >= 61) return is("rain", code === 65 || code === 67 ? 1 : code === 63 ? 0.7 : 0.4)
  if (code >= 51) return is("rain", code === 55 || code === 57 ? 0.4 : code === 53 ? 0.3 : 0.2)
  if (code >= 45) return is("fog")
  if (code === 3) return is("cloudy")
  if (code === 2) return is("partly-cloudy")
  return is("clear")
}
