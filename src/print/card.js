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
import { K, LAND, conditionLabel, createDay, hourLabel, paletteAt } from './scene.js';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const css = c => `rgb(${c.join(' ')})`;

/** The composition's own width in cells: the narrowest the picture is. */
const CARD = 276;
/** Rows under the land, for the days, and the least they take in pixels while there's sky to spare. */
const FOOT = 50, FOOT_PX = 118;
/** The hours a pull across the whole window goes: with a finger, and with the mouse held still (as felt right by hand). */
const REACH = 15, HELD = 8;
/** The widest the scene is drawn. */
const WIDEST = 900;

/** One damped spring step. */
function spring(x, v, to, dt, k, c) {
  const speed = v + (-k * (x - to) - c * v) * dt
  return [x + speed * dt, speed]
}

export function mountCard(stage, { onHour = () => {} } = {}) { // onHour(hour, days): picked by hand, `days` past the day shown
  stage.insertAdjacentHTML('beforeend', `<canvas class="picture" aria-hidden="true"></canvas>
    <div class="card" role="slider" tabindex="0" aria-label="Hour of the day" aria-valuemin="0">
      <div class="card-words"><div class="card-line"><span class="card-place"></span> · <span class="card-hour"></span></div><div class="card-sky"></div></div><div class="card-temp"></div>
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
  painter.onmessage = ({ data: { drawn: size, tint } }) => {
    // Its place on the page moves with what's on it.
    Object.assign(picture.style, { width: `${size.cells * size.cell}px`, height: `${size.rows * size.cell}px` });
    // The words, the hours and the days change colour with it, not before.
    if (tint.join() !== inked) { recolour(tint); wake(); }
    painting = false;
    if (wanted) { const next = wanted; wanted = null; paint(next); }
  };
  const calmer = matchMedia('(prefers-reduced-motion: reduce)');
  let cell = 0, scale = 0;
  const start = performance.now();
  const s = { h: 0, v: 0, target: 0, mode: 'rest', told: 0 };

  let day = null, given = null, frame = 0, timer = 0, gone = false;
  let last = start, owed = 0, calm = start, struck = -Infinity;
  let drawn = '', inked = '', said = '';

  function measure() {
    const w = stage.clientWidth, h = stage.clientHeight;
    // As big as the composition fits, or bigger, so the scene never has to be wider than it's drawn.
    cell = Math.max(Math.min(w / CARD, h / (LAND + FOOT)), w / WIDEST);
    if (!cell) return;
    const cells = Math.min(WIDEST, Math.max(CARD, Math.ceil(w / cell - 0.01)));
    // Height to spare is more sky.
    const tall = h / cell, foot = Math.max(FOOT, Math.min(FOOT_PX / cell, tall - LAND));
    const up = Math.max(0, Math.floor(tall - LAND - foot)), rows = Math.ceil(Math.max(up + LAND, tall));
    drawn = '';
    scale = cell * Math.min(4, devicePixelRatio || 1);
    painter.postMessage({ size: { cells, rows, up, cell, scale } });
    stage.style.setProperty('--card-foot', `${(up + LAND) * cell}px`);
    stage.style.setProperty('--cell', `${cell}px`);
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
      if (held) [s.h, s.v] = spring(s.h, s.v, s.target, DT, 3000, 105);
      else if (s.mode === 'glide') {
        [s.h, s.v] = spring(s.h, s.v, s.target, DT, 130, 22);
        if (Math.abs(s.h - s.target) < 0.006 && Math.abs(s.v) < 0.05) { s.h = s.target; s.v = 0; s.mode = 'rest'; }
      }
    }
    return s.mode !== 'rest';
  }

  function recolour(tint) {
    inked = tint.join();
    tint.forEach((c, k) => stage.style.setProperty(k < 4 ? `--ink-${k}-px` : '--sky-px', css(c)));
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
    if (sign !== drawn) paint({ h, t, rainT, flash, bolt: since < 400, invert, tint: invert ? [3, 2, 1, 0, sky].map(k => P.mix[k]).with(4, P.mix[3 - sky]) : [0, 1, 2, 3, sky].map(k => P.mix[k]) });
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
  const locked = () => document.pointerLockElement === card;
  const under = event => {
    const by = locked() ? event.movementX : event.clientX - at;
    at = event.clientX;
    moved += Math.abs(by);
    from += (by / card.clientWidth) * (locked() ? HELD : REACH);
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
    asked = false;
    card.setPointerCapture(event.pointerId);
    travel(under(event), 'drag', true);
  }
  function release() {
    touch = holder = null;
    if (locked()) document.exitPointerLock();
    if (s.mode !== 'drag') return;
    travel(s.target, 'glide', true);
  }
  const letGo = event => { if (event.pointerId === (touch?.id ?? holder)) release(); };
  card.addEventListener('pointerdown', event => {
    if (!day || event.button !== 0) return;
    if (s.mode === 'drag') release();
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
    travel(under(event), 'drag', true);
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
    destroy() { gone = true; cancelAnimationFrame(frame); clearTimeout(timer); observer.disconnect(); document.removeEventListener('pointerlockchange', unlocked); painter.terminate(); },
  };
}
