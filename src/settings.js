// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the places you added, checked. A place is a Japan
// Meteorological Agency 一次細分区域 (class10):
//
//   { class10, office, name, sub, enName, subEn }
//   name: 区域名（東京地方）, sub: 都道府県名（東京都）,
//   enName/subEn: area.json の英語名（Tokyo Region / Tokyo）。無いこともある。

export const PLACES_MAX = 12;

/** 初期地点: 東京地方。 */
export const DEFAULT_PLACE = Object.freeze({
  class10: '130010', office: '130000', name: '東京地方', sub: '東京都',
  enName: 'Tokyo Region', subEn: 'Tokyo',
});

const text = (value, max) => (typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, max) : '');
const code = value => (/^\d{6}$/.test(String(value ?? '')) ? String(value) : null);

/** The places you added, checked (at most PLACES_MAX, no two the same). */
export function placesOf(state) {
  const list = Array.isArray(state?.places) ? state.places : [];
  const seen = new Set();
  const out = [];
  for (const place of list) {
    const class10 = code(place?.class10);
    const office = code(place?.office);
    if (!class10 || !office || seen.has(class10)) continue;
    seen.add(class10);
    out.push({
      class10, office,
      name: text(place.name, 40) || '区域', sub: text(place.sub, 40),
      enName: text(place.enName, 60), subEn: text(place.subEn, 60),
    });
    if (out.length >= PLACES_MAX) break;
  }
  return out;
}

/** The place the app shows: the one chosen if it's still there, else the first, else Tokyo. */
export function shownPlace(state) {
  const places = placesOf(state);
  return places.find(place => place.class10 === state?.shown) ?? places[0] ?? { ...DEFAULT_PLACE };
}
