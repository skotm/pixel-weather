// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 気温だけ Open-Meteo の時間別予報を使う。天気の言葉・絵の条件・週間・
// 降水確率・風は気象庁のまま（src/jma.js）で、ここが受け持つのは
// 絵の下の気温バーと大きな気温数字の1時間刻みの値だけ。
// 座標は区域の代表地点（気象庁 forecast_area.json 対応表のアメダス観測所）。
//
// Open-Meteo の無料APIは非商用のみ。データ自体は CC BY 4.0 で、出典表示
// （画面の出典行とシート注記、README）が要る。
// 取得に失敗したら null を返し、呼び出し側が気象庁の3時間気温へ
// フォールバックして、その旨を表示する。

const API = 'https://api.open-meteo.com/v1/forecast';

export function openMeteoUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: 'temperature_2m',
    timezone: 'Asia/Tokyo',
    forecast_days: '3',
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

/** 代表地点の時間別気温を取る。失敗は例外（呼び出し側でフォールバック）。 */
export async function fetchHourlyTemps(point, { signal, fetchImpl = fetch } = {}) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return null;
  const response = await fetchImpl(openMeteoUrl(point.lat, point.lon), { signal });
  if (!response.ok) throw new Error(`open-meteo ${response.status}`);
  const byHour = normalizeOpenMeteo(await response.json());
  if (!byHour) throw new Error('open-meteo parse failed');
  return { byHour, fetchedAt: Date.now() };
}

/** ある日の0時〜翌0時の気温（25件）。無い時刻は null。 */
export function tempsForDate(byHour, date) {
  if (!byHour || !date) return null;
  const next = new Date(Date.parse(`${date}T00:00:00+09:00`) + 86400_000 + 9 * 3600_000)
    .toISOString().slice(0, 10);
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
