# Santa Tracker — North Pole Flight Command

A modern, realistic **16:9 Santa tracker** made for a TV, projector, or big monitor. It follows Santa's sleigh west around the world on a 24-hour loop with a satellite-style Earth, a live day/night terminator tied to the real clock, warm city lights, and a golden sparkle trail that fades within one hour.

**Live site:** <https://n4zxi.github.io/santa-tracker/>

> **Entertainment only.** This is a fictional simulation, not a real tracking service. It is not affiliated with NORAD, U.S. Northern Command, Google, or any other tracker. The route, arrival times, gift counter, and local-time schedule are invented for fun.

## Live, slider, and replay

- **Live by default** — the page opens live. Santa's position follows the real UTC time of day, and the day/night terminator uses the actual current UTC timestamp. The **UTC time** in the dock and the **UTC now** clock at top right agree in live mode.
- **24-hour slider** — the timeline always ends at **now / live** on the far right. Slide it left to inspect any moment in the last 24 hours. Ticks and labels move with the rolling window.
- **Replay** — dragging the slider back switches to **Replay · last 24 hours**. The speed chips are enabled only in replay: `1×`, `60×`, `600×`, or `1800×`. Press play to move forward toward live; when replay reaches now, it returns to live automatically.
- **Go live** — the gold **Go live** button appears in replay mode. Press it to return to live at the far right. `L` does the same, and `Home` jumps to 24 hours ago.
- **One-hour trail** — the golden trail and its sparkles fade smoothly and disappear after one hour of simulated time.

## What is in the app

- **16:9 stage** that scales to any screen and letterboxes cleanly on other shapes. Fullscreen button included.
- **Realistic Earth** — NASA Blue Marble satellite imagery, drifting clouds, ocean sun glint, and soft country borders. All imagery is prepared locally at build time; there is no map API key and no runtime CDN.
- **Day/night terminator** — calculated from the sun's position for the simulated UTC time, with a warm twilight band and a twilight-to-night blend.
- **City lights** — a night-lights layer derived from NASA night imagery. Dense areas (Europe, US East, India, East Asia) glow the brightest, and the lights twinkle gently. Lights stay bright on the night side and appear only as a faint warm hint in daylight.
- **Golden sparkle trail** — great-circle legs from stop to stop, a glowing gold core, a dark contrast underlay, and animated four-point sparkles. The tail fades over one hour and never stays longer than that.
- **506 stops** — a rolling daily route that starts at **00:00 UTC** in London and ends at **24:00 UTC** at the North Pole. It touches all 50 U.S. states plus Washington, D.C., all 13 Canadian provinces and territories, all 32 Mexican states and Mexico City, and dense sweeps of South America, the Caribbean, Central America, Europe, Africa, Asia, and Oceania. It includes Greenland, wide coverage of India, China, the Middle East, and Africa, and Pacific island nations with known Christian populations.
- **City callouts** — **107 major, well-known cities** get a highlight card. Names pop in when Santa arrives, show the local arrival time, and fade out after he leaves. A collision solver keeps tight groups readable (for example Atlanta, Valdosta, Tampa, Orlando, and Miami). Minor stops still shape the golden trail and update the HUD, but have no callout or city pin.
- **Mission HUD** — latest delivery, next stop with countdown, estimated gifts delivered, stops visited, UTC time for the viewed moment, your local clock, and the rolling 24-hour timeline.
- **Playback** — in live mode the play button pauses by switching to replay; in replay it plays or pauses toward now. The circular-arrow button starts a full replay from 24 hours ago. Keyboard shortcuts, four replay speeds, follow-Santa camera, pan, and zoom are included.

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
| Pause live / play or pause replay | Gold play button, or `Space` |
| Replay last 24 hours | Circular arrow button next to play (starts at 24 h ago, playing) |
| Jump to a time in the last 24 h | Click or drag the timeline |
| See a highlighted stop on the timeline | Hover a city tick |
| Change replay speed | `1×` real time, `60×`, `600×` (default, 24 h in 2.4 min), `1800×` (24 h in 48 s). Enabled only in replay |
| Pan the map | Drag. This switches to free look and turns off Follow Santa |
| Zoom | Mouse wheel, pinch, double-click, or the `+` / `−` buttons |
| Whole-world view | Globe button |
| Follow Santa again | Follow button (crosshair) |
| Fullscreen | Button in the top-right corner, or `F` |
| Step time | `←` / `→` = 5 minutes, `Shift` + arrows = 30 minutes |
| Jump to 24 hours ago | `Home` (pauses at the start of the window) |
| Return to live | Gold **Go live** button, or `L` |

With Follow Santa on, the camera keeps the sleigh near the center and follows him west around the world, including across the International Date Line. Zoom in to make the camera center more tightly on his latitude.

## Preview a moment with URL parameters

Useful while refining the look or setting up a big-screen display:

| Parameter | Example | Meaning |
| --- | --- | --- |
| `t` | `?t=05:55` | Open in replay at the most recent occurrence of that UTC time within the last 24 hours (`HH:MM` or `HH:MM:SS`) |
| `play` | `&play=1` | With `t`, play forward toward live. Without `t`, start replay at 24 hours ago |
| `speed` | `&speed=1800` | Replay speed: `1`, `60`, `600`, or `1800` |
| `zoom` | `&zoom=2.6` | Initial zoom, from `1` to `7` |
| `follow` | `&follow=0` | Start in free look instead of following Santa |
| `live` | `?live=1` | Force live mode, ignoring `t` and `play` |

