// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the original card full-screen. Drag to an hour
// and the picture is then's; it comes back to now by itself, on a double
// tap or on Esc. The weather source is the Japan Meteorological Agency
// by default (src/jma.js): the picture traces a week, hourly-ish where
// the regional time-series forecast (VPFD, every 3 hours, about 30
// hours) reaches; beyond it the whole display (weather, chance of
// rain, wind, the week) switches to Open-Meteo automatically — marked
// in the source line, and the source setting itself is not rewritten —
// with the daily weather words, marked as daily, as the fallback when
// Open-Meteo cannot be fetched. The temperature bars and the big
// temperature are Open-Meteo's hourly forecast (src/openmeteo.js),
// falling back to the JMA temperature. The source can be
// switched to Open-Meteo in the sheet; then the weather, temperature,
// chance of rain, wind and the week are all Open-Meteo's hourly
// forecast for the area's representative point, 7 days of it. Places
// outside Japan (searched with the Open-Meteo Geocoding API,
// src/geocoding.js) always show Open-Meteo in the place's own time
// zone; the source setting is for places in Japan and is not rewritten.
// Details, the week, places and display settings live in the sheet
// behind ≡. Places in Japan are 一次細分区域 (class10). A search bar (shown by
// default, movable by triple-click / long-press, settings in the
// sheet) makes the page usable as a browser start page; its pure
// logic is src/searchbar.js.
import {
  FORECAST_TTL_MS, autoOpenMeteoForecast, fetchPlaceForecast, jmaCoveredDates,
  jmaHourlyForDate, loadAmedasTable, loadForecastArea, loadHierarchy, nearestArea,
  pictureHour, placeFromHierarchy, representativePointFor, searchAreas,
} from './jma.js';
import {
  compassJa, complementWithOpenMeteo, fetchOpenMeteoForecast, omHourlyForDate, pictureHourOm,
  pictureTemps,
} from './openmeteo.js';
import {
  CREDITS, dateLabel, dayName, languageOf, reportLabel, stringsOf, windDirectionEn, windTextEn,
} from './i18n.js';
import {
  PLACES_MAX, isWorldPlace, placeId, placeLabel, placesNeedEnrichment, placesOf,
  shownPlace, weatherSourceOf,
} from './settings.js';
import { fetchWorldPlaceNames, searchWorldPlaces } from './geocoding.js';
import { nowInZone, timeZoneOffsetHours, toTemperature, unitsOf } from './units.js';
import { sunTimes } from './sun.js';
import { mountCard } from './print/card.js';
import { esc, weekHtml } from './ui/rows.js';
import { pixelIconSize } from './ui/pixel-icons.js';
import { ICONS } from './ui/icons.js';
import { jmaWeatherLabelEn, weatherWordEn, wmoCondition } from './conditions.js';
import {
  SEARCH_ENGINES, clampSearchCenter, searchCenterOf, searchRatioOf,
  searchSettingsOf, searchTargetUrl, snapSearchCenter,
} from './searchbar.js';
import { APP_VERSION, shouldShowUpdate, watchForServiceWorkerUpdate } from './update.js';
import { appHeightOf } from './viewport.js';

const $ = (selector, from = document) => from.querySelector(selector);
const sourceEl = $('#source');
const emptyEl = $('.empty');
const menuBtn = $('#menu-btn');

// The pixel icons' size: a whole number of the screen's pixels a pixel of theirs.
const iconSize = () => document.documentElement.style.setProperty('--px-icon', `${pixelIconSize(devicePixelRatio)}px`);
iconSize();
addEventListener('resize', iconSize);

// The app's height, measured (src/viewport.js) rather than 100dvh:
// in an installed PWA dvh can stay short of the screen — after
// launch, the keyboard, or coming back from the background — and
// the picture then ends above the bottom with a band under it.
// Re-measure on every event that can change it, and once more a
// beat later, since some of them report the old height first.
let appHeight = 0;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches
  || matchMedia('(display-mode: fullscreen)').matches
  || navigator.standalone === true;
function syncAppHeight() {
  const height = appHeightOf({
    standalone: isStandalone(),
    innerWidth, innerHeight,
    visualHeight: visualViewport?.height ?? 0,
    screenWidth: screen.width, screenHeight: screen.height,
    // The raw inset: nonzero only while the picture runs under the
    // status bar (src/viewport.js). --safe-top itself has a 11px
    // floor in standalone for the top band (assets/app.css).
    safeTop: parseFloat(getComputedStyle(document.documentElement)
      .getPropertyValue('--safe-top-raw')) || 0,
  });
  if (!height || height === appHeight) return;
  appHeight = height;
  document.documentElement.style.setProperty('--app-height', `${height}px`);
}
syncAppHeight();
requestAnimationFrame(syncAppHeight);
setTimeout(syncAppHeight, 300);
addEventListener('resize', syncAppHeight);
addEventListener('orientationchange', () => { syncAppHeight(); setTimeout(syncAppHeight, 300); });
visualViewport?.addEventListener('resize', syncAppHeight);
addEventListener('pageshow', syncAppHeight);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncAppHeight(); });
document.addEventListener('focusout', () => setTimeout(syncAppHeight, 350));

// ── Saved state (localStorage): places, the one shown, units, language, last forecast ──
const STORE_KEY = 'pixel-weather:v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE_KEY)) ?? {}; } catch { saved = {}; }
let units = unitsOf(saved.units);
let lang = languageOf(saved.language, navigator.language);
let source = weatherSourceOf(saved.source); // 'jma'（初期値）| 'open-meteo'
let search = searchSettingsOf(saved.search); // 検索バー: 表示（初期値オン）・エンジン・位置比率
let pick = null; // null: now; else { date, hour }
let data = null; // the shown place's forecast, in the chosen source's shape
let dataStale = false;
let loadError = null;
let loading = false;
let tempSource = 'jma'; // 'open-meteo' | 'jma' (fallback), for the source line

