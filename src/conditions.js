// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the weather in words, an icon, and the picture's
// condition, from the Japan Meteorological Agency's weather words (地域時系列
// 予報 VPFD) and weather codes (府県・週間予報), and — when Open-Meteo is
// chosen as the weather source — from WMO weather codes (the words and icons
// follow atmos-weather-app's conditions.js; the picture's condition and
// intensity follow chatcn Pixel weather's fromWeatherCode). The JMA code
// table and the transition handling follow a proven JMA data layer.

// 気象庁天気コード → 天気文。コードは先頭の数字が「始まりの天気」
// （1=晴 2=曇 3=雨 4=雪）で、遷移（時々・後・一時雨か雪など）は
// 下2桁で決まる。週間予報はこのコードしか無いため、文言と記号の
// 両方をコードから引く。
export const JMA_WEATHER_LABELS = {
  100: "晴", 101: "晴時々曇", 102: "晴一時雨", 103: "晴時々雨",
  104: "晴一時雪", 105: "晴時々雪", 106: "晴一時雨か雪", 107: "晴時々雨か雪",
  108: "晴一時雨か雷雨", 110: "晴後時々曇", 111: "晴後曇", 112: "晴後一時雨",
  113: "晴後時々雨", 114: "晴後雨", 115: "晴後一時雪", 116: "晴後時々雪",
  117: "晴後雪", 118: "晴後雨か雪", 119: "晴後雨か雷雨", 120: "晴朝夕一時雨",
  121: "晴朝の内一時雨", 122: "晴夕方一時雨", 123: "晴山沿い雷雨",
  124: "晴山沿い雪", 125: "晴午後は雷雨", 126: "晴昼頃から雨",
  127: "晴夕方から雨", 128: "晴夜は雨", 130: "朝の内霧後晴",
  131: "晴明け方霧", 132: "晴朝夕曇", 140: "晴時々雨で雷を伴う",
  160: "晴一時雪か雨", 170: "晴時々雪か雨", 181: "晴後雪か雨",
  200: "曇", 201: "曇時々晴", 202: "曇一時雨", 203: "曇時々雨",
  204: "曇一時雪", 205: "曇時々雪", 206: "曇一時雨か雪", 207: "曇時々雨か雪",
  208: "曇一時雨か雷雨", 209: "霧", 210: "曇後時々晴", 211: "曇後晴",
  212: "曇後一時雨", 213: "曇後時々雨", 214: "曇後雨", 215: "曇後一時雪",
  216: "曇後時々雪", 217: "曇後雪", 218: "曇後雨か雪", 219: "曇後雨か雷雨",
  220: "曇朝夕一時雨", 221: "曇朝の内一時雨", 222: "曇夕方一時雨",
  223: "曇日中時々晴", 224: "曇昼頃から雨", 225: "曇夕方から雨",
  226: "曇夜は雨", 228: "曇昼頃から雪", 229: "曇夕方から雪",
  230: "曇夜は雪", 231: "曇海上海岸は霧か霧雨", 240: "曇時々雨で雷を伴う",
  250: "曇時々雪で雷を伴う", 260: "曇一時雪か雨", 270: "曇時々雪か雨",
  281: "曇後雪か雨",
  300: "雨", 301: "雨時々晴", 302: "雨時々止む", 303: "雨時々雪",
  304: "雨か雪", 306: "大雨", 308: "雨で暴風を伴う", 309: "雨一時雪",
  311: "雨後晴", 313: "雨後曇", 314: "雨後時々雪", 315: "雨後雪",
  316: "雨か雪後晴", 317: "雨か雪後曇", 320: "朝の内雨後晴",
  321: "朝の内雨後曇", 322: "雨朝晩一時雪", 323: "雨昼頃から晴",
  324: "雨夕方から晴", 325: "雨夜は晴", 326: "雨夕方から雪",
  327: "雨夜は雪", 328: "雨一時強く降る", 329: "雨一時みぞれ",
  340: "雪か雨", 350: "雨で雷を伴う", 361: "雪か雨後晴", 371: "雪か雨後曇",
  400: "雪", 401: "雪時々晴", 402: "雪時々止む", 403: "雪時々雨",
  405: "大雪", 406: "風雪強い", 407: "暴風雪", 409: "雪一時雨",
  411: "雪後晴", 413: "雪後曇", 414: "雪後雨", 420: "朝の内雪後晴",
  421: "朝の内雪後曇", 422: "雪昼頃から雨", 423: "雪夕方から雨",
  425: "雪一時強く降る", 426: "雪後みぞれ", 427: "雪一時みぞれ",
  450: "雪で雷を伴う",
};

