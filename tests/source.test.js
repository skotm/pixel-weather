// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 天気のソース選択（気象庁が初期値／Open-Meteo）と、気象庁モードで
// 地域時系列予報の範囲を超えたら表示全体が Open-Meteo へ自動で
// 切り替わること、切り替えられないときの日別天気語フォールバック。
import test from 'node:test';
import assert from 'node:assert/strict';
import { WMO_WEATHER, wmoCondition } from '../src/conditions.js';
import { weatherSourceOf } from '../src/settings.js';
import {
  compassJa, complementWithOpenMeteo, fetchHourlyTemps, fetchOpenMeteoForecast,
  normalizeOpenMeteoCodes, normalizeOpenMeteoForecast, omHourlyForDate,
  openMeteoForecastUrl, openMeteoUrl, pictureHourOm,
} from '../src/openmeteo.js';
import {
  autoOpenMeteoForecast, dailyForDate, inTimeSeriesRange, jmaCoveredDates,
  jmaHourlyForDate, normalizeForecast, normalizeTimeSeries, pictureHour,
} from '../src/jma.js';
import { stringsOf, windTextEn } from '../src/i18n.js';
import { weekHtml } from '../src/ui/rows.js';

test('天気のソース: 初期値は気象庁、保存された選択だけが効く', () => {
  assert.equal(weatherSourceOf(undefined), 'jma');
  assert.equal(weatherSourceOf(null), 'jma');
  assert.equal(weatherSourceOf('jma'), 'jma');
  assert.equal(weatherSourceOf('open-meteo'), 'open-meteo');
  assert.equal(weatherSourceOf('nonsense'), 'jma');
  // 切替の文言と出典行（日英、重複しない1行）
  assert.equal(stringsOf('ja').sourceHeading, '天気のソース');
  assert.equal(stringsOf('ja').sourceOm, '予報：Open-Meteo');
  assert.equal(stringsOf('en').sourceHeading, 'Weather source');
  assert.equal(stringsOf('en').sourceOm, 'Forecast: Open-Meteo');
  assert.match(stringsOf('ja').sourceTempOmComplement, /範囲外：Open-Meteo/);
  assert.match(stringsOf('ja').omComplement, /範囲外.*Open-Meteo.*3時間ごと/);
  assert.match(stringsOf('en').omComplement, /Open-Meteo weather \(every 3 hours\)/);
  // 自動切替の出典行・注記（日英、1行）
  assert.equal(stringsOf('ja').sourceOmAuto, '予報：Open-Meteo（気象庁の予報範囲外）');
  assert.equal(stringsOf('en').sourceOmAuto, 'Forecast: Open-Meteo (outside JMA range)');
  assert.match(stringsOf('ja').autoSwitching, /範囲外.*Open-Meteoを表示中/);
  assert.match(stringsOf('en').autoSwitching, /Outside the JMA forecast range.*Open-Meteo/);
  assert.match(stringsOf('ja').omAuto, /自動で切り替わっています/);
  assert.match(stringsOf('en').omAuto, /switched to Open-Meteo automatically/);
});

test('WMO天気コード: 全コードに日英の言葉・アイコン・絵の条件と強さ', () => {
  const codes = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67,
    71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];
  assert.deepEqual(Object.keys(WMO_WEATHER).map(Number).sort((a, b) => a - b), codes);
  for (const code of codes) {
    const ja = wmoCondition(code, 'ja');
    const en = wmoCondition(code, 'en');
    assert.ok(ja.text && en.text && ja.icon, `${code}: 言葉とアイコン`);
    assert.ok(ja.intensity > 0 && ja.intensity <= 1, `${code}: 強さ`);
  }
  // chatcn fromWeatherCode と同じ区切り・強さ
  assert.deepEqual(wmoCondition(0), { text: '快晴', icon: 'clear', condition: 'clear', intensity: 1 });
  assert.equal(wmoCondition(2).condition, 'partly-cloudy');
  assert.equal(wmoCondition(3).condition, 'cloudy');
  assert.equal(wmoCondition(45).condition, 'fog');
  assert.deepEqual(
    [51, 53, 55, 61, 63, 65, 80, 81, 82].map(code => wmoCondition(code).intensity),
    [0.2, 0.3, 0.4, 0.4, 0.7, 1, 0.5, 0.75, 1],
  );
  assert.equal(wmoCondition(71).condition, 'snow');
  assert.equal(wmoCondition(95).condition, 'storm');
  assert.equal(wmoCondition(96, 'en').text, 'Thunderstorm, hail');
  assert.equal(wmoCondition(999).text, null, '未知のコードは言葉なし');
  assert.equal(compassJa(0), '北');
  assert.equal(compassJa(45), '北東');
  assert.equal(compassJa(180), '南');
  assert.equal(compassJa(null), null);
});