const t = () => stringsOf(lang);
// 海外地点は気象庁の予報が無いので、設定によらず Open-Meteo 表示。
// 設定の source 自体は書き換えず、国内地点に戻ればそのとおりに戻る。
const isWorld = () => isWorldPlace(place());
const effSource = () => (isWorld() ? 'open-meteo' : source);
const isOm = () => effSource() === 'open-meteo';
// 「現在時刻」「今日」は地点の現地時間（国内は日本時間、海外はその
// 地点のタイムゾーン）。端末のタイムゾーンにはよらない。
const placeTimezone = () => (isWorld() ? place().timezone : 'Asia/Tokyo');
const nowPlace = () => nowInZone(placeTimezone());

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      places: placesOf(saved), shown: saved.shown, units, language: lang, source, search,
      cache: saved.cache ?? {}, cacheOm: saved.cacheOm ?? {},
    }));
  } catch { /* 保存できなくても表示は続ける */ }
}

// ── バージョン更新バナー ──
// 新しい Service Worker が待機したら下部に知らせ、「更新する」で
// 適用してリロードする（src/update.js）。×で閉じたらその worker
// についてはこのセッションでは再表示しない。次に開いたときまだ
// 未更新なら再び知らせる。見た目は検索バーと同じ「面だけ」。
let waitingWorker = null;
let dismissedWorker = null;
let updateBanner = null;
let updateWatcher = null;

function refreshUpdateBanner() {
  const show = shouldShowUpdate({
    hasController: Boolean(navigator.serviceWorker?.controller),
    hasWaiting: Boolean(waitingWorker),
    dismissed: waitingWorker != null && dismissedWorker === waitingWorker,
  });
  if (!show) {
    updateBanner?.remove();
    updateBanner = null;
    return;
  }
  if (!updateBanner) {
    updateBanner = document.createElement('div');
    updateBanner.className = 'update-banner';
    updateBanner.setAttribute('role', 'status');
    updateBanner.innerHTML = `
      <span class="update-text"></span>
      <button type="button" class="update-apply"></button>
      <button type="button" class="icon update-close">${ICONS.close}</button>`;
    $('.update-apply', updateBanner).addEventListener('click', () => {
      updateWatcher?.applyUpdate(waitingWorker);
    });
    $('.update-close', updateBanner).addEventListener('click', () => {
      dismissedWorker = waitingWorker;
      refreshUpdateBanner();
    });
    document.body.append(updateBanner);
  }
  // 気温バー帯の上に置くため、帯の基準位置（card.js が .stage に置く）を写す
  const stripBase = getComputedStyle($('.stage')).getPropertyValue('--strip-base');
  if (stripBase) updateBanner.style.setProperty('--strip-base', stripBase);
  const strings = t();
  $('.update-text', updateBanner).textContent = strings.updateAvailable;
  $('.update-apply', updateBanner).textContent = strings.updateApply;
  $('.update-close', updateBanner).setAttribute('aria-label', strings.close);
}
addEventListener('resize', refreshUpdateBanner);

const place = () => shownPlace(saved);
// 「南部」のような汎用名でもどこの区域か分かるよう、都道府県名込みで出す。
const placeName = p => placeLabel(p, lang);
// 絵で辿れる日。気象庁は地域時系列＋日別（週間分）、Open-Meteoは7日分。
const coveredDates = () => (isOm() ? (data?.dates ?? []) : jmaCoveredDates(data));
const covered = () => new Set(coveredDates());

function cachedFor(id, forSource = effSource()) {
  const kept = (forSource === 'open-meteo' ? saved.cacheOm : saved.cache)?.[id];
  return kept?.data && typeof kept.at === 'number' ? kept : null;
}

async function fetchFor(shown, forSource) {
  if (forSource !== 'open-meteo') return fetchPlaceForecast(shown);
  const point = isWorldPlace(shown)
    ? { name: shown.name || shown.enName, lat: shown.lat, lon: shown.lon, timezone: shown.timezone || 'auto' }
    : await representativePointFor(shown);
  if (!point) throw new Error('no representative point');
  const forecast = await fetchOpenMeteoForecast(point);
  if (!forecast) throw new Error('open-meteo unavailable');
  return { ...forecast, point };
}

async function load(force = false) {
  const shown = place();
  const shownId = placeId(shown);
  const forSource = effSource();
  const kept = cachedFor(shownId, forSource);
  const keptData = kept?.data;
  // 自動切替より前の版のキャッシュには Open-Meteo 予報一式（temps.om）が
  // 無い。有効期限内でも表示しながら取り直して、自動切替を効かせる。
  const oldShape = forSource !== 'open-meteo' && keptData?.temps && !('om' in keptData.temps);
  if (kept && !force && !oldShape && Date.now() - kept.at < FORECAST_TTL_MS) {
    data = keptData; dataStale = false; loadError = null; render();
    return;
  }
  if (kept && !data) { data = keptData; dataStale = true; render(); }
  if (loading) return;
  loading = true;
  render();
  try {
    const fresh = await fetchFor(shown, forSource);
    if (placeId(place()) !== shownId || effSource() !== forSource) return; // 切替後
    data = fresh; dataStale = false; loadError = null;
    const key = forSource === 'open-meteo' ? 'cacheOm' : 'cache';
    saved[key] = { ...(saved[key] ?? {}), [shownId]: { at: fresh.fetchedAt, data: fresh } };
    save();
  } catch (error) {
    if (placeId(place()) !== shownId || effSource() !== forSource) return;
    loadError = error;
    if (kept) { data = keptData; dataStale = true; }
  } finally {
    loading = false;
    render();
  }
}

