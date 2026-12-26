// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 気象庁 bosai の JSON から予報を取る。bosai の JSON は気象庁の画面表示用
// データで、公式APIではない（README の「データについて」参照）。
// 取得・区域特定の考え方は実績のある気象庁データ層から。
//
// 使うもの:
//   地域時系列予報 VPFD   jmatile/data/wdist/VPFD/{class10}.json（3時間ごと、約30時間分）
//   府県・週間予報        forecast/data/forecast/{office}.json
//   区域階層              common/const/area.json（class20→class15→class10→office）
//   区域と観測所の対応表  forecast/const/forecast_area.json
//   アメダス観測所表      amedas/const/amedastable.json（代表座標・現在地の逆引き）

import {
  conditionFromCode, conditionFromWord, jmaWeatherLabel, jmaWeatherLabelEn, pictureWind,
  weatherWordEn, wmoCondition,
} from './conditions.js';
import { fetchHourlyTemps, omHourlyForDate } from './openmeteo.js';

const BASE = 'https://www.jma.go.jp/bosai';
export const FORECAST_TTL_MS = 60 * 60 * 1000;

// 行政区分としては存在するが府県予報ファイル自体が無く、別の office の
// ファイル内に区域として含まれるもの（気象庁の予報ページも同じ読み替え）。
const FORECAST_OFFICE_REDIRECTS = { '014030': '014100', '460040': '460100' };

export function forecastFetchOfficeCode(officeCode) {
  return FORECAST_OFFICE_REDIRECTS[officeCode] ?? officeCode;
}

