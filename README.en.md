# pixel-weather

A weather app that lets you trace the forecast through a small
pixel-art landscape. Drag sideways across the picture and the time
moves with you — the light in the sky, the weather, the temperature,
and the wind all follow.

**Use it:** https://skotm.github.io/pixel-weather/

It runs right in your browser. Add it to your home screen and it
works full-screen like an app (see "Add to home screen" below).

[日本語](README.md)

**Pixel art by [Aaditya Chowdhury](https://x.com/AadiChowdhury7)**,
from [chatcn](https://chatcn.dev/docs/components/pixel-weather).

## What it does

- **Scrub through the day in a picture**: Drag to move through the
  hours; cross midnight and you move into the previous or next day.
  Clear, cloudy, rain, snow, thunderstorms, and fog are drawn in the
  scene, and so is the wind — reeds swaying, smoke leaning, rain
  slanting, particles carried on the breeze. The bars along the
  bottom of the picture are the 24 hourly temperatures.
- **Switch places**: In Japan, places are the Japan Meteorological
  Agency's (JMA) forecast areas (for example, the Tokyo Region),
  searchable by area, prefecture, or municipality name. Cities
  abroad can be added by name too (for example, London), and are
  shown with the Open-Meteo forecast in that place's local time.
  You can also register your current location (in Japan it finds
  your forecast area; abroad it registers the spot itself). Up to
  12 places are saved.
- **Choose the forecast source**: JMA (the default) or Open-Meteo.
  Even in JMA mode, times beyond the range of the JMA forecast
  switch the whole display to Open-Meteo automatically, and the
  source line says so.
- **Weekly forecast**: The ≡ menu shows seven days of weather,
  high/low temperatures, and precipitation probability. Pick a day
  to jump to its picture.
- **Display options**: Japanese / English, °C / °F.
- **Search bar**: A search bar floats over the picture, so the page
  can double as your PC browser's start page. Turn it off in the
  settings if you don't want it.
- **Add to home screen (PWA)**: It opens offline too, showing the
  last forecast it fetched, clearly marked as such.

## How to use it

- **Move the time**: Drag sideways across the picture. Let go and
  it glides a little before stopping. Double-tap, press Esc, or
  leave it alone for a minute to return to the current time.
- **Details and settings**: Open the sheet from the ≡ at the bottom
  right. It holds the details for the time you're viewing (weather,
  temperature, precipitation probability, wind), the weekly
  forecast, adding and switching places, current location,
  Japanese / English, °C / °F, the forecast source, search bar
  settings, and sources & licenses.
- **Check the source**: The bottom of the screen always shows where
  the forecast comes from, for example "Forecast: JMA Dec 24, 17:00
  · Temp: Open-Meteo". The issuing office is in the sheet.

## Search bar and start page

A search bar floats over the picture (top center by default; on a
portrait phone, below the place name and temperature). Press Enter
to search with your chosen engine (Google / Bing / DuckDuckGo,
switchable and saved in the ≡ sheet); input that looks like a URL,
such as `example.com`, opens directly. Empty input does nothing.
On a PC or a wide screen the search bar is focused automatically
when the page opens, so you can type right away. On phones it is
not auto-focused, so the keyboard doesn't pop up on its own.
(Press Esc once to leave the search bar, twice to return to the
current time.)

- **Move it**: Triple-click (long-press about 500 ms on a phone) to
  enter move mode, then drag it where you like. A dashed outline
  and a "Moving" chip appear only while moving, and it snaps near
  the center of the screen. Esc, clicking outside the bar, or
  triple-clicking again ends move mode. The position is saved on
  this device as a fraction of the screen, so it follows resizes
  and rotation.
- **Settings**: In the ≡ sheet under "Search bar" you can turn it
  on or off (on by default), choose the search engine, and reset
  its position. Turn it off and the screen goes back to just the
  picture.
- **Use it as a start page**: Point your browser's startup page or
  home button at this page's URL
  (https://skotm.github.io/pixel-weather/). In Chrome, that's
  Settings → On startup → Open a specific page or set of pages.
  Replacing the new-tab page itself isn't possible without an
  extension; that's a browser limitation.

## Add to home screen

On iPhone, use "Add to Home Screen" in Safari's share menu; on
Android, use the browser's "Install app". The app itself is cached
on your device and opens offline. In that case the forecast shown
is the last one fetched, marked as such (the forecast itself is
not cached as fresh data).

If the top of the screen looks blurred on iPhone, remove the home
screen icon once and add it again: iOS keeps the status-bar
behaviour from when the icon was added. After re-adding, the area
around the status bar is painted in the sky's colour and the blur
goes away (saved places and settings may be reset).

When a new version is available, a notice appears at the bottom of
the screen ("A new version is available"). It checks every hour
while open, and again when you come back to the page. It only
switches and reloads when you tap "Update" — it never reloads on
its own. If you dismiss it with × and still haven't updated, it
will let you know again next time you open the app. The current
version is shown at the bottom of the ≡ sheet, under
"Sources & licenses".

## About the data

Choose the forecast source in the ≡ sheet under "Weather source".
The default is JMA, and your choice is saved on your device. This
app never invents hourly forecasts. Where JMA has no hourly data,
it either says so or uses Open-Meteo values, clearly labeled.

### JMA mode (default)

The weather is JMA's; only the temperature bars and the big
temperature number are Open-Meteo's (for example, "Forecast: JMA
Dec 24, 17:00 · Temp: Open-Meteo").

- **Weather and wind (JMA)**: From JMA's regional time-series
  forecast (VPFD) — three-hour blocks covering about 30 hours. The
  weather shown is the value for that whole block (for example,
  "18:00–21:00"), exactly as published; it is not presented as an
  hour-by-hour official forecast. The block's time range is shown
  in the sheet.
- **Temperature (Open-Meteo)**: Hourly temperatures for a
  representative point in the area (from yesterday through seven
  days ahead) drive the bars and the big number. They can differ
  from JMA's temperatures by a few degrees. If they can't be
  fetched, the app falls back to JMA temperatures (every three
  hours within the time-series range, the daily high on
  daily-display days), and the source line and sheet say so.
- **Precipitation probability**: The time-series forecast doesn't
  include it, so within its range the sheet shows the prefectural
  forecast's six-hour probability, labeled as such ("40% (6 h)").
  During the automatic switch described below, it is Open-Meteo's
  hourly value. If switching isn't possible, the weekly forecast's
  daily value is shown, labeled "(daily)"; if neither exists, it
  shows "—".
- **Weekly forecast (JMA)**: Weather, high/low temperatures,
  precipitation probability, and reliability from the prefectural
  and weekly forecasts, as text in the sheet. Those days can also
  be scrubbed through in the picture (outside the range, see the
  automatic switch and daily display below).
- **Automatic switch outside the range (Open-Meteo)**: When the
  time you're viewing goes beyond the time-series forecast (early
  hours today, the day after tomorrow onward through the week, in
  either direction), the whole display — weather, precipitation
  probability, wind, and the weekly view — switches to
  Open-Meteo's hourly forecast. The source line reads "Forecast:
  Open-Meteo (outside JMA range)", and the sheet says so too.
  Return to a time inside the range and you're back to the JMA
  display; your "Weather source" setting itself is never rewritten.
  If Open-Meteo can't be fetched, there is no switch: the daily
  weather wording from the prefectural/weekly forecast is shown in
  full (transitions like "later" or "at times" are not dropped),
  labeled "(daily)".

### Open-Meteo mode

Weather, temperature, precipitation probability, wind, and the
weekly forecast are all Open-Meteo's hourly forecast (a
representative point in the area, seven days). The source line is
a single "Forecast: Open-Meteo" — this is not a JMA forecast. The
place name remains the JMA forecast area's name. If fetching
fails, the app does not quietly fall back to JMA; it shows that
the forecast couldn't be loaded and offers a retry (if a previous
fetch exists, it is shown, marked as such). The temperature never
comes from JMA in this mode.