/** Open-Meteo 予報一式の形（7日分、時間別＋日別）。 */
function omForecastJson() {
  const time = [];
  const temperature_2m = [];
  const weather_code = [];
  const precipitation_probability = [];
  const wind_speed_10m = [];
  const wind_direction_10m = [];
  const dates = Array.from({ length: 7 }, (_, i) => `2026-12-${24 + i}`);
  for (const date of dates) {
    for (let hour = 0; hour < 24; hour += 1) {
      time.push(`${date}T${String(hour).padStart(2, '0')}:00`);
      temperature_2m.push(5 + hour / 10);
      weather_code.push(date === '2026-12-25' && hour >= 6 && hour < 18 ? 63 : 2);
      precipitation_probability.push(40);
      wind_speed_10m.push(3.2);
      wind_direction_10m.push(45);
    }
  }
  return {
    hourly: { time, temperature_2m, weather_code, precipitation_probability, wind_speed_10m, wind_direction_10m },
    daily: {
      time: dates,
      weather_code: [2, 63, 0, 3, 71, 95, 45],
      temperature_2m_max: [13, 9, 14, 10, 4, 12, 8],
      temperature_2m_min: [5, 5, 4, 6, -1, 7, 3],
      precipitation_probability_max: [20, 80, 0, 30, 60, 90, 10],
    },
  };
}

test('Open-Meteoモード: 時間別・日別の整形、7日辿れる、週間行もWMO', async () => {
  const forecast = normalizeOpenMeteoForecast(omForecastJson());
  assert.equal(forecast.dates.length, 7);
  assert.equal(forecast.days[1].wmoCode, 63);
  assert.equal(forecast.days[1].tempMax, 9);
  assert.equal(forecast.days[1].pop, 80);
  const hourly = omHourlyForDate(forecast, '2026-12-25');
  assert.equal(hourly.length, 25);
  assert.equal(hourly[12].code, 63);
  assert.deepEqual(pictureHourOm(hourly[12]), {
    temp: 6.2, condition: 'rain', intensity: 0.7, label: '雨',
    wind: ((3.2 - 2) / 10) ** 0.75, windX: -Math.sin(Math.PI / 4),
  });
  assert.equal(pictureHourOm(hourly[12], { lang: 'en' }).label, 'Rain');
  assert.equal(omHourlyForDate(forecast, '2027-01-05'), null, '範囲外の日は辿れない');
  assert.equal(normalizeOpenMeteoForecast({}), null);
  const url = openMeteoForecastUrl(35.69, 139.76);
  assert.match(url, /weather_code/);
  assert.match(url, /precipitation_probability/);
  assert.match(url, /wind_speed_unit=ms/);
  assert.match(url, /forecast_days=8|forecast_days=7/);
  const week = weekHtml(forecast.days, { units: { temperature: 'c' }, covered: new Set(forecast.dates) });
  assert.match(week, /雨/);
  assert.match(week, /降水確率 80%/);
  assert.equal((week.match(/data-day=/g) || []).length, 7, '全日絵で辿れる');
  const weekEn = weekHtml(forecast.days, { units: { temperature: 'c' }, covered: new Set(forecast.dates), lang: 'en' });
  assert.match(weekEn, /Rain/);
  assert.doesNotMatch(weekEn, /[ぁ-んァ-ヶ一-龠]/, '英語表示に日本語が残らない');
  // 取得失敗は例外（気象庁へ勝手に切り替えない前提）、座標なしは null
  await assert.rejects(
    fetchOpenMeteoForecast({ lat: 35.69, lon: 139.76 }, {
      fetchImpl: async () => ({ ok: false, status: 429 }),
    }),
    /open-meteo 429/,
  );
  assert.equal(await fetchOpenMeteoForecast(null), null);
  const fetched = await fetchOpenMeteoForecast({ lat: 35.69, lon: 139.76 }, {
    fetchImpl: async () => ({ ok: true, json: async () => omForecastJson() }),
  });
  assert.equal(fetched.dates.length, 7);
});

