# Time Trails

Time Trails is a self-contained web app for visualising the countries you've
visited over time. It combines an interactive world map with a year timeline
so you can watch your travels unfold year by year — no build step, no backend,
just `index.html`, `style.css`, `script.js` and `visits.json`.

## Features

- **Interactive map and timeline** – Drag the year slider to see which
  countries you had visited by then. Countries visited in the selected year
  are highlighted, a label names them, and a counter plus a row of flags
  tracks every unique country so far. Click a flag or a visited country to
  see its visit history and jump to any of those years.
- **3D globe or flat map** – Toggle between an orthographic globe (which
  rotates to each year's country during playback) and a flat Mercator map.
  The map uses amCharts 5 with its India-specific world geodata.
- **Playback that skips empty years** – Press Play and the timeline steps
  only through years that actually have visits, so gaps don't slow the story
  down. Pause keeps your place and the button becomes **Resume**; scrubbing
  the slider or clicking a chart bar also pauses there. Reset returns to
  your first trip.
- **Heatmap shading** – Countries visited in earlier years are shaded by how
  many times you'd been by the selected year (1, 2, or 3+ visits, per the
  legend on the map), so repeat destinations stand out. Hovering a country
  shows its visit count.
- **Visits-per-year chart** – A bar chart under the map shows how many visits
  each year had, including the empty years. Click any bar to jump the
  timeline to that year; the selected year is highlighted and future years
  are dimmed.
- **Shareable links** – The URL always reflects the current view
  (`?year=2023&country=FR&mode=flat`). Hit **Share** to copy a link that
  opens exactly that year, country and map mode — a shared view opens as-is
  instead of auto-playing.
- **Light and dark themes** – Follows your OS preference on first visit and
  remembers your choice afterwards.
- **Dynamic timeline range** – The slider range is derived from your data,
  extending one year either side of your earliest and latest visits.

## Your data: `visits.json`

All visits live in `visits.json` as a list of year + ISO 3166-1 alpha-2
country code pairs:

```json
[
  { "year": "2007", "country": "IN" },
  { "year": "2009", "country": "US" }
]
```

Add one entry per visit (repeat a country for repeat trips — that's what
drives the heatmap), commit, and redeploy. An object wrapping the list as
`{ "visits": [ … ] }` also works. Years may be strings or numbers.

## Getting started

1. **Clone or download the repository**, keeping `index.html`, `style.css`,
   `script.js` and `visits.json` in the same directory.
2. **Serve it over HTTP.** Browsers block `fetch()` of local files from
   `file://` pages, so run a tiny static server:

   ```sh
   cd world-trail-chronicles
   python3 -m http.server 8000
   ```

   Then visit `http://localhost:8000`. Any static host (e.g. GitHub Pages)
   works the same way for deployment.

The page loads amCharts 5 and flag images from CDNs, so it needs an internet
connection at runtime. `index.html` also contains a Google Analytics tag —
replace the measurement ID with your own or remove it.

## Customising

- **Playback speed** – Adjust `PLAY_DELAY_MS` in `script.js`
  (default 1500 ms per year).
- **Colours** – Map palettes for both themes, including the heatmap tiers
  (`heatFills`), live in `MAP_THEMES` in `script.js`; the rotating highlight
  colours used during playback are in `PLAYBACK_PALETTE`. Matching legend
  colours are the `--heat-*` variables in `style.css`.
- **Map data** – Swap the `worldIndiaLow` geodata script in `index.html`
  (and the matching reference in `script.js`) for another amCharts geodata
  variant if you prefer different borders.
