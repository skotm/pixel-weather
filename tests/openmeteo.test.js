// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 気温だけ Open-Meteo: 取得の整形、揃わなければ気象庁へフォールバック。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchHourlyTemps, normalizeOpenMeteo, openMeteoUrl, pictureTemps, tempsForDate,
} from '../src/openmeteo.js';
import {
  JMA_WEATHER_LABELS, JMA_WEATHER_LABELS_EN, jmaWeatherLabelEn, weatherWordEn,
} from '../src/conditions.js';
import { pictureHour } from '../src/jma.js';

function openMeteoJson() {
  const time = [];
  const temperature_2m = [];
  for (const date of ['2026-12-24', '2026-12-25', '2026-12-26']) {
    for (let hour = 0; hour < 24; hour += 1) {
      time.push(`${date}T${String(hour).padStart(2, '0')}:00`);
      temperature_2m.push(hour === 22 && date === '2026-12-24' ? 7.4 : 5 + hour / 10);
    }
  }
  return { hourly: { time, temperature_2m } };
}

test('Open-Meteo: 時間別気温を日本時間の時刻で引ける形にする', () => {
  const byHour = normalizeOpenMeteo(openMeteoJson());
  assert.equal(byHour['2026-12-24T22'], 7.4);
  const temps = tempsForDate(byHour, '2026-12-24');
  assert.equal(temps.length, 25);
  assert.equal(temps[22], 7.4);
  assert.equal(temps[24], 5, '翌0時は翌日の値');
  assert.equal(normalizeOpenMeteo({}), null);
  assert.equal(normalizeOpenMeteo({ hourly: { time: ['2026-12-24T00:00'], temperature_2m: [null] } }), null);
  const url = openMeteoUrl(35.69, 139.76);
  assert.match(url, /api\.open-meteo\.com\/v1\/forecast/);
  assert.match(url, /hourly=temperature_2m/);
  assert.match(url, /timezone=Asia%2FTokyo/);
});

test('Open-Meteo: 取得失敗は例外、座標が無ければ null', async () => {
  const ok = await fetchHourlyTemps({ lat: 35.69, lon: 139.76 }, {
    fetchImpl: async () => ({ ok: true, json: async () => openMeteoJson() }),
  });
  assert.equal(ok.byHour['2026-12-24T22'], 7.4);
  await assert.rejects(
    fetchHourlyTemps({ lat: 35.69, lon: 139.76 }, {
      fetchImpl: async () => ({ ok: false, status: 429 }),
    }),
    /open-meteo 429/,
  );
  assert.equal(await fetchHourlyTemps(null), null);
});

test('気温の選択: 揃えばOpen-Meteo、欠ければ気象庁へ丸ごとフォールバック', () => {
  const hourly = Array.from({ length: 25 }, (_, hour) => ({ hour, temp: 10 }));
  const byHour = normalizeOpenMeteo(openMeteoJson());
  const om = pictureTemps(hourly, byHour, '2026-12-24');
  assert.equal(om.source, 'open-meteo');
  assert.equal(om.temps[22], 7.4);
  assert.equal(pictureTemps(hourly, null, '2026-12-24').source, 'jma', '取得失敗');
  assert.deepEqual(pictureTemps(hourly, null, '2026-12-24').temps, Array(25).fill(10));
  const holed = { ...byHour };
  delete holed['2026-12-24T03'];
  assert.equal(pictureTemps(hourly, holed, '2026-12-24').source, 'jma', '穴があれば混ぜずにフォールバック');
  assert.equal(pictureTemps(hourly, byHour, '2027-01-01').source, 'jma', '範囲外の日');
});

test('絵の1時間: 気温だけ差し替え、天気と範囲外表示は気象庁のまま', () => {
  const entry = { hour: 22, temp: 10, weather: 'くもり', windSpeed: 2, inRange: true };
  assert.deepEqual(pictureHour(entry, { tempC: 7.4 }), {
    temp: 7.4, condition: 'cloudy', intensity: 1, label: 'くもり', wind: 0, windX: 0,
  });
  assert.equal(pictureHour(entry, { tempC: 7.4, lang: 'en' }).label, 'Cloudy');
  const outside = { ...entry, hour: 3, inRange: false };
  const shown = pictureHour(outside, { tempC: 4.2 });
  assert.equal(shown.temp, 4.2, '範囲外でも気温はOpen-Meteoの実値');
  assert.equal(shown.label, '予報の範囲外', '天気は範囲外と明示');
  assert.equal(pictureHour(outside, { tempC: 4.2, lang: 'en' }).label, 'Outside forecast range');
  assert.equal(pictureHour(entry).temp, 10, '差し替え無しは気象庁の気温');
});

test('英語の天気文: コード表は日本語表と同集合、遷移を落とさない', () => {
  assert.deepEqual(
    Object.keys(JMA_WEATHER_LABELS_EN).sort(),
    Object.keys(JMA_WEATHER_LABELS).sort(),
  );
  assert.equal(jmaWeatherLabelEn('200'), 'Cloudy');
  assert.equal(jmaWeatherLabelEn('212'), 'Cloudy → brief rain');
  assert.equal(jmaWeatherLabelEn('212', true), 'Cloudy, later brief rain');
  assert.equal(jmaWeatherLabelEn('999'), null);
  assert.equal(weatherWordEn('晴れ'), 'Sunny');
  assert.equal(weatherWordEn('くもり'), 'Cloudy');
  assert.equal(weatherWordEn('雨か雪'), 'Rain or snow');
  assert.equal(weatherWordEn('雷雨'), 'Thunderstorm');
  assert.equal(weatherWordEn('霧'), 'Fog');
});
