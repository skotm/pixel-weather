// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// The picture, cell for cell: golden hashes of the ink index array, taken
// before the drag-speed work (static fields, storm-bank skipping, fbm
// grids). Optimising src/print/scene.js must not change a single cell, so
// these hashes pin the output across weather, hours and window shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createDay, createScene, paletteAt, widen } from '../src/print/scene.js';
import { fingerVelocity, flingTarget } from '../src/print/card.js';

const GOLDEN = {
    '276x180 clear 0': '847f985200a30eae',
    '276x180 clear 6.8': '37f9c9ef2caf701c',
    '276x180 clear 12': '5b3fea6dffaa9dbd',
    '276x180 clear 18.1': 'da18772ed0b74d6f',
    '276x180 clear 21.44': '69b8fe2e5746f37d',
    '276x180 partly-cloudy 0': 'e625b64101f40371',
    '276x180 partly-cloudy 6.8': 'e935b01567ce994f',
    '276x180 partly-cloudy 12': 'd0c0b02ebe708698',
    '276x180 partly-cloudy 18.1': 'c47b6850c32e2e6c',
    '276x180 partly-cloudy 21.44': 'aa55d1dede4e881d',
    '276x180 cloudy 0': 'c44d07537384b978',
    '276x180 cloudy 6.8': '9db261bf2fd25f64',
    '276x180 cloudy 12': '2041b3912488cb96',
    '276x180 cloudy 18.1': 'aa7ca32ea4aa8e1a',
    '276x180 cloudy 21.44': 'a7849dbc6db3d3c4',
    '276x180 rain 0': '9730821e9b49f5fe',
    '276x180 rain 6.8': 'aa4fda77c471b601',
    '276x180 rain 12': 'f984546a3ce2e01a',
    '276x180 rain 18.1': 'efe16710fa2cdb82',
    '276x180 rain 21.44': 'a8fb8cd2d2dfd276',
    '276x180 snow 0': 'a3a6a785a407341d',
    '276x180 snow 6.8': '3eeacd489aa1269c',
    '276x180 snow 12': 'ea133edde2140678',
    '276x180 snow 18.1': '8988b1846cd7da66',
    '276x180 snow 21.44': 'e30d50d13d47b737',
    '276x180 fog 0': 'cda8bc1db7e22087',
    '276x180 fog 6.8': '6fc481dfc9c34f23',
    '276x180 fog 12': 'cca64972d4d2cd2c',
    '276x180 fog 18.1': 'fb53060f3acd3e80',
    '276x180 fog 21.44': '5d2868a5b7b1c7d3',
    '276x0 clear 12': '7534503ed70c6c4d',
    '276x0 clear 21.44': '455ed7a8b40bf1df',
    '276x0 cloudy 12': 'cf2d3b072bfce755',
    '276x0 cloudy 21.44': '6a433bf77c7ebfcb',
};

test('the picture is cell-for-cell what it was before the speed work', () => {
  const hoursAt = [0, 3.37, 5.9, 6.8, 8.25, 12, 15.73, 16.5, 18.1, 21.44, 23.9];
  for (const [cells, up, conditions] of [
    [276, 180, ['clear', 'partly-cloudy', 'cloudy', 'rain', 'snow', 'fog']],
    [276, 0, ['clear', 'cloudy']],
  ]) {
    widen(cells, up);
    for (const condition of conditions) {
      const hours = Array.from({ length: 25 }, (_, i) => ({
        temp: 5 + ((i * 7) % 9),
        condition: i % 6 === 5 ? 'clear' : condition,
        intensity: 1,
      }));
      const day = createDay(hours, {
        sunrise: 6.8, sunset: 16.5, from: 24, snowed: condition === 'snow' ? 1 : 0,
      });
      const scene = createScene();
      // In drag order, so the kept-frame paths are exercised too.
      for (const h of hoursAt) {
        scene.render(day, paletteAt(day, h), {
          h,
          t: Math.floor(h * 3) / 12,
          rainT: Math.floor(h * 5) / 24,
          flash: h === 18.1 ? 0.9 : 0,
          bolt: false,
        });
        const key = `${cells}x${up} ${condition} ${h}`;
        if (key in GOLDEN) {
          const hash = createHash('sha256').update(scene.idx).digest('hex').slice(0, 16);
          assert.equal(hash, GOLDEN[key], key);
        }
      }
    }
  }
});

test('a fling carries the hand speed, capped, and a still hand does not', () => {
  const swipe = [
    { t: 0, from: 10 }, { t: 40, from: 10.4 }, { t: 80, from: 10.9 }, { t: 110, from: 11.3 },
  ];
  const v = fingerVelocity(swipe, 115);
  assert.ok(v > 10 && v < 13, `velocity ${v}`);
  assert.equal(fingerVelocity(swipe, 400), 0, 'the hand had already stopped');
  assert.equal(fingerVelocity([{ t: 0, from: 10 }], 0), 0);
  assert.equal(fingerVelocity([{ t: 0, from: 10 }, { t: 10, from: 10.01 }], 12), 0, 'too short to tell');
  const wild = fingerVelocity([{ t: 0, from: 0 }, { t: 50, from: 5 }], 55);
  assert.equal(wild, 18, 'capped');
  assert.equal(flingTarget(11.3, 0.5), 11.3, 'a slow let-go settles where it is');
  assert.ok(Math.abs(flingTarget(11.3, v) - (11.3 + v * 0.18)) < 1e-9);
  assert.equal(flingTarget(20, 30), 23.5, 'never more than a few hours on');
  assert.equal(flingTarget(3, -30), -0.5, 'backwards over midnight likewise');
});