function numOrNull(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// timeSeries の areas から対象区域を選ぶ。週間予報は短期より粗い区域で
// 発表されることがあるため、完全一致が無ければ区域が1つだけのとき、
// または先頭4桁が一致する区域が1つだけのときに限って代用する。
// 別区域の予報をその地点のものとして見せないため、それ以外は null。
function pickArea(series, code) {
  const areas = series?.areas ?? [];
  const exact = areas.find(a => String(a.area?.code) === String(code));
  if (exact) return exact;
  if (areas.length === 1) return areas[0];
  const prefix = String(code).slice(0, 4);
  const near = areas.filter(a => String(a.area?.code).startsWith(prefix));
  return near.length === 1 ? near[0] : null;
}

/**
 * 府県予報 JSON（[0]=短期 [1]=週間）を表示用に整える。
 * 短期の気温は timeDefines の時刻で意味が決まる（00時=朝の最低、
 * 09時=日中の最高）。ただし発表日当日の00時は既に過ぎた時刻で、
 * JSON には当日00時の値として最高と同じ値が入っているため、最低は
 * 発表日より後の日の00時だけを採る。週間予報は前日17時発表で初日が
 * 空くため、短期がカバーする日は天気・気温を短期発表で上書きする。
 */
export function normalizeForecast(json, class10Code, amedasCode) {
  if (!Array.isArray(json) || json.length === 0) return null;
  const [shortTerm, weekly] = json;
  const reportDate = (shortTerm?.reportDatetime ?? '').slice(0, 10);

  const weeklyWeather = pickArea(weekly?.timeSeries?.[0], class10Code);
  const weeklyTemp = pickArea(weekly?.timeSeries?.[1], amedasCode);
  const weeklyDays = (weekly?.timeSeries?.[0]?.timeDefines ?? []).map((dateTime, i) => ({
    date: dateTime.slice(0, 10),
    dateTime,
    weatherCode: weeklyWeather?.weatherCodes?.[i] || null,
    weather: jmaWeatherLabel(weeklyWeather?.weatherCodes?.[i]),
    pop: numOrNull(weeklyWeather?.pops?.[i]),
    reliability: weeklyWeather?.reliabilities?.[i] || null,
    tempMin: numOrNull(weeklyTemp?.tempsMin?.[i]),
    tempMax: numOrNull(weeklyTemp?.tempsMax?.[i]),
  }));
  const weeklyByDate = new Map(weeklyDays.map(day => [day.date, day]));

  // 6時間降水確率（地域時系列予報への重ね合わせにも使う）
  const popSeries = shortTerm?.timeSeries?.[1];
  const popArea = pickArea(popSeries, class10Code);
  const pops6h = (popSeries?.timeDefines ?? []).map((dateTime, i) => ({
    dateTime,
    pop: numOrNull(popArea?.pops?.[i]),
  }));

  const shortTempSeries = shortTerm?.timeSeries?.[2];
  const shortTempArea = pickArea(shortTempSeries, amedasCode);
  const shortTemps = new Map();
  (shortTempSeries?.timeDefines ?? []).forEach((dateTime, i) => {
    const value = numOrNull(shortTempArea?.temps?.[i]);
    if (value == null) return;
    const date = dateTime.slice(0, 10);
    const entry = shortTemps.get(date) ?? {};
    if (dateTime.slice(11, 13) === '00') {
      // 発表日当日の00時は過ぎた時刻のダミー値（最高の複製）なので捨てる
      if (reportDate && date > reportDate) entry.tempMin = value;
    } else if (!reportDate || date >= reportDate) {
      entry.tempMax = value;
    }
    if (entry.tempMin != null || entry.tempMax != null) shortTemps.set(date, entry);
  });

  const weatherSeries = shortTerm?.timeSeries?.[0];
  const weatherArea = pickArea(weatherSeries, class10Code);
  if (!weatherArea && weeklyDays.length === 0) return null;
  const shortDays = (weatherArea ? weatherSeries?.timeDefines ?? [] : []).map((dateTime, i) => {
    const date = dateTime.slice(0, 10);
    const temps = shortTemps.get(date) ?? {};
    const weeklyDay = weeklyByDate.get(date);
    return {
      date,
      dateTime,
      weatherCode: weatherArea?.weatherCodes?.[i] || null,
      weather: (weatherArea?.weathers?.[i] ?? '').replace(/　/g, ' ').trim() || null,
      wind: (weatherArea?.winds?.[i] ?? '').replace(/　/g, ' ').trim() || null,
      wave: (weatherArea?.waves?.[i] ?? '').replace(/　/g, ' ').trim() || null,
      pops: pops6h.filter(slot => slot.dateTime.slice(0, 10) === date),
      // 当日の最低は短期に無いのが仕様。週間の古い値で埋めず「—」にする
      tempMin: temps.tempMin ?? (date === reportDate ? null : weeklyDay?.tempMin ?? null),
      tempMax: temps.tempMax ?? weeklyDay?.tempMax ?? null,
    };
  });

  // 週間表示のうち短期がカバーする日は、天気・気温を短期発表で上書きする
  const shortByDate = new Map(shortDays.map(day => [day.date, day]));
  for (const day of weeklyDays) {
    const short = shortByDate.get(day.date);
    if (!short) continue;
    if (short.weatherCode) {
      day.weatherCode = short.weatherCode;
      day.weather = short.weather ?? jmaWeatherLabel(short.weatherCode);
    }
    if (day.pop == null) {
      const pops = short.pops.map(slot => slot.pop).filter(pop => pop != null);
      if (pops.length) day.pop = Math.max(...pops);
    }
    const temps = shortTemps.get(day.date);
    if (temps?.tempMin != null || temps?.tempMax != null || day.date === reportDate) {
      day.tempMin = temps?.tempMin ?? null;
      day.tempMax = temps?.tempMax ?? day.tempMax;
      day.tempFromShort = true;
    }
  }

  return {
    publishingOffice: shortTerm?.publishingOffice ?? weekly?.publishingOffice ?? null,
    reportDatetime: shortTerm?.reportDatetime ?? weekly?.reportDatetime ?? null,
    weeklyReportDatetime: weekly?.reportDatetime ?? null,
    areaName: weatherArea?.area?.name ?? weeklyWeather?.area?.name ?? null,
    tempStationName: shortTempArea?.area?.name ?? weeklyTemp?.area?.name ?? null,
    shortDays,
    pops6h,
    weeklyDays,
  };
}

/**
 * 地域時系列予報（VPFD、3時間ごと）。天気・風は区域単位、気温は代表地点。
 * スロットは [開始, 開始+3時間) の区間予報で、気温はスロット開始時刻の
 * 代表地点の値。降水確率はこのデータに無いため、府県予報の6時間降水確率を
 * 時刻で重ねる（その旨は画面に明示する）。
 */
export function normalizeTimeSeries(json, pops6h = []) {
  const area = json?.areaTimeSeries;
  if (!area?.timeDefines?.length) return null;
  const tempByTime = new Map();
  const point = json?.pointTimeSeries;
  (point?.timeDefines ?? []).forEach((td, i) => {
    tempByTime.set(td.dateTime, numOrNull(point.temperature?.[i]));
  });
  const slots = area.timeDefines.map((td, i) => {
    const start = Date.parse(td.dateTime);
    const covering = pops6h.find(slot => {
      const slotStart = Date.parse(slot.dateTime);
      return Number.isFinite(start) && slotStart <= start && start < slotStart + 6 * 60 * 60 * 1000;
    });
    const wind = area.wind?.[i] ?? null;
    return {
      dateTime: td.dateTime,
      date: td.dateTime.slice(0, 10),
      hour: Number(td.dateTime.slice(11, 13)),
      weather: area.weather?.[i] || null,
      temp: tempByTime.get(td.dateTime) ?? null,
      pop: covering?.pop ?? null,
      windDirection: wind?.direction || null,
      windSpeed: numOrNull(wind?.speed),
    };
  });
  // スロットの終わりの気温（翌0時など、天気スロットの無い時刻の値）
  const endTemp = {};
  for (const [dateTime, temp] of tempByTime) endTemp[dateTime] = temp;
  return {
    publishingOffice: json.publishingOffice ?? null,
    reportDatetime: json.reportDateTime ?? null,
    pointName: point?.pointNameJP ?? null,
    pointNameEn: point?.pointNameEN ?? null,
    slots,
    endTemp,
  };
}

/** VPFD がカバーする日付（スロットのある日）の一覧。 */
export function coveredDates(timeSeries) {
  return [...new Set((timeSeries?.slots ?? []).map(slot => slot.date))].sort();
}

/**
 * ある日の絵用に、3時間スロットを24時間分へ展開する。
 * 天気はスロットの区間（開始〜開始+3時間）の値をそのまま使い、気温は
 * スロット開始時刻の代表地点の値を区間内は一定とする（時間ごとの値を
 * 捏造しない。表示側はスロットの時刻範囲を明示する）。
 * スロットの無い時刻は最も近いスロットの値で埋め、inRange: false とする。
 * 戻り値は 25 件（0時〜翌0時）。翌0時は翌日の最初のスロットか、
 * pointTimeSeries の終わりの気温を使う。
 */
export function hourlyForDate(timeSeries, date) {
  const slots = (timeSeries?.slots ?? []).filter(slot => slot.date === date);
  if (!slots.length) return null;
  const byHour = new Map(slots.map(slot => [slot.hour, slot]));
  const slotAt = hour => {
    for (let h = hour; h >= 0; h -= 1) if (byHour.has(h) && hour < h + 3) return { slot: byHour.get(h), inRange: true };
    // 範囲外: 最も近いスロット
    const nearest = hour < slots[0].hour ? slots[0] : slots[slots.length - 1];
    return { slot: nearest, inRange: false };
  };
  const hours = [];
  for (let hour = 0; hour <= 24; hour += 1) {
    if (hour === 24) {
      const next = (timeSeries.slots ?? []).find(slot => slot.date > date);
      const endKey = Object.keys(timeSeries.endTemp ?? {}).find(k => k.slice(0, 10) > date && k.slice(11, 13) === '00');
      const base = next ?? slots[slots.length - 1];
      hours.push({
        hour, temp: next?.temp ?? timeSeries.endTemp?.[endKey] ?? base.temp,
        weather: base.weather, pop: base.pop, popKind: base.pop != null ? '6h' : null,
        windDirection: base.windDirection, windSpeed: base.windSpeed,
        slotHour: base.hour, inRange: Boolean(next), kind: next ? 'slot' : 'none',
      });
      continue;
    }
    const { slot, inRange } = slotAt(hour);
    hours.push({
      hour, temp: slot.temp, weather: slot.weather, pop: slot.pop,
      popKind: slot.pop != null ? '6h' : null,
      windDirection: slot.windDirection, windSpeed: slot.windSpeed,
      slotHour: slot.hour, inRange, kind: inRange ? 'slot' : 'none',
    });
  }
  return hours;
}

/**
 * その日の日別予報（府県予報の短期があればそちら、無ければ週間予報）。
 * 天気語は遷移（時々・後・一時）を落とさない全文で持つ。
 */
export function dailyForDate(forecast, date) {
  const short = (forecast?.shortDays ?? []).find(day => day.date === date);
  const weekly = (forecast?.weeklyDays ?? []).find(day => day.date === date);
  if (!short && !weekly) return null;
  const weather = short?.weather ?? weekly?.weather ?? null;
  const weatherCode = short?.weatherCode ?? weekly?.weatherCode ?? null;
  if (!weather && !weatherCode) return null;
  return {
    date,
    weather: weather ?? jmaWeatherLabel(weatherCode),
    weatherCode,
    // 降水確率: 府県予報の6時間値があれば時間帯で引けるよう残し、
    // 無ければ週間予報の日別の値を使う（どちらかは popKind で明示）
    pops6h: short?.pops ?? [],
    popDaily: weekly?.pop ?? null,
    windText: short?.wind ?? null,
    tempMin: short?.tempMin ?? weekly?.tempMin ?? null,
    tempMax: short?.tempMax ?? weekly?.tempMax ?? null,
    reliability: weekly?.reliability ?? null,
  };
}

/** 絵で辿れる日: 地域時系列予報の日＋日別予報（府県・週間）のある日。 */
export function jmaCoveredDates(forecast) {
  const dates = new Set(coveredDates(forecast?.timeSeries));
  for (const day of [...(forecast?.shortDays ?? []), ...(forecast?.weeklyDays ?? [])]) {
    if (dailyForDate(forecast, day.date)) dates.add(day.date);
  }
  return [...dates].sort();
}

/**
 * ある日の絵用24時間分（25件）。地域時系列予報（VPFD）のスロット内は
 * その3時間区間の天気（kind: 'slot'）、範囲外の時刻と VPFD の無い日は
 * 府県・週間予報の日別天気語（kind: 'daily'、時間別予報ではないことを
 * 表示側で明示する）。日別も無い日は null。
 * 日別の気温（フォールバック用）は最高気温で、シートでは最高/最低を
 * 日別として出す。降水確率は6時間値がその時刻を覆えばそれを、無ければ
 * 日別の値を、どちらも無ければ null（popKind で区別する）。
 */
export function jmaHourlyForDate(forecast, date) {
  const daily = dailyForDate(forecast, date);
  const slots = hourlyForDate(forecast?.timeSeries, date);
  if (!daily && !slots) return null;
  const dailyEntry = hour => {
    const covering = (daily?.pops6h ?? []).find(slot => {
      const start = Number(slot.dateTime.slice(11, 13));
      return slot.dateTime.slice(0, 10) === date && start <= hour && hour < start + 6;
    });
    return {
      hour,
      temp: daily?.tempMax ?? daily?.tempMin ?? null,
      weather: daily?.weather ?? null,
      weatherCode: daily?.weatherCode ?? null,
      pop: covering?.pop ?? daily?.popDaily ?? null,
      popKind: covering?.pop != null ? '6h' : daily?.popDaily != null ? 'daily' : null,
      windDirection: null, windSpeed: null, windText: daily?.windText ?? null,
      tempMin: daily?.tempMin ?? null, tempMax: daily?.tempMax ?? null,
      reliability: daily?.reliability ?? null,
      slotHour: null, inRange: false, kind: 'daily',
    };
  };
  if (!slots) {
    return Array.from({ length: 25 }, (_, hour) => ({ ...dailyEntry(hour === 24 ? 23 : hour), hour }));
  }
  return slots.map(entry => {
    if (entry.kind === 'slot') return entry;
    if (!daily) return entry;
    // VPFD の範囲外の時刻: 天気は日別天気語、気温のフォールバックは
    // 最も近いスロットの値を残す（シートでその時刻を明示する）
    return { ...dailyEntry(entry.hour === 24 ? 23 : entry.hour), hour: entry.hour, temp: entry.temp, slotHour: entry.slotHour };
  });
}

/** その時刻が地域時系列予報（VPFD）の3時間スロット内かどうか。 */
export function inTimeSeriesRange(forecast, date, hour) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return false;
  return jmaHourlyForDate(forecast, date)?.[hour]?.kind === 'slot';
}

