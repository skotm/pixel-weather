// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the week as lines in the sheet.
// Markup only; src/app.js wires it.

import { conditionFromCode, jmaWeatherLabelEn } from '../conditions.js';
import { stringsOf, weekdayName } from '../i18n.js';
import { pixelIcon } from './pixel-icons.js';
import { temperature } from '../units.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/**
 * 週間予報を文字で: 日付、天気、最高/最低、降水確率、信頼度。
 * 絵で辿れる日は行全体がボタン（data-day）で、その日へ移動する。
 * 英語表示の天気は天気コードから遷移を落とさない英語文にする
 * （府県予報の日本語文そのものは英語にできないため）。
 */
export function weekHtml(days, { units, covered = new Set(), lang = 'ja' }) {
  const t = stringsOf(lang);
  return days.map(day => {
    const { text, icon } = conditionFromCode(day.weatherCode);
    const [, m, d] = day.date.split('-').map(Number);
    const weather = lang === 'en'
      ? (jmaWeatherLabelEn(day.weatherCode) ?? t.weatherUnknown)
      : (day.weather ?? text ?? t.weatherUnknown);
    const canDraw = covered.has(day.date);
    const inner = `
      <span class="w-date">${m}/${d}<span class="w-weekday">${lang === 'en' ? ' ' : '（'}${esc(weekdayName(day.date, lang))}${lang === 'en' ? '' : '）'}</span></span>
      ${pixelIcon(icon)}
      <span class="w-weather">${esc(weather)}</span>
      <span class="w-temps"><strong>${temperature(day.tempMax, units)}</strong> / ${temperature(day.tempMin, units)}</span>
      <span class="w-pop">${esc(t.pop(day.pop))}</span>
      <span class="w-rel">${day.reliability ? esc(t.reliability(day.reliability)) : ''}</span>
      ${canDraw ? `<span class="w-note">${esc(t.canDraw)}</span>` : ''}`;
    return canDraw
      ? `<li><button type="button" class="week-row week-go" data-day="${esc(day.date)}">${inner}</button></li>`
      : `<li class="week-row">${inner}</li>`;
  }).join('');
}