// ── The picture ──

function shownMoment() {
  const dates = coveredDates();
  const { date: today, hour: nowHour } = nowPlace();
  if (!dates.length) return null;
  let date = pick?.date;
  if (!date || !dates.includes(date)) {
    date = dates.includes(today) ? today : dates.find(one => one >= today) ?? dates[dates.length - 1];
  }
  let hour = pick?.date === date ? pick.hour : date === today ? Math.floor(nowHour) : 12;
  hour = Math.min(23, Math.max(0, hour));
  const slots = data?.timeSeries?.slots?.filter(slot => slot.date === date) ?? [];
  return { date, hour, today, dates, slots };
}

// 日付だけの足し算（タイムゾーンによらない）
const shiftDate = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);

/**
 * 気象庁モードで表示時刻が地域時系列予報の範囲を超えているときの
 * Open-Meteo 予報一式（自動切替中）。範囲内・明示選択・取得失敗時は null。
 * 設定の source は書き換えない。
 */
const autoOf = moment => (isOm() || !data || !moment
  ? null
  : autoOpenMeteoForecast(data, moment.date, moment.hour));

function sourceLine(moment = null, complement = false) {
  const strings = t();
  if (isOm() || autoOf(moment)) {
    const parts = [isOm() ? strings.sourceOm : strings.sourceOmAuto];
    if (dataStale) parts.push(strings.stale);
    if (loading) parts.push(strings.updating);
    return parts.join(' · ');
  }
  if (!data) return strings.sourceForecastPlain;
  // 日別表示の日で気温も気象庁のときは「3時間ごと」と言わない
  const dailyDay = moment && !(data.timeSeries?.slots ?? []).some(slot => slot.date === moment.date);
  const parts = [
    strings.sourceForecast(reportLabel(data.reportDatetime, lang)),
    tempSource === 'open-meteo'
      ? (complement ? strings.sourceTempOmComplement : strings.sourceTempOm)
      : dailyDay ? strings.sourceTempJmaDaily : strings.sourceTempJma,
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
  applySearchBar();
  refreshUpdateBanner(); // 言語切替にバナーの言葉も追従させる

  const refreshSheet = () => { if (sheet?.dataset.kind === 'menu') fillMenu(sheet); };
  document.body.classList.toggle('no-forecast', !data);
  if (!data) {
    emptyEl.hidden = false;
    emptyEl.innerHTML = loadError
      ? `<p>${esc(isOm() ? strings.loadFailedOm : strings.loadFailed)}<br><button type="button" class="link retry">${esc(strings.retry)}</button></p>`
      : `<p>${esc(isOm() ? strings.loadingOm : strings.loading)}</p>`;
    sourceEl.textContent = sourceLine();
    refreshSheet();
    return;
  }
  emptyEl.hidden = true;

  const moment = shownMoment();
  if (!moment) {
    // 辿れる日が無い（気象庁で地域時系列も日別も取れていない等）:
    // 絵は出せない。週間予報の文字だけ正直に出す。
    emptyEl.hidden = false;
    emptyEl.innerHTML = `<p>${esc(strings.noTimeSeries)}<br>
      <button type="button" class="link open-sheet">${esc(strings.openSheet)}</button> ·
      <button type="button" class="link retry">${esc(strings.retry)}</button></p>`;
    tempSource = data.temps ? 'open-meteo' : 'jma';
    sourceEl.textContent = sourceLine();
    refreshSheet();
    return;
  }
  const { date, hour, dates } = moment;
  const toTemp = c => toTemperature(c, units);
  const auto = autoOf(moment); // 範囲外なら表示全体が Open-Meteo（時間別そのまま）
  let hourly;
  let picture;
  if (isOm() || auto) {
    tempSource = 'open-meteo';
    hourly = omHourlyForDate(auto ?? data, date);
    picture = hourly.map(entry => pictureHourOm(entry, { toTemp, lang }));
  } else {
    hourly = complementWithOpenMeteo(jmaHourlyForDate(data, date), data.temps?.codesByHour, date);
    const picked = pictureTemps(hourly, data.temps?.byHour, date);
    tempSource = picked.source;
    // 気温が無い時刻（日別の最高/最低も無い等）は絵が壊れないよう
    // その日の他の時刻の値で埋める。数字の出典はシートで明示する。
    const known = picked.temps.find(temp => temp != null) ?? 0;
    const temps = picked.temps.map(temp => temp ?? known);
    picture = hourly.map((entry, i) => pictureHour(entry, { toTemp, lang, tempC: temps[i] }));
  }
  // 絵の2行目は「日付と曜日・天気の言葉」。日付は見ている日に連動する。
  const dateText = dateLabel(date, lang);
  picture = picture.map(entry => ({
    ...entry,
    label: dateText ? `${dateText}${lang === 'en' ? ' · ' : '・'}${entry.label}` : entry.label,
  }));
  const sunOffset = isWorld()
    ? timeZoneOffsetHours(placeTimezone(), Date.parse(`${date}T12:00:00Z`))
    : 9;
  const sun = data.point ? sunTimes(date, data.point.lat, data.point.lon, sunOffset) : null;
  const previousDate = shiftDate(date, -1);
  const omShown = auto ?? (isOm() ? data : null);
  const previous = omShown
    ? omHourlyForDate(omShown, previousDate) ?? []
    : dates.includes(previousDate) ? jmaHourlyForDate(data, previousDate) ?? [] : [];
  const snowed = previous.filter(entry => (omShown
    ? wmoCondition(entry.code).condition === 'snow'
    : (entry.weather ?? '').includes('雪'))).length > 1 ? 1 : 0;
  card.set({
    location: placeName(shown),
    hourly: picture,
    sunrise: sun?.sunrise, sunset: sun?.sunset,
    unit: units.temperature === 'f' ? 'F' : 'C', clock: 24, hour,
    before: dates.includes(previousDate),
    after: dates.includes(shiftDate(date, 1)),
    from: dates.indexOf(date) * 24,
    snowed,
  });
  sourceEl.textContent = sourceLine(moment, hourly?.[hour]?.kind === 'om');
  refreshSheet();
}

// ── Picking a time ──

const card = mountCard($('.stage'), {
  onHour(hour, days) {
    const moment = shownMoment();
    if (!moment) return;
    const date = shiftDate(moment.date, days);
    if (!covered().has(date)) return;
    const { date: today, hour: nowHour } = nowPlace();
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
  // 優先順: 検索バーの移動終了 → シートを閉じる → 検索入力のフォーカス外し
  // （1回目）→ 現在時刻へ復帰（2回目）。
  if (searchMoving) exitSearchMove();
  else if (sheet) closeSheet();
  else if (document.activeElement === searchInput) searchInput.blur();
  else toNow();
});

// ── 検索バー（スタート画面用） ──
// 案4「面だけ」: 枠・影なし、面1枚（通常59%→入力中85%不透明）。
// 絵の上に浮かぶので、バーの上では時刻ドラッグは始まらない（カードの
// 子ではない）。予報が取れていない画面でも検索は使えるよう body 直下。
// 移動はトリプルクリック（スマホは長押し約500ms）で移動モードに入り、
// ドラッグで置く。位置はバー中心の画面比率で保存する。

const searchWrap = document.createElement('div');
searchWrap.className = 'search-wrap';
searchWrap.innerHTML = `
  <form class="searchbar" role="search">
    ${ICONS.search}
    <input type="text" class="search-input" autocomplete="off" autocapitalize="off"
      spellcheck="false" inputmode="search" enterkeyhint="search">
  </form>
  <div class="search-frame" hidden aria-hidden="true"><i></i><i></i><i></i><i></i>
    <span class="search-chip"></span></div>`;
const searchGhost = document.createElement('div');
searchGhost.className = 'search-ghost';
searchGhost.hidden = true;
const searchGuideV = document.createElement('div');
searchGuideV.className = 'search-guide search-guide-v';
searchGuideV.hidden = true;
const searchGuideH = document.createElement('div');
searchGuideH.className = 'search-guide search-guide-h';
searchGuideH.hidden = true;
document.body.append(searchGhost, searchGuideV, searchGuideH, searchWrap);
const searchForm = $('.searchbar', searchWrap);
const searchInput = $('.search-input', searchWrap);
const searchFrame = $('.search-frame', searchWrap);
const searchChip = $('.search-chip', searchWrap);

let searchMoving = false;
let searchCenterPx = null; // いまの中心（px）。ドラッグとゴーストの基準
let searchDrag = null; // { id, dx, dy, moved }
let searchPress = null; // 長押し待ち { id, x, y, timer }
let searchClicks = []; // トリプルクリック判定用の時刻
let searchSuppressClick = false; // ドラッグ直後の click を数えない

const searchViewport = () => {
  const style = getComputedStyle(document.documentElement);
  const px = name => parseFloat(style.getPropertyValue(name)) || 0;
  return {
    width: innerWidth, height: appHeight || innerHeight,
    // --safe-top is max(raw, 11px) in standalone (the top band,
    // assets/app.css), which parseFloat cannot read back; take the
    // raw inset and the same 11px floor here.
    safeTop: Math.max(px('--safe-top-raw'), isStandalone() ? 11 : 0),
    safeBottom: px('--safe-bottom'),
  };
};
const searchBarSize = () => ({ width: searchWrap.offsetWidth, height: searchWrap.offsetHeight });

function placeSearchBar(center, { snap = false } = {}) {
  const viewport = searchViewport();
  let placed = clampSearchCenter(center, viewport, searchBarSize());
  let snapX = false;
  let snapY = false;
  if (snap) {
    ({ center: placed, snapX, snapY } = snapSearchCenter(placed, viewport));
    placed = clampSearchCenter(placed, viewport, searchBarSize());
  }
  searchCenterPx = placed;
  searchWrap.style.left = `${placed.x}px`;
  searchWrap.style.top = `${placed.y}px`;
  searchWrap.classList.toggle('chip-below', placed.y < 100);
  searchGuideV.hidden = !(searchMoving && snapX);
  searchGuideH.hidden = !(searchMoving && snapY);
  return placed;
}

/** 表示・文言・位置を設定に合わせる（render とリサイズから呼ぶ）。 */
function applySearchBar() {
  const strings = t();
  searchInput.placeholder = strings.searchPlaceholder;
  searchInput.setAttribute('aria-label', strings.searchLabel);
  searchChip.textContent = strings.searchMoving;
  searchWrap.hidden = !search.shown;
  if (!search.shown) {
    if (searchMoving) exitSearchMove(false);
    return;
  }
  placeSearchBar(searchCenterOf(search.pos, searchViewport(), searchBarSize()));
}

function enterSearchMove() {
  if (searchMoving || !search.shown) return;
  searchMoving = true;
  searchClicks = [];
  searchInput.blur();
  // トリプルクリックで全選択されたテキストを解除する
  window.getSelection()?.removeAllRanges();
  try { searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length); } catch { /* noop */ }
  const { width, height } = searchBarSize();
  searchGhost.style.width = `${width}px`;
  searchGhost.style.height = `${height}px`;
  searchGhost.style.left = `${searchCenterPx.x}px`;
  searchGhost.style.top = `${searchCenterPx.y}px`;
  searchGhost.hidden = false;
  searchFrame.hidden = false;
  searchWrap.classList.add('moving');
}

function exitSearchMove(savePosition = true) {
  if (!searchMoving) return;
  searchMoving = false;
  searchDrag = null;
  searchClicks = [];
  searchFrame.hidden = true;
  searchGhost.hidden = true;
  searchGuideV.hidden = true;
  searchGuideH.hidden = true;
  searchWrap.classList.remove('moving');
  if (savePosition) save();
  // フォーカスは戻さない（スマホでキーボードが開くのを避ける）
}

function startSearchDrag(event) {
  searchDrag = {
    id: event.pointerId,
    dx: event.clientX - searchCenterPx.x,
    dy: event.clientY - searchCenterPx.y,
    moved: 0,
  };
  try { searchWrap.setPointerCapture(event.pointerId); } catch { /* noop */ }
}

searchWrap.addEventListener('pointerdown', event => {
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  if (searchMoving) {
    event.preventDefault(); // 入力へのフォーカス・選択を止め、バー全体をドラッグ面に
    startSearchDrag(event);
    return;
  }
  if (event.pointerType === 'touch') {
    clearTimeout(searchPress?.timer);
    const press = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: 0 };
    press.timer = setTimeout(() => {
      if (searchPress !== press) return;
      searchPress = null;
      enterSearchMove();
      startSearchDrag({ pointerId: press.id, clientX: press.x, clientY: press.y });
    }, 500);
    searchPress = press;
  }
});
searchWrap.addEventListener('pointermove', event => {
  if (searchPress && event.pointerId === searchPress.id
    && Math.hypot(event.clientX - searchPress.x, event.clientY - searchPress.y) > 10) {
    clearTimeout(searchPress.timer);
    searchPress = null;
  }
  if (!searchDrag || event.pointerId !== searchDrag.id) return;
  const center = { x: event.clientX - searchDrag.dx, y: event.clientY - searchDrag.dy };
  searchDrag.moved = Math.max(searchDrag.moved,
    Math.hypot(center.x - searchCenterPx.x, center.y - searchCenterPx.y));
  const placed = placeSearchBar(center, { snap: true });
  search.pos = searchRatioOf(placed, searchViewport()); // 保存は離した時点
});
const endSearchPointer = event => {
  if (searchPress && event.pointerId === searchPress.id) {
    clearTimeout(searchPress.timer);
    searchPress = null;
  }
  if (!searchDrag || event.pointerId !== searchDrag.id) return;
  if (searchDrag.moved > 6) searchSuppressClick = true;
  searchDrag = null;
  save(); // 離した時点で位置を保存
};
searchWrap.addEventListener('pointerup', endSearchPointer);
searchWrap.addEventListener('pointercancel', endSearchPointer);
searchWrap.addEventListener('click', event => {
  if (searchSuppressClick) { searchSuppressClick = false; return; }
  // 開始はブラウザのトリプルクリック判定（detail === 3）だけ。手動で
  // 数えると直前のフォーカスクリックまで数えて、2回目で入って
  // 3回目で抜けてしまう。終了は移動中の3クリック（detail は
  // 4,5,6 と続くことがある）か、間を置いた新しいトリプルクリック。
  if (!searchMoving) {
    if (event.detail === 3) enterSearchMove();
    return;
  }
  const now = event.timeStamp;
  searchClicks = [...searchClicks.filter(at => now - at <= 700), now];
  if (searchClicks.length >= 3 || event.detail === 3) exitSearchMove();
});
searchWrap.addEventListener('contextmenu', event => event.preventDefault());
// 移動モード中にバーの外を押したら終了。絵の上ならその押下で時刻を
// 動かさない（終了だけに使う）。≡ など他のUIはそのまま効く。
document.addEventListener('pointerdown', event => {
  if (!searchMoving || searchWrap.contains(event.target)) return;
  exitSearchMove();
  if (event.target.closest?.('.card')) {
    event.stopPropagation();
    event.preventDefault();
  }
}, { capture: true });
searchForm.addEventListener('submit', event => {
  event.preventDefault();
  const url = searchTargetUrl(searchInput.value, search.engine);
  if (url) location.assign(url);
});
addEventListener('resize', applySearchBar);

