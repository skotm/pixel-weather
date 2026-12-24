// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the original card full-screen. Drag to an hour
// and the picture is then's; it comes back to now by itself, on a double
// tap or on Esc. The weather is the Japan Meteorological Agency's
// (src/jma.js): the picture traces the regional time-series forecast
// (VPFD, every 3 hours, about 30 hours of it). Only the temperature bars
// and the big temperature are Open-Meteo's hourly forecast
// (src/openmeteo.js), falling back to the JMA 3-hour temperature when
// that cannot be fetched. Details, the week, places and display
// settings live in the sheet behind ≡. Places are 一次細分区域 (class10).
import {
  FORECAST_TTL_MS, coveredDates, fetchPlaceForecast, hourlyForDate,
  loadAmedasTable, loadForecastArea, loadHierarchy, nearestArea, pictureHour, placeFromHierarchy, searchAreas,
} from './jma.js';
import { pictureTemps } from './openmeteo.js';
import { dayName, languageOf, reportLabel, stringsOf, windDirectionEn } from './i18n.js';
import { PLACES_MAX, placeLabel, placesNeedEnrichment, placesOf, shownPlace } from './settings.js';
import { nowJst, toTemperature, unitsOf } from './units.js';
import { sunTimes } from './sun.js';
import { mountCard } from './print/card.js';
import { esc, weekHtml } from './ui/rows.js';
import { pixelIconSize } from './ui/pixel-icons.js';
import { ICONS } from './ui/icons.js';
import { weatherWordEn } from './conditions.js';

const $ = (selector, from = document) => from.querySelector(selector);
const sourceEl = $('#source');
const emptyEl = $('.empty');
const menuBtn = $('#menu-btn');

// The pixel icons' size: a whole number of the screen's pixels a pixel of theirs.
const iconSize = () => document.documentElement.style.setProperty('--px-icon', `${pixelIconSize(devicePixelRatio)}px`);
iconSize();
addEventListener('resize', iconSize);

// ── Saved state (localStorage): places, the one shown, units, language, last forecast ──
const STORE_KEY = 'pixel-weather:v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE_KEY)) ?? {}; } catch { saved = {}; }
let units = unitsOf(saved.units);
let lang = languageOf(saved.language, navigator.language);
let pick = null; // null: now; else { date, hour }
let data = null; // the shown place's forecast (src/jma.js fetchPlaceForecast)
let dataStale = false;
let loadError = null;
let loading = false;
let tempSource = 'jma'; // 'open-meteo' | 'jma' (fallback), for the source line

const t = () => stringsOf(lang);

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      places: placesOf(saved), shown: saved.shown, units, language: lang, cache: saved.cache ?? {},
    }));
  } catch { /* 保存できなくても表示は続ける */ }
}

const place = () => shownPlace(saved);
// 「南部」のような汎用名でもどこの区域か分かるよう、都道府県名込みで出す。
const placeName = p => placeLabel(p, lang);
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
  const at = Date.parse(`${date}T00:00:00+09:00`) + days * 86400_000;
  return new Date(at + 9 * 3600_000).toISOString().slice(0, 10);
};

function sourceLine() {
  const strings = t();
  if (!data) return strings.sourceForecastPlain;
  const parts = [
    strings.sourceForecast(reportLabel(data.reportDatetime, lang)),
    tempSource === 'open-meteo' ? strings.sourceTempOm : strings.sourceTempJma,
  ];
  if (dataStale) parts.push(strings.stale);
  if (loading) parts.push(strings.updating);
  return parts.join(' · ');
}

