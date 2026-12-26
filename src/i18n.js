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

/** 絵の2行目の日付と曜日: 12月25日（金） / Fri, Dec 25。 */
export function dateLabel(date, lang) {
  const [, m, d] = String(date).split('-').map(Number);
  if (!m || !d) return '';
  return lang === 'en'
    ? `${weekdayName(date, lang)}, ${MONTHS_EN[m - 1]} ${d}`
    : `${m}月${d}日（${weekdayName(date, lang)}）`;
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
    loadingOm: 'Open-Meteoの予報を取得しています…',
    loadFailedOm: 'Open-Meteoの予報を取得できませんでした（未確認）。',
    retry: 'もう一度試す',
    noTimeSeries: '地域時系列予報を取得できませんでした（未確認）。',
    openSheet: '週間予報を見る',
    sourceForecast: report => `予報：気象庁（${report}発表）`,
    sourceForecastPlain: '予報：気象庁',
    sourceOm: '予報：Open-Meteo',
    sourceOmAuto: '予報：Open-Meteo（気象庁の予報範囲外）',
    autoSwitching: 'いま気象庁の予報範囲外のため、Open-Meteoを表示中です',
    sourceTempOm: '気温：Open-Meteo',
    sourceTempOmComplement: '気温・範囲外：Open-Meteo',
    sourceTempJma: '気温：気象庁（3時間ごと）',
    sourceTempJmaDaily: '気温：気象庁（日別）',
    sourceHeading: '天気のソース',
    sourceJma: '気象庁',
    sourceOmName: 'Open-Meteo',
    stale: '前回取得分を表示中',
    updating: '更新中…',
    sheetNow: 'いま見ている時間',
    slotRange: (day, from, to) => `${day} ${from}時〜${to}時`,
    atHour: (day, hour) => `${day} ${hour}時`,
    dailyDetail: (day, weather) => `${day} ${weather}（日別予報・時間別なし）`,
    outOfRange: (day, from, to) => `${day} 地域時系列予報の範囲は${from}時〜${to}時です（天気は範囲外のため端の値を表示）`,
    tempOm: (temp, hour) => `気温 ${temp}（${hour}時・Open-Meteo）`,
    tempJma: (place, temp, hour) => `${place} ${temp}（${hour}時・気象庁）`,
    tempDaily: (max, min) => `最高 ${max} / 最低 ${min}（気象庁・日別）`,
    pop6h: pop => `降水確率${pop}%（6時間）`,
    popDaily: pop => `降水確率${pop}%（日別）`,
    popHourly: pop => `降水確率${pop}%（1時間）`,
    popUnknown: '降水確率 —',
    wind: (direction, speed) => `${direction}の風${speed != null ? ` ${speed}m/s` : ''}`,
    windUnknown: '風 —',
    omComplement: '地域時系列予報の範囲外のため、Open-Meteoの天気です（3時間ごと）',
    omAuto: '気象庁の予報範囲外のため、Open-Meteo表示に自動で切り替わっています',
    weekly: '週間予報',
    pop: pop => (pop == null ? '降水確率 —' : `降水確率 ${pop}%`),
    reliability: value => `信頼度 ${value}`,
    canDraw: '絵で辿れます',
    weatherUnknown: '未確認',
    place: '地点',
    changePlace: '地点を変える',
    display: '表示',
    searchBar: '検索バー',
    searchPlaceholder: '検索',
    searchLabel: '検索',
    searchMoving: '移動中',
    searchShow: '表示',
    searchOn: 'オン',
    searchOff: 'オフ',
    searchEngine: '検索エンジン',
    searchPosition: '位置',
    searchResetPosition: '初期位置に戻す',
    searchNote: 'トリプルクリック（スマホは長押し）で移動できます。位置は画面比率でこの端末に保存されます。URLらしく見える入力は直接開きます。',
    refresh: '更新',
    findPlaceholder: '区域名・市区町村名・海外の都市名で探す（例：大阪、ロンドン）',
    findLabel: '地点を探す',
    placeNote: '国内の地点は気象庁の一次細分区域単位です。市区町村名で探すと、その市区町村を含む区域が選ばれます。海外の都市は Open-Meteo の予報をその地点の現地時間で表示します。',
    searching: '探しています…',
    notFound: '見つかりませんでした。区域名・市区町村名・海外の都市名で試してください。',
    hierarchyFailed: '区域の一覧を取得できませんでした（未確認）。',
    worldSearchFailed: '海外の都市を検索できませんでした（未確認）。',
    groupDomestic: '国内（気象庁の区域）',
    groupWorld: '海外の都市（Open-Meteo）',
    worldSourceNote: '海外地点は Open-Meteo 表示です（この設定は国内地点用で、国内に戻るとそのとおりに戻ります）',
    here: '現在地',
    hereSub: '国内は区域を、海外はその地点を登録します',
    locating: '現在地を特定しています…',
    locateFailed: '現在地を特定できませんでした。地点名で探してください。',
    geolocationFailed: '現在地を取得できませんでした。地点名で探してください。',
    placesFull: max => `地点は${max}件までです。先に1件削除してください。`,
    remove: '削除',
    notes: ({ office, report, weeklyReport, tempStation, tempSource }) => [
      `予報：気象庁（${office} ${report}発表）。週間予報の発表は${weeklyReport}です。絵で辿れるのは週間分までで、地域時系列予報（3時間ごと、約30時間分）の範囲を超えた時刻は、天気・降水確率・風・週間表示まで含めて Open-Meteo 表示に自動で切り替わります（出典行に明示、設定の選択は変わりません）。Open-Meteo を取得できないときは府県・週間予報の日別天気語を「（日別）」と明示して表示します。週間予報の気温は${tempStation}の値です。`,
      tempSource === 'open-meteo'
        ? '気温バーと大きな気温数字は Open-Meteo の時間別予報（代表地点）です。地域時系列予報の範囲内では、天気・降水確率（府県予報の6時間値）・風・週間予報は気象庁のもので、気温の数字が気象庁の代表地点気温とずれることがあります。'
        : 'Open-Meteo の気温を取得できなかったため、気温バーと大きな気温数字は気象庁の気温を表示しています（地域時系列予報の範囲は3時間ごと、日別表示の日は最高気温）。降水確率は府県予報の6時間値、無い日は週間予報の日別値です。',
    ],
    notesOm: ({ pointName }) => [
      `予報：Open-Meteo（区域の代表地点${pointName ? `・${pointName}` : ''}の時間別予報、7日分）。天気・気温・降水確率・風・週間予報はすべて Open-Meteo のもので、気象庁の予報ではありません。地点名は気象庁の一次細分区域名のままです。`,
    ],
    notesAuto: ({ pointName }) => [
      `いま見ている時刻は気象庁の地域時系列予報（3時間ごと、約30時間分）の範囲外のため、Open-Meteo 表示に自動で切り替わっています。天気・気温・降水確率・風・週間予報はすべて Open-Meteo（区域の代表地点${pointName ? `・${pointName}` : ''}の時間別予報）のもので、気象庁の予報ではありません。範囲内の時刻に戻ると気象庁表示に戻ります。設定の「天気のソース」は気象庁のままです。`,
    ],
    notesWorld: ({ timezone }) => [
      `予報：Open-Meteo（この地点の時間別予報、7日分）。天気・気温・降水確率・風・週間予報はすべて Open-Meteo のもので、気象庁の予報はありません。時刻・日付・日の出と日の入りはこの地点の現地時間${timezone ? `（${timezone}）` : ''}です。地点の検索も Open-Meteo（Geocoding）です。`,
    ],
    updateAvailable: '新しいバージョンがあります',
    updateApply: '更新する',
    version: version => `バージョン ${version}`,
    credits: '出典・ライセンス',
    creditsNote: 'Open-Meteoの無料APIは非商用のみです。気象庁のコンテンツは公共データ利用規約に基づいて利用しています。',
    creditLabels: {
      app: ['このアプリ（GitHub）', 'GPL-3.0（全文）'],
      picture: ['絵：chatcn「Pixel weather」（Aaditya Chowdhury）', 'chatcn License（全文）'],
      code: ['コード原案：atmos-weather-app', 'GPL-3.0'],
      jma: ['天気データ：気象庁', '公共データ利用規約'],
      openMeteo: ['天気・地点データ：Open-Meteo', 'CC BY 4.0'],
      font: ['フォント：PixelMplus12（itouhiro）', 'M+ FONT LICENSE（全文）'],
    },
  },
  en: {
    menu: 'Details, weekly forecast, place and display settings',
    close: 'Close',
    loading: 'Fetching the JMA forecast…',
    loadFailed: 'Could not fetch the JMA forecast (unconfirmed).',
    loadingOm: 'Fetching the Open-Meteo forecast…',
    loadFailedOm: 'Could not fetch the Open-Meteo forecast (unconfirmed).',
    retry: 'Try again',
    noTimeSeries: 'Could not fetch the regional time-series forecast (unconfirmed).',
    openSheet: 'See the weekly forecast',
    sourceForecast: report => `Forecast: JMA ${report}`,
    sourceForecastPlain: 'Forecast: JMA',
    sourceOm: 'Forecast: Open-Meteo',
    sourceOmAuto: 'Forecast: Open-Meteo (outside JMA range)',
    autoSwitching: 'Outside the JMA forecast range: showing Open-Meteo',
    sourceTempOm: 'Temp: Open-Meteo',
    sourceTempOmComplement: 'Temp/outside: Open-Meteo',
    sourceTempJma: 'Temp: JMA (3-hourly)',
    sourceTempJmaDaily: 'Temp: JMA (daily)',
    sourceHeading: 'Weather source',
    sourceJma: 'JMA',
    sourceOmName: 'Open-Meteo',
    stale: 'showing the last fetched copy',
    updating: 'updating…',
    sheetNow: 'The hour on screen',
    slotRange: (day, from, to) => `${day} ${from}:00–${to}:00`,
    atHour: (day, hour) => `${day} ${hour}:00`,
    dailyDetail: (day, weather) => `${day} ${weather} (daily forecast, no hourly breakdown)`,
    outOfRange: (day, from, to) => `${day}: the regional time-series forecast covers ${from}:00–${to}:00 (outside it, the weather shown is the nearest slot's)`,
    tempOm: (temp, hour) => `Temp ${temp} (${hour}:00, Open-Meteo)`,
    tempJma: (place, temp, hour) => `${place} ${temp} (${hour}:00, JMA)`,
    tempDaily: (max, min) => `High ${max} / Low ${min} (JMA, daily)`,
    pop6h: pop => `Chance of rain ${pop}% (6 hours)`,
    popDaily: pop => `Chance of rain ${pop}% (daily)`,
    popHourly: pop => `Chance of rain ${pop}% (1 hour)`,
    popUnknown: 'Chance of rain —',
    wind: (direction, speed) => `Wind ${direction}${speed != null ? ` ${speed} m/s` : ''}`,
    windUnknown: 'Wind —',
    omComplement: 'Outside the regional time-series range: Open-Meteo weather (every 3 hours)',
    omAuto: 'Outside the JMA forecast range: switched to Open-Meteo automatically',
    weekly: 'Weekly forecast',
    pop: pop => (pop == null ? 'Chance of rain —' : `Chance of rain ${pop}%`),
    reliability: value => `Reliability ${value}`,
    canDraw: 'Shown in the picture',
    weatherUnknown: 'Unconfirmed',
    place: 'Place',
    changePlace: 'Change place',
    display: 'Display',
    searchBar: 'Search bar',
    searchPlaceholder: 'Search',
    searchLabel: 'Search',
    searchMoving: 'Moving',
    searchShow: 'Show',
    searchOn: 'On',
    searchOff: 'Off',
    searchEngine: 'Search engine',
    searchPosition: 'Position',
    searchResetPosition: 'Reset position',
    searchNote: 'Triple-click (long-press on touch) to move it. Its position is saved on this device as a screen ratio. Input that looks like a URL opens directly.',
    refresh: 'Refresh',
    findPlaceholder: 'Search areas, cities, or world cities (e.g. London)',
    findLabel: 'Search for a place',
    placeNote: 'Places in Japan are JMA primary forecast areas; searching by a city name selects the area that contains it. Cities outside Japan show the Open-Meteo forecast in local time.',
    searching: 'Searching…',
    notFound: 'Not found. Try an area, city, or world city name.',
    hierarchyFailed: 'Could not fetch the list of areas (unconfirmed).',
    worldSearchFailed: 'Could not search world cities (unconfirmed).',
    groupDomestic: 'Japan (JMA areas)',
    groupWorld: 'World cities (Open-Meteo)',
    worldSourceNote: 'Places outside Japan always show Open-Meteo (this setting is for places in Japan)',
    here: 'Current location',
    hereSub: 'Registers the forecast area in Japan, the place itself elsewhere',
    locating: 'Locating…',
    locateFailed: 'Could not determine your location. Search by name instead.',
    geolocationFailed: 'Could not get your location. Search by name instead.',
    placesFull: max => `At most ${max} places. Remove one first.`,
    remove: 'Remove',
    notes: ({ report, weeklyReport, tempStation, tempSource }) => [
      `Forecast: JMA (issued ${report}). The weekly forecast was issued ${weeklyReport}. The picture traces a week: beyond the regional time-series forecast (every 3 hours, about 30 hours) the display switches to Open-Meteo automatically, weekly forecast included (marked in the source line; your source setting does not change). When Open-Meteo cannot be fetched, the daily weather words of the prefectural and weekly forecasts are shown instead, marked "(daily)". Weekly temperatures are for ${tempStation}.`,
      tempSource === 'open-meteo'
        ? 'The temperature bars and the big temperature are Open-Meteo hourly forecasts for the representative point. Within the regional time-series range, the weather, chance of rain (6-hour values from the prefectural forecast), wind and weekly forecast are the JMA\'s, so the temperature may differ from the JMA representative-point value.'
        : 'Open-Meteo temperatures could not be fetched, so the bars and the big temperature show JMA temperatures (every 3 hours within the time-series range, the day\'s high on daily days). The chance of rain is the 6-hour value from the prefectural forecast, or the weekly daily value where there is none.',
    ],
    notesOm: () => [
      'Forecast: Open-Meteo (hourly, 7 days, for the area\'s representative point). The weather, temperature, chance of rain, wind and weekly forecast are all Open-Meteo\'s, not the JMA\'s. The place name is still the JMA primary forecast area.',
    ],
    notesAuto: () => [
      'The hour on screen is outside the JMA regional time-series forecast (every 3 hours, about 30 hours), so the display has switched to Open-Meteo automatically. The weather, temperature, chance of rain, wind and weekly forecast are all Open-Meteo\'s (hourly, for the area\'s representative point), not the JMA\'s. Drag back inside the range to return to the JMA display; the weather source setting stays on JMA.',
    ],
    notesWorld: ({ timezone }) => [
      `Forecast: Open-Meteo (hourly, 7 days, for this place). The weather, temperature, chance of rain, wind and weekly forecast are all Open-Meteo's, not the JMA's. Times, dates and sunrise/sunset are in local time${timezone ? ` (${timezone})` : ''}. Place search is also Open-Meteo (Geocoding).`,
    ],
    updateAvailable: 'A new version is available',
    updateApply: 'Update',
    version: version => `Version ${version}`,
    credits: 'Credits & licenses',
    creditsNote: 'The Open-Meteo free API is for non-commercial use. JMA content is used under its public data terms.',
    creditLabels: {
      app: ['This app (GitHub)', 'GPL-3.0 (full text)'],
      picture: ['Picture: chatcn "Pixel weather" (Aaditya Chowdhury)', 'chatcn License (full text)'],
      code: ['Original code: atmos-weather-app', 'GPL-3.0'],
      jma: ['Weather data: JMA', 'Public data terms'],
      openMeteo: ['Weather & place data: Open-Meteo', 'CC BY 4.0'],
      font: ['Font: PixelMplus12 (itouhiro)', 'M+ FONT LICENSE (full text)'],
    },
  },
};

