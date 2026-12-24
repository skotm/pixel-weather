// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the place's weather as a picture (src/print), and
// the days at its foot. Drag to an hour or pick a day and the picture is
// then's; it comes back to now by itself, on a double tap or on Esc.
// The forecast is the Japan Meteorological Agency's (src/jma.js): the
// picture traces the regional time-series forecast (VPFD, every 3 hours,
// about 30 hours of it), and the days beyond that are the weekly forecast
// in words. Places are 一次細分区域 (class10).
import {
  FORECAST_TTL_MS, coveredDates, fetchPlaceForecast, hourlyForDate,
  loadAmedasTable, loadForecastArea, loadHierarchy, nearestArea, pictureHour, searchAreas,
} from './jma.js';
import { PLACES_MAX, placesOf, shownPlace } from './settings.js';
import { dayNameJa, nowJst, toTemperature, unitsOf } from './units.js';
import { sunTimes } from './sun.js';
import { mountCard } from './print/card.js';
import { daysHtml, esc, weekHtml } from './ui/rows.js';
import { pixelIconSize } from './ui/pixel-icons.js';
import { ICONS } from './ui/icons.js';

const $ = (selector, from = document) => from.querySelector(selector);
const daysEl = $('.days');
const detailEl = $('#detail');
const sourceEl = $('#source');
const emptyEl = $('.empty');

// The pixel icons' size: a whole number of the screen's pixels a pixel of theirs.
const iconSize = () => document.documentElement.style.setProperty('--px-icon', `${pixelIconSize(devicePixelRatio)}px`);
iconSize();
addEventListener('resize', iconSize);

// ── Saved state (localStorage): places, the one shown, units, last forecast ──
const STORE_KEY = 'pixel-weather:v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE_KEY)) ?? {}; } catch { saved = {}; }
let units = unitsOf(saved.units);
let pick = null; // null: now; else { date, hour }
let data = null; // the shown place's forecast (src/jma.js fetchPlaceForecast)
let dataStale = false;
let loadError = null;
let loading = false;

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      places: placesOf(saved), shown: saved.shown, units, cache: saved.cache ?? {},
    }));
  } catch { /* 保存できなくても表示は続ける */ }
}

const place = () => shownPlace(saved);
const covered = () => new Set(coveredDates(data?.timeSeries));

function cachedFor(class10) {
  const kept = saved.cache?.[class10];
  return kept?.data && typeof kept.at === 'number' ? kept : null;
}

async function load(force = false) {
  const shown = place();
  const kept = cachedFor(shown.class10);
  if (kept && !force && Date.now() - kept.at < FORECAST_TTL_MS) {
    data = kept.data; dataStale = false; loadError = null; render();
    return;
  }
  if (kept && !data) { data = kept.data; dataStale = true; render(); }
  if (loading) return;
  loading = true;
  render();
  try {
    const fresh = await fetchPlaceForecast(shown);
    if (place().class10 !== shown.class10) return; // 地点を切り替えた後
    data = fresh; dataStale = false; loadError = null;
    saved.cache = { ...(saved.cache ?? {}), [shown.class10]: { at: fresh.fetchedAt, data: fresh } };
    save();
  } catch (error) {
    if (place().class10 !== shown.class10) return;
    loadError = error;
    if (kept) { data = kept.data; dataStale = true; }
  } finally {
    loading = false;
    render();
  }
}

// ── The picture ──

function shownMoment() {
  const dates = coveredDates(data?.timeSeries);
  const { date: today, hour: nowHour } = nowJst();
  if (!dates.length) return null;
  let date = pick?.date;
  if (!date || !dates.includes(date)) date = dates.includes(today) ? today : dates[0];
  const slots = data.timeSeries.slots.filter(slot => slot.date === date);
  let hour = pick?.date === date ? pick.hour : date === today ? Math.floor(nowHour) : slots[0].hour;
  hour = Math.min(23, Math.max(0, hour));
  return { date, hour, today, dates, slots };
}

const shiftDate = (date, days) => {
  const t = Date.parse(`${date}T00:00:00+09:00`) + days * 86400_000;
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
};