function render() {
  const shown = place();
  const strings = t();
  document.documentElement.lang = lang;
  menuBtn.setAttribute('aria-label', strings.menu);
  menuBtn.title = strings.menu;

  document.body.classList.toggle('no-forecast', !data);
  if (!data) {
    emptyEl.hidden = false;
    emptyEl.innerHTML = loadError
      ? `<p>${esc(strings.loadFailed)}<br><button type="button" class="link retry">${esc(strings.retry)}</button></p>`
      : `<p>${esc(strings.loading)}</p>`;
    sourceEl.textContent = strings.sourceForecastPlain;
    return;
  }
  emptyEl.hidden = true;

  const moment = shownMoment();
  if (!moment) {
    // VPFD が取れていない: 絵は出せない。週間予報の文字だけ正直に出す。
    emptyEl.hidden = false;
    emptyEl.innerHTML = `<p>${esc(strings.noTimeSeries)}<br>
      <button type="button" class="link open-sheet">${esc(strings.openSheet)}</button> ·
      <button type="button" class="link retry">${esc(strings.retry)}</button></p>`;
    tempSource = data.temps ? 'open-meteo' : 'jma';
    sourceEl.textContent = sourceLine();
    return;
  }
  const { date, hour, dates } = moment;
  const hourly = hourlyForDate(data.timeSeries, date);
  const { temps, source } = pictureTemps(hourly, data.temps?.byHour, date);
  tempSource = source;
  const sun = data.point ? sunTimes(date, data.point.lat, data.point.lon) : null;
  const previous = data.timeSeries.slots.filter(slot => slot.date === shiftDate(date, -1));
  card.set({
    location: placeName(shown),
    hourly: hourly.map((entry, i) => pictureHour(entry, {
      toTemp: c => toTemperature(c, units), lang, tempC: temps[i],
    })),
    sunrise: sun?.sunrise, sunset: sun?.sunset,
    unit: units.temperature === 'f' ? 'F' : 'C', clock: 24, hour,
    before: dates.includes(shiftDate(date, -1)),
    after: dates.includes(shiftDate(date, 1)),
    from: dates.indexOf(date) * 24,
    snowed: previous.filter(slot => (slot.weather ?? '').includes('雪')).length > 1 ? 1 : 0,
  });
  sourceEl.textContent = sourceLine();
  if (sheet?.dataset.kind === 'menu') fillMenu(sheet);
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

// ── Sheets: the ≡ menu (details, week, place, display) and places ──

let sheet = null;
function closeSheet() { sheet?.remove(); sheet = null; }
function openSheet(title, kind) {
  closeSheet();
  sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.dataset.kind = kind;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', title);
  sheet.innerHTML = `<div class="sheet-head"><h2 class="sheet-title"></h2>
    <button type="button" class="icon sheet-close" aria-label="${esc(t().close)}">${ICONS.close}</button></div>
    <div class="sheet-body"></div>`;
  document.body.append(sheet);
  $('.sheet-close', sheet).addEventListener('click', closeSheet);
  return sheet;
}
document.addEventListener('pointerdown', event => {
  if (sheet && !sheet.contains(event.target) && !event.target.closest('#menu-btn')) closeSheet();
});

/** いま見ている時間の詳細（シート用）。気温の出典で文言が変わる。 */
function detailHtml(moment) {
  const strings = t();
  const { date, hour, today, slots } = moment;
  const hourly = hourlyForDate(data.timeSeries, date);
  const entry = hourly[hour];
  const { temps, source } = pictureTemps(hourly, data.temps?.byHour, date);
  const tempText = temp => (temp == null ? '—' : `${Math.round(toTemperature(temp, units))}°${units.temperature === 'f' ? 'F' : 'C'}`);
  const bits = [];
  if (!entry.inRange) {
    bits.push(`<strong>${esc(strings.outOfRange(dayName(date, today, lang), slots[0].hour, slots[slots.length - 1].hour + 3))}</strong>`);
  } else {
    const weather = lang === 'en' ? weatherWordEn(entry.weather) : (entry.weather ?? strings.weatherUnknown);
    bits.push(`<strong>${esc(strings.slotRange(dayName(date, today, lang), entry.slotHour, entry.slotHour + 3))} ${esc(weather)}</strong>`);
  }
  if (source === 'open-meteo') {
    bits.push(esc(strings.tempOm(tempText(temps[hour]), hour)));
  } else if (entry.temp != null) {
    const pointName = lang === 'en'
      ? (data.timeSeries.pointNameEn ?? data.timeSeries.pointName ?? 'Representative point')
      : (data.timeSeries.pointName ?? '代表地点');
    bits.push(esc(strings.tempJma(pointName, tempText(entry.temp), entry.slotHour)));
  }
  if (entry.inRange && entry.pop != null) bits.push(esc(strings.pop6h(entry.pop)));
  if (entry.inRange && entry.windDirection) {
    const direction = lang === 'en' ? windDirectionEn(entry.windDirection) : entry.windDirection;
    bits.push(esc(strings.wind(direction, entry.windSpeed)));
  }
  return bits.join('<br>');
}

function fillMenu(el) {
  const shown = place();
  const strings = t();
  $('.sheet-title', el).textContent = placeName(shown);
  const moment = data ? shownMoment() : null;
  const tempStation = lang === 'en'
    ? (data?.timeSeries?.pointNameEn ?? data?.tempStationName ?? 'the representative point')
    : (data?.tempStationName ?? '代表地点');
  const notes = data ? strings.notes({
    office: data.publishingOffice ?? '気象庁',
    report: reportLabel(data.reportDatetime, lang),
    weeklyReport: reportLabel(data.weeklyReportDatetime, lang),
    tempStation,
    tempSource,
  }) : [];
  $('.sheet-body', el).innerHTML = `
    ${moment ? `<section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.sheetNow)}</h3>
      <p class="sheet-detail">${detailHtml(moment)}</p>
    </section>` : ''}
    ${data ? `<section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.weekly)}</h3>
      <ul class="week-list">${weekHtml(data.weeklyDays ?? [], { units, covered: covered(), lang })}</ul>
    </section>` : ''}
    <section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.place)}</h3>
      <div class="sheet-place"><span>${esc(placeName(shown))}</span><span class="grow"></span>
        <button type="button" class="toggle" data-action="places">${esc(strings.changePlace)}</button></div>
    </section>
    <section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.display)}</h3>
      <div class="toggle-row">
        <button type="button" class="toggle" data-action="lang" data-lang="ja" aria-pressed="${lang === 'ja'}">日本語</button>
        <button type="button" class="toggle" data-action="lang" data-lang="en" aria-pressed="${lang === 'en'}">English</button>
        <span class="grow"></span>
        <button type="button" class="toggle" data-action="unit" data-unit="c" aria-pressed="${units.temperature === 'c'}">°C</button>
        <button type="button" class="toggle" data-action="unit" data-unit="f" aria-pressed="${units.temperature === 'f'}">°F</button>
        <button type="button" class="toggle" data-action="refresh">${esc(strings.refresh)}</button>
      </div>
    </section>
    ${notes.map(note => `<p class="sheet-note">${esc(note)}</p>`).join('')}
    <p class="sheet-note">${esc(strings.credit)}</p>`;
}

