// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Open-Meteo の時間別予報。天気のソースが気象庁のときは、絵の下の
// 気温バーと大きな気温数字の1時間刻みの気温を受け持ち、地域時系列
// 予報（VPFD）の範囲を超えた時刻は表示全体（天気・降水確率・風・
// 週間）が自動で Open-Meteo 表示に切り替わる（設定の選択は書き換え
// ない。判定は src/jma.js の autoOpenMeteoForecast）。範囲内は気象庁
// （src/jma.js）。天気のソースに Open-Meteo を選んだときは、天気・
// 気温・降水確率・風・週間すべてをここから取る（7日分、時間別）。
// 座標は区域の代表地点（気象庁 forecast_area.json 対応表のアメダス観測所）。
// 海外地点（src/geocoding.js で検索）はその都市の座標で、時刻はその
// 地点のタイムゾーン（現地時間）で取る。
//
// Open-Meteo の無料APIは非商用のみ。データ自体は CC BY 4.0 で、出典表示
// （画面の出典行とシート注記、README）が要る。
// 気温だけの取得に失敗したら呼び出し側が気象庁の気温へフォールバック
// して、その旨を表示する。Open-Meteo ソースの取得失敗は勝手に気象庁へ
// 切り替えず、失敗として表示する（前回取得分があればその旨明示）。

import { pictureWind, wmoCondition } from './conditions.js';

const API = 'https://api.open-meteo.com/v1/forecast';

export function openMeteoUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    // 気温バー用に加え、気象庁モードで地域時系列予報の範囲を超えた
    // ときに表示全体を自動で切り替えるため、天気・降水確率・風・
    // 日別（週間）も一式一緒に取る（取得は1回）
    hourly: 'temperature_2m,weather_code,precipitation_probability,wind_speed_10m,wind_direction_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'Asia/Tokyo',
    // 今日の早い時刻（過去側）を埋めるため昨日分から、週間分（7日先）まで
    past_days: '1',
    forecast_days: '8',
    wind_speed_unit: 'ms',
  });
  return `${API}?${params}`;
}

/**
 * Open-Meteo の時間別気温を { 'YYYY-MM-DDTHH': °C } に整える。
 * 時刻は Asia/Tokyo で要求しているので、そのまま日本時間の時刻として読む。
 * 形が違えば null。
 */
export function normalizeOpenMeteo(json) {
  const times = json?.hourly?.time;
  const temps = json?.hourly?.temperature_2m;
  if (!Array.isArray(times) || !Array.isArray(temps) || times.length !== temps.length) return null;
  const byHour = {};
  times.forEach((time, i) => {
    const temp = temps[i];
    if (typeof time === 'string' && time.length >= 13 && Number.isFinite(temp)) {
      byHour[time.slice(0, 13)] = temp;
    }
  });
  return Object.keys(byHour).length ? byHour : null;
}

/** Open-Meteo の時間別 weather_code を { 'YYYY-MM-DDTHH': WMOコード } に。 */
export function normalizeOpenMeteoCodes(json) {
  const times = json?.hourly?.time;
  const codes = json?.hourly?.weather_code;
  if (!Array.isArray(times) || !Array.isArray(codes) || times.length !== codes.length) return null;
  const byHour = {};
  times.forEach((time, i) => {
    if (typeof time === 'string' && time.length >= 13 && Number.isFinite(codes[i])) {
      byHour[time.slice(0, 13)] = codes[i];
    }
  });
  return Object.keys(byHour).length ? byHour : null;
}

/**
 * 代表地点の時間別気温と weather_code、予報一式（om、自動切替用）を取る。
 * 失敗は例外（呼び出し側で気象庁の気温・日別天気語へフォールバック）。
 * 日別が欠けて一式に整えられなくても気温は使う（om: null、その場合
 * 自動切替はせず従来の補完・日別表示になる）。
 */
export async function fetchHourlyTemps(point, { signal, fetchImpl = fetch } = {}) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return null;
  const response = await fetchImpl(openMeteoUrl(point.lat, point.lon), { signal });
  if (!response.ok) throw new Error(`open-meteo ${response.status}`);
  const json = await response.json();
  const byHour = normalizeOpenMeteo(json);
  if (!byHour) throw new Error('open-meteo parse failed');
  return {
    byHour,
    codesByHour: normalizeOpenMeteoCodes(json),
    om: normalizeOpenMeteoForecast(json),
    fetchedAt: Date.now(),
  };
}

