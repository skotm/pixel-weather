// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// バージョン更新の知らせ（MQW式）: 新しい Service Worker は勝手に
// 切り替わらず待機し、バナーで知らせて「更新する」を押したときだけ
// 適用してリロードする。判定の純粋な部分と登録まわりをここに置き、
// バナーの見た目と言葉は src/app.js / src/i18n.js。

/**
 * いま動いている版。sw.js の VERSION と同じ値で、デプロイごとに両方
 * 上げる（tests/update.test.js が一致を担保する）。≡シート末尾に
 * 「バージョン v13」の形で出す。
 */
export const APP_VERSION = 'v13';

/** 開きっぱなしの画面でも気づけるよう、1時間ごとに更新を確認する。 */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * 画面に戻ってきたときの確認はこの間隔より空いたときだけ
 * （PWAを開き直すたびに通信しないためのスロットル）。
 */
export const UPDATE_VISIBILITY_THROTTLE_MS = 15 * 60 * 1000;

/**
 * バナーを出すか。初回インストール（まだ制御している worker が無い）
 * では出さず、待機中の新しい worker があるときだけ出す。×で閉じた
 * worker については、そのセッションでは再表示しない（次に開いたとき
 * まだ未更新なら、待機中の worker として再び知らせる）。
 */
export function shouldShowUpdate({ hasController, hasWaiting, dismissed = false }) {
  return Boolean(hasController && hasWaiting && !dismissed);
}

/** 画面復帰時の更新確認をしてよいか（スロットル）。 */
export function shouldCheckForUpdate(lastCheckedAt, now, throttleMs = UPDATE_VISIBILITY_THROTTLE_MS) {
  return lastCheckedAt == null || now - lastCheckedAt >= throttleMs;
}

/**
 * Service Worker を登録し、新しい版が待機したら onReady(waitingWorker)
 * を呼ぶ。戻り値の applyUpdate() で待機中の worker に切り替えを頼み、
 * 制御が移ったら1回だけリロードする。登録できない環境（古い
 * ブラウザ、http のページ等）では何もせず、アプリはそのまま動く。
 */
export function watchForServiceWorkerUpdate({ onReady }) {
  if (!('serviceWorker' in navigator)) return null;
  const serviceWorker = navigator.serviceWorker;
  let registration = null;
  let lastCheckedAt = null;
  let notified = false; // バナーで知らせた（＝切り替わったらリロードしてよい）
  let applyRequested = false;
  let reloading = false;

  const notify = (worker = registration?.waiting) => {
    if (shouldShowUpdate({
      hasController: Boolean(serviceWorker.controller),
      hasWaiting: Boolean(worker),
    })) {
      notified = true;
      onReady(worker);
    }
  };

  serviceWorker.addEventListener('controllerchange', () => {
    // 自分で「更新する」を押したときと、知らせた更新が別のタブで
    // 適用されたときだけリロードする。初回インストールの claim や、
    // 知らせていない切り替わりでは勝手にリロードしない。
    if ((applyRequested || notified) && !reloading) {
      reloading = true;
      location.reload();
    }
  });

  const check = () => {
    lastCheckedAt = Date.now();
    registration?.update().catch(() => {});
  };

  serviceWorker.register('./sw.js').then((reg) => {
    registration = reg;
    lastCheckedAt = Date.now();
    notify(); // 前回閉じたときから待機中の版があれば、開いた時点で知らせる
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        // installed の時点で registration.waiting がまだ入っていない
        // ことがあるので、worker 本人を渡す
        if (installing.state === 'installed') notify(installing);
      });
    });
    setInterval(check, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible'
        && shouldCheckForUpdate(lastCheckedAt, Date.now())) check();
    });
  }).catch(() => {});

  return {
    applyUpdate(waiting) {
      const target = waiting ?? registration?.waiting;
      if (!target) return;
      applyRequested = true;
      target.postMessage({ type: 'SKIP_WAITING' });
    },
  };
}
