// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 検索バー（スタート画面用）: 表示の初期値と保存、検索エンジンの
// URL生成、URLらしく見える入力の直接遷移判定、位置比率の
// 保存・復元・リセット（初期位置）と画面端の制限・中央吸着。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEARCH_ENGINES, clampSearchCenter, defaultSearchCenter, directUrlOf,
  searchCenterOf, searchEngineOf, searchRatioOf, searchSettingsOf,
  searchTargetUrl, snapSearchCenter,
} from '../src/searchbar.js';
import { stringsOf } from '../src/i18n.js';

test('検索バー設定: 初期値は表示オン・Google・初期位置、保存が効く', () => {
  assert.deepEqual(searchSettingsOf(undefined), { shown: true, engine: 'google', pos: null });
  assert.deepEqual(searchSettingsOf(null), { shown: true, engine: 'google', pos: null });
  assert.deepEqual(searchSettingsOf({}), { shown: true, engine: 'google', pos: null });
  // 表示オフは保存されたときだけ（オフにすれば従来画面に戻る）
  assert.equal(searchSettingsOf({ shown: false }).shown, false);
  assert.equal(searchSettingsOf({ shown: true }).shown, true);
  assert.equal(searchSettingsOf({ shown: 'yes' }).shown, true, '真偽値以外は初期値');
  assert.deepEqual(SEARCH_ENGINES.map(engine => engine.id), ['google', 'bing', 'duckduckgo']);
  assert.equal(searchEngineOf('bing'), 'bing');
  assert.equal(searchEngineOf('duckduckgo'), 'duckduckgo');
  assert.equal(searchEngineOf('nonsense'), 'google');
  assert.equal(searchSettingsOf({ engine: 'bing' }).engine, 'bing');
  // 位置比率は 0〜1 に丸め、壊れた保存は初期位置へ落とす
  assert.deepEqual(searchSettingsOf({ pos: { x: 0.25, y: 0.75 } }).pos, { x: 0.25, y: 0.75 });
  assert.deepEqual(searchSettingsOf({ pos: { x: 2, y: -1 } }).pos, { x: 1, y: 0 });
  assert.equal(searchSettingsOf({ pos: { x: 'a', y: 0.5 } }).pos, null);
  assert.equal(searchSettingsOf({ pos: null }).pos, null);
  // 文言（日英）
  assert.equal(stringsOf('ja').searchPlaceholder, '検索');
  assert.equal(stringsOf('en').searchPlaceholder, 'Search');
  assert.equal(stringsOf('ja').searchMoving, '移動中');
  assert.equal(stringsOf('en').searchMoving, 'Moving');
  assert.match(stringsOf('ja').searchNote, /トリプルクリック.*長押し.*移動/);
  assert.match(stringsOf('en').searchNote, /Triple-click.*long-press.*move/i);
});

test('検索: Enterで選択エンジンへ、空入力は何もしない', () => {
  assert.equal(searchTargetUrl('東京 天気', 'google'),
    'https://www.google.com/search?q=' + encodeURIComponent('東京 天気'));
  assert.equal(searchTargetUrl('tokyo weather', 'bing'),
    'https://www.bing.com/search?q=tokyo%20weather');
  assert.equal(searchTargetUrl('tokyo', 'duckduckgo'), 'https://duckduckgo.com/?q=tokyo');
  assert.equal(searchTargetUrl('tokyo', 'nonsense'), 'https://www.google.com/search?q=tokyo');
  assert.equal(searchTargetUrl('', 'google'), null);
  assert.equal(searchTargetUrl('   ', 'google'), null);
  assert.equal(searchTargetUrl(null, 'google'), null);
});