/**
 * 気象庁モードの絵で、地域時系列予報（VPFD）の範囲外の時刻のラベルを
 * Open-Meteo の weather_code の3時間スロットで補完する（表示時刻自体が
 * 範囲外なら自動切替で時間別そのままになるため、これは範囲内の時刻を
 * 見ているときの他の時刻と、自動切替できないときのフォールバック）。
 * スロット開始時刻のコードを
 * 区間（開始〜開始+3時間）の天気とし、kind: 'om' とする（表示側で
 * 「範囲外はOpen-Meteo（3時間ごと）」と明示する）。降水確率・風・
 * 日別気温は元のエントリ（日別予報由来）のものを残す。コードが無い
 * 時刻は元のまま（日別天気語のフォールバック）。
 */
const nextDate = date => new Date(Date.parse(`${date}T00:00:00Z`) + 86400_000)
  .toISOString().slice(0, 10);

export function complementWithOpenMeteo(entries, codesByHour, date) {
  if (!entries || !codesByHour) return entries;
  const next = nextDate(date);
  return entries.map(entry => {
    if (entry.kind === 'slot') return entry;
    const slotHour = entry.hour === 24 ? 24 : entry.hour - (entry.hour % 3);
    const key = slotHour === 24
      ? `${next}T00`
      : `${date}T${String(slotHour).padStart(2, '0')}`;
    const code = codesByHour[key];
    if (!Number.isFinite(code)) return entry;
    return { ...entry, kind: 'om', slotHour, wmoCode: code, weather: null, weatherCode: null };
  });
}

/** ある日の0時〜翌0時の気温（25件）。無い時刻は null。 */
export function tempsForDate(byHour, date) {
  if (!byHour || !date) return null;
  const next = nextDate(date);
  return Array.from({ length: 25 }, (_, hour) => {
    const key = hour === 24
      ? `${next}T00`
      : `${date}T${String(hour).padStart(2, '0')}`;
    const temp = byHour[key];
    return Number.isFinite(temp) ? temp : null;
  });
}

/**
 * 絵に渡す気温を決める。Open-Meteo のその日の値が揃っていればそれを
 * （天気の範囲外の時刻も含め、実値として）、揃っていなければ気象庁の
 * 3時間スロット気温へ丸ごとフォールバックする。混ぜると出典が曖昧に
 * なるため、部分的な穴埋めはしない。
 * 戻り値: { temps: 25件の°C（null可）, source: 'open-meteo' | 'jma' }
 */
export function pictureTemps(hourlyEntries, byHour, date) {
  const om = tempsForDate(byHour, date);
  if (om && om.slice(0, 24).every(temp => temp != null)) {
    return { temps: om.map((temp, hour) => temp ?? om[23]), source: 'open-meteo' };
  }
  return { temps: hourlyEntries.map(entry => entry.temp), source: 'jma' };
}

// ── 天気のソースが Open-Meteo のとき ──

export function openMeteoForecastUrl(lat, lon, timezone = 'Asia/Tokyo') {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: 'temperature_2m,weather_code,precipitation_probability,wind_speed_10m,wind_direction_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    // 海外地点はその地点のタイムゾーン（現地時間）で取る
    timezone: timezone || 'auto',
    forecast_days: '7',
    wind_speed_unit: 'ms',
  });
  return `${API}?${params}`;
}

const finiteOrNull = value => (Number.isFinite(value) ? value : null);

/**
 * Open-Meteo の予報一式（時間別＋日別）を表示用に整える。
 * byHour: { 'YYYY-MM-DDTHH': { temp, code, pop, windSpeed, windDirection } }
 *   （pop は降水確率%、windSpeed は m/s、windDirection は度）
 * days: 週間表示用の日別（天気コード・最高/最低・降水確率の最大）
 * dates: 絵で辿れる日（時間別の気温と天気コードが24時間そろう日）
 * 形が違えば null。
 */
