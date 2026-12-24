// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: temperatures as you read them, days in Japan time.
// Temperatures come in as °C.

export const UNIT_CHOICES = Object.freeze({
  temperature: [['c', '°C'], ['f', '°F']],
});

/** The default units: °C. */
export function regionUnits() {
  return { temperature: 'c' };
}

/** Saved units, checked; what's missing or wrong is the default. */
export function unitsOf(saved) {
  const fallback = regionUnits();
  const out = {};
  for (const [key, choices] of Object.entries(UNIT_CHOICES)) out[key] = choices.some(([id]) => id === saved?.[key]) ? saved[key] : fallback[key];
  return out;
}

const ok = value => typeof value === 'number' && Number.isFinite(value);
const DASH = '–';

export const toTemperature = (c, units) => (units.temperature === 'f' ? c * 9 / 5 + 32 : c);
/** 14°, rounded; the unit only when asked (`unit`). */
export function temperature(c, units, { unit = false } = {}) {
  if (!ok(c)) return DASH;
  const value = Math.round(toTemperature(c, units));
  return `${Object.is(value, -0) ? 0 : value}°${unit ? (units.temperature === 'f' ? 'F' : 'C') : ''}`;
}

// ── Japan time ──
// 気象庁の予報は日本時間で発表される。端末のタイムゾーンによらず、
// 「今日」「現在時刻」は日本時間で数える。

const JST = 'Asia/Tokyo';
const jstFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: JST, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** いまの日本時間: { date: 'YYYY-MM-DD', hour: 0-23 の小数 } */
export function nowJst(now = Date.now()) {
  const parts = Object.fromEntries(jstFormat.formatToParts(now).map(p => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour) + Number(parts.minute) / 60,
  };
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** 'YYYY-MM-DD' の曜日（日〜土）。日付は日本時間の日付として読む。 */
export function weekdayJa(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return '';
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 今日・明日・明後日、それ以外は「M/D（曜）」。 */
export function dayNameJa(date, today) {
  if (date === today) return '今日';
  const diff = Math.round((Date.parse(`${date}T00:00:00+09:00`) - Date.parse(`${today}T00:00:00+09:00`)) / 86400_000);
  if (diff === 1) return '明日';
  if (diff === 2) return '明後日';
  const [, m, d] = String(date).split('-').map(Number);
  return `${m}/${d}（${weekdayJa(date)}）`;
}