export function jmaWeatherLabel(code) {
  return JMA_WEATHER_LABELS[String(code ?? "")] ?? null;
}

// 気象庁天気コード → 絵とアイコンの種類。先頭の数字だけで決めると
// 「曇後雨か雪」（218）や「曇時々晴」（201）まで全部くもりになるため、
// 遷移先の天気（雨・雪・晴れ間）で選ぶ。雨か雪・雪か雨はみぞれ、
// 雷を伴うものは雷雨にする。
const CODE_THUNDER = new Set(["140", "240", "250", "350", "450"]);
const CODE_SLEET = new Set([
  "106", "107", "118", "160", "170", "181", "206", "207", "218",
  "260", "270", "281", "303", "304", "309", "314", "315", "316", "317",
  "322", "326", "327", "329", "340", "361", "371", "403", "409", "426", "427",
]);
const CODE_SNOW = new Set([
  "104", "105", "115", "116", "117", "204", "205", "215", "216", "217",
  "228", "229", "230",
]);
const CODE_RAIN = new Set([
  "102", "103", "108", "112", "113", "114", "119", "120", "121", "122",
  "125", "126", "127", "128", "202", "203", "208", "212", "213", "214",
  "219", "220", "221", "222", "224", "225", "226", "414", "422", "423",
]);
const CODE_PARTLY = new Set([
  "101", "110", "111", "132", "201", "210", "211", "223",
  "301", "311", "320", "323", "324", "325", "401", "411", "420",
]);

/** 気象庁天気コード → { text, icon, condition, intensity }。未知のコードは text が null。 */
export function conditionFromCode(code) {
  const c = String(code ?? "");
  const text = jmaWeatherLabel(c);
  const is = (icon, condition, intensity) => ({ text, icon, condition, intensity });
  if (c === "209" || c === "231") return is("fog", "fog", 0.8);
  if (CODE_THUNDER.has(c)) return is("thunder", "storm", 0.8);
  if (CODE_SLEET.has(c)) return is("sleet", "snow", 0.5);
  if (CODE_SNOW.has(c)) return is("snow", "snow", 0.6);
  if (CODE_RAIN.has(c)) return is("rain", "rain", 0.65);
  if (CODE_PARTLY.has(c)) return is("partly", "partly-cloudy", 1);
  if (c === "306" || c === "308") return is("heavy-rain", "rain", 1);
  if (c === "405" || c === "407") return is("heavy-snow", "snow", 1);
  if (c === "328") return is("heavy-rain", "rain", 0.9);
  if (c === "425") return is("heavy-snow", "snow", 0.9);
  if (c.startsWith("1")) return is("clear", "clear", 1);
  if (c.startsWith("3")) return is("rain", "rain", 0.65);
  if (c.startsWith("4")) return is("snow", "snow", 0.6);
  if (c.startsWith("2")) return is("overcast", "cloudy", 1);
  return { text: null, icon: "cloudy", condition: "cloudy", intensity: 1 };
}

/**
 * 地域時系列予報（VPFD）の天気語 → 絵の condition と強さ。
 * 語は短いもののみ（「晴れ」「くもり」「雨」「雪」等）。荒天要素を優先する。
 * 降水確率は「降るかどうか」の確率で強さではないため、強さには使わない。
 */
export function conditionFromWord(word, windSpeed = null) {
  const text = String(word ?? "");
  const is = (condition, intensity) => ({ condition, intensity });
  if (text.includes("雷")) return is("storm", 0.8);
  if (text.includes("大雪") || text.includes("暴風雪")) return is("snow", 1);
  if (text.includes("雪") || text.includes("あられ") || text.includes("ひょう")) return is("snow", text.includes("雨") ? 0.5 : 0.65);
  if (text.includes("大雨") || text.includes("暴風")) return is("rain", 1);
  if (text.includes("霧雨")) return is("rain", 0.3);
  if (text.includes("雨")) return is("rain", 0.65);
  if (text.includes("霧")) return is("fog", 0.8);
  const cloudy = text.includes("曇") || text.includes("くもり");
  const clear = text.includes("晴");
  if (cloudy && clear) return is("partly-cloudy", 1);
  if (cloudy) return is("cloudy", 1);
  if (clear) return windSpeed != null && windSpeed >= 10 ? is("wind", 0.8) : is("clear", 1);
  return is("cloudy", 1);
}

