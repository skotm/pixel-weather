// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app)
// tests, modified for this app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACES_MAX, placeLabel, placesNeedEnrichment, placesOf, shownPlace } from '../src/settings.js';
import { dayNameJa, nowJst, temperature, unitsOf, weekdayJa } from '../src/units.js';
import { sunTimes } from '../src/sun.js';
import { weekHtml } from '../src/ui/rows.js';
import { dateLabel, dayName, languageOf, reportLabel, stringsOf } from '../src/i18n.js';
import { temperatureStrip, stripRise } from '../src/print/scene.js';
import { createDay, createScene, paletteAt, widen, CW, SH } from '../src/print/scene.js';
import { inkIcon, pixelIcon, pixelIconSize, iconGrid, colourOf, ICON_NAMES, GRID } from '../src/ui/pixel-icons.js';

const tokyo = { class10: '130010', office: '130000', name: '東京地方', sub: '東京都', enName: 'Tokyo Region', subEn: 'Tokyo' };
const osaka = { class10: '270000', office: '270000', name: '大阪府', sub: '大阪府', enName: 'Osaka', subEn: 'Osaka' };

test('places: checked, none twice, at most twelve; shown falls back to Tokyo', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ class10: `1300${String(i).padStart(2, '0')}`, office: '130000', name: `区域${i}`, sub: '' }));
  assert.equal(placesOf({ places: many }).length, PLACES_MAX);
  assert.deepEqual(placesOf({ places: [tokyo, tokyo, { class10: 'bad', office: '130000' }, null] }), [tokyo]);
  assert.deepEqual(placesOf({ places: 'nope' }), []);
  assert.deepEqual(shownPlace({ places: [tokyo, osaka], shown: '270000' }), osaka);
  assert.deepEqual(shownPlace({ places: [osaka], shown: 'gone' }), osaka);
  assert.deepEqual(shownPlace({}), tokyo);
});

test('place label: generic region names carry their prefecture, in both languages', () => {
  // 「東部」のような汎用名は全国に複数あるので都道府県名を付ける
  const generic = { class10: '040010', office: '040000', name: '東部', sub: '宮城県', enName: 'Eastern Region', subEn: 'Miyagi' };
  assert.equal(placeLabel(generic, 'ja'), '宮城県 東部');
  assert.equal(placeLabel(generic, 'en'), 'Miyagi (Eastern Region)');
  // 区域名に都道府県名が入っていれば重ねない
  assert.equal(placeLabel(tokyo, 'ja'), '東京地方');
  assert.equal(placeLabel(tokyo, 'en'), 'Tokyo Region');
  assert.equal(placeLabel(osaka, 'ja'), '大阪府');
  // 旧保存分（英語名なし）は日本語の組み立てへ落とし、補完対象になる
  const legacy = { class10: '040010', office: '040000', name: '東部', sub: '宮城県' };
  assert.equal(placeLabel(legacy, 'en'), '宮城県 東部');
  assert.equal(placesNeedEnrichment([legacy]), true);
  assert.equal(placesNeedEnrichment([generic, tokyo]), false);
  assert.equal(placesNeedEnrichment([]), false);
});

test('units and Japan time', () => {
  assert.deepEqual(unitsOf({ temperature: 'f' }), { temperature: 'f' });
  assert.deepEqual(unitsOf({ temperature: 'kelvin' }), { temperature: 'c' });
  assert.equal(temperature(-0.4, { temperature: 'c' }), '0°', 'never −0');
  assert.equal(temperature(20, { temperature: 'f' }), '68°');
  assert.equal(temperature(null, { temperature: 'c' }), '–');
  // 2026-12-24T13:00Z は日本時間で同日22時
  assert.deepEqual(nowJst(Date.UTC(2026, 11, 24, 13, 0)), { date: '2026-12-24', hour: 22 });
  assert.equal(weekdayJa('2026-12-24'), '木');
  assert.equal(dayNameJa('2026-12-25', '2026-12-24'), '明日');
  assert.equal(dayNameJa('2026-12-27', '2026-12-24'), '12/27（日）');
});

test('sunrise and sunset from the representative point (Tokyo, winter solstice)', () => {
  const sun = sunTimes('2026-12-22', 35.69, 139.76);
  assert.ok(sun.sunrise > 6.7 && sun.sunrise < 7.0, `sunrise ${sun.sunrise}`);
  assert.ok(sun.sunset > 16.4 && sun.sunset < 16.7, `sunset ${sun.sunset}`);
  const summer = sunTimes('2026-06-21', 35.69, 139.76);
  assert.ok(summer.sunrise < 4.6 && summer.sunset > 18.9, `summer ${JSON.stringify(summer)}`);
  assert.equal(sunTimes('2026-12-22', null, null), null);
});

const weeklyDays = [
  { date: '2026-12-24', weatherCode: '100', weather: '晴', pop: 10, reliability: null, tempMin: null, tempMax: 13 },
  { date: '2026-12-25', weatherCode: '202', weather: '曇一時雨', pop: 60, reliability: 'A', tempMin: 5, tempMax: 9 },
  { date: '2026-12-27', weatherCode: '300', weather: '雨', pop: 80, reliability: 'C', tempMin: 7, tempMax: 11 },
];