/**
 * 気象庁モードの自動切替判定。表示時刻が地域時系列予報の範囲を超え
 * （過去側・将来側とも）、Open-Meteo 予報一式（temps.om）にその時刻の
 * 天気があるとき、その一式を返す（表示全体を Open-Meteo に切り替える）。
 * 範囲内、または Open-Meteo を取得できていないときは null（気象庁表示の
 * まま、日別天気語等へフォールバック）。判定は3時間スロット単位で
 * 決定的なので、境界をドラッグしても表示はちらつかない。設定の
 * 「天気のソース」はここでは書き換えない（一時的な表示切替）。
 */
export function autoOpenMeteoForecast(forecast, date, hour) {
  if (inTimeSeriesRange(forecast, date, hour)) return null;
  const om = forecast?.temps?.om ?? null;
  if (!om) return null;
  const entry = omHourlyForDate(om, date)?.[hour];
  return entry && entry.code != null ? om : null;
}

/**
 * 絵に渡す1時間分: { temp, condition, intensity, label, wind, windX }。
 * 天気・label は気象庁の天気語（英語表示では英語の言葉）。
 * tempC を渡すと気温だけ差し替える（Open-Meteo の時間別気温）。
 * 日別表示（kind: 'daily'）は天気語の全文に「（日別）」を添え、
 * 時間別予報のように見せない。日別も無い範囲外は「予報の範囲外」。
 * 風（wind / windX）はスロットの風速・風向から。日別は時間別の風が
 * 無いので 0（捏造しない）。範囲外補完（kind: 'om'）は、元の
 * エントリに風が入っていればそれを使い、無ければ 0。
 */
