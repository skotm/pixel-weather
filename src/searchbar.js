// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 検索バー（ブラウザのスタート画面として使うためのもの）の設定と
// 純粋な計算だけ。DOM と移動モードの操作は src/app.js。
//
// 設定は天気のソース・言語・単位と独立に localStorage へ保存する:
//   { shown: boolean（初期値 true）, engine: 'google'|'bing'|'duckduckgo',
//     pos: { x, y } | null }
// pos はバー中心の画面比率（0〜1）。null は初期位置（上部中央、
// スマホ縦は地名・気温の下）。比率で持つのでリサイズ・回転に追従する。

export const SEARCH_ENGINES = [
  { id: 'google', label: 'Google', url: 'https://www.google.com/search?q=' },
  { id: 'bing', label: 'Bing', url: 'https://www.bing.com/search?q=' },
  { id: 'duckduckgo', label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
];

export const searchEngineOf = saved =>
  (SEARCH_ENGINES.some(engine => engine.id === saved) ? saved : 'google');

const ratio = value =>
  (typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null);

/** 保存された検索バー設定を点検する。無ければ表示オン・Google・初期位置。 */
export function searchSettingsOf(saved) {
  const pos = saved?.pos;
  const x = ratio(pos?.x);
  const y = ratio(pos?.y);
  return {
    shown: saved?.shown !== false,
    engine: searchEngineOf(saved?.engine),
    pos: x != null && y != null ? { x, y } : null,
  };
}

/**
 * URL らしく見える入力なら直接開く URL、そうでなければ null。
 * https://… の完全な URL と、example.com 形式（パス・ポート付きも可）、
 * localhost、IPv4 を拾う。空白を含むもの、数値だけのドット区切り
 * （3.14 のようなもの）、http(s) 以外のスキームは検索に回す。
 */
export function directUrlOf(query) {
  const text = String(query ?? '').trim();
  if (!text || /\s/.test(text)) return null;
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      return url.hostname.includes('.') || url.hostname === 'localhost' ? url.href : null;
    } catch {
      return null;
    }
  }
  // スキームらしいもの（ドットより前のコロン）は検索へ。example.com:8080 は除く。
  if (/^[a-z][a-z0-9+-]*:/i.test(text) && !/^localhost:\d/i.test(text)) return null;
  const host = text.split(/[/?#]/)[0];
  const hostname = host.split(':')[0];
  const port = host.includes(':') ? host.split(':')[1] : null;
  if (port != null && !/^\d{1,5}$/.test(port)) return null;
  if (hostname === 'localhost') return `https://${text}`;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    return hostname.split('.').every(part => Number(part) <= 255) ? `https://${text}` : null;
  }
  // example.com / sub.example.co.jp 形式。末尾は英字2文字以上の TLD。
  if (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(hostname)
    && /\.[a-z]{2,}$/i.test(hostname)) {
    return `https://${text}`;
  }
  return null;
}

/** Enter で遷移する URL。空入力は null（何もしない）。 */
export function searchTargetUrl(query, engine) {
  const text = String(query ?? '').trim();
  if (!text) return null;
  const direct = directUrlOf(text);
  if (direct) return direct;
  const chosen = SEARCH_ENGINES.find(one => one.id === searchEngineOf(engine));
  return chosen.url + encodeURIComponent(text);
}

// ── 位置 ──
// 画面端の制限: 左右14px、上8px、下は出典行・≡と重ならない範囲まで。
const EDGE_X = 14;
const EDGE_TOP = 8;
const EDGE_BOTTOM = 56;

const clamp = (value, lo, hi) => Math.min(Math.max(lo, hi), Math.max(lo, value));

/** 初期位置の中心（px）。横・広い画面は上部中央、狭い縦画面は地名・気温の下。
 *  PWA では地名・気温が safe-area の分だけ下がるので、初期位置も合わせる。 */
export function defaultSearchCenter(viewport) {
  const { width, height } = viewport;
  const narrow = width <= 640;
  const y = (narrow ? 132 : 48) + (viewport.safeTop ?? 0);
  return { x: width / 2, y: Math.min(y, height / 2) };
}

/** バー全体が画面内に収まる範囲へ中心を丸める（px）。 */
export function clampSearchCenter(center, viewport, bar) {
  return {
    x: clamp(center.x, EDGE_X + bar.width / 2, viewport.width - EDGE_X - bar.width / 2),
    y: clamp(
      center.y,
      EDGE_TOP + (viewport.safeTop ?? 0) + bar.height / 2,
      viewport.height - EDGE_BOTTOM - (viewport.safeBottom ?? 0) - bar.height / 2,
    ),
  };
}

/** 保存された比率（null なら初期位置）から、表示する中心（px）を出す。 */
export function searchCenterOf(pos, viewport, bar) {
  const center = pos
    ? { x: pos.x * viewport.width, y: pos.y * viewport.height }
    : defaultSearchCenter(viewport);
  return clampSearchCenter(center, viewport, bar);
}

/** 中心（px）を保存用の画面比率にする。 */
export const searchRatioOf = (center, viewport) => ({
  x: ratio(center.x / viewport.width) ?? 0.5,
  y: ratio(center.y / viewport.height) ?? 0,
});

/** 画面中央に近づいたら吸着する。吸着した軸も返す（ガイド線用）。 */
export function snapSearchCenter(center, viewport, threshold = 12) {
  const snapX = Math.abs(center.x - viewport.width / 2) <= threshold;
  const snapY = Math.abs(center.y - viewport.height / 2) <= threshold;
  return {
    center: {
      x: snapX ? viewport.width / 2 : center.x,
      y: snapY ? viewport.height / 2 : center.y,
    },
    snapX,
    snapY,
  };
}
