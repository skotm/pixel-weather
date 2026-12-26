// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  coveredDates, forecastFetchOfficeCode, hourlyForDate, nearestArea,
  normalizeForecast, normalizeTimeSeries, pictureHour, placeFromHierarchy, searchAreas,
} from '../src/jma.js';
import { conditionFromCode, conditionFromWord } from '../src/conditions.js';

/** 府県・週間予報 JSON の形（東京地方 130010、観測所 44132）。 */
function forecastJson() {
  return [
    {
      publishingOffice: '気象庁',
      reportDatetime: '2026-12-24T17:00:00+09:00',
      timeSeries: [
        {
          timeDefines: ['2026-12-24T17:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00'],
          areas: [{
            area: { name: '東京地方', code: '130010' },
            weatherCodes: ['100', '202', '101'],
            weathers: ['晴れ', 'くもり　時々　雨', '晴れ　時々　くもり'],
            winds: ['北の風', '北の風　後　南の風', '北の風'],
            waves: ['０．５メートル', '０．５メートル', '０．５メートル'],
          }],
        },
        {
          timeDefines: [
            '2026-12-24T18:00:00+09:00', '2026-12-25T00:00:00+09:00',
            '2026-12-25T06:00:00+09:00', '2026-12-25T12:00:00+09:00', '2026-12-25T18:00:00+09:00',
          ],
          areas: [{ area: { name: '東京地方', code: '130010' }, pops: ['10', '30', '60', '70', '40'] }],
        },
        {
          timeDefines: ['2026-12-24T00:00:00+09:00', '2026-12-24T09:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-25T09:00:00+09:00'],
          areas: [{ area: { name: '東京', code: '44132' }, temps: ['13', '13', '5', '9'] }],
        },
      ],
    },
    {
      publishingOffice: '気象庁',
      reportDatetime: '2026-12-23T17:00:00+09:00',
      timeSeries: [
        {
          timeDefines: ['2026-12-24T00:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00', '2026-12-27T00:00:00+09:00'],
          areas: [{
            area: { name: '東京地方', code: '130010' },
            weatherCodes: ['100', '200', '101', '300'],
            pops: ['', '50', '20', '80'],
            reliabilities: ['', 'A', 'B', 'C'],
          }],
        },
        {
          timeDefines: ['2026-12-24T00:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00', '2026-12-27T00:00:00+09:00'],
          areas: [{
            area: { name: '東京', code: '44132' },
            tempsMin: ['', '4', '6', '7'],
            tempsMax: ['', '10', '12', '11'],
          }],
        },
      ],
    },
  ];
}

/** 地域時系列予報 VPFD の形（24日18時〜25日21時の3時間スロット）。 */
function vpfdJson() {
  const times = [
    '2026-12-24T18:00:00+09:00', '2026-12-24T21:00:00+09:00',
    '2026-12-25T00:00:00+09:00', '2026-12-25T03:00:00+09:00',
    '2026-12-25T06:00:00+09:00', '2026-12-25T09:00:00+09:00',
    '2026-12-25T12:00:00+09:00', '2026-12-25T15:00:00+09:00',
    '2026-12-25T18:00:00+09:00', '2026-12-25T21:00:00+09:00',
  ];
  return {
    firstAreaCode: '130010',
    publishingOffice: '気象庁',
    reportDateTime: '2026-12-24T17:00:00+09:00',
    areaTimeSeries: {
      timeDefines: times.map(dateTime => ({ dateTime, duration: 'PT3H' })),
      weather: ['晴れ', 'くもり', 'くもり', 'くもり', '雨', '雨', '雨', '雨', 'くもり', '晴れ'],
      wind: times.map(() => ({ direction: '北', speed: 2, range: '3 5' })),
    },
    pointTimeSeries: {
      pointNameJP: '東京',
      pointNameEN: 'Tokyo',
      timeDefines: [...times, '2026-12-26T00:00:00+09:00'].map(dateTime => ({ dateTime })),
      temperature: [12, 10, 9, 8, 8, 6, 6, 6, 6, 6, 6],
    },
  };
}

test('府県・週間予報: 当日の最低はダミーを捨て、週間は短期で上書きされる', () => {
  const forecast = normalizeForecast(forecastJson(), '130010', '44132');
  assert.equal(forecast.publishingOffice, '気象庁');
  assert.equal(forecast.shortDays[0].tempMin, null, '当日の最低は「—」');
  assert.equal(forecast.shortDays[0].tempMax, 13);
  assert.equal(forecast.shortDays[1].tempMin, 5);
  assert.equal(forecast.shortDays[1].weather, 'くもり 時々 雨');
  const tomorrow = forecast.weeklyDays[1];
  assert.equal(tomorrow.weather, 'くもり 時々 雨', '週間の古い天気は短期で上書き');
  assert.equal(tomorrow.tempMin, 5, '週間の気温も短期の観測所の値で上書き');
  assert.equal(tomorrow.tempMax, 9);
  assert.equal(tomorrow.reliability, 'A');
  assert.equal(forecast.weeklyDays[3].weather, '雨');
  assert.equal(forecast.pops6h.length, 5);
  assert.equal(normalizeForecast(null, '130010', '44132'), null);
  assert.equal(forecastFetchOfficeCode('014030'), '014100');
  assert.equal(forecastFetchOfficeCode('130000'), '130000');
});

test('VPFD: スロットに6時間降水確率が重なり、カバーする日が分かる', () => {
  const forecast = normalizeForecast(forecastJson(), '130010', '44132');
  const ts = normalizeTimeSeries(vpfdJson(), forecast.pops6h);
  assert.equal(ts.pointName, '東京');
  assert.equal(ts.slots.length, 10);
  assert.deepEqual(coveredDates(ts), ['2026-12-24', '2026-12-25']);
  assert.equal(ts.slots[0].pop, 10, '24日18時スロットは18〜24時の降水確率');
  assert.equal(ts.slots[4].pop, 60, '25日6時スロットは6〜12時の降水確率');
  assert.equal(ts.slots[4].weather, '雨');
  assert.equal(normalizeTimeSeries({}, []), null);
});

