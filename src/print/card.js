// "Pixel weather" from chatcn (https://chatcn.dev/docs/components/pixel-weather),
// designed and built by Aaditya Chowdhury (@AadiChowdhury7), used in pixel-weather (ピクセル天気) under
// the chatcn License (https://chatcn.dev/docs/license): free to use and change
// inside an app; not open source, and not to be passed on as a component of its own.
// Here: its card without React, for src/app.js.
//
//   const card = mountCard(stage, { onHour })   stage: an element; the picture fills it, any shape: the scene as wide as
//                                               it is, its darkest ink running on under the hours (--card-foot: from where)
//   card.set({ location, hourly, sunrise, sunset, unit, clock, hour, from, snowed, before, after })
//                                               before, after: there's a day to go on to over midnight
//   card.destroy()
import { K, LAND, STRIP, conditionLabel, createDay, hourLabel, lightAt, paletteAt, screen } from './scene.js';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const css = c => `rgb(${c.join(' ')})`;

/** The composition's own width in cells: the narrowest the picture is. */
const CARD = 276;
/** Rows under the land, for the temperature strip, and the least they take in pixels while there's sky to spare. */
const FOOT = 64, FOOT_PX = 150;
/** The hours a pull across the whole window goes: with a finger, and with the mouse held still (as felt right by hand). */
const REACH = 15, HELD = 8;
/** The widest the scene is drawn. */
const WIDEST = 900;

/** One damped spring step. */
function spring(x, v, to, dt, k, c) {
  const speed = v + (-k * (x - to) - c * v) * dt
  return [x + speed * dt, speed]
}

/**
 * How fast the hand was going when it let go, in hours a second, from the
 * last stretch of the drag (`samples` of { t, from }). A hand that had
 * already stopped, or barely moved, counts as still.
 */
export function fingerVelocity(samples, now) {
  if (samples.length < 2) return 0;
  const lastSample = samples[samples.length - 1];
  if (now - lastSample.t > 90) return 0;
  const first = samples.find(sample => lastSample.t - sample.t <= 110) ?? lastSample;
  const dt = (lastSample.t - first.t) / 1000;
  if (dt < 0.02) return 0;
  return clamp((lastSample.from - first.from) / dt, -18, 18);
}

/**
 * Where a fling lands: the hour under the hand, carried on by its speed
 * for a short while, and never more than a few hours past it. The glide
 * spring then settles on the nearest whole hour, over midnight if the
 * next day is there to go to.
 */
export function flingTarget(target, velocity) {
  if (Math.abs(velocity) < 1.2) return target;
  return target + clamp(velocity * 0.18, -3.5, 3.5);
}

/**
 * How much of the picture's top row the new inks have reached, 0 to 1,
 * weighted toward the middle (where the status bar's island sits, and
 * where WebKit samples the band). This mirrors the front painter.js
 * rolls out from the light: the top row is not all old inks until the
 * wave completes — it flips cell by cell, the side near the light
 * first — so a band coloured by the old set alone stays the old colour
 * (a red strip over a teal sky, say) while the picture has moved on.
 */
export function topFrontShare(P, { cells, rows, up }, solarH) {
  if (P.wave <= 0) return 0;
  if (P.wave >= 1) return 1;
  const light = lightAt(solarH);
  const lx = Math.floor((cells - CARD) / 2) + light.x * K, ly = light.y * K + up;
  const low = Math.min(1, (LAND * 1.4) / rows) * 1.1, reach = P.wave * 1.4, narrow = (138 * K) / cells;
  const dy = (0 - ly) * low;
  let got = 0, all = 0;
  for (let x = 0; x < cells; x++) {
    const w = 1 - 0.5 * Math.abs(((x + 0.5) / cells) * 2 - 1);
    all += w;
    const dx = (x - lx) * narrow;
    if (reach - Math.hypot(dx, dy) / (170 * K) > screen(x >> 1, 0) * 0.4) got += w;
  }
  return got / all;
}

