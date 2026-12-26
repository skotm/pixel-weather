// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 海外地点の検索: Open-Meteo Geocoding API（無料・キー不要）。
// 都市名（日本語でも引ける）から座標・国名・タイムゾーンを取り、
// 天気は Open-Meteo の時間別予報をその地点の現地時間で表示する。
// 国内の地点は気象庁の一次細分区域（src/jma.js）で扱うため、
// 日本の結果はここでは除く（同じ都市が二重に出ないように）。
//
// Geocoding のデータも Open-Meteo の提供で、出典表示は天気と同じ
// 出典行・シート・README でまかなう（無料APIは非商用のみ、
// データは CC BY 4.0）。

const API = 'https://geocoding-api.open-meteo.com/v1';

export function geocodingSearchUrl(query, lang = 'ja', count = 8) {
  const params = new URLSearchParams({
    name: String(query ?? '').trim(),
    count: String(count),
    language: lang === 'en' ? 'en' : 'ja',
    format: 'json',
  });
  return `${API}/search?${params}`;
}

const textOf = value => (typeof value === 'string' ? value.trim() : '');

/**
 * 検索結果1件を海外地点（src/settings.js の kind: 'world'）に整える。
 * 名前・国名は検索した言語のものだけ入れる（もう一方の言語は
 * 選んだときに fetchWorldPlaceNames で補う）。整えられなければ null。
 */
export function worldPlaceOf(result, lang = 'ja') {
  if (!result || result.id == null) return null;
  if (result.country_code === 'JP') return null; // 国内は気象庁の区域で
  const lat = result.latitude;
  const lon = result.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const name = textOf(result.name);
  if (!name) return null;
  const country = textOf(result.country);
  const admin = textOf(result.admin1);
  const place = {
    kind: 'world',
    id: String(result.id),
    name: '', sub: '', enName: '', subEn: '', admin: '', adminEn: '',
    lat, lon,
    timezone: textOf(result.timezone),
  };
  if (lang === 'en') {
    place.enName = name; place.subEn = country; place.adminEn = admin;
  } else {
    place.name = name; place.sub = country; place.admin = admin;
  }
  return place;
}

/** 検索結果一式を海外地点の配列に（日本の結果と壊れた件は除く）。 */
export function normalizeGeocoding(json, lang = 'ja') {
  const results = Array.isArray(json?.results) ? json.results : [];
  return results.map(result => worldPlaceOf(result, lang)).filter(Boolean);
}

/** 海外の都市を検索する。失敗は例外（呼び出し側で正直に表示する）。 */
export async function searchWorldPlaces(query, lang = 'ja', { signal, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(geocodingSearchUrl(query, lang), { signal });
  if (!response.ok) throw new Error(`geocoding ${response.status}`);
  return normalizeGeocoding(await response.json(), lang);
}

/**
 * 選んだ海外地点の、もう一方の言語の名前・国名・州名を補う
 * （geocoding の id 引き）。現在地の座標登録など id が数字でない
 * 地点や、取得失敗のときは元の地点のまま返す。
 */
export async function fetchWorldPlaceNames(place, lang, { signal, fetchImpl = fetch } = {}) {
  if (!place || !/^\d+$/.test(String(place.id))) return place;
  try {
    const params = new URLSearchParams({
      id: String(place.id),
      language: lang === 'en' ? 'en' : 'ja',
      format: 'json',
    });
    const response = await fetchImpl(`${API}/get?${params}`, { signal });
    if (!response.ok) return place;
    const filled = worldPlaceOf(await response.json(), lang);
    if (!filled) return place;
    return {
      ...place,
      name: place.name || filled.name,
      sub: place.sub || filled.sub,
      admin: place.admin || filled.admin,
      enName: place.enName || filled.enName,
      subEn: place.subEn || filled.subEn,
      adminEn: place.adminEn || filled.adminEn,
      timezone: place.timezone || filled.timezone,
    };
  } catch {
    return place;
  }
}
