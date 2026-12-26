// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the places you added, checked. A place is a Japan
// Meteorological Agency 一次細分区域 (class10):
//
//   { class10, office, name, sub, enName, subEn }
//   name: 区域名（東京地方）, sub: 都道府県名（東京都）,
//   enName/subEn: area.json の英語名（Tokyo Region / Tokyo）。無いこともある。

export const PLACES_MAX = 12;

/** 天気のソース: 気象庁（初期値）か Open-Meteo か。保存が無ければ気象庁。 */
export const WEATHER_SOURCES = ['jma', 'open-meteo'];
export const weatherSourceOf = saved => (WEATHER_SOURCES.includes(saved) ? saved : 'jma');

/** 初期地点: 東京地方。 */
export const DEFAULT_PLACE = Object.freeze({
  class10: '130010', office: '130000', name: '東京地方', sub: '東京都',
  enName: 'Tokyo Region', subEn: 'Tokyo',
});

const text = (value, max) => (typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, max) : '');
const code = value => (/^\d{6}$/.test(String(value ?? '')) ? String(value) : null);
const coord = (value, limit) => (Number.isFinite(value) && Math.abs(value) <= limit ? value : null);
const zone = value => {
  const name = text(value, 60);
  if (!name) return '';
  try { new Intl.DateTimeFormat('en', { timeZone: name }); return name; } catch { return ''; }
};

/** 海外地点（Open-Meteo表示）かどうか。国内区域は kind を持たない。 */
export const isWorldPlace = place => place?.kind === 'world';

/** 地点の識別子: 国内は class10、海外は 'w' + id。保存の shown とキャッシュの鍵。 */
export const placeId = place => (isWorldPlace(place) ? `w${place.id}` : place?.class10);

/** The places you added, checked (at most PLACES_MAX, no two the same). */
export function placesOf(state) {
  const list = Array.isArray(state?.places) ? state.places : [];
  const seen = new Set();
  const out = [];
  for (const place of list) {
    if (isWorldPlace(place)) {
      const id = /^[A-Za-z0-9:_.,-]{1,48}$/.test(String(place.id ?? '')) ? String(place.id) : null;
      const lat = coord(place.lat, 90);
      const lon = coord(place.lon, 180);
      const name = text(place.name, 60);
      const enName = text(place.enName, 60);
      if (!id || lat == null || lon == null || (!name && !enName) || seen.has(`w${id}`)) continue;
      seen.add(`w${id}`);
      out.push({
        kind: 'world', id,
        name: name || enName, sub: text(place.sub, 60),
        enName: enName || name, subEn: text(place.subEn, 60),
        admin: text(place.admin, 60), adminEn: text(place.adminEn, 60),
        lat, lon, timezone: zone(place.timezone),
      });
    } else {
      const class10 = code(place?.class10);
      const office = code(place?.office);
      if (!class10 || !office || seen.has(class10)) continue;
      seen.add(class10);
      out.push({
        class10, office,
        name: text(place.name, 40) || '区域', sub: text(place.sub, 40),
        enName: text(place.enName, 60), subEn: text(place.subEn, 60),
      });
    }
    if (out.length >= PLACES_MAX) break;
  }
  return out;
}

/**
 * 表示用の地名。「南部」「東部」のような汎用名は全国に複数あるので
 * 都道府県名を付ける（宮城県 東部）。区域名自体に都道府県名が入って
 * いれば重ねない（東京地方、大阪府）。英語も同じ（Miyagi (Eastern
 * Region)、Tokyo Region）。英語名が無ければ日本語の組み立てへ落とす。
 */
export function placeLabel(place, lang = 'ja') {
  if (!place) return '';
  if (isWorldPlace(place)) {
    // 海外は「都市名（国名）」/ "City (Country)"。国名が無ければ都市名だけ。
    const name = lang === 'en' ? (place.enName || place.name) : (place.name || place.enName);
    const sub = lang === 'en' ? place.subEn : place.sub;
    return sub && !name.includes(sub) ? (lang === 'en' ? `${name} (${sub})` : `${name}（${sub}）`) : name;
  }
  if (lang === 'en' && place.enName) {
    const sub = place.subEn ?? '';
    if (!sub || place.enName.includes(sub)) return place.enName;
    return `${sub} (${place.enName})`;
  }
  const name = place.name ?? '';
  const sub = place.sub ?? '';
  const stem = sub.replace(/(都|道|府|県)$/, '');
  if (!sub || (stem && name.includes(stem))) return name;
  return `${sub} ${name}`;
}

/** 英語名や都道府県名が欠けた保存地点があるか（旧バージョンの保存分）。 */
export const placesNeedEnrichment = places =>
  (places ?? []).some(place => !isWorldPlace(place) && (!place.enName || !place.subEn || !place.sub));

/** The place the app shows: the one chosen if it's still there, else the first, else Tokyo. */
export function shownPlace(state) {
  const places = placesOf(state);
  return places.find(place => placeId(place) === state?.shown) ?? places[0] ?? { ...DEFAULT_PLACE };
}
