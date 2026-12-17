# Santa Tracker — North Pole Flight Command

A modern, realistic **16:9 Santa tracker** made for a TV, projector, or big monitor. It follows Santa's sleigh west around the world on Christmas Day with a satellite-style Earth, a live day/night terminator, warm city lights, and a golden sparkle trail.

**Live site:** <https://n4zxi.github.io/santa-tracker/>

> **Entertainment only.** This is a fictional simulation, not a real tracking service. It is not affiliated with NORAD, U.S. Northern Command, Google, or any other tracker. The route, arrival times, gift counter, and local-time schedule are invented for fun.

## What is in the app

- **16:9 stage** that scales to any screen and letterboxes cleanly on other shapes. Fullscreen button included.
- **Realistic Earth** — NASA Blue Marble satellite imagery, drifting clouds, ocean sun glint, and soft country borders. All imagery is prepared locally at build time; there is no map API key and no runtime CDN.
- **Day/night terminator** — calculated from the sun's position for the simulated UTC time, with a warm twilight band and a twilight-to-night blend.
- **City lights** — a night-lights layer derived from NASA night imagery. Dense areas (Europe, US East, India, East Asia) glow the brightest, and the lights twinkle gently. Lights stay bright on the night side and appear only as a faint warm hint in daylight.
- **Golden sparkle trail** — great-circle legs from stop to stop, a glowing gold core, a dark contrast underlay, and animated four-point sparkles.
- **290 stops** — starts at **00:00 UTC (GMT-0) on 25 December** in London, crosses every continent, and ends at the North Pole at **24:00 UTC**. The route touches all 50 U.S. states plus Washington, D.C., all 13 Canadian provinces and territories, all 32 Mexican states and Mexico City, and dense sweeps of South America, the Caribbean, Central America, Europe, Africa, Asia, and Oceania.
- **City callouts** — only major, well-known cities get a highlight card. Names pop in when Santa arrives, show the local arrival time, and fade out after he leaves. A collision solver keeps tight groups readable (for example Atlanta, Valdosta, Tampa, Orlando, and Miami). Minor stops still shape the golden trail.
- **Mission HUD** — latest delivery, next stop with countdown, estimated gifts delivered, stops visited, UTC clock, your local clock, and a mission timeline.
- **Playback** — play/pause, restart, scrubbing, keyboard shortcuts, four speeds, follow-Santa camera, pan, and zoom.
- **Live clock** — if you open the app during 25 December (UTC) with no demo parameters, it follows the real UTC clock at 1× speed. A **Go live** button appears that day when you are in demo mode.

## Run locally

Needs Node.js 18 or newer, a WebGL-capable browser, and an internet connection on the first run.

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:5173>.

On every `npm run dev` and `npm run build`, a small prep step (`scripts/prepare-assets.mjs`) downloads the public-domain source material and prepares the images, borders, and fonts into `public/assets/` and `src/assets/fonts/`. Those generated files are not committed. Downloads are cached in `.asset-cache/`, so later runs take only a few seconds. You can also run it by hand with `npm run assets`.

For a production build:

```bash
npm run build
npm run preview
```

The production site is plain static files in `dist/` and can be hosted anywhere.

## Controls

| Action | How |
| --- | --- |
| Play / pause | Gold play button, or `Space` |
| Restart from 00:00 UTC | Circular arrow button next to play |
| Jump to a time | Click or drag the timeline |
| See a stop on the timeline | Hover a city tick |
| Change speed | `1×` real time, `60×`, `600×` (default, 24 h in 2.4 min), `1800×` (24 h in 48 s) |
| Pan the map | Drag. This switches to free look and turns off Follow Santa |
| Zoom | Mouse wheel, pinch, double-click, or the `+` / `−` buttons |
| Whole-world view | Globe button |
| Follow Santa again | Follow button (crosshair) |
| Fullscreen | Button in the top-right corner, or `F` |
| Step time | `←` / `→` = 5 minutes, `Shift` + arrows = 30 minutes |
| Jump to 00:00 | `Home` |

With Follow Santa on, the camera keeps the sleigh near the center and follows him west around the world, including across the International Date Line. Zoom in to make the camera center more tightly on his latitude.

## Preview a moment with URL parameters

Useful while refining the look or setting up a big-screen display:

| Parameter | Example | Meaning |
| --- | --- | --- |
| `t` | `?t=05:46` | Open paused at that UTC time on Christmas Day (`HH:MM` or `HH:MM:SS`) |
| `play` | `&play=1` | Start playing immediately |
| `speed` | `&speed=1800` | `1`, `60`, `600`, or `1800` |
| `zoom` | `&zoom=2.6` | Initial zoom, from `1` to `7` |
| `follow` | `&follow=0` | Start in free look instead of following Santa |
| `live` | `?live=1` | Sync to the real UTC clock when it is Christmas Day (UTC) |

Examples:

- `/?t=05:49` — all five Florida/Georgia callouts on screen
- `/?t=00:42&zoom=3.2` — close-up of Europe with city lights
- `/?t=24:00` — delivery complete at the North Pole
- `/?t=05:00&play=1&speed=1800` — start at New York and fast-forward

## How the Christmas Day clock works