export function pictureHour(hourlyEntry, { toTemp = c => c, lang = 'ja', tempC = undefined } = {}) {
  const temp = tempC === undefined ? hourlyEntry.temp : tempC;
  const shown = temp == null ? null : toTemp(temp);
  if (hourlyEntry.kind === 'om') {
    // 地域時系列予報の範囲外を Open-Meteo の3時間スロットで補完した時刻
    const { text, condition, intensity } = wmoCondition(hourlyEntry.wmoCode, lang);
    return {
      temp: shown, condition, intensity, label: text ?? '—',
      ...pictureWind(hourlyEntry.windSpeed, hourlyEntry.windDirection),
    };
  }
  if (hourlyEntry.kind === 'daily') {
    const fromCode = hourlyEntry.weatherCode ? conditionFromCode(hourlyEntry.weatherCode) : null;
    const { condition, intensity } = fromCode ?? conditionFromWord(hourlyEntry.weather);
    const label = lang === 'en'
      ? `${jmaWeatherLabelEn(hourlyEntry.weatherCode) ?? weatherWordEn(hourlyEntry.weather)} (daily)`
      : `${hourlyEntry.weather ?? '—'}（日別）`;
    return { temp: shown, condition, intensity, label, wind: 0, windX: 0 };
  }
  const { condition, intensity } = conditionFromWord(hourlyEntry.weather, hourlyEntry.windSpeed);
  const label = hourlyEntry.inRange
    ? (lang === 'en' ? weatherWordEn(hourlyEntry.weather) : (hourlyEntry.weather ?? '—'))
    : (lang === 'en' ? 'Outside forecast range' : '予報の範囲外');
  return {
    temp: shown, condition, intensity, label,
    ...pictureWind(hourlyEntry.windSpeed, hourlyEntry.windDirection),
  };
}