let daysShown = '';
function render() {
  const shown = place();
  $('#places-btn').innerHTML = `${ICONS.place}<span>${esc(shown.name)}</span>`;
  $('#week-btn').innerHTML = `${ICONS.week}<span>週間</span>`;
  const unitBtn = $('#unit-btn');
  unitBtn.textContent = units.temperature === 'f' ? '°Cで表示' : '°Fで表示';
  unitBtn.setAttribute('aria-pressed', String(units.temperature === 'f'));
  $('#refresh-btn').innerHTML = `${ICONS.refresh}<span>更新</span>`;

  document.body.classList.toggle('no-forecast', !data);
  if (!data) {
    emptyEl.hidden = false;
    emptyEl.innerHTML = loadError
      ? `<p>気象庁の予報を取得できませんでした（未確認）。<br><button type="button" class="link retry">もう一度試す</button></p>`
      : '<p>気象庁の予報を取得しています…</p>';
    detailEl.textContent = `${shown.sub} ${shown.name}`;
    sourceEl.textContent = '予報：気象庁';
    return;
  }
  emptyEl.hidden = true;

  const moment = shownMoment();
  if (!moment) {
    // VPFD が取れていない: 絵は出せない。週間予報の文字だけ正直に出す。
    emptyEl.hidden = false;
    emptyEl.innerHTML = `<p>地域時系列予報を取得できませんでした（未確認）。<br>
      <button type="button" class="link open-week">週間予報を見る</button> ·
      <button type="button" class="link retry">もう一度試す</button></p>`;
    detailEl.textContent = `${shown.sub} ${shown.name}`;
    sourceEl.textContent = sourceLine();
    renderDays(null);
    return;
  }
  const { date, hour, dates } = moment;
  const hourly = hourlyForDate(data.timeSeries, date);
  const sun = data.point ? sunTimes(date, data.point.lat, data.point.lon) : null;
  const previous = data.timeSeries.slots.filter(slot => slot.date === shiftDate(date, -1));
  card.set({
    location: shown.name,
    hourly: hourly.map(entry => pictureHour(entry, { toTemp: c => toTemperature(c, units) })),
    sunrise: sun?.sunrise, sunset: sun?.sunset,
    unit: units.temperature === 'f' ? 'F' : 'C', clock: 24, hour,
    before: dates.includes(shiftDate(date, -1)),
    after: dates.includes(shiftDate(date, 1)),
    from: dates.indexOf(date) * 24,
    snowed: previous.filter(slot => (slot.weather ?? '').includes('雪')).length > 1 ? 1 : 0,
  });
  renderDays(date);
  renderDetail(moment, hourly[hour]);
}

function renderDays(chosen) {
  const html = data ? daysHtml(data.weeklyDays ?? [], { chosen, covered: covered(), units }) : '';
  if (html !== daysShown) { daysEl.innerHTML = daysShown = html; fitDays(); }
}

/** As many days as fit without spreading apart. */
function fitDays() {
  const cell = parseFloat(getComputedStyle(daysEl).getPropertyValue('--cell')) || 0;
  const fit = Math.max(1, Math.round(daysEl.clientWidth / Math.max(26 * cell, 34)));
  [...daysEl.children].forEach((day, i) => { day.hidden = i >= fit; });
}
new ResizeObserver(fitDays).observe(daysEl);