/**
 * 風は天気条件と独立した要素として絵に渡す。
 * windStrength: 風速 m/s → 0〜1 の強さ。2m/s 以下は 0、12m/s で 1、
 * 間は ((v-2)/10)^0.75（5m/s で約0.41、6m/s で約0.50、10m/s で約0.85）。
 * 通常の 3〜6m/s で「少し分かる」程度になる。
 */
export function windStrength(speed) {
  if (!Number.isFinite(speed) || speed <= 2) return 0;
  return Math.min(1, ((speed - 2) / 10) ** 0.75);
}

const COMPASS16 = [
  ["北", "N", "north"], ["北北東", "NNE", "north-northeast"],
  ["北東", "NE", "northeast"], ["東北東", "ENE", "east-northeast"],
  ["東", "E", "east"], ["東南東", "ESE", "east-southeast"],
  ["南東", "SE", "southeast"], ["南南東", "SSE", "south-southeast"],
  ["南", "S", "south"], ["南南西", "SSW", "south-southwest"],
  ["南西", "SW", "southwest"], ["西南西", "WSW", "west-southwest"],
  ["西", "W", "west"], ["西北西", "WNW", "west-northwest"],
  ["北西", "NW", "northwest"], ["北北西", "NNW", "north-northwest"],
];

/**
 * 風向 → 風が吹いていく向きの東西成分（-1〜1、正=右向き）。
 * 風向は「吹いてくる向き」なので西風は +1、東風は -1、北風・南風は 0。
 * 入力は度（Open-Meteo）、日本語16方位（気象庁VPFD）、英語16方位の
 * 略号・名前。読めなければ 0（向きを捏造しない）。
 */
export function windXOf(direction) {
  if (Number.isFinite(direction)) {
    return -Math.sin(direction * Math.PI / 180);
  }
  const text = String(direction ?? "").trim().replace(/の風$/, "");
  const index = COMPASS16.findIndex(names =>
    names.some(name => name === text || name === text.toLowerCase()));
  if (index < 0) return 0;
  return -Math.sin(index * Math.PI / 8);
}

/** 絵に渡す風: { wind: 0〜1, windX: -1〜1 }。風速が無ければ両方 0。 */
export function pictureWind(speed, direction) {
  const wind = windStrength(speed);
  return { wind, windX: wind > 0 ? windXOf(direction) : 0 };
}