/**
 * The sky's top row as one colour: its tone sits between two inks and
 * is dithered from them, so the average is the blend (the dither's own
 * fraction, as scene.js ramps it), taken over the old and new ink sets
 * in the share the front has covered (`share`, topFrontShare). The
 * darkest ink is the mixed one either way, as painter.js paints it.
 */
export function skyTopColour(P, invert, share) {
  const topTone = clamp(P.tone[0], 0, 3), lo = Math.floor(topTone), hi = Math.min(3, lo + 1);
  const fr = clamp((topTone - lo - 0.06) / 0.88, 0, 1);
  const of = inks => {
    const set = inks.map((c, k) => (k === 0 ? P.mix[0] : c));
    const at = k => set[invert ? 3 - k : k];
    return at(lo).map((v, i) => lerp(v, at(hi)[i], fr));
  };
  const a = of(P.a), b = of(P.b);
  return a.map((v, i) => Math.round(lerp(v, b[i], clamp(share, 0, 1))));
}

const colourGap = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

/**
 * Paints the installed PWA's top band (app.css .top-edge) the sky's top
 * colour, in the way iOS actually re-reads it. WebKit takes the
 * status-bar colour from that fixed band, but a colour change that
 * arrives through a CSS variable is not re-sampled — the strip stays
 * the colour it first sampled while the sky moves on. So the colour is
 * set on the element itself, and when it has moved enough the element
 * is replaced with a fresh one already wearing the new colour, which
 * Safari samples again. Replacing every frame of a drag would be
 * wasteful (and might flicker the blur back), so replacements are
 * throttled: at most one per `every` ms and only once the colour has
 * moved `gap` or more; smaller moves are set directly (the band's
 * background transition then runs, which iOS also reads frame by
 * frame), and a trailing replacement lands the final colour once the
 * hand stops, so the strip never settles on a stale one.
 */
export function createTopEdge(band, {
  every = 120, gap = 8,
  now = () => performance.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = id => clearTimeout(id),
} = {}) {
  let el = band, shown = null, target = null, replacedAt = -Infinity, timer = 0;
  function replace(colour) {
    const next = el.cloneNode(false);
    next.style.backgroundColor = css(colour);
    el.replaceWith(next);
    el = next;
    shown = colour;
    replacedAt = now();
    if (timer) { cancel(timer); timer = 0; }
  }
  return {
    get element() { return el; },
    paint(colour) {
      if (!el || !colour) return;
      target = colour;
      if (shown && colourGap(colour, shown) === 0) { el.style.backgroundColor = css(colour); return; }
      if (!shown || (colourGap(colour, shown) >= gap && now() - replacedAt >= every)) { replace(colour); return; }
      el.style.backgroundColor = css(colour);
      if (!timer) timer = schedule(() => {
        timer = 0;
        if (target && shown && colourGap(target, shown) > 0) replace(target);
      }, every);
    },
    destroy() { if (timer) { cancel(timer); timer = 0; } },
  };
}

