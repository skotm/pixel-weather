// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// The app height: a stale short viewport in a standalone PWA must not
// leave a band under the picture (src/viewport.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { appHeightOf } from '../src/viewport.js';

test('a standalone window filling the screen takes the screen height', () => {
  // The reported case: the viewport says 750 on an 852-tall screen.
  // The picture runs under the status bar (safeTop nonzero), so the
  // screen's long side is the height it should fill.
  assert.equal(appHeightOf({
    standalone: true, innerWidth: 393, innerHeight: 750,
    visualHeight: 750, screenWidth: 393, screenHeight: 852, safeTop: 59,
  }), 852);
  // Landscape: width is the screen's long side, height its short side.
  assert.equal(appHeightOf({
    standalone: true, innerWidth: 852, innerHeight: 350,
    visualHeight: 350, screenWidth: 393, screenHeight: 852,
  }), 393);
});

test('a reserved status bar is not filled by taking the screen height', () => {
  // status-bar-style: default — the web view starts below the status
  // bar, the top inset is 0, and the window is legitimately shorter
  // than the screen. Taking the screen height would push the foot
  // off the bottom.
  assert.equal(appHeightOf({
    standalone: true, innerWidth: 393, innerHeight: 793,
    visualHeight: 793, screenWidth: 393, screenHeight: 852, safeTop: 0,
  }), 793);
  // Landscape has no status bar above the window either way, so a
  // stale short height still takes the screen's short side.
  assert.equal(appHeightOf({
    standalone: true, innerWidth: 852, innerHeight: 350,
    visualHeight: 350, screenWidth: 393, screenHeight: 852, safeTop: 0,
  }), 393);
});

test('the keyboard shrinking the visual viewport does not shrink the app', () => {
  assert.equal(appHeightOf({
    standalone: false, innerWidth: 393, innerHeight: 852, visualHeight: 500,
  }), 852);
  assert.equal(appHeightOf({
    standalone: false, innerWidth: 393, innerHeight: 700, visualHeight: 852,
  }), 852);
});

test('a browser tab or a narrower standalone window keeps its own height', () => {
  // In a tab the screen is taller than the visible page; taking it
  // would push the foot under the browser chrome.
  assert.equal(appHeightOf({
    standalone: false, innerWidth: 393, innerHeight: 750,
    visualHeight: 750, screenWidth: 393, screenHeight: 852,
  }), 750);
  // A desktop PWA window / split screen: narrower than the screen.
  assert.equal(appHeightOf({
    standalone: true, innerWidth: 800, innerHeight: 600,
    visualHeight: 600, screenWidth: 1512, screenHeight: 982,
  }), 600);
});