### Places abroad

Pick a city abroad and you get Open-Meteo's hourly forecast for
that city's coordinates (seven days), whatever your source setting
says — JMA forecasts cover Japan only. The setting itself is not
rewritten, and returning to a place in Japan restores it. Times,
dates, weekdays, and sunrise/sunset are in that place's time zone,
including daylight saving time. "Now" is local time there too,
independent of your device's time zone. City search uses
Open-Meteo's Geocoding API. If your current location is abroad,
you can register the coordinates themselves as "Current location".

### Shared details

- **How wind is drawn**: Wind speed and direction are reflected in
  the picture independently of the weather condition. The stronger
  the wind, the more the smoke leans downwind, the water ripples,
  the reeds in the foreground bend and ripple in waves, and the
  clouds' drift, the rain's slant, and the snow's sideways drift
  change. From around 3 m/s, long thin particles like leaves or
  dust stream across the screen (more and faster as it strengthens),
  and from around 8 m/s, streaks of wind join them. Particles are
  toned down in rain and snow, and no wind is drawn on
  daily-display days, where there is no hourly wind.
- **Places**: In Japan, places are JMA forecast areas (class10),
  searchable by area, prefecture, or municipality name; current
  location is matched to an area via the nearest AMeDAS station.
  Abroad, places are cities, searched with Open-Meteo's Geocoding
  API (Japanese cities are excluded from the abroad results, since
  they're handled as JMA areas). Places in Japan and abroad can be
  mixed, up to 12 saved. In Open-Meteo mode, a Japanese place's
  forecast is fetched for a representative point in its area.
- **Sunrise and sunset**: Not a forecast — an astronomical
  calculation (NOAA's approximation). In Japan the coordinates are
  a representative point in the area: an AMeDAS station from JMA's
  `forecast_area.json` mapping (`amedastable.json`). Abroad, the
  city's coordinates, converted to local time including daylight
  saving.
- **English display**: Area names use the English names in JMA's
  `area.json`; JMA weather wording is rendered from weather codes
  without dropping transitions ("later", "at times", and so on);
  Open-Meteo weather uses the WMO weather codes' English wording.
  Issuing offices have no English names, so the source is shown as
  JMA with the issue time.
- **Caching**: Forecasts are cached for one hour. Places, units,
  language, weather source, search bar settings (visibility,
  engine, position), and the last fetched forecast (per source)
  are saved on this device (localStorage). If fetching fails, the
  app says so; if a previous fetch exists, it is shown, marked as
  such.

### Data terms

The JMA JSON used here is the data behind the JMA website's own
pages (so-called bosai JSON), not an officially offered API. It
may break if the format changes or the service ends. JMA content
can be used under the
[Public Data License (Version 1.0)](https://www.jma.go.jp/jma/kishou/info/coment.html)
(in Japanese), which requires attribution. This app shows
"Forecast: JMA" with the issue time on screen and in this README,
and the issuing office in the sheet. Forecast content is not
altered and presented as the app's own forecast; the three-hour
blocks, the precipitation-probability handling, and the automatic
Open-Meteo switch outside the range are display treatments,
labeled as described above.

Open-Meteo's free API (both the forecast and the Geocoding place
search) is for non-commercial use only. The data itself is
[CC BY 4.0](https://open-meteo.com/en/terms) and can be used with
attribution (Weather data by Open-Meteo.com). This app shows the
attribution in the on-screen source line, in the sheet, and in
this README. Commercial use requires a paid Open-Meteo plan or
similar.

## Please note

- Forecasts in Japan are for JMA forecast areas (for example, the
  Tokyo Region), not for individual municipalities. The place name
  shown tells you which area the forecast is for. Places abroad
  are forecasts for that city's coordinates, in local time.
- In JMA mode the weather is a three-hour block forecast. Finer
  changes within the block are not part of the forecast.
- For warnings, advisories, and the latest official information,
  check JMA's official announcements. Don't rely on this app alone
  for safety decisions.

## Sources & licenses

Licenses differ by part. The full texts are included in the files
below. The app's ≡ sheet, under "Sources & licenses", also links
to this repository, the original sources, and each license in
full (the full texts are cached on your device, so they can be
read offline).

- **The app's own code is GPL-3.0** ([LICENSE](LICENSE)). It reuses
  and modifies code from
  [atmos-weather-app](https://github.com/samsaraserenade/atmos-weather-app)
  (a weather app for Atmos; its own code is GPL-3.0). Reused files
  carry a header saying so and noting the GPL.
- **The picture (`src/print/`) is under the chatcn License**
  ([src/print/LICENSE](src/print/LICENSE)). © 2026 Aaditya
  Chowdhury. It is not open source and is not covered by the GPL.
  You may build it into an app, modify it, and ship it as part of
  a finished product with public source, but you may not
  redistribute or sell the component on its own, publish it to a
  public registry (except as part of a finished product), build a
  product that competes with chatcn, pass it off as your own work,
  or remove the license notice.
- **The font (`assets/fonts/`) is PixelMplus12** (by itouhiro,
  https://itouhiro.hatenablog.com/entry/20130602/font ), under the
  **M+ FONT LICENSE** ([assets/fonts/LICENSE.txt](assets/fonts/LICENSE.txt)).
  It is not covered by the GPL. Modification, commercial use, and
  redistribution are free, without warranty. The woff2 files are
  split into a base set (kana, Latin, and so on) and kanji (JIS
  level 1 / level 2), loaded only as needed via `unicode-range` in
  `assets/fonts.css` (the glyphs themselves are unchanged).

The GPL code and this picture and font can be combined and passed
on as pixel-weather as a whole (the same arrangement
atmos-weather-app uses for Weather).

Weather data belongs to JMA (Public Data License) and Open-Meteo
(CC BY 4.0), under the terms above.

## For developers

A static web app with no build step. It uses ES modules and a Web
Worker, so open it through an HTTP server rather than `file://`.

```sh
npm run serve   # python3 -m http.server 8000
# open http://localhost:8000/
npm test        # node --test
```

On GitHub Pages, the root of the main branch can be published
as-is.

| File | Contents |
| --- | --- |
| `index.html` | Entry point |
| `assets/app.css` | Screen styles (from atmos-weather-app, modified) |
| `assets/fonts.css` / `assets/fonts/` | PixelMplus12 (M+ FONT LICENSE) @font-face rules and woff2 subsets |
| `src/app.js` | The app itself (from atmos-weather-app's panel.js, modified) |
| `src/jma.js` | Fetching and shaping JMA data, area search |
| `src/openmeteo.js` | Open-Meteo hourly temperatures and full forecasts (automatic switch, Open-Meteo mode, places abroad) |
| `src/geocoding.js` | City search abroad (Open-Meteo Geocoding API) |
| `src/searchbar.js` | Search bar settings, engines, URL detection, position math |
| `src/viewport.js` | Measuring the app height (so no band is left under the picture) |
| `src/i18n.js` | UI wording (Japanese / English) |
| `src/conditions.js` | JMA weather wording/codes and WMO weather codes → picture and icons, English weather wording |
| `src/units.js` / `src/settings.js` / `src/sun.js` | Units and local time / saved places and weather source / sunrise & sunset calculation |
| `src/print/` | The picture (chatcn Pixel weather, chatcn License) |
| `src/ui/` | Pixel icons and weekly rows (from atmos-weather-app, modified) |
| `tests/` | `node --test` tests |