/** スタート画面として開いたとき、すぐ打てるようにする（PC・広い画面だけ）。 */
function focusSearchBar() {
  if (!search.shown) return;
  if (!matchMedia('(pointer: fine)').matches || innerWidth < 720) return;
  searchInput.focus({ preventScroll: true });
}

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

/** いま見ている時間の詳細（シート用）。ソースと日別かどうかで文言が変わる。 */
function detailHtml(moment) {
  const strings = t();
  const { date, hour, today, slots } = moment;
  const tempText = temp => (temp == null ? '—' : `${Math.round(toTemperature(temp, units))}°${units.temperature === 'f' ? 'F' : 'C'}`);
  const bits = [];

  const auto = autoOf(moment);
  if (isOm() || auto) {
    const entry = omHourlyForDate(auto ?? data, date)[hour];
    const weather = wmoCondition(entry.code, lang).text ?? strings.weatherUnknown;
    bits.push(`<strong>${esc(strings.atHour(dayName(date, today, lang), hour))} ${esc(weather)}</strong>`);
    if (auto) bits.push(esc(strings.omAuto));
    bits.push(esc(strings.tempOm(tempText(entry.temp), hour)));
    bits.push(esc(entry.pop != null ? strings.popHourly(Math.round(entry.pop)) : strings.popUnknown));
    const directionJa = compassJa(entry.windDirection);
    if (directionJa) {
      const direction = lang === 'en' ? windDirectionEn(directionJa) : directionJa;
      const speed = entry.windSpeed != null ? Math.round(entry.windSpeed * 10) / 10 : null;
      bits.push(esc(strings.wind(direction, speed)));
    } else {
      bits.push(esc(strings.windUnknown));
    }
    return bits.join('<br>');
  }

  const hourly = complementWithOpenMeteo(jmaHourlyForDate(data, date), data.temps?.codesByHour, date);
  const entry = hourly[hour];
  const { temps, source: pickedSource } = pictureTemps(hourly, data.temps?.byHour, date);
  if (entry.kind === 'om') {
    const weather = wmoCondition(entry.wmoCode, lang).text ?? strings.weatherUnknown;
    bits.push(`<strong>${esc(strings.slotRange(dayName(date, today, lang), entry.slotHour, entry.slotHour + 3))} ${esc(weather)}</strong>`);
    bits.push(esc(strings.omComplement));
  } else if (entry.kind === 'daily') {
    // 日別天気語の全文（遷移を落とさない）と、日別である旨を明示
    const weather = lang === 'en'
      ? (jmaWeatherLabelEn(entry.weatherCode, true) ?? weatherWordEn(entry.weather))
      : (entry.weather ?? strings.weatherUnknown);
    bits.push(`<strong>${esc(strings.dailyDetail(dayName(date, today, lang), weather))}</strong>`);
  } else if (!entry.inRange) {
    bits.push(`<strong>${esc(strings.outOfRange(dayName(date, today, lang), slots[0].hour, slots[slots.length - 1].hour + 3))}</strong>`);
  } else {
    const weather = lang === 'en' ? weatherWordEn(entry.weather) : (entry.weather ?? strings.weatherUnknown);
    bits.push(`<strong>${esc(strings.slotRange(dayName(date, today, lang), entry.slotHour, entry.slotHour + 3))} ${esc(weather)}</strong>`);
  }
  if (pickedSource === 'open-meteo') {
    bits.push(esc(strings.tempOm(tempText(temps[hour]), hour)));
  } else if (entry.kind === 'om' || (entry.kind === 'daily' && entry.slotHour == null)) {
    bits.push(esc(strings.tempDaily(tempText(entry.tempMax), tempText(entry.tempMin))));
  } else if (entry.temp != null && entry.slotHour != null) {
    const pointName = lang === 'en'
      ? (data.timeSeries?.pointNameEn ?? data.timeSeries?.pointName ?? 'Representative point')
      : (data.timeSeries?.pointName ?? '代表地点');
    bits.push(esc(strings.tempJma(pointName, tempText(entry.temp), entry.slotHour)));
  }
  if (entry.pop != null && entry.popKind === '6h') bits.push(esc(strings.pop6h(entry.pop)));
  else if (entry.pop != null && entry.popKind === 'daily') bits.push(esc(strings.popDaily(entry.pop)));
  else if (entry.kind === 'daily' || entry.kind === 'om') bits.push(esc(strings.popUnknown));
  if (entry.windDirection) {
    const direction = lang === 'en' ? windDirectionEn(entry.windDirection) : entry.windDirection;
    bits.push(esc(strings.wind(direction, entry.windSpeed)));
  } else if (entry.kind === 'daily' || entry.kind === 'om') {
    const windText = lang === 'en' ? windTextEn(entry.windText) : entry.windText;
    bits.push(esc(windText ?? strings.windUnknown));
    if (entry.reliability) bits.push(esc(strings.reliability(entry.reliability)));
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
  const auto = autoOf(moment);
  const notes = !data ? [] : isWorld()
    ? strings.notesWorld({ timezone: data.timezone ?? placeTimezone() })
    : auto
    ? strings.notesAuto({ pointName: lang === 'ja' ? data.point?.name : null })
    : isOm()
      ? strings.notesOm({ pointName: lang === 'ja' ? data.point?.name : null })
      : strings.notes({
        office: data.publishingOffice ?? '気象庁',
        report: reportLabel(data.reportDatetime, lang),
        weeklyReport: reportLabel(data.weeklyReportDatetime, lang),
        tempStation,
        tempSource,
      });
  // 自動切替中は週間も Open-Meteo（昨日分は出さない）
  const weekDays = auto
    ? auto.days.filter(day => day.date >= moment.today)
    : isOm() ? (data?.days ?? []) : (data?.weeklyDays ?? []);
  $('.sheet-body', el).innerHTML = `
    ${moment ? `<section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.sheetNow)}</h3>
      <p class="sheet-detail">${detailHtml(moment)}</p>
    </section>` : ''}
    ${data ? `<section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.weekly)}</h3>
      <ul class="week-list">${weekHtml(weekDays, { units, covered: covered(), lang })}</ul>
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
      <div class="toggle-row toggle-row-source">
        <span class="toggle-label">${esc(strings.sourceHeading)}</span>
        <button type="button" class="toggle" data-action="source" data-source="jma" aria-pressed="${source === 'jma'}" ${isWorld() ? 'disabled' : ''}>${esc(strings.sourceJma)}</button>
        <button type="button" class="toggle" data-action="source" data-source="open-meteo" aria-pressed="${source === 'open-meteo'}" ${isWorld() ? 'disabled' : ''}>${esc(strings.sourceOmName)}</button>
      </div>
      ${isWorld() ? `<p class="sheet-note auto-note">${esc(strings.worldSourceNote)}</p>` : ''}
      ${auto ? `<p class="sheet-note auto-note">${esc(strings.autoSwitching)}</p>` : ''}
    </section>
    <section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.searchBar)}</h3>
      <div class="toggle-row toggle-row-search">
        <span class="toggle-label">${esc(strings.searchShow)}</span>
        <button type="button" class="toggle" data-action="search-shown" data-value="on" aria-pressed="${search.shown}">${esc(strings.searchOn)}</button>
        <button type="button" class="toggle" data-action="search-shown" data-value="off" aria-pressed="${!search.shown}">${esc(strings.searchOff)}</button>
      </div>
      <div class="toggle-row toggle-row-search">
        <span class="toggle-label">${esc(strings.searchEngine)}</span>
        ${SEARCH_ENGINES.map(engine => `<button type="button" class="toggle" data-action="search-engine" data-engine="${engine.id}" aria-pressed="${search.engine === engine.id}" ${search.shown ? '' : 'disabled'}>${esc(engine.label)}</button>`).join('')}
      </div>
      <div class="toggle-row toggle-row-search">
        <span class="toggle-label">${esc(strings.searchPosition)}</span>
        <button type="button" class="toggle" data-action="search-reset" ${search.shown ? '' : 'disabled'}>${esc(strings.searchResetPosition)}</button>
      </div>
      <p class="sheet-note">${esc(strings.searchNote)}</p>
    </section>
    ${notes.map(note => `<p class="sheet-note">${esc(note)}</p>`).join('')}
    <section class="sheet-section">
      <h3 class="sheet-heading">${esc(strings.credits)}</h3>
      <ul class="credit-list">${CREDITS.map(credit => {
        const [name, license] = strings.creditLabels[credit.id];
        const licenseHtml = credit.licenseHref
          ? `<a class="credit-license" href="${esc(credit.licenseHref)}" target="_blank" rel="noopener noreferrer">${esc(license)}</a>`
          : `<span class="credit-license">${esc(license)}</span>`;
        return `<li class="credit-row">
          <a class="credit-name" href="${esc(credit.href)}" target="_blank" rel="noopener noreferrer">${esc(name)}<span aria-hidden="true"> ↗</span></a>
          ${licenseHtml}
        </li>`;
      }).join('')}</ul>
      <p class="sheet-note">${esc(strings.creditsNote)}</p>
      <p class="sheet-note version-line">${esc(strings.version(APP_VERSION))}</p>
    </section>`;
}

function openMenu() {
  const el = openSheet(t().menu, 'menu');
  fillMenu(el);
  $('.sheet-body', el).addEventListener('click', event => {
    const dayButton = event.target.closest('[data-day]');
    if (dayButton && data) {
      const date = dayButton.dataset.day;
      const { date: today } = nowPlace();
      pick = date === today ? null : { date, hour: 12 };
      closeSheet();
      render();
      return;
    }
    const action = event.target.closest('[data-action]');
    if (!action) return;
    if (action.dataset.action === 'places') void openPlaces();
    else if (action.dataset.action === 'lang') { lang = action.dataset.lang; save(); render(); }
    else if (action.dataset.action === 'unit') { units = { temperature: action.dataset.unit }; save(); render(); }
    else if (action.dataset.action === 'source') {
      if (isWorld()) return; // 海外地点は Open-Meteo 固定（設定は国内用）
      const next = weatherSourceOf(action.dataset.source);
      if (next === source) return;
      source = next;
      save();
      // 別ソースのデータを新しい出典で見せない。前回取得分があればそれを
      // 明示して出し、無ければ取得中表示にして取り直す。
      const kept = cachedFor(placeId(place()));
      data = kept?.data ?? null;
      dataStale = Boolean(kept);
      loadError = null;
      render();
      void load();
    }
    else if (action.dataset.action === 'refresh') void load(true);
    else if (action.dataset.action === 'search-shown') {
      search = { ...search, shown: action.dataset.value === 'on' };
      save();
      render();
    } else if (action.dataset.action === 'search-engine') {
      search = { ...search, engine: action.dataset.engine };
      save();
      render();
    } else if (action.dataset.action === 'search-reset') {
      search = { ...search, pos: null };
      save();
      render();
    }
  });
}

async function openPlaces() {
  const shown = place();
  const shownId = placeId(shown);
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
  let results = []; // 国内（気象庁の区域）の検索結果
  let worldResults = []; // 海外の都市（Open-Meteo Geocoding）の検索結果
  let note = '';
  const row = (p, { removable = false, result = false, matched = '' } = {}) => {
    const id = placeId(p);
    const admin = lang === 'en' ? p.adminEn : p.admin;
    const sub = result && isWorldPlace(p)
      ? [admin, 'Open-Meteo'].filter(Boolean).join(' · ')
      : (matched && matched !== p.name ? matched : '');
    return `
    <li class="place-row${id === shownId && !result ? ' on' : ''}" tabindex="0"
        data-place-id="${esc(id)}" ${result ? 'data-result="1"' : ''}>
      <span class="p-text"><span class="p-name">${esc(placeName(p))}</span>
      <span class="p-sub">${esc(sub)}</span></span>
      ${removable ? `<button type="button" class="icon p-remove" title="${esc(strings.remove)}" data-remove="${esc(id)}">${ICONS.close}</button>` : ''}
    </li>`;
  };
  const show = () => {
    const words = input.value.trim();
    if (words) {
      if (!results.length && !worldResults.length) {
        list.innerHTML = `<li class="place-note">${esc(note || strings.notFound)}</li>`;
        return;
      }
      const both = results.length && worldResults.length;
      list.innerHTML =
        (results.length
          ? (both ? `<li class="place-group">${esc(strings.groupDomestic)}</li>` : '')
            + results.map(p => row(p, { result: true, matched: p.matched })).join('')
          : '')
        + (worldResults.length
          ? (both ? `<li class="place-group">${esc(strings.groupWorld)}</li>` : '')
            + worldResults.map(p => row(p, { result: true })).join('')
          : '')
        + (note ? `<li class="place-note">${esc(note)}</li>` : '');
      return;
    }
    list.innerHTML = `<li><button type="button" class="place-row here-row" data-here="1">
        ${ICONS.here}<span class="p-text"><span class="p-name">${esc(strings.here)}</span>
        <span class="p-sub">${esc(strings.hereSub)}</span></span></button></li>`
      + placesOf(saved).map(p => row(p, { removable: true })).join('')
      + (note ? `<li class="place-note">${esc(note)}</li>` : '');
  };
  const choose = async p => {
    // 海外地点はもう一方の言語の名前・国名も補ってから保存する
    let candidate = p;
    if (isWorldPlace(p) && (!p.name || !p.enName)) {
      candidate = await fetchWorldPlaceNames(p, p.name ? 'en' : 'ja');
    }
    const fresh = placesOf({ places: [candidate] })[0];
    if (!fresh) return;
    const places = placesOf(saved);
    const at = places.findIndex(one => placeId(one) === placeId(fresh));
    if (at < 0) {
      if (places.length >= PLACES_MAX) { note = strings.placesFull(PLACES_MAX); show(); return; }
      places.push(fresh);
    } else {
      places[at] = { ...places[at], ...fresh }; // 旧保存分の英語名などもここで補う
    }
    saved = { ...saved, places, shown: placeId(fresh) };
    save();
    pick = null; data = null; dataStale = false; loadError = null;
    closeSheet();
    void load();
  };
  // 国内は区域一覧から、海外は Geocoding API から並べて探す。
  // 入力のたびに API を叩かないよう少し待ってから検索する。
  let searchTimer = 0;
  let searchSeq = 0;
  input.addEventListener('input', () => {
    const words = input.value.trim();
    const seq = ++searchSeq;
    clearTimeout(searchTimer);
    results = [];
    worldResults = [];
    note = words ? strings.searching : '';
    show();
    if (!words) return;
    searchTimer = setTimeout(async () => {
      const domestic = (async () => {
        hierarchy ??= await loadHierarchy();
        return searchAreas(hierarchy, words);
      })();
      // 1文字では海外検索はしない（候補が絞れず API も無駄になる）
      const world = words.length >= 2
        ? searchWorldPlaces(words, lang)
        : Promise.resolve([]);
      const [domesticResult, worldResult] = await Promise.allSettled([domestic, world]);
      if (seq !== searchSeq || input.value.trim() !== words) return;
      results = domesticResult.status === 'fulfilled' ? domesticResult.value : [];
      worldResults = worldResult.status === 'fulfilled' ? worldResult.value : [];
      if (results.length || worldResults.length) {
        note = domesticResult.status === 'rejected'
          ? strings.hierarchyFailed
          : worldResult.status === 'rejected' ? strings.worldSearchFailed : '';
      } else {
        note = domesticResult.status === 'rejected' && worldResult.status === 'rejected'
          ? strings.hierarchyFailed
          : domesticResult.status === 'rejected'
            ? strings.hierarchyFailed
            : worldResult.status === 'rejected' ? strings.worldSearchFailed : strings.notFound;
      }
      show();
    }, 350);
  });
  list.addEventListener('click', async event => {
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      event.stopPropagation();
      const places = placesOf(saved).filter(p => placeId(p) !== remove.dataset.remove);
      saved = {
        ...saved, places,
        shown: saved.shown === remove.dataset.remove
          ? (places[0] ? placeId(places[0]) : undefined)
          : saved.shown,
      };
      save();
      if (placeId(place()) !== shownId) { pick = null; data = null; void load(); }
      show();
      return;
    }
    if (event.target.closest('[data-here]')) {
      note = strings.locating;
      show();
      let position;
      try {
        position = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) reject(new Error('geolocation unavailable'));
          else navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10_000 });
        });
      } catch {
        note = strings.geolocationFailed;
        show();
        return;
      }
      const { latitude: lat, longitude: lon } = position.coords;
      try {
        const [forecastArea, amedasTable, hier] = await Promise.all([loadForecastArea(), loadAmedasTable(), loadHierarchy()]);
        const found = nearestArea(forecastArea, amedasTable, hier, lat, lon);
        if (found) { await choose(found); return; }
      } catch { /* 区域を特定できなければ座標の地点として登録する */ }
      // 海外（または区域を特定できない場所）は、座標そのものを
      // Open-Meteo の地点として登録する。名前は正直に「現在地」。
      await choose({
        kind: 'world',
        id: `geo:${lat.toFixed(3)},${lon.toFixed(3)}`,
        name: '現在地', sub: '', enName: 'Current location', subEn: '',
        admin: '', adminEn: '', lat, lon,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
      });
      return;
    }
    const element = event.target.closest('[data-place-id]');
    if (!element) return;
    const p = element.dataset.result
      ? [...results, ...worldResults].find(one => placeId(one) === element.dataset.placeId)
      : placesOf(saved).find(one => placeId(one) === element.dataset.placeId);
    if (p) await choose(p);
  });
  list.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.target.closest('[data-place-id]')?.click();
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
  const kept = cachedFor(placeId(place()));
  if (!document.hidden && (!kept || Date.now() - kept.at >= FORECAST_TTL_MS)) void load();
}, 60_000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const kept = cachedFor(placeId(place()));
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

// Service Worker 登録と更新確認（1時間ごと＋画面復帰時）。新しい版が
// 待機したらバナーで知らせる。予報が取れていない画面でも効くよう、
// データ取得とは独立に始める。
updateWatcher = watchForServiceWorkerUpdate({
  onReady(worker) {
    waitingWorker = worker;
    refreshUpdateBanner();
  },
});

render();
focusSearchBar();
void load();
void enrichSavedPlaces();
