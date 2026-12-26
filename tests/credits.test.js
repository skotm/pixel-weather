// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// ≡シート「出典・ライセンス」: リンク先が実在し（相対パスの全文は
// ファイルとして、外部は https で）、日英どちらの表示名も揃っている
// ことを担保する。注記から移した重要な一文（Open-Meteo 無料APIは
// 非商用）が落ちていないことも見る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CREDITS, STRINGS } from '../src/i18n.js';

const root = fileURLToPath(new URL('..', import.meta.url));

test('credit links point at real files or https pages', () => {
  const ids = CREDITS.map((credit) => credit.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const credit of CREDITS) {
    assert.match(credit.href, /^https:\/\//, credit.id);
    if (credit.licenseHref?.startsWith('./')) {
      assert.ok(existsSync(join(root, credit.licenseHref.slice(2))), credit.licenseHref);
    } else if (credit.licenseHref) {
      assert.match(credit.licenseHref, /^https:\/\//, credit.id);
    }
  }
  // このアプリ・絵・コード原案・気象庁・Open-Meteo・フォント
  assert.deepEqual(ids, ['app', 'picture', 'code', 'jma', 'openMeteo', 'font']);
});

test('every credit has a name and license label in both languages', () => {
  for (const lang of ['ja', 'en']) {
    const strings = STRINGS[lang];
    assert.ok(strings.credits, lang);
    for (const credit of CREDITS) {
      const [name, license] = strings.creditLabels[credit.id] ?? [];
      assert.ok(name, `${lang} ${credit.id} name`);
      assert.ok(license, `${lang} ${credit.id} license`);
    }
  }
  assert.match(STRINGS.ja.creditsNote, /非商用/);
  assert.match(STRINGS.en.creditsNote, /non-commercial/);
});

test('credit links open in a new tab so the PWA keeps its place', () => {
  const app = readFileSync(join(root, 'src/app.js'), 'utf8');
  const block = app.slice(app.indexOf('credit-list'), app.indexOf('creditsNote'));
  assert.equal((block.match(/target="_blank" rel="noopener noreferrer"/g) ?? []).length, 2);
});