export function normalizeOpenMeteoForecast(json) {
  const hourly = json?.hourly;
  const daily = json?.daily;
  if (!Array.isArray(hourly?.time) || !Array.isArray(daily?.time)) return null;
  const column = (block, name, length) => {
    const values = Array.isArray(block?.[name]) ? block[name] : [];
    return Array.from({ length }, (_, i) => finiteOrNull(values[i]));
  };
  const times = hourly.time;
  const temps = column(hourly, 'temperature_2m', times.length);
  const codes = column(hourly, 'weather_code', times.length);
  const pops = column(hourly, 'precipitation_probability', times.length);
  const windSpeeds = column(hourly, 'wind_speed_10m', times.length);
  const windDirections = column(hourly, 'wind_direction_10m', times.length);
  const byHour = {};
  times.forEach((time, i) => {
    if (typeof time !== 'string' || time.length < 13) return;
    byHour[time.slice(0, 13)] = {
      temp: temps[i], code: codes[i], pop: pops[i],
      windSpeed: windSpeeds[i], windDirection: windDirections[i],
    };
  });
  const dayCount = daily.time.length;
  const dayCodes = column(daily, 'weather_code', dayCount);
  const dayMax = column(daily, 'temperature_2m_max', dayCount);
  const dayMin = column(daily, 'temperature_2m_min', dayCount);
  const dayPops = column(daily, 'precipitation_probability_max', dayCount);
  const days = daily.time
    .map((date, i) => (typeof date === 'string' && date.length >= 10 ? {
      date: date.slice(0, 10),
      wmoCode: dayCodes[i],
      tempMax: dayMax[i],
      tempMin: dayMin[i],
      pop: dayPops[i],
      reliability: null,
    } : null))
    .filter(Boolean);
  const dates = days.map(day => day.date).filter(date =>
    Array.from({ length: 24 }, (_, hour) => byHour[`${date}T${String(hour).padStart(2, '0')}`])
      .every(entry => entry && entry.temp != null && entry.code != null));
  if (!dates.length) return null;
  return {
    byHour, days, dates,
    timezone: typeof json.timezone === 'string' ? json.timezone : null,
    utcOffsetSeconds: finiteOrNull(json.utc_offset_seconds),
  };
}

/** 代表地点の Open-Meteo 予報一式を取る。失敗は例外（呼び出し側で表示）。 */
export async function fetchOpenMeteoForecast(point, { signal, fetchImpl = fetch } = {}) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return null;
  const response = await fetchImpl(openMeteoForecastUrl(point.lat, point.lon, point.timezone), { signal });
  if (!response.ok) throw new Error(`open-meteo ${response.status}`);
  const forecast = normalizeOpenMeteoForecast(await response.json());
  if (!forecast) throw new Error('open-meteo parse failed');
  return { ...forecast, fetchedAt: Date.now() };
}

/** ある日の時間別（25件、翌0時を含む）。辿れない日は null。 */
export function omHourlyForDate(forecast, date) {
  if (!forecast?.dates?.includes(date)) return null;
  const next = nextDate(date);
  return Array.from({ length: 25 }, (_, hour) => {
    const key = hour === 24 ? `${next}T00` : `${date}T${String(hour).padStart(2, '0')}`;
    const entry = forecast.byHour[key] ?? forecast.byHour[`${date}T23`] ?? {};
    return { hour, ...entry };
  });
}

/** 絵に渡す1時間分（Open-Meteo）: { temp, condition, intensity, label, wind, windX }。 */
export function pictureHourOm(entry, { toTemp = c => c, lang = 'ja' } = {}) {
  const { text, condition, intensity } = wmoCondition(entry?.code, lang);
  return {
    temp: entry?.temp == null ? null : toTemp(entry.temp),
    condition,
    intensity,
    label: text ?? '—',
    ...pictureWind(entry?.windSpeed, entry?.windDirection),
  };
}

const COMPASS_JA = [
  '北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東',
  '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西',
];

/** 風向（度）→ 16方位の日本語。英語は i18n の windDirectionEn で引く。 */
export function compassJa(degrees) {
  if (!Number.isFinite(degrees)) return null;
  return COMPASS_JA[Math.round(((degrees % 360) + 360) % 360 / 22.5) % 16];
}
