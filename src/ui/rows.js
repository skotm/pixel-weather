// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the days under the picture, and the week as lines.
// Markup only; src/app.js wires it.

import { conditionFromCode } from '../conditions.js';
import { inkIcon, pixelIcon } from './pixel-icons.js';
import { temperature, weekdayJa } from '../units.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/**
 * 下部の日付列: 週間予報の日々。絵で辿れる日（VPFD の範囲）はそのまま、
 * それ以降の日は週間予報の文字表示を開く（data-week）。
 * days: normalizeForecast の weeklyDays、covered: 絵で辿れる日付の Set。
 */
export function daysHtml(days, { chosen = null, covered = new Set(), units }) {
  return days.map(day => {
    const { text, icon } = conditionFromCode(day.weatherCode);
    const canDraw = covered.has(day.date);
    return `<li><button type="button" class="day${day.date === chosen ? ' on' : ''}${canDraw ? '' : ' later'}"
      data-day="${esc(day.date)}" ${canDraw ? '' : 'data-week="1"'}
      title="${esc(`${day.date} ${text ?? ''}${canDraw ? '' : '（週間予報）'}`)}"
      aria-label="${esc(`${day.date} ${text ?? '天気未確認'}${canDraw ? '' : '、週間予報を表示'}`)}">
      <span class="d-name">${esc(weekdayJa(day.date))}</span>${inkIcon(icon)}
      <span class="d-high">${temperature(day.tempMax, units)}</span><span class="d-low">${temperature(day.tempMin, units)}</span>
    </button></li>`;
  }).join('');
}

/** 週間予報を文字で: 日付、天気、最高/最低、降水確率、信頼度。 */
export function weekHtml(days, { units, covered = new Set() }) {
  return days.map(day => {
    const { text, icon } = conditionFromCode(day.weatherCode);
    const [, m, d] = day.date.split('-').map(Number);
    return `<li class="week-row">
      <span class="w-date">${m}/${d}<span class="w-weekday">（${esc(weekdayJa(day.date))}）</span></span>
      ${pixelIcon(icon)}
      <span class="w-weather">${esc(day.weather ?? text ?? '未確認')}</span>
      <span class="w-temps"><strong>${temperature(day.tempMax, units)}</strong> / ${temperature(day.tempMin, units)}</span>
      <span class="w-pop">${day.pop == null ? '降水確率 —' : `降水確率 ${day.pop}%`}</span>
      <span class="w-rel">${day.reliability ? `信頼度 ${esc(day.reliability)}` : ''}</span>
      ${covered.has(day.date) ? '<span class="w-note">絵で辿れます</span>' : ''}
    </li>`;
  }).join('');
}