test('the week in words, in the sheet; covered days are buttons', () => {
  const covered = new Set(['2026-12-24', '2026-12-25']);
  const week = weekHtml(weeklyDays, { units: { temperature: 'c' }, covered });
  assert.match(week, /曇一時雨/);
  assert.match(week, /降水確率 80%/);
  assert.match(week, /信頼度 C/);
  assert.match(week, /絵で辿れます/);
  assert.equal((week.match(/data-day=/g) || []).length, 2, '絵で辿れる日だけボタン');
  const weekEn = weekHtml(weeklyDays, { units: { temperature: 'c' }, covered, lang: 'en' });
  assert.match(weekEn, /Cloudy · brief rain/, '遷移を落とさない英語');
  assert.match(weekEn, /Chance of rain 80%/);
  assert.match(weekEn, /Reliability C/);
  assert.doesNotMatch(weekEn, /[ぁ-んァ-ヶ一-龠]/, '英語表示に日本語が残らない');
  for (const name of ICON_NAMES) assert.match(inkIcon(name), /--ink-3-px/, `${name}: not lost on the dark`);
});

test('language: saved wins, else the device language', () => {
  assert.equal(languageOf('en', 'ja-JP'), 'en');
  assert.equal(languageOf('ja', 'en-US'), 'ja');
  assert.equal(languageOf(null, 'ja-JP'), 'ja');
  assert.equal(languageOf(undefined, 'en-US'), 'en');
  assert.equal(languageOf('fr', 'fr-FR'), 'en');
  assert.equal(dayName('2026-12-25', '2026-12-24', 'ja'), '明日');
  assert.equal(dayName('2026-12-25', '2026-12-24', 'en'), 'Tomorrow');
  assert.equal(dayName('2026-12-27', '2026-12-24', 'en'), 'Dec 27 (Sun)');
  assert.equal(reportLabel('2026-12-24T17:00:00+09:00', 'ja'), '12月24日17時');
  assert.equal(reportLabel('2026-12-24T17:00:00+09:00', 'en'), 'Dec 24, 17:00');
  assert.equal(dateLabel('2026-12-25', 'ja'), '12月25日（金）');
  assert.equal(dateLabel('2026-12-25', 'en'), 'Fri, Dec 25');
  assert.match(stringsOf('ja').sourceTempOm, /Open-Meteo/);
  assert.match(stringsOf('en').sourceForecast('Dec 24, 17:00'), /Forecast: JMA Dec 24, 17:00/);
});

test('the temperature strip: 24 bars, past and future inks, falls dotted', () => {
  const hours = Array.from({ length: 25 }, (_, h) => ({
    temp: 5 + (h % 12), condition: h === 15 ? 'rain' : 'clear', label: '晴れ',
  }));
  const day = createDay(hours, { sunrise: 6.8, sunset: 16.5 });
  const strip = temperatureStrip(day, 22);
  assert.equal(strip.bars.length, 24);
  assert.equal(strip.bars[0].ink, 2, '過ぎた時間は淡いインク');
  assert.equal(strip.bars[23].ink, 1, 'これからの時間は濃いインク');
  assert.equal(strip.bars[15].falls, true, '雨の時間は市松');
  assert.equal(strip.bars[14].falls, false);
  assert.ok(strip.bars.every(bar => bar.height >= 0));
  assert.equal(strip.thumb.night, 1, '22時は月');
  assert.equal(temperatureStrip(day, 12).thumb.night, 0, '昼は太陽');
  const rises = stripRise([0, 14, 7]);
  assert.equal(rises[0], 0);
  assert.ok(Math.abs(rises[1] - 12.04) < 1e-9, '範囲14°で最大まで');
  assert.ok(Math.abs(stripRise([10, 12])[1] - (2 / 14) * 12.04) < 1e-9, '狭い範囲でも14°分で割る');
});

test('the picture: any width, every cell an ink; the light of the hour; the same hour the same picture', () => {
  const hours = Array.from({ length: 25 }, () => ({ temp: 5, condition: 'clear', label: '晴れ' }));
  const day = createDay(hours, { sunrise: 6.8, sunset: 16.5 });
  const draw = h => {
    const { idx, render } = createScene();
    render(day, paletteAt(day, h), { h, t: 0, rainT: 0, flash: 0, bolt: false });
    return idx.slice(0, CW * SH);
  };
  const mean = a => a.reduce((sum, v) => sum + v, 0) / a.length;
  for (const [cells, up] of [[276, 0], [276, 200], [500, 0], [900, 40]]) {
    widen(cells, up);
    const noon = draw(12), night = draw(23);
    assert.equal(noon.length, cells * SH);
    assert.ok(noon.every(k => k <= 3));
    assert.ok(mean(noon) > mean(night) + 0.4, `${cells}: ${mean(noon)} by day, ${mean(night)} by night`);
    assert.deepEqual(draw(12), noon);
    for (const x of [0, cells - 1]) assert.ok(new Set(Array.from({ length: SH }, (_, y) => noon[y * cells + x])).size > 2, `${cells}: column ${x}`);
  }
});

test('pixel icons: 16 grid, each its weather colours, crisp at any scale', () => {
  for (const name of ['clear', 'clear-night', 'partly', 'partly-night', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'heavy-rain', 'showers', 'showers-night', 'sleet', 'snow', 'heavy-snow', 'thunder', 'hail']) {
    assert.ok(ICON_NAMES.includes(name), name);
    const grid = iconGrid(name);
    assert.equal(grid.length, GRID);
    assert.ok(grid.every(row => row.length === GRID), name);
    assert.ok(grid.flat().every(letter => letter === '.' || colourOf(letter)), `${name}: every letter in the palette`);
    assert.match(pixelIcon(name), /shape-rendering="crispEdges"/);
  }
  assert.match(pixelIcon('<b>'), /class="px px-cloudy"/);
  for (const dpr of [1, 1.25, 1.5, 2, 2.5]) {
    const perPixel = (pixelIconSize(dpr) * dpr) / GRID;
    assert.ok(Math.abs(perPixel - Math.round(perPixel)) < 1e-9 && perPixel >= 1, `at ${dpr}: ${perPixel} screen pixels a pixel`);
  }
});
