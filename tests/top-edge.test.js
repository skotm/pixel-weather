// The top band's colour following the sky (src/print/card.js).
//
// iOS takes the status-bar colour from the fixed .top-edge band, but
// does not re-sample it when the colour changes through a CSS
// variable, so the strip stayed blue over a red sky. The colour is
// therefore set on the element itself and the element is replaced
// (throttled) when it moves, which Safari samples again. The colour
// itself blends the old and new ink sets by how much of the top row
// the new inks' front has covered, instead of holding the old set
// whole until the wave completes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTopEdge, skyTopColour, topFrontShare } from '../src/print/card.js';

class FakeBand {
  constructor() { this.className = 'top-edge'; this.style = {}; this.replacedBy = null; }
  cloneNode() {
    const next = new FakeBand();
    next.className = this.className;
    next.style = { ...this.style };
    return next;
  }
  replaceWith(next) { this.replacedBy = next; }
}

function harness() {
  let clock = 0, pending = null;
  const band = new FakeBand();
  const edge = createTopEdge(band, {
    now: () => clock,
    schedule: fn => { pending = fn; return 1; },
    cancel: () => { pending = null; },
  });
  return {
    band, edge,
    tick(ms) { clock += ms; },
    runPending() { const fn = pending; pending = null; fn?.(); },
    get pending() { return pending; },
  };
}

test('the band gets its colour directly, on a fresh element', () => {
  const { band, edge } = harness();
  edge.paint([197, 84, 90]);
  // Replaced at once (first colour), wearing the colour inline — not
  // through a variable iOS would not re-read.
  assert.ok(band.replacedBy, 'first paint replaces the element');
  assert.equal(edge.element, band.replacedBy);
  assert.equal(edge.element.style.backgroundColor, 'rgb(197 84 90)');
});

test('a big move replaces the element again, throttled during a drag', () => {
  const { edge, tick, runPending } = harness();
  edge.paint([197, 84, 90]);
  const first = edge.element;
  // Immediately after, a big move is set directly (transition runs)
  // but does not replace yet; the trailing replacement lands it.
  edge.paint([79, 149, 133]);
  assert.equal(edge.element, first);
  assert.equal(first.style.backgroundColor, 'rgb(79 149 133)');
  runPending();
  assert.notEqual(edge.element, first);
  assert.equal(edge.element.style.backgroundColor, 'rgb(79 149 133)');
  // Past the throttle window, a big move replaces straight away.
  tick(200);
  const second = edge.element;
  edge.paint([21, 118, 168]);
  assert.notEqual(edge.element, second);
  assert.equal(edge.element.style.backgroundColor, 'rgb(21 118 168)');
});

test('small moves are set directly and still land by replacement', () => {
  const h = harness(); const { edge, runPending } = h;
  edge.paint([100, 100, 100]);
  const first = edge.element;
  edge.paint([103, 100, 100]); // under the gap: no replacement yet
  assert.equal(edge.element, first);
  assert.equal(first.style.backgroundColor, 'rgb(103 100 100)');
  // But the final colour is not left un-sampled: the trailing
  // replacement fires even though the move was small.
  assert.ok(h.pending, 'trailing replacement scheduled');
  runPending();
  assert.notEqual(edge.element, first);
  assert.equal(edge.element.style.backgroundColor, 'rgb(103 100 100)');
  // Painting the colour it already wears replaces nothing.
  const settled = edge.element;
  edge.paint([103, 100, 100]);
  assert.equal(edge.element, settled);
});

test('replacement keeps the class, so the translucent band stays translucent', () => {
  // The band's translucency is element opacity from the .top-edge
  // class (app.css), while the colour set inline stays opaque for
  // iOS to read. Replacing the element must carry the class over,
  // or the fresh element would lose the opacity (and the band's
  // size and position with it).
  const { edge, tick } = harness();
  edge.paint([197, 84, 90]);
  tick(200);
  edge.paint([21, 118, 168]);
  assert.equal(edge.element.className, 'top-edge');
  assert.equal(edge.element.style.backgroundColor, 'rgb(21 118 168)');
  assert.doesNotMatch(edge.element.style.backgroundColor, /rgba|\//);
});

test('the top colour blends old and new inks by the front share', () => {
  // Tone 1: the second ink whole. Old set red, new set teal.
  const P = {
    a: [[38, 48, 74], [197, 84, 90], [249, 164, 124], [255, 234, 196]],
    b: [[28, 64, 73], [79, 149, 133], [245, 195, 137], [255, 241, 203]],
    mix: [[33, 56, 74], [138, 117, 112], [247, 180, 131], [255, 238, 200]],
    tone: [1],
    wave: 0.5,
  };
  assert.deepEqual(skyTopColour(P, false, 0), [197, 84, 90]);
  assert.deepEqual(skyTopColour(P, false, 1), [79, 149, 133]);
  const mid = skyTopColour(P, false, 0.5);
  assert.deepEqual(mid, [138, 117, 112]);
  // Between tones it is the dither's average, not a step.
  const dithered = skyTopColour({ ...P, tone: [0.5] }, false, 0);
  assert.ok(dithered[0] > 38 && dithered[0] < 197, `dither average ${dithered}`);
});

test('the front reaches the top row gradually, not all at once', () => {
  const shape = { cells: 276, rows: 598, up: 253 }; // a tall phone
  assert.equal(topFrontShare({ wave: 0 }, shape, 8), 0);
  assert.equal(topFrontShare({ wave: 1 }, shape, 8), 1);
  const early = topFrontShare({ wave: 0.5 }, shape, 8);
  const late = topFrontShare({ wave: 0.65 }, shape, 8);
  assert.ok(early > 0 && early < late && late < 1, `shares ${early} ${late}`);
  // By the time the wave is nearly done the top row is nearly all new
  // inks — the band must not still be wearing the old colour whole.
  assert.ok(topFrontShare({ wave: 0.95 }, shape, 8) > 0.9);
});
