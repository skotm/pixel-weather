// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// How tall the app is, in CSS pixels, from what the browser reports.
//
// 100dvh alone is not trusted: in an installed PWA it can stay at a
// shorter height (as if browser chrome were still there) after launch,
// after the keyboard, or after coming back from the background, and
// the picture then ends short of the bottom of the screen with a band
// of page background under it. So the height is measured instead:
// the layout viewport and the visual viewport, whichever is taller
// (the keyboard shrinks only the visual one, and the picture should
// stay full height behind it), and — in a standalone window that
// fills the screen's width — the screen itself, which cannot be
// stale. A standalone window narrower than the screen (a desktop PWA
// window, a split screen) does not take the screen's height.
export function appHeightOf({
  standalone = false,
  innerWidth = 0,
  innerHeight = 0,
  visualHeight = 0,
  screenWidth = 0,
  screenHeight = 0,
} = {}) {
  let height = Math.max(innerHeight || 0, visualHeight || 0);
  if (standalone && screenWidth > 0 && screenHeight > 0 && innerWidth > 0) {
    const short = Math.min(screenWidth, screenHeight);
    const long = Math.max(screenWidth, screenHeight);
    // Filling the screen's width in portrait: the screen's long side
    // is the height. In landscape the window's width is the long side
    // and the height is the short side. Anything else is a window.
    if (Math.abs(innerWidth - short) <= 2) height = Math.max(height, long);
    else if (Math.abs(innerWidth - long) <= 2) height = Math.max(height, short);
  }
  return Math.round(height);
}