- The route is scheduled on **25 December, 00:00–24:00 UTC**. Each stop in [`src/data/cities.js`](src/data/cities.js) has a UTC arrival time and an IANA time zone.
- Before Christmas Day, the app opens on a paused demo view at 00:06 UTC. Press play, scrub, or use the parameters above.
- On Christmas Day (UTC), opening the app with no parameters enters **live clock** mode: the sleigh position matches the real UTC time at 1× speed.
- After 26 December 12:00 UTC, the session rolls over to next year's 25 December.
- Callouts stay for about 3.6 real seconds at the current speed. That window is capped so dense clusters stay readable at 1800×.

## Route data and year-2000 basis

Foreign stops are chosen from countries with substantial Christian populations in year-2000-era records. The selection uses Christian shares from the CIA World Factbook 2000 and census entries collected by ARDA, with absolute population context from Pew Research's Global Christianity tables and the World Christian Encyclopedia (2nd edition, 2001, mid-2000 data). Percentages are mostly nominal affiliation, and there is no single consistent year-2000 global absolute series, so the stop list is a representative selection rather than a formal census ranking. It includes both majority-Christian countries and countries with smaller Christian shares but large Christian populations, such as China, India, Indonesia, Nigeria, Ethiopia, Egypt, Russia, the Philippines, and Brazil.

Within North America the route visits every U.S. state plus Washington, D.C., every Canadian province and territory, and every Mexican state plus Mexico City. Multiple stops are included in tightly known areas such as Florida, Georgia, Texas, and California. Only major cities carry callout cards; the rest are trail stops.

Sources: [CIA World Factbook 2000](https://worldfactbookarchive.org/archive/v457/topic/Religions?edition=2000), [Pew Research Global Christianity](https://www.pewresearch.org/religion/2011/12/19/table-christian-population-as-percentages-of-total-population-by-country/), [ARDA](https://www.thearda.com/world-religion/national-profiles?u=31c), [World Christian Encyclopedia 2001 summary](https://www.bible.ca/global-religion-statistics-world-christian-encyclopedia.htm).

## Make it yours

- **Stops and times:** edit [`src/data/cities.js`](src/data/cities.js). Each entry is `[name, region, latitude, longitude, UTC arrival "HH:MM", IANA time zone, highlight, admin]`. Set `highlight` to `true` for a major city callout, or `false` to only bend the golden trail. `admin` is an ISO-style code (`US-FL`, `CA-ON`, `MX-JAL`, and so on). Keep times strictly increasing, start at `00:00`, and end at `24:00`.
- **Colors and HUD:** edit CSS variables at the top of [`src/styles.css`](src/styles.css).
- **Earth look:** the shader in [`src/map/earth.js`](src/map/earth.js) controls daylight, city-light strength, clouds, twilight, and glint.
- **Trail and sparkles:** [`src/map/overlay.js`](src/map/overlay.js).
- **Callout placement:** [`src/ui/labels.js`](src/ui/labels.js).
- **Source imagery:** edit [`scripts/prepare-assets.mjs`](scripts/prepare-assets.mjs). Keep the day, lights, clouds, and water images at a 2:1 power-of-two size for WebGL mipmaps. You can also replace the generated files in `public/assets/` after running `npm run assets`.

## Project layout

```text
index.html                    16:9 stage and HUD markup
src/main.js                   state, playback, camera, input, HUD wiring
src/styles.css                visual system and animations
src/data/cities.js            290-stop Christmas Day route
src/lib/route.js              great-circle segments, schedule, session rules
src/lib/astro.js              solar position for the terminator
src/lib/geo.js                spherical math and map projection
src/map/earth.js              WebGL Earth shader
src/map/overlay.js            borders, trail, sparkles, ring pulses, Santa glow
src/ui/labels.js              callout cards, collision solver, sleigh marker
scripts/prepare-assets.mjs    downloads and prepares imagery, borders, fonts
public/assets/                generated Earth textures and borders (not committed)
src/assets/fonts/             generated local fonts (not committed)
.asset-cache/                 reusable download cache (not committed)
.github/workflows/deploy.yml  GitHub Pages deployment
```

## Deploy your own copy

This repository includes a GitHub Pages workflow at `.github/workflows/deploy.yml`. On every push to `main` it installs dependencies, prepares the assets, builds the app with Vite, and publishes `dist/`.

1. Fork or push this repository to GitHub.
2. In **Settings → Pages**, set **Source** to **GitHub Actions** if it is not set already.
3. Push to `main`, or run the **Deploy to GitHub Pages** workflow by hand.
4. The site is published at `https://<your-user>.github.io/<repo>/`. The build uses relative paths, so it works from a subfolder.

## Image credits and licenses

- **Earth day, night, cloud, and water imagery:** downloaded at build time from the public examples in [three-globe](https://github.com/vasturiano/three-globe) (`example/img` and `example/clouds`), which use NASA imagery. NASA imagery is generally not copyrighted. The city-lights layer (`earth-lights.jpg`) and cloud density layer (`earth-clouds.jpg`) are derived during asset preparation.
- **Country borders:** [Natural Earth](https://www.naturalearthdata.com/) 1:50m admin-0 countries, public domain, simplified for web display.
- **Fonts:** [Sora](https://fonts.google.com/specimen/Sora) and [DM Mono](https://fonts.google.com/specimen/DM+Mono), both under the SIL Open Font License 1.1. The prep step downloads the license texts into `src/assets/fonts/`.
- **Code:** MIT, see [`LICENSE`](LICENSE).

## License

MIT © 2026 N4ZXI
