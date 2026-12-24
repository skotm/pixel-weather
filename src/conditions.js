// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the weather in words, an icon, and the picture's
// condition, from the Japan Meteorological Agency's weather words (地域時系列
// 予報 VPFD) and weather codes (府県・週間予報). The code table and the
// transition handling follow a proven JMA data layer.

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
