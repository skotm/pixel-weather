// 海外地点: 保存・復元、地名表示、現地時間、Geocoding の整形、
// Open-Meteo 取得のタイムゾーン。API の実応答の形をフィクスチャで使う。
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isWorldPlace, placeId, placeLabel, placesNeedEnrichment, placesOf, shownPlace,
} from '../src/settings.js';
import { nowInZone, timeZoneOffsetHours } from '../src/units.js';
import { sunTimes } from '../src/sun.js';
import {
  fetchWorldPlaceNames, geocodingSearchUrl, normalizeGeocoding, searchWorldPlaces,
} from '../src/geocoding.js';
import { fetchOpenMeteoForecast, openMeteoForecastUrl } from '../src/openmeteo.js';

const london = {
  kind: 'world', id: '2643743', name: 'ロンドン', sub: '英国',
  enName: 'London', subEn: 'United Kingdom', admin: 'イングランド', adminEn: 'England',
  lat: 51.50853, lon: -0.12574, timezone: 'Europe/London',
};
const tokyo = {
  class10: '130010', office: '130000', name: '東京地方', sub: '東京都',
  enName: 'Tokyo Region', subEn: 'Tokyo',
};

test('海外地点は国内地点と混ぜて保存・復元できる（旧保存分とも互換）', () => {
  const places = placesOf({ places: [tokyo, london, london] });
  assert.equal(places.length, 2);
  assert.deepEqual(places[0], tokyo); // 国内の形は従来どおり
  assert.equal(isWorldPlace(places[1]), true);
  assert.equal(placeId(places[1]), 'w2643743');
  assert.equal(shownPlace({ places, shown: 'w2643743' }).name, 'ロンドン');
  assert.equal(shownPlace({ places, shown: '130010' }).name, '東京地方');
  // 壊れた海外地点は落とす（座標範囲外・名前なし・不正なタイムゾーンは空に）
  assert.deepEqual(placesOf({ places: [{ ...london, lat: 999 }] }), []);
  assert.deepEqual(placesOf({ places: [{ ...london, name: '', enName: '' }] }), []);
  assert.equal(placesOf({ places: [{ ...london, timezone: 'Nowhere/Special' }] })[0].timezone, '');
  // 現在地の座標登録の形も保存できる
  const here = {
    kind: 'world', id: 'geo:51.508,-0.126', name: '現在地', sub: '',
    enName: 'Current location', subEn: '', admin: '', adminEn: '',
    lat: 51.508, lon: -0.126, timezone: 'Europe/London',
  };
  assert.equal(placesOf({ places: [here] }).length, 1);
  // 英語名補完の対象は国内地点だけ
  assert.equal(placesNeedEnrichment([london]), false);
});

test('海外地点の地名は都市名（国名）で、日英どちらも自然に出る', () => {
  assert.equal(placeLabel(london, 'ja'), 'ロンドン（英国）');
  assert.equal(placeLabel(london, 'en'), 'London (United Kingdom)');
  assert.equal(placeLabel({ ...london, sub: '', subEn: '' }, 'ja'), 'ロンドン');
});

test('現地時間: 地点のタイムゾーンで日付と時刻を数える', () => {
  const at = Date.UTC(2026, 11, 26, 4, 0); // 日本時間 12/26 13:00
  assert.deepEqual(nowInZone('Asia/Tokyo', at), { date: '2026-12-26', hour: 13 });
  assert.deepEqual(nowInZone('Europe/London', at), { date: '2026-12-26', hour: 4 });
  assert.deepEqual(nowInZone('America/New_York', at), { date: '2026-12-25', hour: 23 });
  // 不正なタイムゾーンは日本時間へ落とす
  assert.deepEqual(nowInZone('Nowhere/Special', at), { date: '2026-12-26', hour: 13 });
  // 夏時間と30分・45分単位のずれ
  assert.equal(timeZoneOffsetHours('Europe/London', Date.UTC(2026, 6, 1)), 1);
  assert.equal(timeZoneOffsetHours('Europe/London', at), 0);
  assert.equal(timeZoneOffsetHours('Asia/Kathmandu', at), 5.75);
});