// ── 区域の検索と特定 ──

/** 市区町村コード → class10・office（area.json 階層）。辿れなければ null。 */
export function areaFromCityCode(hierarchy, cityCode) {
  const class20 = hierarchy?.class20s?.[cityCode];
  const class15 = class20 && hierarchy?.class15s?.[class20.parent];
  return placeFromHierarchy(hierarchy, class15?.parent);
}

/** class10コード → 地点（area.json 階層）。保存地点の名前補完にも使う。 */
export function placeFromHierarchy(hierarchy, class10Code) {
  const class10 = hierarchy?.class10s?.[class10Code];
  const officeCode = class10?.parent;
  const office = officeCode && hierarchy?.offices?.[officeCode];
  if (!class10 || !office) return null;
  return {
    class10: String(class10Code),
    office: officeCode,
    name: class10.name ?? null,
    sub: office.name ?? null,
    enName: class10.enName ?? null,
    subEn: office.enName ?? null,
  };
}

const stripSuffix = name => String(name ?? '').replace(/(都|道|府|県|市|区|町|村)$/, '');

/**
 * 区域名・都道府県名・市区町村名で地点（一次細分区域）を探す。
 * 区域名の一致を先に、市区町村名の一致はその市区町村を含む区域として返す。
 */
export function searchAreas(hierarchy, query, limit = 12) {
  const q = String(query ?? '').trim();
  if (!q || !hierarchy) return [];
  const out = [];
  const seen = new Set();
  const push = (place, matched) => {
    if (!place?.class10 || seen.has(place.class10) || out.length >= limit) return;
    seen.add(place.class10);
    out.push({ ...place, matched });
  };
  for (const [class10, info] of Object.entries(hierarchy.class10s ?? {})) {
    const office = hierarchy.offices?.[info.parent];
    if (!office) continue;
    if (info.name.includes(q) || office.name.includes(q) || stripSuffix(info.name) === q) {
      push(placeFromHierarchy(hierarchy, class10), info.name);
    }
  }
  for (const [cityCode, info] of Object.entries(hierarchy.class20s ?? {})) {
    if (out.length >= limit) break;
    if (info.name.includes(q) || stripSuffix(info.name) === q) {
      push(areaFromCityCode(hierarchy, cityCode), info.name);
    }
  }
  return out;
}