test('検索: URLらしく見える入力は直接開く、それ以外は検索', () => {
  assert.equal(directUrlOf('https://example.com/path?q=1'), 'https://example.com/path?q=1');
  assert.equal(directUrlOf('http://example.com'), 'http://example.com/');
  assert.equal(directUrlOf('example.com'), 'https://example.com');
  assert.equal(directUrlOf('www.example.co.jp/news'), 'https://www.example.co.jp/news');
  assert.equal(directUrlOf('sub.example.com:8080/a#top'), 'https://sub.example.com:8080/a#top');
  assert.equal(directUrlOf('localhost:3000'), 'https://localhost:3000');
  assert.equal(directUrlOf('192.168.1.1/admin'), 'https://192.168.1.1/admin');
  // 検索に回すもの
  assert.equal(directUrlOf('東京 天気'), null, '空白を含む');
  assert.equal(directUrlOf('example'), null, 'ドットなし');
  assert.equal(directUrlOf('3.14'), null, '数値のドット区切り');
  assert.equal(directUrlOf('999.1.1.1'), null, 'IPv4として不正');
  assert.equal(directUrlOf('javascript:alert(1)'), null, 'http(s)以外のスキーム');
  assert.equal(directUrlOf('example.com:abc'), null, 'ポートが数値でない');
  // 直接遷移はエンジンによらない
  assert.equal(searchTargetUrl('example.com', 'bing'), 'https://example.com');
  assert.match(searchTargetUrl('javascript:alert(1)', 'google'), /google\.com\/search/);
});

test('検索バーの位置: 初期位置・比率の保存と復元・画面端・中央吸着', () => {
  const pc = { width: 1600, height: 900 };
  const phone = { width: 393, height: 852 };
  const barPc = { width: 560, height: 48 };
  const barPhone = { width: 365, height: 44 };
  // 初期位置: PCは上部中央、スマホ縦は地名・気温の下
  assert.deepEqual(defaultSearchCenter(pc), { x: 800, y: 48 });
  assert.deepEqual(defaultSearchCenter(phone), { x: 196.5, y: 132 });
  assert.deepEqual(searchCenterOf(null, pc, barPc), { x: 800, y: 48 });
  assert.deepEqual(searchCenterOf(null, phone, barPhone), { x: 196.5, y: 132 });
  // 比率の保存→復元（リサイズ・回転に追従）
  const ratio = searchRatioOf({ x: 400, y: 450 }, pc);
  assert.deepEqual(ratio, { x: 0.25, y: 0.5 });
  assert.deepEqual(searchCenterOf(ratio, pc, barPc), { x: 400, y: 450 });
  assert.deepEqual(searchCenterOf(ratio, { width: 800, height: 600 }, barPc), { x: 294, y: 300 },
    '狭くなったら画面内に丸める（左端14px）');
  // リセットは pos を null に戻すこと（初期位置）
  assert.deepEqual(searchCenterOf(searchSettingsOf({ pos: null }).pos, pc, barPc), { x: 800, y: 48 });
  // 画面端: バー全体が収まる範囲（下は出典行・≡と重ならない）
  assert.deepEqual(clampSearchCenter({ x: -100, y: -100 }, pc, barPc), { x: 294, y: 32 });
  assert.deepEqual(clampSearchCenter({ x: 9999, y: 9999 }, pc, barPc), { x: 1306, y: 820 });
  // PWA: safe-area の分だけ初期位置と上下の制限が内側へ寄る
  const pwa = { ...phone, safeTop: 59, safeBottom: 34 };
  assert.deepEqual(defaultSearchCenter(pwa), { x: 196.5, y: 191 });
  assert.deepEqual(clampSearchCenter({ x: 196.5, y: -100 }, pwa, barPhone), { x: 196.5, y: 89 });
  assert.deepEqual(clampSearchCenter({ x: 196.5, y: 9999 }, pwa, barPhone), { x: 196.5, y: 740 });
  // 中央吸着
  const snapped = snapSearchCenter({ x: 806, y: 446 }, pc);
  assert.deepEqual(snapped, { center: { x: 800, y: 450 }, snapX: true, snapY: true });
  const free = snapSearchCenter({ x: 700, y: 300 }, pc);
  assert.deepEqual(free, { center: { x: 700, y: 300 }, snapX: false, snapY: false });
});