// 気象庁天気コード → 英語の天気文（短形・長形）。遷移（時々・後・一時雨か雪
// など）を落とさない表で、英語表示の週間予報に使う。コードの集合は
// JMA_WEATHER_LABELS と一致させる（テストで網羅を確認）。
export const JMA_WEATHER_LABELS_EN = {
  100: ["Sunny", "Sunny"],
  101: ["Sunny · occasional clouds", "Sunny, sometimes cloudy"],
  102: ["Sunny · brief rain", "Sunny, brief rain"],
  103: ["Sunny · occasional rain", "Sunny, sometimes rain"],
  104: ["Sunny · brief snow", "Sunny, brief snow"],
  105: ["Sunny · occasional snow", "Sunny, sometimes snow"],
  106: ["Sunny · brief rain or snow", "Sunny, brief rain or snow"],
  107: ["Sunny · occasional rain or snow", "Sunny, sometimes rain or snow"],
  108: ["Sunny · brief rain or thunderstorms", "Sunny, brief rain or thunderstorms"],
  110: ["Sunny → sometimes cloudy", "Sunny, later sometimes cloudy"],
  111: ["Sunny → cloudy", "Sunny, later cloudy"],
  112: ["Sunny → brief rain", "Sunny, later brief rain"],
  113: ["Sunny → occasional rain", "Sunny, later sometimes rain"],
  114: ["Sunny → rain", "Sunny, later rain"],
  115: ["Sunny → brief snow", "Sunny, later brief snow"],
  116: ["Sunny → occasional snow", "Sunny, later sometimes snow"],
  117: ["Sunny → snow", "Sunny, later snow"],
  118: ["Sunny → rain or snow", "Sunny, later rain or snow"],
  119: ["Sunny → rain or thunderstorms", "Sunny, later rain or thunderstorms"],
  120: ["Sunny · brief rain morning/evening", "Sunny, brief rain in the morning and evening"],
  121: ["Sunny · brief rain in the morning", "Sunny, brief rain in the morning"],
  122: ["Sunny · brief rain in the evening", "Sunny, brief rain in the evening"],
  123: ["Sunny · thunderstorms near mountains", "Sunny, thunderstorms along the mountains"],
  124: ["Sunny · snow near mountains", "Sunny, snow along the mountains"],
  125: ["Sunny · afternoon thunderstorms", "Sunny, thunderstorms in the afternoon"],
  126: ["Sunny → rain from midday", "Sunny, rain from around midday"],
  127: ["Sunny → rain from evening", "Sunny, rain from the evening"],
  128: ["Sunny → rain at night", "Sunny, rain at night"],
  130: ["Morning fog → sunny", "Fog in the morning, later sunny"],
  131: ["Sunny · fog at dawn", "Sunny, fog at dawn"],
  132: ["Sunny · morning/evening clouds", "Sunny, cloudy in the morning and evening"],
  140: ["Sunny · occasional rain with thunder", "Sunny, sometimes rain with thunder"],
  160: ["Sunny · brief snow or rain", "Sunny, brief snow or rain"],
  170: ["Sunny · occasional snow or rain", "Sunny, sometimes snow or rain"],
  181: ["Sunny → snow or rain", "Sunny, later snow or rain"],
  200: ["Cloudy", "Cloudy"],
  201: ["Cloudy · occasional sun", "Cloudy, sometimes sunny"],
  202: ["Cloudy · brief rain", "Cloudy, brief rain"],
  203: ["Cloudy · occasional rain", "Cloudy, sometimes rain"],
  204: ["Cloudy · brief snow", "Cloudy, brief snow"],
  205: ["Cloudy · occasional snow", "Cloudy, sometimes snow"],
  206: ["Cloudy · brief rain or snow", "Cloudy, brief rain or snow"],
  207: ["Cloudy · occasional rain or snow", "Cloudy, sometimes rain or snow"],
  208: ["Cloudy · brief rain or thunderstorms", "Cloudy, brief rain or thunderstorms"],
  209: ["Fog", "Fog"],
  210: ["Cloudy → sometimes sunny", "Cloudy, later sometimes sunny"],
  211: ["Cloudy → sunny", "Cloudy, later sunny"],
  212: ["Cloudy → brief rain", "Cloudy, later brief rain"],
  213: ["Cloudy → occasional rain", "Cloudy, later sometimes rain"],
  214: ["Cloudy → rain", "Cloudy, later rain"],
  215: ["Cloudy → brief snow", "Cloudy, later brief snow"],
  216: ["Cloudy → occasional snow", "Cloudy, later sometimes snow"],
  217: ["Cloudy → snow", "Cloudy, later snow"],
  218: ["Cloudy → rain or snow", "Cloudy, later rain or snow"],
  219: ["Cloudy → rain or thunderstorms", "Cloudy, later rain or thunderstorms"],
  220: ["Cloudy · brief rain morning/evening", "Cloudy, brief rain in the morning and evening"],
  221: ["Cloudy · brief rain in the morning", "Cloudy, brief rain in the morning"],
  222: ["Cloudy · brief rain in the evening", "Cloudy, brief rain in the evening"],
  223: ["Cloudy · occasional sun by day", "Cloudy, sometimes sunny during the day"],
  224: ["Cloudy → rain from midday", "Cloudy, rain from around midday"],
  225: ["Cloudy → rain from evening", "Cloudy, rain from the evening"],
  226: ["Cloudy → rain at night", "Cloudy, rain at night"],
  228: ["Cloudy → snow from midday", "Cloudy, snow from around midday"],
  229: ["Cloudy → snow from evening", "Cloudy, snow from the evening"],
  230: ["Cloudy → snow at night", "Cloudy, snow at night"],
  231: ["Cloudy · offshore/coastal fog or drizzle", "Cloudy, fog or drizzle offshore and along the coast"],
  240: ["Cloudy · occasional rain with thunder", "Cloudy, sometimes rain with thunder"],
  250: ["Cloudy · occasional snow with thunder", "Cloudy, sometimes snow with thunder"],
  260: ["Cloudy · brief snow or rain", "Cloudy, brief snow or rain"],
  270: ["Cloudy · occasional snow or rain", "Cloudy, sometimes snow or rain"],
  281: ["Cloudy → snow or rain", "Cloudy, later snow or rain"],
  300: ["Rain", "Rain"],
  301: ["Rain · occasional sun", "Rain, sometimes sunny"],
  302: ["Rain · sometimes stopping", "Rain, sometimes stopping"],
  303: ["Rain · occasional snow", "Rain, sometimes snow"],
  304: ["Rain or snow", "Rain or snow"],
  306: ["Heavy rain", "Heavy rain"],
  308: ["Rain · storm-force winds", "Rain with storm-force winds"],
  309: ["Rain · brief snow", "Rain, brief snow"],
  311: ["Rain → sunny", "Rain, later sunny"],
  313: ["Rain → cloudy", "Rain, later cloudy"],
  314: ["Rain → occasional snow", "Rain, later sometimes snow"],
  315: ["Rain → snow", "Rain, later snow"],
  316: ["Rain or snow → sunny", "Rain or snow, later sunny"],
  317: ["Rain or snow → cloudy", "Rain or snow, later cloudy"],
  320: ["Morning rain → sunny", "Rain in the morning, later sunny"],
  321: ["Morning rain → cloudy", "Rain in the morning, later cloudy"],
  322: ["Rain · brief snow morning/evening", "Rain, brief snow in the morning and evening"],
  323: ["Rain → sunny from midday", "Rain, sunny from around midday"],
  324: ["Rain → sunny from evening", "Rain, sunny from the evening"],
  325: ["Rain → sunny at night", "Rain, sunny at night"],
  326: ["Rain → snow from evening", "Rain, snow from the evening"],
  327: ["Rain → snow at night", "Rain, snow at night"],
  328: ["Rain · briefly heavy", "Rain, briefly falling heavily"],
  329: ["Rain · brief sleet", "Rain, brief sleet"],
  340: ["Snow or rain", "Snow or rain"],
  350: ["Rain with thunder", "Rain with thunder"],
  361: ["Snow or rain → sunny", "Snow or rain, later sunny"],
  371: ["Snow or rain → cloudy", "Snow or rain, later cloudy"],
  400: ["Snow", "Snow"],
  401: ["Snow · occasional sun", "Snow, sometimes sunny"],
  402: ["Snow · sometimes stopping", "Snow, sometimes stopping"],
  403: ["Snow · occasional rain", "Snow, sometimes rain"],
  405: ["Heavy snow", "Heavy snow"],
  406: ["Snow · strong winds", "Snow with strong winds"],
  407: ["Snowstorm", "Snowstorm"],
  409: ["Snow · brief rain", "Snow, brief rain"],
  411: ["Snow → sunny", "Snow, later sunny"],
  413: ["Snow → cloudy", "Snow, later cloudy"],
  414: ["Snow → rain", "Snow, later rain"],
  420: ["Morning snow → sunny", "Snow in the morning, later sunny"],
  421: ["Morning snow → cloudy", "Snow in the morning, later cloudy"],
  422: ["Snow → rain from midday", "Snow, rain from around midday"],
  423: ["Snow → rain from evening", "Snow, rain from the evening"],
  425: ["Snow · briefly heavy", "Snow, briefly falling heavily"],
  426: ["Snow → sleet", "Snow, later sleet"],
  427: ["Snow · brief sleet", "Snow, brief sleet"],
  450: ["Snow with thunder", "Snow with thunder"],
};