Examples:

- `/` — live now, with the actual current day/night terminator and the slider at the far right
- `/?t=05:55&zoom=1.6` — replay at Miami and Havana (slider about halfway back)
- `/?t=11:38&zoom=1.6` — Mexico City
- `/?t=15:00&zoom=2` — Wenzhou and eastern China
- `/?t=16:42&zoom=2.2` — Kochi and southern India
- `/?t=17:41&zoom=1.8` — Tehran and the Middle East
- `/?t=20:47&zoom=1.8` — Lagos and West Africa
- `/?t=01:14&zoom=2` — Nuuk, Greenland
- `/?play=1&speed=1800` — replay the last 24 hours at 30 minutes per second

## How the live clock, slider, and replay work

- **Live mode** sets the simulated time to the real `Date.now()`. The sun position (declination and subsolar longitude) is calculated from that real timestamp each frame, so the day/night terminator is actual for the current moment.
- **Slider window** is a rolling 24 hours ending at now. Position `100%` (far right) is live now; position `0%` is 24 hours ago. Dragging the slider sets the simulated timestamp to that past moment, and the terminator updates to the actual sun position for that timestamp.
- **Route position** uses the UTC time of day of the simulated moment on the daily route. The route has no fixed calendar date.
- **Replay** advances the simulated timestamp toward now at the selected speed. When it reaches now, the app switches back to live mode automatically. Speed chips are enabled only in replay.
- **Go live** resets the simulated time to now, puts the slider at the far right, and hides the button again.
- **Callouts** stay for at least 20 minutes of simulated time, and longer at replay speeds (capped at 64 minutes) so dense clusters stay readable.

## Route data and year-2000 basis

Foreign stops are chosen from countries with substantial Christian populations in year-2000-era records. The selection uses Christian shares from the CIA World Factbook 2000 and census entries collected by ARDA, with absolute population context from Pew Research's Global Christianity tables and the World Christian Encyclopedia (2nd edition, 2001, mid-2000 data). Percentages are mostly nominal affiliation, and there is no single consistent year-2000 global absolute series, so the stop list is a representative selection rather than a formal census ranking. It includes both majority-Christian countries and countries with smaller Christian shares but large Christian populations, such as China, India, Indonesia, Nigeria, Ethiopia, Egypt, Russia, the Philippines, and Brazil.

The expanded route adds Greenland (Nuuk and Sisimiut), Christian heartlands and major cities across India (Kerala, Goa, the Northeast, Tamil Nadu, and major cities), China (including Wenzhou, Fuzhou, Shantou, Macau, and inland centres), the Middle East (Egypt, the Levant, Iraq, Iran, the Gulf, Turkey, and Cyprus), Africa (including Nigeria, DRC, Ethiopia, Kenya, Uganda, Tanzania, South Africa, Sierra Leone, and Indian Ocean islands), and Asia (Indonesia, Philippines, Malaysia, Sri Lanka, Myanmar, Pakistan, Central Asia, Korea, Japan, and Taiwan). Pacific island nations are included too.

Within North America the route visits every U.S. state plus Washington, D.C., every Canadian province and territory, and every Mexican state plus Mexico City. Multiple stops are included in tightly known areas such as Florida, Georgia, Texas, and California. Only 107 major cities carry callout cards; the rest are trail stops. Local arrival times on cards use the city's IANA time zone for its latest visit in the rolling 24-hour window.

Sources: [CIA World Factbook 2000](https://worldfactbookarchive.org/archive/v457/topic/Religions?edition=2000), [Pew Research Global Christianity](https://www.pewresearch.org/religion/2011/12/19/table-christian-population-as-percentages-of-total-population-by-country/), [ARDA](https://www.thearda.com/world-religion/national-profiles?u=31c), [World Christian Encyclopedia 2001 summary](https://www.bible.ca/global-religion-statistics-world-christian-encyclopedia.htm).

## Make it yours

- **Stops and times:** edit [`src/data/route-stops-a.js`](src/data/route-stops-a.js) and [`src/data/route-stops-b.js`](src/data/route-stops-b.js); [`src/data/cities.js`](src/data/cities.js) combines them in order. Each entry is `[name, region, latitude, longitude, UTC arrival "HH:MM", IANA time zone, highlight, admin]`. Set `highlight` to `true` for a major city callout, or `false` to only bend the golden trail. `admin` is an ISO-style code (`US-FL`, `CA-ON`, `MX-JAL`, and so on). Keep times strictly increasing, start at `00:00`, and end at `24:00`.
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
src/data/cities.js            combines the two route data chunks
src/data/route-stops-a.js     stops 1-253 (Europe, Americas, Pacific, Indonesia)
src/data/route-stops-b.js     stops 254-506 (Asia, Middle East, Europe, Africa, North Pole)
src/lib/route.js              great-circle segments, schedule, rolling-window helpers, 1-hour trail window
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