export const stringsOf = lang => STRINGS[lang === 'en' ? 'en' : 'ja'];

/**
 * ≡シート「出典・ライセンス」のリンク先。名前側は出典元、右側は
 * ライセンス・規約。ライセンス全文は同一オリジンの相対パスで
 * （PagesでもPWAでもそのまま開け、SWにプリキャッシュしてある）、
 * 出典元と外部の規約は https。表示名は STRINGS の creditLabels。
 */
export const CREDITS = [
  { id: 'app', href: 'https://github.com/skotm/pixel-weather', licenseHref: './LICENSE' },
  { id: 'picture', href: 'https://chatcn.dev/docs/components/pixel-weather', licenseHref: './src/print/LICENSE' },
  { id: 'code', href: 'https://github.com/samsaraserenade/atmos-weather-app', licenseHref: null },
  { id: 'jma', href: 'https://www.jma.go.jp/', licenseHref: 'https://www.jma.go.jp/jma/kishou/info/coment.html' },
  { id: 'openMeteo', href: 'https://open-meteo.com/', licenseHref: 'https://open-meteo.com/en/terms' },
  { id: 'font', href: 'https://itouhiro.hatenablog.com/entry/20130602/font', licenseHref: './assets/fonts/LICENSE.txt' },
];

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

/**
 * 府県予報の日別の風文言（「北の風　後　南の風　やや強く」等）を英語に。
 * 方位と強さだけを訳し、読めなければ null（英語表示では出さない）。
 */
export function windTextEn(text) {
  const cleaned = String(text ?? '').replace(/　/g, ' ').trim();
  if (!cleaned) return null;
  const directions = Object.keys(WIND_EN).sort((a, b) => b.length - a.length);
  const parts = cleaned.split('後').map(part => {
    const direction = directions.find(name => part.includes(`${name}の風`));
    return direction ? WIND_EN[direction] : null;
  });
  if (parts.some(part => !part)) return null;
  let out = `Wind ${parts.join(', later ')}`;
  if (cleaned.includes('非常に強く')) out += ', very strong';
  else if (cleaned.includes('やや強く')) out += ', fairly strong';
  else if (cleaned.includes('強く')) out += ', strong';
  return out;
}