export function jmaWeatherLabelEn(code, full = false) {
  const entry = JMA_WEATHER_LABELS_EN[String(code ?? "")];
  return entry ? entry[full ? 1 : 0] : null;
}

/**
 * 地域時系列予報（VPFD）の天気語 → 英語の言葉。語は短いもののみで、
 * conditionFromWord と同じ優先順位（荒天要素を先に）で引く。
 */
export function weatherWordEn(word) {
  const text = String(word ?? "");
  if (text.includes("雷")) return "Thunderstorm";
  if (text.includes("大雪") || text.includes("暴風雪")) return "Heavy snow";
  if (text.includes("雪") && text.includes("雨")) return text.indexOf("雪") < text.indexOf("雨") ? "Snow or rain" : "Rain or snow";
  if (text.includes("雪") || text.includes("あられ") || text.includes("ひょう")) return "Snow";
  if (text.includes("大雨") || text.includes("暴風")) return "Heavy rain";
  if (text.includes("霧雨")) return "Drizzle";
  if (text.includes("雨")) return "Rain";
  if (text.includes("霧")) return "Fog";
  const cloudy = text.includes("曇") || text.includes("くもり");
  const clear = text.includes("晴");
  if (cloudy && clear) return "Sunny, sometimes cloudy";
  if (cloudy) return "Cloudy";
  if (clear) return "Sunny";
  return "Cloudy";
}