function openMenu() {
  const el = openSheet(t().menu, 'menu');
  fillMenu(el);
  $('.sheet-body', el).addEventListener('click', event => {
    const dayButton = event.target.closest('[data-day]');
    if (dayButton && data) {
      const date = dayButton.dataset.day;
      const { date: today, hour: nowHour } = nowJst();
      if (date === today) pick = null;
      else {
        const slots = data.timeSeries.slots.filter(slot => slot.date === date);
        const midday = slots.find(slot => slot.hour <= 12 && 12 < slot.hour + 3);
        pick = { date, hour: midday ? 12 : slots[0].hour };
      }
      closeSheet();
      render();
      return;
    }
    const action = event.target.closest('[data-action]');
    if (!action) return;
    if (action.dataset.action === 'places') void openPlaces();
    else if (action.dataset.action === 'lang') { lang = action.dataset.lang; save(); render(); }
    else if (action.dataset.action === 'unit') { units = { temperature: action.dataset.unit }; save(); render(); }
    else if (action.dataset.action === 'refresh') void load(true);
  });
}

async function openPlaces() {
  const shown = place();
  const strings = t();
  const el = openSheet(strings.place, 'places');
  $('.sheet-title', el).textContent = strings.place;
  $('.sheet-body', el).innerHTML = `
    <input type="search" class="find" placeholder="${esc(strings.findPlaceholder)}" aria-label="${esc(strings.findLabel)}" maxlength="40">
    <ul class="place-list"></ul>
    <p class="sheet-note">${esc(strings.placeNote)}</p>`;
  const input = $('.find', el);
  const list = $('.place-list', el);
  let hierarchy = null;
  let results = [];
  let note = '';
  const row = (p, { removable = false, result = false, matched = '' } = {}) => `
    <li class="place-row${p.class10 === shown.class10 && !result ? ' on' : ''}" tabindex="0"
        data-class10="${esc(p.class10)}" ${result ? 'data-result="1"' : ''}>
      <span class="p-text"><span class="p-name">${esc(placeName(p))}</span>
      <span class="p-sub">${esc(matched && matched !== p.name ? matched : '')}</span></span>
      ${removable ? `<button type="button" class="icon p-remove" title="${esc(strings.remove)}" data-remove="${esc(p.class10)}">${ICONS.close}</button>` : ''}
    </li>`;
  const show = () => {
    const words = input.value.trim();
    if (words) {
      list.innerHTML = results.length
        ? results.map(p => row(p, { result: true, matched: p.matched })).join('')
        : `<li class="place-note">${esc(note || strings.notFound)}</li>`;
      return;
    }
    list.innerHTML = `<li><button type="button" class="place-row here-row" data-here="1">
        ${ICONS.here}<span class="p-text"><span class="p-name">${esc(strings.here)}</span>
        <span class="p-sub">${esc(strings.hereSub)}</span></span></button></li>`
      + placesOf(saved).map(p => row(p, { removable: true })).join('')
      + (note ? `<li class="place-note">${esc(note)}</li>` : '');
  };
  const choose = async p => {
    const places = placesOf(saved);
    const fresh = {
      class10: p.class10, office: p.office, name: p.name, sub: p.sub,
      enName: p.enName ?? '', subEn: p.subEn ?? '',
    };
    const at = places.findIndex(one => one.class10 === p.class10);
    if (at < 0) {
      if (places.length >= PLACES_MAX) { note = strings.placesFull(PLACES_MAX); show(); return; }
      places.push(fresh);
    } else {
      places[at] = { ...places[at], ...fresh }; // 旧保存分の英語名などもここで補う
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
    note = words ? strings.searching : '';
    show();
    if (!words) return;
    try {
      hierarchy ??= await loadHierarchy();
      if (input.value.trim() !== words) return;
      results = searchAreas(hierarchy, words);
      note = results.length ? '' : strings.notFound;
    } catch {
      note = strings.hierarchyFailed;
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
      note = strings.locating;
      show();
      try {
        const position = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) reject(new Error('geolocation unavailable'));
          else navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10_000 });
        });
        const [forecastArea, amedasTable, hier] = await Promise.all([loadForecastArea(), loadAmedasTable(), loadHierarchy()]);
        const found = nearestArea(forecastArea, amedasTable, hier, position.coords.latitude, position.coords.longitude);
        if (!found) { note = strings.locateFailed; show(); return; }
        await choose(found);
      } catch {
        note = strings.geolocationFailed;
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

menuBtn.addEventListener('click', () => {
  if (sheet?.dataset.kind === 'menu') closeSheet();
  else openMenu();
});
document.addEventListener('click', event => {
  if (event.target.closest('.retry')) void load(true);
  if (event.target.closest('.open-sheet')) openMenu();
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

// 旧バージョンで保存された地点には英語名が無いことがある。area.json から
// 引き直して補い、再登録なしで英語表示と都道府県名表示が効くようにする。
async function enrichSavedPlaces() {
  const places = placesOf(saved);
  if (!placesNeedEnrichment(places)) return;
  try {
    const hierarchy = await loadHierarchy();
    const filled = places.map(p => {
      const fresh = placeFromHierarchy(hierarchy, p.class10);
      return fresh ? { ...p, ...fresh } : p;
    });
    saved = { ...saved, places: filled };
    save();
    render();
  } catch { /* 補えなくても日本語表示は続く */ }
}

render();
void load();
void enrichSavedPlaces();
