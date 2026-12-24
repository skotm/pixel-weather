// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 画面の言葉（日本語／英語）。天気の言葉そのものは conditions.js
// （気象庁の天気語・天気コードから、遷移を落とさない表）で、ここは
// UI文言と日付・出典の組み立てだけ。

export const LANGUAGES = ['ja', 'en'];

/** 保存された言語、無ければ端末の言語（日本語以外は英語）。 */
export function languageOf(saved, navigatorLanguage) {
  if (LANGUAGES.includes(saved)) return saved;
  return String(navigatorLanguage ?? '').toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

const WEEKDAYS = {
  ja: ['日', '月', '火', '水', '木', '金', '土'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekdayName(date, lang) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return '';
  return WEEKDAYS[lang === 'en' ? 'en' : 'ja'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 今日・明日・明後日 / Today・Tomorrow、それ以外は日付と曜日。 */
export function dayName(date, today, lang) {
  const diff = Math.round((Date.parse(`${date}T00:00:00+09:00`) - Date.parse(`${today}T00:00:00+09:00`)) / 86400_000);
  const [, m, d] = String(date).split('-').map(Number);
  if (lang === 'en') {
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    return `${MONTHS_EN[m - 1]} ${d} (${weekdayName(date, lang)})`;
  }
  if (diff === 0) return '今日';
  if (diff === 1) return '明日';
  if (diff === 2) return '明後日';
  return `${m}/${d}（${weekdayName(date, lang)}）`;
}

/** 発表時刻の表示: 12月24日17時 / Dec 24, 17:00。 */
export function reportLabel(iso, lang) {
  if (!iso) return '';
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  const hour = Number(iso.slice(11, 13));
  return lang === 'en' ? `${MONTHS_EN[m - 1]} ${d}, ${hour}:00` : `${m}月${d}日${hour}時`;
}

export const STRINGS = {
  ja: {
    menu: '詳細・週間・地点・表示設定',
    close: '閉じる',
    loading: '気象庁の予報を取得しています…',
    loadFailed: '気象庁の予報を取得できませんでした（未確認）。',
    retry: 'もう一度試す',
    noTimeSeries: '地域時系列予報を取得できませんでした（未確認）。',
    openSheet: '週間予報を見る',
    sourceForecast: report => `予報：気象庁（${report}発表）`,
    sourceForecastPlain: '予報：気象庁',
    sourceTempOm: '気温：Open-Meteo',
    sourceTempJma: '気温：気象庁（3時間ごと）',
    stale: '前回取得分を表示中',
    updating: '更新中…',
    sheetNow: 'いま見ている時間',
    slotRange: (day, from, to) => `${day} ${from}時〜${to}時`,
    outOfRange: (day, from, to) => `${day} 地域時系列予報の範囲は${from}時〜${to}時です（天気は範囲外のため端の値を表示）`,
    tempOm: (temp, hour) => `気温 ${temp}（${hour}時・Open-Meteo）`,
    tempJma: (place, temp, hour) => `${place} ${temp}（${hour}時・気象庁）`,
    pop6h: pop => `降水確率${pop}%（6時間）`,
    wind: (direction, speed) => `${direction}の風${speed != null ? ` ${speed}m/s` : ''}`,
    weekly: '週間予報',
    pop: pop => (pop == null ? '降水確率 —' : `降水確率 ${pop}%`),
    reliability: value => `信頼度 ${value}`,
    canDraw: '絵で辿れます',
    weatherUnknown: '未確認',
    place: '地点',
    changePlace: '地点を変える',
    display: '表示',
    refresh: '更新',
    findPlaceholder: '区域名・市区町村名で探す（例：大阪）',
    findLabel: '地点を探す',
    placeNote: '地点は気象庁の一次細分区域単位です。市区町村名で探すと、その市区町村を含む区域が選ばれます。',
    searching: '探しています…',
    notFound: '見つかりませんでした。区域名や市区町村名で試してください。',
    hierarchyFailed: '区域の一覧を取得できませんでした（未確認）。',
    here: '現在地の区域',
    hereSub: '最寄りの観測所から区域を特定します',
    locating: '現在地を特定しています…',
    locateFailed: '現在地の区域を特定できませんでした。地点名で探してください。',
    geolocationFailed: '現在地を取得できませんでした。地点名で探してください。',
    placesFull: max => `地点は${max}件までです。先に1件削除してください。`,
    remove: '削除',
    notes: ({ office, report, weeklyReport, tempStation, tempSource }) => [
      `予報：気象庁（${office} ${report}発表）。週間予報の発表は${weeklyReport}です。絵で辿れるのは地域時系列予報（3時間ごと、約30時間分）の範囲だけで、それ以降の日は週間予報の文字表示のみです。週間予報の気温は${tempStation}の値です。`,
      tempSource === 'open-meteo'
        ? '気温バーと大きな気温数字は Open-Meteo の時間別予報（代表地点）です。天気・降水確率（府県予報の6時間値）・風・週間予報は気象庁のもので、気温の数字が気象庁の代表地点気温とずれることがあります。'
        : 'Open-Meteo の気温を取得できなかったため、気温バーと大きな気温数字は気象庁の3時間ごとの気温を表示しています（バーの高さは3時間区間ごとに一定）。降水確率は府県予報の6時間値です。',
      'Open-Meteo の無料APIは非商用のみで、データは CC BY 4.0（出典表示で利用可）です。気象庁のコンテンツは公共データ利用規約に基づいて利用しています。',
    ],
    credit: '絵：chatcn「Pixel weather」（Aaditya Chowdhury）。アプリのコードはGPL-3.0、絵はchatcn Licenseです（リポジトリのREADME参照）。',
  },
  en: {
    menu: 'Details, weekly forecast, place and display settings',
    close: 'Close',
    loading: 'Fetching the JMA forecast…',
    loadFailed: 'Could not fetch the JMA forecast (unconfirmed).',
    retry: 'Try again',
    noTimeSeries: 'Could not fetch the regional time-series forecast (unconfirmed).',
    openSheet: 'See the weekly forecast',
    sourceForecast: report => `Forecast: JMA ${report}`,
    sourceForecastPlain: 'Forecast: JMA',
    sourceTempOm: 'Temp: Open-Meteo',
    sourceTempJma: 'Temp: JMA (3-hourly)',
    stale: 'showing the last fetched copy',
    updating: 'updating…',
    sheetNow: 'The hour on screen',
    slotRange: (day, from, to) => `${day} ${from}:00–${to}:00`,
    outOfRange: (day, from, to) => `${day}: the regional time-series forecast covers ${from}:00–${to}:00 (outside it, the weather shown is the nearest slot's)`,
    tempOm: (temp, hour) => `Temp ${temp} (${hour}:00, Open-Meteo)`,
    tempJma: (place, temp, hour) => `${place} ${temp} (${hour}:00, JMA)`,
    pop6h: pop => `Chance of rain ${pop}% (6 hours)`,
    wind: (direction, speed) => `Wind ${direction}${speed != null ? ` ${speed} m/s` : ''}`,
    weekly: 'Weekly forecast',
    pop: pop => (pop == null ? 'Chance of rain —' : `Chance of rain ${pop}%`),
    reliability: value => `Reliability ${value}`,
    canDraw: 'Shown in the picture',
    weatherUnknown: 'Unconfirmed',
    place: 'Place',
    changePlace: 'Change place',
    display: 'Display',
    refresh: 'Refresh',
    findPlaceholder: 'Search by area or city name (in Japanese, e.g. 大阪)',
    findLabel: 'Search for a place',
    placeNote: 'Places are JMA primary forecast areas. Searching by a city name selects the area that contains it.',
    searching: 'Searching…',
    notFound: 'Not found. Try an area or city name.',
    hierarchyFailed: 'Could not fetch the list of areas (unconfirmed).',
    here: 'Area of your location',
    hereSub: 'Found from the nearest observation station',
    locating: 'Locating…',
    locateFailed: 'Could not determine the area of your location. Search by name instead.',
    geolocationFailed: 'Could not get your location. Search by name instead.',
    placesFull: max => `At most ${max} places. Remove one first.`,
    remove: 'Remove',
    notes: ({ report, weeklyReport, tempStation, tempSource }) => [
      `Forecast: JMA (issued ${report}). The weekly forecast was issued ${weeklyReport}. The picture traces only the regional time-series forecast (every 3 hours, about 30 hours); days beyond that are the weekly forecast in words. Weekly temperatures are for ${tempStation}.`,
      tempSource === 'open-meteo'
        ? 'The temperature bars and the big temperature are Open-Meteo hourly forecasts for the representative point. The weather, chance of rain (6-hour values from the prefectural forecast), wind and weekly forecast are the JMA\'s, so the temperature may differ from the JMA representative-point value.'
        : 'Open-Meteo temperatures could not be fetched, so the bars and the big temperature show the JMA temperature every 3 hours (each bar is level across its 3-hour slot). The chance of rain is the 6-hour value from the prefectural forecast.',
      'The Open-Meteo free API is for non-commercial use; its data is CC BY 4.0 with attribution. JMA content is used under its public data terms.',
    ],
    credit: 'Picture: chatcn "Pixel weather" (Aaditya Chowdhury). The app code is GPL-3.0; the picture is under the chatcn License (see the repository README).',
  },
};

export const stringsOf = lang => STRINGS[lang === 'en' ? 'en' : 'ja'];

/** VPFD の風向（北・北東…）を英語に。未知の語はそのまま。 */
const WIND_EN = {
  北: 'from the north', 北北東: 'from the north-northeast', 北東: 'from the northeast',
  東北東: 'from the east-northeast', 東: 'from the east', 東南東: 'from the east-southeast',
  南東: 'from the southeast', 南南東: 'from the south-southeast', 南: 'from the south',
  南南西: 'from the south-southwest', 南西: 'from the southwest', 西南西: 'from the west-southwest',
  西: 'from the west', 西北西: 'from the west-northwest', 北西: 'from the northwest',
  北北西: 'from the north-northwest',
};
export const windDirectionEn = direction => WIND_EN[direction] ?? direction;