// ── WMO 天気コード（Open-Meteo）──
// 天気のソースに Open-Meteo を選んだとき用。英語の言葉とアイコンは
// atmos-weather-app の conditions.js（GPL-3.0）由来、日本語の言葉は
// その訳。絵の condition と強さは chatcn Pixel weather 公式例の
// fromWeatherCode と同じ区切り・強さにする。
export const WMO_WEATHER = {
  0: { ja: '快晴', en: 'Clear', icon: 'clear' },
  1: { ja: 'ほぼ晴れ', en: 'Mostly clear', icon: 'clear' },
  2: { ja: '晴れ時々くもり', en: 'Partly cloudy', icon: 'partly' },
  3: { ja: 'くもり', en: 'Overcast', icon: 'overcast' },
  45: { ja: '霧', en: 'Fog', icon: 'fog' },
  48: { ja: '着氷性の霧', en: 'Freezing fog', icon: 'fog' },
  51: { ja: '弱い霧雨', en: 'Light drizzle', icon: 'drizzle' },
  53: { ja: '霧雨', en: 'Drizzle', icon: 'drizzle' },
  55: { ja: '強い霧雨', en: 'Heavy drizzle', icon: 'drizzle' },
  56: { ja: '弱い着氷性の霧雨', en: 'Freezing drizzle', icon: 'sleet' },
  57: { ja: '強い着氷性の霧雨', en: 'Heavy freezing drizzle', icon: 'sleet' },
  61: { ja: '弱い雨', en: 'Light rain', icon: 'rain' },
  63: { ja: '雨', en: 'Rain', icon: 'rain' },
  65: { ja: '強い雨', en: 'Heavy rain', icon: 'heavy-rain' },
  66: { ja: '弱い着氷性の雨', en: 'Freezing rain', icon: 'sleet' },
  67: { ja: '強い着氷性の雨', en: 'Heavy freezing rain', icon: 'sleet' },
  71: { ja: '弱い雪', en: 'Light snow', icon: 'snow' },
  73: { ja: '雪', en: 'Snow', icon: 'snow' },
  75: { ja: '強い雪', en: 'Heavy snow', icon: 'heavy-snow' },
  77: { ja: '霧雪', en: 'Snow grains', icon: 'snow' },
  80: { ja: '弱いにわか雨', en: 'Light showers', icon: 'showers' },
  81: { ja: 'にわか雨', en: 'Showers', icon: 'showers' },
  82: { ja: '激しいにわか雨', en: 'Heavy showers', icon: 'heavy-rain' },
  85: { ja: 'にわか雪', en: 'Snow showers', icon: 'snow' },
  86: { ja: '強いにわか雪', en: 'Heavy snow showers', icon: 'heavy-snow' },
  95: { ja: '雷雨', en: 'Thunderstorm', icon: 'thunder' },
  96: { ja: '雷雨・ひょう', en: 'Thunderstorm, hail', icon: 'hail' },
  99: { ja: '雷雨・強いひょう', en: 'Thunderstorm, heavy hail', icon: 'hail' },
};

/** WMO 天気コード → { text, icon, condition, intensity }。未知のコードは text が null。 */
export function wmoCondition(code, lang = 'ja') {
  const known = WMO_WEATHER[code];
  const is = (condition, intensity = 1) => ({
    text: known ? known[lang === 'en' ? 'en' : 'ja'] : null,
    icon: known?.icon ?? 'cloudy',
    condition,
    intensity,
  });
  if (!Number.isFinite(code)) return is('cloudy');
  if (code >= 95) return is('storm', code === 95 ? 0.8 : 1);
  if (code >= 85) return is('snow', code === 85 ? 0.5 : 1);
  if (code >= 80) return is('rain', code === 80 ? 0.5 : code === 81 ? 0.75 : 1);
  if (code >= 71) return is('snow', code === 73 ? 0.7 : code === 75 ? 1 : 0.4);
  if (code >= 61) return is('rain', code === 65 || code === 67 ? 1 : code === 63 ? 0.7 : 0.4);
  if (code >= 51) return is('rain', code === 55 || code === 57 ? 0.4 : code === 53 ? 0.3 : 0.2);
  if (code >= 45) return is('fog');
  if (code === 3) return is('cloudy');
  if (code === 2) return is('partly-cloudy');
  return is('clear');
}
