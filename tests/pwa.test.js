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