test('日の出・日の入りは現地時間で出る', () => {
  const winter = sunTimes('2026-12-26', 51.5085, -0.1257, 0);
  assert.ok(winter.sunrise > 7.9 && winter.sunrise < 8.3, `sunrise ${winter.sunrise}`);
  assert.ok(winter.sunset > 15.7 && winter.sunset < 16.1, `sunset ${winter.sunset}`);
  // ずれを渡さなければ従来どおり日本時間
  const tokyoSun = sunTimes('2026-12-22', 35.69, 139.76);
  assert.ok(tokyoSun.sunrise > 6.7 && tokyoSun.sunrise < 7.0);
});

const geocodingFixture = {
  results: [
    {
      id: 2643743, name: 'ロンドン', latitude: 51.50853, longitude: -0.12574,
      country_code: 'GB', timezone: 'Europe/London', country: '英国', admin1: 'イングランド',
    },
    {
      id: 1850147, name: '東京都', latitude: 35.6895, longitude: 139.69171,
      country_code: 'JP', timezone: 'Asia/Tokyo', country: '日本', admin1: '東京都',
    },
    { id: 1, name: '壊れた件', latitude: 'x', longitude: 0, country_code: 'GB' },
  ],
};

test('Geocoding の整形: 日本の結果と壊れた件を除き、検索言語の名前だけ入れる', () => {
  const places = normalizeGeocoding(geocodingFixture, 'ja');
  assert.equal(places.length, 1);
  assert.equal(places[0].name, 'ロンドン');
  assert.equal(places[0].sub, '英国');
  assert.equal(places[0].enName, '');
  assert.equal(places[0].timezone, 'Europe/London');
  assert.deepEqual(normalizeGeocoding(null, 'ja'), []);
  assert.match(geocodingSearchUrl('ロンドン', 'ja'), /language=ja/);
  assert.match(geocodingSearchUrl('London', 'en'), /language=en/);
});

test('海外検索と、もう一方の言語の名前補完（フィクスチャ）', async () => {
  const searchFetch = async url => {
    assert.match(String(url), /geocoding-api\.open-meteo\.com\/v1\/search/);
    return { ok: true, json: async () => geocodingFixture };
  };
  const found = await searchWorldPlaces('ロンドン', 'ja', { fetchImpl: searchFetch });
  assert.equal(found[0].id, '2643743');

  const getFetch = async url => {
    assert.match(String(url), /\/v1\/get\?id=2643743&language=en/);
    return {
      ok: true,
      json: async () => ({
        id: 2643743, name: 'London', latitude: 51.50853, longitude: -0.12574,
        country_code: 'GB', timezone: 'Europe/London', country: 'United Kingdom', admin1: 'England',
      }),
    };
  };
  const filled = await fetchWorldPlaceNames(found[0], 'en', { fetchImpl: getFetch });
  assert.equal(filled.name, 'ロンドン');
  assert.equal(filled.enName, 'London');
  assert.equal(filled.subEn, 'United Kingdom');
  // 失敗しても元の地点のまま
  const failed = await fetchWorldPlaceNames(found[0], 'en', {
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(failed.enName, '');
});

test('Open-Meteo 取得は地点のタイムゾーンで要求し、応答のタイムゾーンを残す', async () => {
  assert.match(openMeteoForecastUrl(51.5, -0.12, 'Europe/London'), /timezone=Europe%2FLondon/);
  assert.match(openMeteoForecastUrl(35.69, 139.76), /timezone=Asia%2FTokyo/);
  const hourly = {
    time: Array.from({ length: 48 }, (_, i) =>
      `2026-12-${26 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`),
    temperature_2m: Array(48).fill(5),
    weather_code: Array(48).fill(3),
    precipitation_probability: Array(48).fill(10),
    wind_speed_10m: Array(48).fill(3),
    wind_direction_10m: Array(48).fill(270),
  };
  const fetchImpl = async url => {
    assert.match(String(url), /timezone=Europe%2FLondon/);
    return {
      ok: true,
      json: async () => ({
        timezone: 'Europe/London', utc_offset_seconds: 0, hourly,
        daily: {
          time: ['2026-12-26', '2026-12-27'], weather_code: [3, 61],
          temperature_2m_max: [7, 8], temperature_2m_min: [2, 3],
          precipitation_probability_max: [10, 60],
        },
      }),
    };
  };
  const forecast = await fetchOpenMeteoForecast(
    { lat: 51.50853, lon: -0.12574, timezone: 'Europe/London' }, { fetchImpl },
  );
  assert.equal(forecast.timezone, 'Europe/London');
  assert.deepEqual(forecast.dates, ['2026-12-26', '2026-12-27']);
});
