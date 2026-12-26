// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// The PWA shell: the service worker's precache list must name every
// runtime file in the repository (a missing entry is a broken offline
// app, a stale one is a failed install), and the manifest's icons must
// exist at the sizes it claims.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

function runtimeFiles(dir = '') {
  const out = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!['tests'].includes(entry.name)) out.push(...runtimeFiles(path));
    } else if ((/\.(html|css|js|svg|webmanifest|woff2|png)$/.test(entry.name)
      // ライセンス全文も ≡シートから開くのでシェルの一部
      || entry.name === 'LICENSE' || entry.name.endsWith('.txt'))
      && entry.name !== 'sw.js') {
      out.push(path);
    }
  }
  return out;
}

test('the precache list is exactly the runtime files', () => {
  const sw = read('sw.js');
  const block = sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1];
  const listed = [...block.matchAll(/'(\.\/[^']*)'/g)]
    .map((m) => m[1])
    .filter((path) => path !== './');
  const expected = runtimeFiles().map((path) => `./${path}`);
  assert.deepEqual(listed.sort(), expected.sort());
});

test('the manifest is valid and its icons are the claimed sizes', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name, 'ピクセル天気');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '.');
  assert.equal(manifest.scope, '.');
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    const png = readFileSync(join(root, icon.src));
    assert.equal(png.toString('ascii', 1, 4), 'PNG', icon.src);
    const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
    assert.equal(size, icon.sizes, icon.src);
  }
  const touch = readFileSync(join(root, 'assets/icons/apple-touch-icon.png'));
  assert.equal(touch.readUInt32BE(16), 180);
  assert.equal(touch.readUInt32BE(20), 180);
});

test('index.html links the manifest and the app registers the worker', () => {
  const html = read('index.html');
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon"/);
  assert.match(html, /name="theme-color"/);
  // 登録と更新バナーは src/update.js（index.html の自動リロードは廃止）
  assert.doesNotMatch(html, /serviceWorker/);
  assert.match(read('src/update.js'), /serviceWorker\.register\('\.\/sw\.js'\)/);
});

test('the top edge band keeps the iOS scroll-edge blur off', () => {
  // Since iOS 26 an installed PWA gets a Liquid Glass scroll-edge
  // blur over its top unless the status bar style is not
  // black-translucent and a fixed, full-width, opaque band taller
  // than 10px sits at the top edge for WebKit to take the
  // status-bar colour from. These are the conditions; the band's
  // colour follows the sky's top row so it does not read as a seam.
  const html = read('index.html');
  assert.match(html, /name="apple-mobile-web-app-status-bar-style" content="default"/);
  assert.doesNotMatch(html, /content="black-translucent"/);
  assert.match(html, /<div class="top-edge" aria-hidden="true"><\/div>/);

  const css = read('assets/app.css');
  // Hidden in a browser tab, shown only standalone/fullscreen.
  assert.match(css, /\.top-edge \{ display: none; \}/);
  const media = css.match(/@media \(display-mode: standalone\), \(display-mode: fullscreen\) \{([\s\S]*?)\n\}/);
  assert.ok(media, 'standalone media block');
  const band = media[1].match(/\.top-edge \{([^}]*)\}/)[1];
  assert.match(band, /position: fixed/);
  assert.match(band, /top: 0; left: 0; right: 0/);
  const height = Number(band.match(/height: (\d+)px/)[1]);
  assert.ok(height > 10, `band height ${height}px must exceed 10px`);
  // Opaque sky-top colour, no backdrop-filter, and no
  // pointer-events: none (that would drop it from the hit test).
  assert.match(band, /background-color: var\(--sky-top-px/);
  assert.doesNotMatch(band, /backdrop-filter/);
  assert.doesNotMatch(band, /pointer-events/);
  assert.doesNotMatch(band, /rgba\(|transparent/);
  // The band itself is translucent (element opacity, not colour
  // alpha) so the picture's dither shows through and the texture
  // seam softens, while the background colour iOS reads stays
  // opaque. WebKit only drops the element from the hit test when
  // opacity is under 0.1, so 0.8 keeps a wide margin.
  const opacity = Number(band.match(/opacity: ([\d.]+)/)[1]);
  assert.equal(opacity, 0.8);
  assert.ok(opacity > 0.1, `band opacity ${opacity} must stay well above 0.1`);
  // Small colour moves run as a transition, which iOS reads frame by
  // frame; big ones replace the element (card.js createTopEdge),
  // because a colour arriving through the variable is not re-sampled
  // and the status bar stayed the old colour over a changed sky.
  assert.match(band, /transition: background-color/);
  const card = read('src/print/card.js');
  assert.match(card, /next\.style\.backgroundColor = css\(colour\)/);
  assert.match(card, /el\.replaceWith\(next\)/);
  // And the colour is the top row as painted, sent back by the
  // painter, not a palette estimate that drifts at dawn and dusk.
  assert.match(read('src/print/painter.js'), /skyTop/);
  assert.match(card, /skyTop \? \[\.\.\.tint\.slice\(0, 5\), skyTop\]/);
  // Words and the search bar keep clear of the band.
  assert.match(media[1], /--safe-top: max\(var\(--safe-top-raw\), 11px\)/);
  // The colour is set from the picture, on :root where the band is.
  assert.match(read('src/print/card.js'), /'--sky-top-px'/);
});