/** 気象庁モードの予報（府県・週間＋VPFD 24日18時〜25日21時）。 */
function jmaForecast() {
  const forecast = normalizeForecast([
    {
      publishingOffice: '気象庁',
      reportDatetime: '2026-12-24T17:00:00+09:00',
      timeSeries: [
        {
          timeDefines: ['2026-12-24T17:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00'],
          areas: [{
            area: { name: '東京地方', code: '130010' },
            weatherCodes: ['111', '203', '101'],
            weathers: ['晴れ　後　くもり', 'くもり　時々　雨', '晴れ　時々　くもり'],
            winds: ['北の風', '北の風　後　南の風　やや強く', '北の風'],
            waves: ['０．５メートル', '０．５メートル', '０．５メートル'],
          }],
        },
        {
          timeDefines: ['2026-12-24T18:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-25T06:00:00+09:00', '2026-12-25T12:00:00+09:00', '2026-12-25T18:00:00+09:00'],
          areas: [{ area: { name: '東京地方', code: '130010' }, pops: ['10', '30', '60', '70', '40'] }],
        },
        {
          timeDefines: ['2026-12-24T09:00:00+09:00', '2026-12-25T00:00:00+09:00', '2026-12-25T09:00:00+09:00'],
          areas: [{ area: { name: '東京', code: '44132' }, temps: ['13', '5', '9'] }],
        },
      ],
    },
    {
      publishingOffice: '気象庁',
      reportDatetime: '2026-12-23T17:00:00+09:00',
      timeSeries: [
        {
          timeDefines: ['2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00', '2026-12-27T00:00:00+09:00', '2026-12-31T00:00:00+09:00'],
          areas: [{
            area: { name: '東京地方', code: '130010' },
            weatherCodes: ['200', '101', '300', '400'],
            pops: ['50', '20', '80', ''],
            reliabilities: ['A', 'B', 'C', ''],
          }],
        },
        {
          timeDefines: ['2026-12-25T00:00:00+09:00', '2026-12-26T00:00:00+09:00', '2026-12-27T00:00:00+09:00', '2026-12-31T00:00:00+09:00'],
          areas: [{
            area: { name: '東京', code: '44132' },
            tempsMin: ['4', '6', '7', ''],
            tempsMax: ['10', '12', '11', ''],
          }],
        },
      ],
    },
  ], '130010', '44132');
  const times = [
    '2026-12-24T18:00:00+09:00', '2026-12-24T21:00:00+09:00',
    '2026-12-25T00:00:00+09:00', '2026-12-25T03:00:00+09:00',
    '2026-12-25T06:00:00+09:00', '2026-12-25T09:00:00+09:00',
    '2026-12-25T12:00:00+09:00', '2026-12-25T15:00:00+09:00',
    '2026-12-25T18:00:00+09:00', '2026-12-25T21:00:00+09:00',
  ];
  forecast.timeSeries = normalizeTimeSeries({
    publishingOffice: '気象庁',
    reportDateTime: '2026-12-24T17:00:00+09:00',
    areaTimeSeries: {
      timeDefines: times.map(dateTime => ({ dateTime, duration: 'PT3H' })),
      weather: ['晴れ', 'くもり', 'くもり', 'くもり', '雨', '雨', '雨', '雨', 'くもり', '晴れ'],
      wind: times.map(() => ({ direction: '北', speed: 2 })),
    },
    pointTimeSeries: {
      pointNameJP: '東京', pointNameEN: 'Tokyo',
      timeDefines: [...times, '2026-12-26T00:00:00+09:00'].map(dateTime => ({ dateTime })),
      temperature: [12, 10, 9, 8, 8, 6, 6, 6, 6, 6, 6],
    },
  }, forecast.pops6h);
  return forecast;
}