function reportLabel(iso) {
  if (!iso) return '';
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${m}月${d}日${Number(iso.slice(11, 13))}時`;
}

function sourceLine() {
  const parts = [`予報：気象庁（${data.publishingOffice ?? '気象庁'} ${reportLabel(data.reportDatetime)}発表）`];
  if (dataStale) parts.push('前回取得分を表示中');
  if (loading) parts.push('更新中…');
  return parts.join(' · ');
}

function renderDetail({ date, hour, today, slots }, entry) {
  const shown = place();
  const first = slots[0], last = slots[slots.length - 1];
  if (!entry?.inRange) {
    detailEl.innerHTML = `<strong>${esc(dayNameJa(date, today))}</strong> 地域時系列予報の範囲は${first.hour}時〜${last.hour + 3}時です（範囲外は端の値を表示）`;
  } else {
    const bits = [`<strong>${esc(dayNameJa(date, today))} ${entry.slotHour}時〜${entry.slotHour + 3}時</strong> ${esc(entry.weather ?? '未確認')}`];
    if (entry.temp != null) bits.push(`${esc(data.timeSeries.pointName ?? '代表地点')} ${Math.round(toTemperature(entry.temp, units))}°${units.temperature === 'f' ? 'F' : 'C'}（${entry.slotHour}時）`);
    if (entry.pop != null) bits.push(`降水確率${entry.pop}%（6時間）`);
    if (entry.windDirection) bits.push(`${esc(entry.windDirection)}の風${entry.windSpeed != null ? ` ${entry.windSpeed}m/s` : ''}`);
    detailEl.innerHTML = bits.join(' · ');
  }
  sourceEl.textContent = `${shown.sub} ${shown.name} · ${sourceLine()} · 地域時系列予報は3時間ごと、降水確率は府県予報の6時間値`;
}

// ── Picking a time ──

const card = mountCard($('.stage'), {
  onHour(hour, days) {
    const moment = shownMoment();
    if (!moment) return;
    const date = shiftDate(moment.date, days);
    if (!covered().has(date)) return;
    const { date: today, hour: nowHour } = nowJst();
    pick = date === today && hour === Math.floor(nowHour) ? null : { date, hour };
    render();
  },
});
daysEl.addEventListener('click', event => {
  const button = event.target.closest('[data-day]');
  if (!button || !data) return;
  const date = button.dataset.day;
  if (button.dataset.week) { openWeek(); return; }
  const { date: today, hour: nowHour } = nowJst();
  if (date === today) { pick = null; render(); return; }
  const slots = data.timeSeries.slots.filter(slot => slot.date === date);
  const midday = slots.find(slot => slot.hour <= 12 && 12 < slot.hour + 3);
  pick = { date, hour: midday ? 12 : slots[0].hour };
  render();
});

// Back to now: a double tap on the picture, Esc, or a minute left alone.
const IDLE = 60_000;
let idle = 0;
function toNow() {
  if (!pick || sheet) return;
  pick = null;
  render();
}
for (const name of ['pointermove', 'pointerdown', 'pointerup', 'keydown']) {
  document.addEventListener(name, () => { clearTimeout(idle); idle = setTimeout(toNow, IDLE); }, { capture: true, passive: true });
}
$('.card').addEventListener('dblclick', toNow);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (sheet) closeSheet(); else toNow();
});

// ── Sheets: places and the week ──

let sheet = null;
function closeSheet() { sheet?.remove(); sheet = null; }
function openSheet(title, bodyHtml) {
  closeSheet();
  sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', title);
  sheet.innerHTML = `<div class="sheet-head"><h2 class="sheet-title">${esc(title)}</h2>
    <button type="button" class="icon sheet-close" aria-label="閉じる">${ICONS.close}</button></div>
    <div class="sheet-body">${bodyHtml}</div>`;
  document.body.append(sheet);
  $('.sheet-close', sheet).addEventListener('click', closeSheet);
  return sheet;
}
document.addEventListener('pointerdown', event => {
  if (sheet && !sheet.contains(event.target) && !event.target.closest('.bar-btn')) closeSheet();
});

function openWeek() {
  if (!data) return;
  const shown = place();
  openSheet(`${shown.sub} ${shown.name}の週間予報`, `
    <ul class="week-list">${weekHtml(data.weeklyDays ?? [], { units, covered: covered() })}</ul>
    <p class="sheet-note">${esc(sourceLine())}。週間予報の発表は${esc(reportLabel(data.weeklyReportDatetime))}です。
    絵で辿れるのは地域時系列予報（3時間ごと、約30時間分）の範囲だけで、それ以降の日はこの文字表示のみです。
    気温は${esc(data.tempStationName ?? '代表地点')}の値です。</p>
    <p class="sheet-note">天気データ：気象庁。絵：<a href="https://chatcn.dev/docs/components/pixel-weather" target="_blank" rel="noreferrer">chatcn「Pixel weather」</a>（Aaditya Chowdhury）。
    アプリのコードはGPL-3.0、絵はchatcn Licenseです（リポジトリのREADME参照）。</p>`);
}

async function openPlaces() {
  const shown = place();
  const el = openSheet('地点', `
    <input type="search" class="find" placeholder="区域名・市区町村名で探す（例：大阪）" aria-label="地点を探す" maxlength="40">
    <ul class="place-list"></ul>
    <p class="sheet-note">地点は気象庁の一次細分区域単位です。市区町村名で探すと、その市区町村を含む区域が選ばれます。</p>`);
  const input = $('.find', el);
  const list = $('.place-list', el);
  let hierarchy = null;
  let results = [];
  let note = '';
  const row = (p, { removable = false, result = false, matched = '' } = {}) => `
    <li class="place-row${p.class10 === shown.class10 && !result ? ' on' : ''}" tabindex="0"
        data-class10="${esc(p.class10)}" ${result ? 'data-result="1"' : ''}>
      <span class="p-text"><span class="p-name">${esc(p.name)}</span>
      <span class="p-sub">${esc([p.sub, matched && matched !== p.name ? matched : ''].filter(Boolean).join(' · '))}</span></span>
      ${removable ? `<button type="button" class="icon p-remove" title="削除" data-remove="${esc(p.class10)}">${ICONS.close}</button>` : ''}
    </li>`;
  const show = () => {
    const words = input.value.trim();
    if (words) {
      list.innerHTML = results.length
        ? results.map(p => row(p, { result: true, matched: p.matched })).join('')
        : `<li class="place-note">${esc(note || '見つかりませんでした。')}</li>`;
      return;
    }
    list.innerHTML = `<li><button type="button" class="place-row here-row" data-here="1">
        ${ICONS.here}<span class="p-text"><span class="p-name">現在地の区域</span>
        <span class="p-sub">最寄りの観測所から区域を特定します</span></span></button></li>`
      + placesOf(saved).map(p => row(p, { removable: true })).join('')
      + (note ? `<li class="place-note">${esc(note)}</li>` : '');
  };
  const choose = async p => {
    const places = placesOf(saved);
    if (!places.some(one => one.class10 === p.class10)) {
      if (places.length >= PLACES_MAX) { note = `地点は${PLACES_MAX}件までです。先に1件削除してください。`; show(); return; }
      places.push({ class10: p.class10, office: p.office, name: p.name, sub: p.sub });
    }
    saved = { ...saved, places, shown: p.class10 };
    save();
    pick = null; data = null; dataStale = false; loadError = null;
    closeSheet();
    void load();
  };
  input.addEventListener('input', async () => {
    const words = input.value.trim();
    results = [];
    note = words ? '探しています…' : '';
    show();
    if (!words) return;
    try {
      hierarchy ??= await loadHierarchy();
      if (input.value.trim() !== words) return;
      results = searchAreas(hierarchy, words);
      note = results.length ? '' : '見つかりませんでした。区域名や市区町村名で試してください。';
    } catch {
      note = '区域の一覧を取得できませんでした（未確認）。';
    }
    show();
  });
  list.addEventListener('click', async event => {
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      event.stopPropagation();
      const places = placesOf(saved).filter(p => p.class10 !== remove.dataset.remove);
      saved = { ...saved, places, shown: saved.shown === remove.dataset.remove ? places[0]?.class10 : saved.shown };
      save();
      if (place().class10 !== shown.class10) { pick = null; data = null; void load(); }
      show();
      return;
    }
    if (event.target.closest('[data-here]')) {
      note = '現在地を特定しています…';
      show();
      try {
        const position = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) reject(new Error('geolocation unavailable'));
          else navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10_000 });
        });
        const [forecastArea, amedasTable, hier] = await Promise.all([loadForecastArea(), loadAmedasTable(), loadHierarchy()]);
        const found = nearestArea(forecastArea, amedasTable, hier, position.coords.latitude, position.coords.longitude);
        if (!found) { note = '現在地の区域を特定できませんでした。地点名で探してください。'; show(); return; }
        await choose(found);
      } catch {
        note = '現在地を取得できませんでした。地点名で探してください。';
        show();
      }
      return;
    }
    const element = event.target.closest('[data-class10]');
    if (!element) return;
    const p = element.dataset.result
      ? results.find(one => one.class10 === element.dataset.class10)
      : placesOf(saved).find(one => one.class10 === element.dataset.class10);
    if (p) await choose(p);
  });
  list.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.target.closest('[data-class10]')?.click();
  });
  show();
  input.focus();
}

$('#places-btn').addEventListener('click', () => { void openPlaces(); });
$('#week-btn').addEventListener('click', openWeek);
$('#unit-btn').addEventListener('click', () => {
  units = { temperature: units.temperature === 'f' ? 'c' : 'f' };
  save();
  render();
});
$('#refresh-btn').addEventListener('click', () => { void load(true); });
document.addEventListener('click', event => {
  if (event.target.closest('.retry')) void load(true);
  if (event.target.closest('.open-week')) openWeek();
});

// Time moves on; a forecast older than an hour is fetched again when seen.
setInterval(() => {
  if (!pick && !sheet) render();
  const kept = cachedFor(place().class10);
  if (!document.hidden && (!kept || Date.now() - kept.at >= FORECAST_TTL_MS)) void load();
}, 60_000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const kept = cachedFor(place().class10);
  if (!kept || Date.now() - kept.at >= FORECAST_TTL_MS) void load();
  else render();
});

render();
void load();