/**
 * 現在地 → 最寄りの区域。forecast_area.json の区域↔観測所対応表と
 * アメダス観測所表から、最寄りの気温観測所の区域を現在地の区域とみなす。
 * 遠すぎる（約1.5度超）場合は特定できないとして null。
 */
export function nearestArea(forecastArea, amedasTable, hierarchy, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const stationToClass10 = new Map();
  for (const [office, entries] of Object.entries(forecastArea ?? {})) {
    for (const entry of entries ?? []) {
      for (const code of entry.amedas ?? []) stationToClass10.set(String(code), { class10: String(entry.class10), office });
    }
  }
  let best = null;
  let bestDist = Infinity;
  for (const [code, target] of stationToClass10) {
    const station = amedasTable?.[code];
    if (!station?.lat || !station?.lon) continue;
    const sLat = station.lat[0] + station.lat[1] / 60;
    const sLon = station.lon[0] + station.lon[1] / 60;
    const d = (sLat - lat) ** 2 + (sLon - lon) ** 2;
    if (d < bestDist) { bestDist = d; best = { ...target, stationName: station.kjName ?? null, lat: sLat, lon: sLon }; }
  }
  if (!best || bestDist > 2.25) return null;
  const place = placeFromHierarchy(hierarchy, best.class10);
  if (!place) return null;
  return { ...place, stationName: best.stationName };
}

/** 区域の代表座標と気温観測所候補（forecast_area.json + amedastable.json）。 */
export function representativePoint(forecastArea, amedasTable, office, class10) {
  const entries = forecastArea?.[office] ?? forecastArea?.[forecastFetchOfficeCode(office)] ?? [];
  const entry = entries.find(e => String(e.class10) === String(class10));
  const stations = (entry?.amedas ?? []).map(code => {
    const station = amedasTable?.[String(code)];
    if (!station?.lat || !station?.lon) return null;
    return {
      code: String(code),
      name: station.kjName ?? null,
      lat: station.lat[0] + station.lat[1] / 60,
      lon: station.lon[0] + station.lon[1] / 60,
    };
  }).filter(Boolean);
  return stations;
}