test('気象庁モード: 範囲外は日別天気語（遷移を落とさない・日別明示）がフォールバック', () => {
  const forecast = jmaForecast();
  assert.deepEqual(
    jmaCoveredDates(forecast),
    ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-31'],
    '週間分まで辿れる',
  );
  // 今日の早い時刻（VPFD開始前）は日別天気語の全文
  const today = jmaHourlyForDate(forecast, '2026-12-24');
  assert.equal(today[3].kind, 'daily');
  assert.equal(pictureHour(today[3]).label, '晴れ 後 くもり（日別）');
  assert.match(pictureHour(today[3], { lang: 'en' }).label, /Sunny → cloudy \(daily\)/);
  assert.equal(today[18].kind, 'slot', '範囲内はスロットのまま');
  // 明後日（府県予報の日別）: 遷移・6時間降水確率・風の文言
  const dayAfter = jmaHourlyForDate(forecast, '2026-12-26');
  assert.equal(dayAfter[12].kind, 'daily');
  assert.equal(pictureHour(dayAfter[12]).label, '晴れ 時々 くもり（日別）');
  assert.equal(dayAfter[12].windText, '北の風');
  // 3日先（週間予報のみ）: 日別降水確率と信頼度、風は無い
  const later = jmaHourlyForDate(forecast, '2026-12-27');
  assert.equal(pictureHour(later[12]).label, '雨（日別）');
  assert.equal(later[12].pop, 80);
  assert.equal(later[12].popKind, 'daily');
  assert.equal(later[12].windText, null);
  assert.equal(later[12].reliability, 'C');
  assert.equal(windTextEn('北の風　後　南の風　やや強く'), 'Wind from the north, later from the south, fairly strong');
  // 週間範囲外・過去の日は辿れない（範囲外のまま）
  assert.equal(jmaHourlyForDate(forecast, '2027-01-05'), null);
  assert.equal(dailyForDate(forecast, '2026-12-23'), null);
});

test('気象庁モード: 範囲外はOpen-Meteoの3時間スロットで補完、無ければ日別のまま', () => {
  const forecast = jmaForecast();
  const codesByHour = normalizeOpenMeteoCodes({
    hourly: {
      time: [
        '2026-12-24T00:00', '2026-12-24T03:00', '2026-12-24T06:00',
        '2026-12-26T12:00', '2026-12-27T00:00',
      ],
      weather_code: [0, 3, 61, 2, 71],
    },
  });
  const today = complementWithOpenMeteo(jmaHourlyForDate(forecast, '2026-12-24'), codesByHour, '2026-12-24');
  assert.equal(today[0].kind, 'om', '今日0時は補完スロット');
  assert.equal(today[0].slotHour, 0);
  assert.equal(pictureHour(today[0]).label, '快晴');
  assert.equal(today[4].kind, 'om');
  assert.equal(today[4].slotHour, 3, '3時間区間の開始時刻のコード');
  assert.equal(pictureHour(today[4]).label, 'くもり');
  assert.equal(today[7].kind, 'om');
  assert.equal(pictureHour(today[7]).label, '弱い雨');
  assert.equal(pictureHour(today[7], { lang: 'en' }).label, 'Light rain');
  assert.equal(today[18].kind, 'slot', '範囲内は気象庁スロットのまま');
  // 補完でも降水確率・風は日別予報由来のものを残す
  const dayAfter = complementWithOpenMeteo(jmaHourlyForDate(forecast, '2026-12-26'), codesByHour, '2026-12-26');
  assert.equal(dayAfter[13].kind, 'om');
  assert.equal(dayAfter[13].slotHour, 12);
  assert.equal(dayAfter[13].windText, '北の風');
  // コードが無い時刻は日別フォールバックのまま
  assert.equal(dayAfter[0].kind, 'daily');
  assert.equal(complementWithOpenMeteo(today, null, '2026-12-24'), today, '取得失敗時はそのまま');
  // 気温取得は過去側（past_days）と週間分、weather_code同梱
  const url = openMeteoUrl(35.69, 139.76);
  assert.match(url, /past_days=1/);
  assert.match(url, /forecast_days=8/);
  assert.match(url, /weather_code/);
});