export function mountCard(stage, { onHour = () => {} } = {}) { // onHour(hour, days): picked by hand, `days` past the day shown
  stage.insertAdjacentHTML('beforeend', `<canvas class="picture" aria-hidden="true"></canvas>
    <div class="card" role="slider" tabindex="0" aria-label="Hour of the day" aria-valuemin="0">
      <div class="card-words"><div class="card-line"><span class="card-place"></span> · <span class="card-hour"></span></div><div class="card-sky"></div></div><div class="card-temp"></div>
      <div class="card-axis" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span></div>
    </div>`);
  const $ = selector => stage.querySelector(selector);
  const card = $('.card'), hourEl = $('.card-hour'), tempEl = $('.card-temp'), placeEl = $('.card-place'), skyEl = $('.card-sky');
  const picture = $('.picture');
  // The picture is painted off this thread: a frame asked for once the last is done, always the newest.
  const painter = new Worker(new URL('./painter.js', import.meta.url), { type: 'module' });
  const paper = picture.transferControlToOffscreen();
  painter.postMessage({ canvas: paper }, [paper]);
  let painting = false, wanted = null;
  function paint(frame) {
    if (painting) { wanted = frame; return; }
    painting = true;
    painter.postMessage({ frame });
  }
  painter.onmessage = ({ data: { drawn: size, tint, skyTop } }) => {
    // Its place on the page moves with what's on it.
    Object.assign(picture.style, { width: `${size.cells * size.cell}px`, height: `${size.rows * size.cell}px` });
    // The words, the hours and the days change colour with it, not before.
    // The band's colour is the top row as painted (painter.js), which
    // can move even when the palette's own colours have not.
    const colours = skyTop ? [...tint.slice(0, 5), skyTop] : tint;
    if (colours.join() !== inked) { recolour(colours); wake(); }
    painting = false;
    if (wanted) { const next = wanted; wanted = null; paint(next); }
  };
  const calmer = matchMedia('(prefers-reduced-motion: reduce)');
  // The top band iOS takes the status-bar colour from (createTopEdge).
  const topEdge = createTopEdge(document.querySelector('.top-edge'));
  let cell = 0, scale = 0, shape = { cells: CARD, rows: LAND, up: 0 };
  const start = performance.now();
  const s = { h: 0, v: 0, target: 0, mode: 'rest', told: 0 };

  let day = null, given = null, frame = 0, timer = 0, gone = false;
  let last = start, owed = 0, calm = start, struck = -Infinity;
  let drawn = '', inked = '', said = '';

  function measure() {
    const w = stage.clientWidth, h = stage.clientHeight;
    // In a PWA the picture runs under the home bar; the strip and the
    // source line must not. The scene still fills the whole height —
    // ending it short left a visible band — but the strip sits a
    // safe-area higher, with dark ground under it (painter.js).
    const safeBottom = parseFloat(getComputedStyle(stage).getPropertyValue('--safe-bottom')) || 0;
    const hSafe = Math.max(0, h - safeBottom);
    // As big as the composition fits, or bigger, so the scene never has to be wider than it's drawn.
    cell = Math.max(Math.min(w / CARD, hSafe / (LAND + FOOT)), w / WIDEST);
    if (!cell) return;
    const cells = Math.min(WIDEST, Math.max(CARD, Math.ceil(w / cell - 0.01)));
    // Height to spare is more sky.
    const footExtra = Math.round(safeBottom / cell);
    const tall = h / cell, tallSafe = hSafe / cell;
    const foot = Math.max(FOOT, Math.min(FOOT_PX / cell, tallSafe - LAND)) + footExtra;
    const up = Math.max(0, Math.floor(tall - LAND - foot)), rows = Math.ceil(Math.max(up + LAND, tall));
    drawn = '';
    // A whole number of device pixels to a cell: the print then goes up
    // in one hard-edged step (print.js) instead of up past the screen
    // and back down, and the compositor takes the last fraction. At a
    // phone's size that is 4 where it was 4.27, and the dither reads
    // the same.
    scale = Math.max(1, Math.round(cell * Math.min(4, devicePixelRatio || 1)));
    shape = { cells, rows, up };
    painter.postMessage({ size: { cells, rows, up, cell, scale, footExtra } });
    stage.style.setProperty('--card-foot', `${(up + LAND) * cell}px`);
    stage.style.setProperty('--cell', `${cell}px`);
    // The strip's base and where its first bar stands, for the axis labels.
    const x0 = Math.floor((cells - CARD) / 2);
    stage.style.setProperty('--strip-base', `${38 * cell}px`);
    stage.style.setProperty('--strip-x', `${(x0 + STRIP.x0 + STRIP.bar / 2) * cell}px`);
    stage.style.setProperty('--strip-pitch', `${STRIP.pitch * cell}px`);
  }

  /** The hour on its springs, `now`; true while it's moving. */
  /** The hours there are to go to: past midnight where there's a day. */
  const low = () => (given.before ? -Infinity : 0), high = () => (given.after ? Infinity : day.bars - 1);

  /** Over midnight: the hour goes on in the next day, or the one before. */
  function turn() {
    // Only on the way there: a glide ends a hair past its hour.
    const by = s.h >= 24 && s.target >= 24 && given.after ? 1 : s.h < 0 && s.target < 0 && given.before ? -1 : 0;
    if (!by) return;
    s.h -= by * 24;
    s.target -= by * 24;
    from -= by * 24;
    s.told = clamp(Math.round(s.target), 0, day.bars - 1);
    onHour(s.told, by); // gives the card that day (set)
  }

  function move(now) {
    owed += Math.min(0.06, Math.max(0, now - last) / 1000);
    last = now;
    const held = s.mode === 'drag';
    if (calmer.matches) {
      owed = 0;
      s.h = clamp(s.target, low(), high());
      s.v = 0;
      if (!held) s.mode = 'rest';
      return false;
    }
    const DT = 1 / 240;
    for (; owed >= DT; owed -= DT) {
      // Stiff enough to stay under the finger: the lag is c/k of a second
      // of travel, about 23ms, so the picture does not trail the hand.
      if (held) [s.h, s.v] = spring(s.h, s.v, s.target, DT, 6500, 150);
      else if (s.mode === 'glide') {
        [s.h, s.v] = spring(s.h, s.v, s.target, DT, 130, 22);
        if (Math.abs(s.h - s.target) < 0.006 && Math.abs(s.v) < 0.05) { s.h = s.target; s.v = 0; s.mode = 'rest'; }
      }
    }
    return s.mode !== 'rest';
  }

  function recolour(tint) {
    inked = tint.join();
    // The sixth colour is the sky's top row averaged over its dither
    // (--sky-top-px): the band at the very top of an installed PWA
    // (app.css .top-edge) and the status-bar strip iOS paints from it
    // take it, so they read as the sky running on, not as a seam.
    const names = ['--ink-0-px', '--ink-1-px', '--ink-2-px', '--ink-3-px', '--sky-px', '--sky-top-px'];
    // The band itself gets the colour directly, and is replaced when
    // it moves: through the variable alone iOS does not re-sample it.
    topEdge.paint(tint[5]);
    tint.forEach((c, k) => {
      const name = names[k];
      stage.style.setProperty(name, css(c));
      // On :root too, so the page behind the picture (app.css) is the
      // picture's darkest ink: if the height ever falls short of the
      // screen, what shows under it is the ground running on.
      document.documentElement.style.setProperty(name, css(c));
    });
  }

  function draw(now) {
    if (!cell) return;
    const still = calmer.matches, h = clamp(s.h, 0, 23.999), levels = day.levels(h);
    // Lightning, once a storm has been held for a moment.
    if (still || levels.bolt < 0.8 || levels.rain <= 0.5 || Math.abs(s.v) > 1.5) calm = now;
    else if (now - calm > 380 && now - struck > 4600) struck = now;
    const since = now - struck;
    const invert = since < 85 || (since >= 150 && since < 270);
    const flash = since < 270 ? 0.9 : Math.max(0, 0.9 * Math.exp((270 - since) / 190) - 0.02);
    // The world moves in steps, 12 a second, like the print it is. Rain falls in 24.
    const seconds = still ? 0 : (now - start) / 1000;
    const t = Math.floor(seconds * 12 + 0.001) / 12, rainT = levels.rain > 0.02 ? Math.floor(seconds * 24 + 0.001) / 24 : 0;
    const sign = [h, t, rainT, flash, scale].join('|');
    // The four inks, and what the words stand on: unseen on the sky, an edge where the sun or a cloud passes.
    const P = paletteAt(day, h), sky = P.tone[0] < 0.5 ? 0 : 1;
    // The top row's average colour, for the band at the very top:
    // the new inks roll out from the light (painter.js) and reach the
    // top row cell by cell, so it is the old and new sets blended by
    // how much of that row the front has covered — not the old set
    // whole until the wave completes, which left the band the old
    // colour over a sky that had already changed.
    const skyTop = skyTopColour(P, invert, topFrontShare(P, shape, day.solar(h)));
    if (sign !== drawn) paint({ h, t, rainT, flash, bolt: since < 400, invert, tint: [...(invert ? [3, 2, 1, 0, sky].map(k => P.mix[k]).with(4, P.mix[3 - sky]) : [0, 1, 2, 3, sky].map(k => P.mix[k])), skyTop] });
    drawn = sign;
    if (!inked) return;

    const hours = hourLabel(h, given.clock), like = conditionLabel(day, h, given.clock);
    const degrees = Math.round(day.temp(clamp(h, 0, day.bars - 1))) || 0;
    const words = `${hours}, ${degrees} degrees, ${like}`;
    if (words !== said) {
      said = words;
      hourEl.textContent = hours;
      skyEl.textContent = like;
      tempEl.textContent = `${degrees}°`;
      card.setAttribute('aria-valuenow', clamp(Math.round(h), 0, day.bars - 1));
      card.setAttribute('aria-valuetext', words);
    }
  }

  // Every frame while the hour moves; at rest only as often as the picture does (12 a second, 24 in the rain).
  function run(now) {
    frame = 0;
    if (gone || !day || !cell) return;
    const moving = move(now) || now - struck < 1100;
    turn();
    draw(now);
    if (moving) frame = requestAnimationFrame(run);
    else if (!calmer.matches) timer = setTimeout(() => { frame = requestAnimationFrame(run); }, day.levels(clamp(s.h, 0, 23.999)).rain > 0.02 ? 34 : 75);
  }
  function wake() {
    clearTimeout(timer);
    frame ||= requestAnimationFrame(run);
  }

  /** Sends the hour somewhere: under the hand, or gliding there. */
  function travel(to, mode, byHand) {
    s.target = mode === 'glide' ? clamp(Math.round(to), low(), high()) : to;
    s.mode = mode;
    const whole = clamp(Math.round(to), 0, day.bars - 1);
    if (byHand && whole !== s.told) onHour(whole, 0);
    s.told = whole;
    wake();
  }

  // ── The hand ──
  let touch = null, holder = null;
  // From wherever it's taken hold of: the window's width is REACH hours. A mouse is held where it is
  // once it moves (pointer lock), so there's no edge to run into.
  let from = 0, at = 0, moved = 0;
  // Where the hand has just been, for the fling when it lets go.
  let samples = [];
  const locked = () => document.pointerLockElement === card;
  const under = event => {
    const by = locked() ? event.movementX : event.clientX - at;
    at = event.clientX;
    moved += Math.abs(by);
    from += (by / card.clientWidth) * (locked() ? HELD : REACH);
    samples.push({ t: event.timeStamp, from });
    while (samples.length > 2 && event.timeStamp - samples[0].t > 140) samples.shift();
    if (moved > 3 && !asked && event.pointerType === 'mouse') lock();
    // Past either end it follows a quarter of the way.
    return from < low() ? from * 0.25 : from > high() ? high() + (from - high()) * 0.25 : from;
  };
  let asked = false;
  async function lock() {
    asked = true;
    try { await card.requestPointerLock(); } catch { /* it drags to the edges, as a finger does */ }
    if (holder === null && locked()) document.exitPointerLock();
  }
  function grab(event) {
    touch = null;
    holder = event.pointerId;
    from = s.h;
    at = event.clientX;
    moved = 0;
    samples = [{ t: event.timeStamp, from }];
    asked = false;
    card.setPointerCapture(event.pointerId);
    travel(under(event), 'drag', true);
  }
  function release(event, fling = true) {
    touch = holder = null;
    if (locked()) document.exitPointerLock();
    if (s.mode !== 'drag') return;
    // Let go mid-swipe and the hour carries on with the hand's speed,
    // settling on a whole hour; let go still and it settles where it is.
    // A cancelled pointer, and reduced motion, never fling.
    const velocity = fling && !calmer.matches
      ? fingerVelocity(samples, event?.timeStamp ?? performance.now())
      : 0;
    if (velocity) s.v = clamp(velocity, -12, 12);
    travel(flingTarget(s.target, velocity), 'glide', true);
    // Flung against an end with no day past it: soften the bounce back.
    if ((s.target <= low() && s.v < 0) || (s.target >= high() && s.v > 0)) s.v *= 0.35;
  }
  const letGo = event => {
    if (event.pointerId === (touch?.id ?? holder)) release(event, event.type !== 'pointercancel');
  };
  card.addEventListener('pointerdown', event => {
    if (!day || event.button !== 0) return;
    if (s.mode === 'drag') release(event, false);
    // A finger may be starting to scroll the page.
    if (event.pointerType === 'touch') touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    else grab(event);
  });
  card.addEventListener('pointermove', event => {
    if (touch) {
      const dx = Math.abs(event.clientX - touch.x);
      if (event.pointerId === touch.id && dx > 8 && dx > Math.abs(event.clientY - touch.y)) grab(event);
      return;
    }
    if (s.mode !== 'drag' || event.pointerId !== holder) return;
    // Every sample the browser folded into this move (Safari 18.2 and
    // later, and the other engines), so a fast swipe is followed at the
    // hand's own rate and its speed is the hand's, not the frame's.
    const folded = event.getCoalescedEvents?.() ?? [];
    let to = s.target;
    for (const sample of folded.length ? folded : [event]) to = under(sample);
    travel(to, 'drag', true);
  });
  for (const name of ['pointerup', 'pointercancel']) card.addEventListener(name, letGo);
  // Taken for the lock, the capture is lost without being let go of.
  card.addEventListener('lostpointercapture', event => { if (!asked) letGo(event); });
  const unlocked = () => { if (!locked()) release(); };
  document.addEventListener('pointerlockchange', unlocked);
  // The wheel: an hour a notch.
  let rolled = 0;
  card.addEventListener('wheel', event => {
    if (!day || event.ctrlKey || s.mode === 'drag') return;
    event.preventDefault();
    rolled += event.deltaY + event.deltaX;
    const by = Math.trunc(rolled / 60);
    if (!by) return;
    rolled = 0;
    travel(s.target + Math.sign(by), 'glide', true);
  }, { passive: false });
  card.addEventListener('keydown', event => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 3, PageDown: -3, Home: -s.target, End: day?.bars - 1 - s.target }[event.key];
    if (!by || !day) return;
    event.preventDefault();
    travel(s.target + by, 'glide', true);
  });

  const observer = new ResizeObserver(() => { measure(); wake(); });
  observer.observe(stage);
  measure();
  return {
    set(next) {
      const key = JSON.stringify([next.hourly, next.sunrise, next.sunset, next.unit, next.from, next.snowed]);
      const fresh = !day;
      if (key !== given?.key) {
        day = createDay(next.hourly, next);
        painter.postMessage({ hourly: next.hourly, options: { sunrise: next.sunrise, sunset: next.sunset, unit: next.unit, from: next.from, snowed: next.snowed } });
        wanted = null; // a frame of the day before
        card.setAttribute('aria-valuemax', day.bars - 1);
        drawn = '';
      }
      if (next.clock !== given?.clock) {
        said = '';
        drawn = '';
      }
      given = { ...next, key };
      placeEl.textContent = next.location;
      if (fresh) { s.h = s.target = s.told = clamp(next.hour, 0, day.bars - 1); }
      else if (s.mode !== 'drag' && Math.round(s.target) !== next.hour) travel(next.hour, 'glide', false);
      wake();
    },
    destroy() { gone = true; topEdge.destroy(); cancelAnimationFrame(frame); clearTimeout(timer); observer.disconnect(); document.removeEventListener('pointerlockchange', unlocked); painter.terminate(); },
  };
}
