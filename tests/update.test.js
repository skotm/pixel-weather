// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// バージョン更新バナー（MQW式）: 初回インストールでは出さず、待機中の
// 新しい worker があるときだけ出し、×で閉じたらそのセッションでは
// 再表示しない。表示バージョン（src/update.js の APP_VERSION）と
// sw.js の VERSION がズレないこと、新しい worker が勝手に切り替わら
// ない（install で skipWaiting しない）ことも担保する。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_VERSION, UPDATE_VISIBILITY_THROTTLE_MS, shouldCheckForUpdate, shouldShowUpdate,
} from '../src/update.js';
import { STRINGS } from '../src/i18n.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

test('the update banner shows only for a waiting update, not the first install', () => {
  // 初回インストール: 制御している worker が無いので知らせない
  assert.equal(shouldShowUpdate({ hasController: false, hasWaiting: true }), false);
  assert.equal(shouldShowUpdate({ hasController: false, hasWaiting: false }), false);
  // 更新なし
  assert.equal(shouldShowUpdate({ hasController: true, hasWaiting: false }), false);
  // 待機中の新しい版がある
  assert.equal(shouldShowUpdate({ hasController: true, hasWaiting: true }), true);
});

test('dismissing hides the banner for that worker in this session', () => {
  assert.equal(shouldShowUpdate({ hasController: true, hasWaiting: true, dismissed: true }), false);
  assert.equal(shouldShowUpdate({ hasController: true, hasWaiting: true, dismissed: false }), true);
});

test('visibility-return update checks are throttled', () => {
  const now = 1_000_000_000;
  assert.equal(shouldCheckForUpdate(null, now), true);
  assert.equal(shouldCheckForUpdate(now, now), false);
  assert.equal(shouldCheckForUpdate(now - UPDATE_VISIBILITY_THROTTLE_MS + 1, now), false);
  assert.equal(shouldCheckForUpdate(now - UPDATE_VISIBILITY_THROTTLE_MS, now), true);
});

test('the shown version matches the service worker version', () => {
  const sw = read('sw.js');
  const version = sw.match(/const VERSION = '([^']+)'/)[1];
  assert.equal(APP_VERSION, version);
  assert.match(APP_VERSION, /^v\d+$/);
});

test('a new worker waits for the banner instead of taking over by itself', () => {
  const sw = read('sw.js');
  const install = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('message'"));
  assert.doesNotMatch(install, /self\.skipWaiting/);
  assert.match(sw, /event\.data\?\.type === 'SKIP_WAITING'\) self\.skipWaiting\(\)/);
  // 適用時の旧キャッシュ削除と claim は維持
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /clients\.claim\(\)/);
});

test('the banner words and version label exist in both languages', () => {
  assert.equal(STRINGS.ja.updateAvailable, '新しいバージョンがあります');
  assert.equal(STRINGS.ja.updateApply, '更新する');
  assert.equal(STRINGS.ja.version(APP_VERSION), `バージョン ${APP_VERSION}`);
  assert.equal(STRINGS.en.updateAvailable, 'A new version is available');
  assert.equal(STRINGS.en.updateApply, 'Update');
  assert.equal(STRINGS.en.version(APP_VERSION), `Version ${APP_VERSION}`);
});

test('the banner is a status region and the sheet shows the version', () => {
  const app = read('src/app.js');
  assert.match(app, /updateBanner\.setAttribute\('role', 'status'\)/);
  assert.match(app, /strings\.version\(APP_VERSION\)/);
  assert.match(app, /watchForServiceWorkerUpdate/);
});
