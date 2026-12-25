// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Derived from atmos-weather-app (https://github.com/samsaraserenade/atmos-weather-app),
// modified for this app: the line glyphs the places list and buttons use,
// on a 24 grid in currentColor. The weather's own icons are pixel art
// (pixel-icons.js).

const svg = (body, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  close: svg('<path d="M7 7l10 10M17 7L7 17"/>', 12),
  place: svg('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  here: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/><circle cx="12" cy="12" r="7.5"/>'),
  refresh: svg('<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5"/><path d="M20 4v4.5h-4.5"/>'),
  week: svg('<path d="M4 6.5h16M4 12h16M4 17.5h10"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
};
