// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 日の出・日の入りの天文計算（NOAA の近似式）。予報ではないので計算で求める。
// 座標は区域の代表地点（気象庁 forecast_area.json 対応表のアメダス観測所、
// 座標は amedastable.json）。時刻は日本時間の小数（例: 6.5 = 6時30分）。

const RAD = Math.PI / 180;

/**
 * その日の日の出・日の入り（日本時間の小数）。
 * date: 'YYYY-MM-DD'、lat/lon: 度。極夜・白夜では null を返す。
 */
export function sunTimes(date, lat, lon) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // 年初からの日数（うるう年込み）
  const start = Date.UTC(y, 0, 0);
  const dayOfYear = Math.floor((Date.UTC(y, m - 1, d) - start) / 86400_000);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const gamma = (2 * Math.PI / (leap ? 366 : 365)) * (dayOfYear - 1);
  // 均時差（分）と太陽赤緯（ラジアン）
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  // 日の出・日の入りの時角（太陽高度 -0.833°: 大気差と太陽半径）
  const cosHa = (Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)))
    - Math.tan(lat * RAD) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const ha = Math.acos(cosHa) / RAD; // 度
  // UTC の分: 720 - 4*(経度 ± 時角) - 均時差。日本時間は UTC+9。
  const sunriseUtc = 720 - 4 * (lon + ha) - eqTime;
  const sunsetUtc = 720 - 4 * (lon - ha) - eqTime;
  const toJst = minutes => ((minutes + 9 * 60) % 1440 + 1440) % 1440 / 60;
  return { sunrise: toJst(sunriseUtc), sunset: toJst(sunsetUtc) };
}