test('気象庁モード: 範囲を超えたらOpen-Meteo全要素へ自動切替、範囲内は気象庁', async () => {
  const forecast = jmaForecast(); // VPFD 24日18時〜25日21時スロット
  const om = normalizeOpenMeteoForecast(omForecastJson()); // 24〜30日
  forecast.temps = { byHour: {}, codesByHour: {}, om };
  // 範囲内（今日18時・明日12時・明日23時は21時スロット内）は気象庁のまま
  for (const [date, hour] of [['2026-12-24', 18], ['2026-12-24', 23], ['2026-12-25', 0], ['2026-12-25', 12], ['2026-12-25', 23]]) {
    assert.equal(inTimeSeriesRange(forecast, date, hour), true, `${date} ${hour}時`);
    assert.equal(autoOpenMeteoForecast(forecast, date, hour), null, `${date} ${hour}時は切替なし`);
  }
  // 範囲外（今日の早い時刻・明後日・3日先）は自動切替
  for (const [date, hour] of [['2026-12-24', 0], ['2026-12-24', 3], ['2026-12-24', 17], ['2026-12-26', 12], ['2026-12-27', 12]]) {
    assert.equal(inTimeSeriesRange(forecast, date, hour), false, `${date} ${hour}時`);
    assert.equal(autoOpenMeteoForecast(forecast, date, hour), om, `${date} ${hour}時は自動切替`);
  }
  // 切替先は時間別そのまま: 天気・降水確率・風・週間すべてOpen-Meteo
  const switched = autoOpenMeteoForecast(forecast, '2026-12-26', 12);
  const entry = omHourlyForDate(switched, '2026-12-26')[12];
  assert.equal(entry.code, 2);
  assert.equal(entry.pop, 40, '降水確率はOpen-Meteoの1時間値');
  assert.equal(entry.windSpeed, 3.2);
  assert.equal(compassJa(entry.windDirection), '北東');
  assert.equal(switched.days.find(day => day.date === '2026-12-26').wmoCode, 0, '週間もOpen-Meteo日別');
  // 設定の選択は判定で書き換わらない（表示だけの一時切替）
  assert.equal(weatherSourceOf('jma'), 'jma');
  // Open-Meteo取得失敗（tempsなし／omなし）は切替せず日別フォールバック
  assert.equal(autoOpenMeteoForecast({ ...forecast, temps: null }, '2026-12-26', 12), null);
  assert.equal(autoOpenMeteoForecast({ ...forecast, temps: { byHour: {}, om: null } }, '2026-12-26', 12), null);
  const daily = jmaHourlyForDate({ ...forecast, temps: null }, '2026-12-26');
  assert.equal(pictureHour(daily[12]).label, '晴れ 時々 くもり（日別）');
  // Open-Meteoに無い日（31日）は切替せず範囲外・日別のまま
  assert.equal(autoOpenMeteoForecast(forecast, '2026-12-31', 12), null);
  // 気温取得に予報一式が同梱される（降水確率・風・日別、過去側〜週間分）
  const url = openMeteoUrl(35.69, 139.76);
  assert.match(url, /precipitation_probability/);
  assert.match(url, /wind_speed_10m/);
  assert.match(url, /daily=weather_code/);
  assert.match(url, /wind_speed_unit=ms/);
  const fetched = await fetchHourlyTemps({ lat: 35.69, lon: 139.76 }, {
    fetchImpl: async () => ({ ok: true, json: async () => omForecastJson() }),
  });
  assert.equal(fetched.om.days.length, 7);
  assert.equal(omHourlyForDate(fetched.om, '2026-12-25')[12].pop, 40);
});