// ── 取得 ──

const constCache = new Map();
async function loadConst(path, signal) {
  if (!constCache.has(path)) {
    const r = await fetch(`${BASE}/${path}`, { signal });
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    constCache.set(path, await r.json());
  }
  return constCache.get(path);
}

export const loadHierarchy = signal => loadConst('common/const/area.json', signal);
export const loadForecastArea = signal => loadConst('forecast/const/forecast_area.json', signal);
export const loadAmedasTable = signal => loadConst('amedas/const/amedastable.json', signal);

/**
 * 区域の代表地点（対応表の先頭の観測所）。天気のソースが Open-Meteo の
 * とき、座標ベースの予報を取る地点に使う。無ければ null。
 */
export async function representativePointFor(place, { signal } = {}) {
  const [forecastArea, amedasTable] = await Promise.all([loadForecastArea(signal), loadAmedasTable(signal)]);
  const station = representativePoint(forecastArea, amedasTable, place.office, place.class10)[0];
  return station ? { name: station.name, lat: station.lat, lon: station.lon } : null;
}

/**
 * 地点（一次細分区域）の予報一式を取る。
 * 府県・週間予報が取れなければ例外。VPFD だけ失敗した場合は
 * timeSeries: null / timeSeriesFailed: true で返し、週間表示は続ける。
 */
export async function fetchPlaceForecast(place, { signal } = {}) {
  const [forecastArea, amedasTable] = await Promise.all([loadForecastArea(signal), loadAmedasTable(signal)]);
  const stations = representativePoint(forecastArea, amedasTable, place.office, place.class10);
  const fetchOffice = forecastFetchOfficeCode(place.office);
  const [forecastResponse, vpfdResponse] = await Promise.all([
    fetch(`${BASE}/forecast/data/forecast/${fetchOffice}.json`, { signal }),
    fetch(`${BASE}/jmatile/data/wdist/VPFD/${place.class10}.json`, { signal }).catch(() => null),
  ]);
  if (!forecastResponse.ok) throw new Error(`forecast ${forecastResponse.status}`);
  const forecastJson = await forecastResponse.json();

  let timeSeries = null;
  let timeSeriesFailed = false;
  // 降水確率の重ね合わせには府県予報が要るので、先に仮の観測所で整える
  let forecast = normalizeForecast(forecastJson, place.class10, stations[0]?.code);
  if (!forecast) throw new Error('forecast parse failed');
  if (vpfdResponse?.ok) {
    try {
      timeSeries = normalizeTimeSeries(await vpfdResponse.json(), forecast.pops6h);
      if (!timeSeries) timeSeriesFailed = true;
    } catch { timeSeriesFailed = true; }
  } else {
    timeSeriesFailed = true;
  }
  // 代表地点名に合う観測所があれば、気温の観測所をそちらに合わせて整え直す
  const pointStation = stations.find(s => s.name && timeSeries?.pointName && s.name === timeSeries.pointName);
  if (pointStation && pointStation.code !== stations[0]?.code) {
    forecast = normalizeForecast(forecastJson, place.class10, pointStation.code) ?? forecast;
  }
  const point = pointStation ?? stations[0] ?? null;
  // 気温と、範囲外での自動切替用の予報一式は Open-Meteo（代表地点の
  // 時間別）。失敗しても予報全体は失敗にせず、気温は気象庁の3時間値、
  // 範囲外は日別天気語へフォールバックする。
  let temps = null;
  if (point) {
    try { temps = await fetchHourlyTemps(point, { signal }); } catch { temps = null; }
  }
  return {
    ...forecast,
    timeSeries,
    timeSeriesFailed,
    point: point ? { name: point.name, lat: point.lat, lon: point.lon } : null,
    temps,
    fetchedAt: Date.now(),
  };
}

export { conditionFromCode };