test('スロット展開: 3時間区間の値を一定とし、範囲外は端の値で inRange=false', () => {
  const ts = normalizeTimeSeries(vpfdJson(), []);
  const today = hourlyForDate(ts, '2026-12-24');
  assert.equal(today.length, 25);
  assert.equal(today[0].inRange, false, '18時より前は範囲外');
  assert.equal(today[18].weather, '晴れ');
  assert.equal(today[20].temp, 12, '区間内はスロット開始時刻の気温で一定');
  assert.equal(today[21].temp, 10);
  assert.equal(today[24].temp, 9, '翌0時は翌日の最初のスロット');
  const tomorrow = hourlyForDate(ts, '2026-12-25');
  assert.ok(tomorrow.slice(0, 24).every(h => h.inRange));
  assert.equal(tomorrow[7].weather, '雨');
  assert.equal(hourlyForDate(ts, '2026-12-27'), null, 'VPFD の無い日は絵にしない');
  const hour = pictureHour(tomorrow[7]);
  assert.deepEqual(hour, { temp: 8, condition: 'rain', intensity: 0.65, label: '雨', wind: 0, windX: 0 });
  assert.equal(pictureHour(today[0]).label, '予報の範囲外');
});

test('天気語と天気コードの対応', () => {
  assert.deepEqual(conditionFromWord('晴れ'), { condition: 'clear', intensity: 1 });
  assert.deepEqual(conditionFromWord('晴れ', 12), { condition: 'wind', intensity: 0.8 });
  assert.equal(conditionFromWord('くもり').condition, 'cloudy');
  assert.equal(conditionFromWord('雨か雪').condition, 'snow');
  assert.equal(conditionFromWord('雷雨').condition, 'storm');
  assert.equal(conditionFromWord('霧').condition, 'fog');
  assert.equal(conditionFromCode('202').icon, 'rain', '曇一時雨は雨の記号');
  assert.equal(conditionFromCode('201').icon, 'partly', '曇時々晴は晴れ間');
  assert.equal(conditionFromCode('218').icon, 'sleet', '曇後雨か雪はみぞれ');
  assert.equal(conditionFromCode('100').text, '晴');
  assert.equal(conditionFromCode('999').text, null);
});

const hierarchy = {
  offices: {
    130000: { name: '東京都', enName: 'Tokyo', children: ['130010'] },
    270000: { name: '大阪府', enName: 'Osaka', children: ['270000'] },
    '040000': { name: '宮城県', enName: 'Miyagi', children: ['040010'] },
  },
  class10s: {
    130010: { name: '東京地方', enName: 'Tokyo Region', parent: '130000', children: ['130011'] },
    270000: { name: '大阪府', enName: 'Osaka Prefecture', parent: '270000', children: ['270001'] },
    '040010': { name: '東部', enName: 'Eastern Region', parent: '040000', children: [] },
  },
  class15s: {
    130011: { name: '区部', parent: '130010', children: ['131010'] },
    270001: { name: '大阪市', parent: '270000', children: ['271000'] },
  },
  class20s: {
    131010: { name: '千代田区', parent: '130011' },
    271000: { name: '大阪市', parent: '270001' },
  },
};

test('地点検索: 区域名・都道府県名・市区町村名から一次細分区域を引く', () => {
  assert.equal(searchAreas(hierarchy, '東京')[0].class10, '130010');
  assert.equal(searchAreas(hierarchy, '東京')[0].enName, 'Tokyo Region', 'area.json の英語名を保持');
  assert.equal(searchAreas(hierarchy, '東京')[0].subEn, 'Tokyo');
  assert.equal(searchAreas(hierarchy, '大阪')[0].class10, '270000');
  const byCity = searchAreas(hierarchy, '千代田');
  assert.equal(byCity[0].class10, '130010');
  assert.equal(byCity[0].matched, '千代田区');
  assert.deepEqual(searchAreas(hierarchy, '存在しない地名'), []);
  assert.deepEqual(searchAreas(hierarchy, ''), []);
});

test('現在地: 最寄りの観測所の区域を返し、遠すぎれば null', () => {
  const forecastArea = { 130000: [{ class10: '130010', amedas: ['44132'] }] };
  const amedasTable = { 44132: { kjName: '東京', lat: [35, 41.4], lon: [139, 45.6] } };
  const found = nearestArea(forecastArea, amedasTable, hierarchy, 35.7, 139.75);
  assert.equal(found.class10, '130010');
  assert.equal(found.name, '東京地方');
  assert.equal(found.enName, 'Tokyo Region');
  assert.equal(nearestArea(forecastArea, amedasTable, hierarchy, 0, 0), null);
});

test('保存地点の補完: class10コードから都道府県名と英語名を引き直せる', () => {
  const filled = placeFromHierarchy(hierarchy, '040010');
  assert.deepEqual(filled, {
    class10: '040010', office: '040000', name: '東部', sub: '宮城県',
    enName: 'Eastern Region', subEn: 'Miyagi',
  });
  assert.equal(placeFromHierarchy(hierarchy, '999999'), null);
  assert.equal(placeFromHierarchy(null, '040010'), null);
  // 検索経由でも汎用名に都道府県名と英語名が付いてくる
  const found = searchAreas(hierarchy, '宮城')[0];
  assert.equal(found.class10, '040010');
  assert.equal(found.sub, '宮城県');
  assert.equal(found.enName, 'Eastern Region');
});
