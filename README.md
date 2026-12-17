# Santa Tracker — North Pole Flight Command

A modern, realistic **16:9 Santa tracker** made for a TV, projector, or big monitor. It shows a satellite-style Earth centered on the viewer's time zone, a live day/night terminator tied to the real clock, a small **SUN** marker at the point where the sun is at high noon, warm city lights, and a golden sparkle trail that fades within one hour. Santa and his sleigh are visible only on Christmas night.

**Live site:** <https://n4zxi.github.io/santa-tracker/>

> **Entertainment only.** This is a fictional simulation, not a real tracking service. It is not affiliated with NORAD, U.S. Northern Command, Google, or any other tracker. The route, arrival times, gift counter, and local-time schedule are invented for fun.

## Time zone, live daylight, and SUN marker

- **Your time zone is centered by default.** On load the page reads the browser's IANA time zone, for example `America/New_York`, converts its current UTC offset to a central longitude, and centers the world map there. The whole world stays visible at the default zoom, so the map is centered on your clock band without cutting off the rest of the planet.
- **Live day/night terminator.** The sun position is calculated from the real UTC timestamp for the moment you are viewing. The terminator moves over the map accurately while the map stays centered on your time zone. Dragging the map or zooming does not change the sun position.
- **SUN marker.** A small sun icon with a **SUN** label sits at the subsolar point: the latitude and longitude where the sun is directly overhead at high noon. It moves westward through the day as the Earth turns.
- **Live by default.** The page opens at now. The **UTC time** in the dock and the **UTC now** clock at top right agree in live mode.
- **Look-back slider.** The slim slider at the bottom sits at the far right for **now / live**. Drag it left to look back up to 24 hours. The map stays the main focus; there is no play button, speed control, or video-style transport. The slider is only a way to inspect the past window.
- **Go live.** When you look back, the gold **Go live** button appears at the top right. Press it to return to now at the far right. `L` does the same, and `Home` jumps to 24 hours ago.
- **Preview a date.** Use `?date=YYYY-MM-DD` to preview a UTC date, optionally with `?t=HH:MM` to pick a time. The slider then looks back 24 hours from that preview moment. For example, `/?date=2026-12-25&t=20:47` opens Christmas night at Lagos.

## Christmas night only

- **Santa flies only during the Christmas window:** 25 December, 00:00–24:00 UTC. That window covers Christmas Eve evening through Christmas night in the Americas, and Christmas Day into Boxing Day in Asia and Oceania.
- **Outside that window Santa rests.** No sleigh marker, golden trail, sparkles, arrival pulses, or city callouts appear. The status card shows **Resting**, the North Pole, and the next Christmas night. The daylight map, time-zone centering, city lights, and SUN marker keep working all year.
- **Looking back across Christmas.** The slider still covers the last 24 hours. On 26 December the window can include the end of Christmas night, so pulling the slider back shows Santa where he was at that past moment. When the viewed moment is outside 25 December UTC, Santa is hidden again.
- **Route still starts at 00:00 UTC in London and ends at 24:00 UTC at the North Pole**, but only during that Christmas window.

## What is in the app

- **16:9 stage** that scales to any screen and letterboxes cleanly on other shapes. Fullscreen button included.
- **Realistic Earth** — NASA Blue Marble satellite imagery, current clouds, ocean sun glint, and soft country borders. Base imagery is prepared locally at build time; there is no map API key.
- **Current satellite clouds, live view only** — the cloud layer comes from the latest hourly NOAA/NESDIS GMGSI global longwave-infrared mosaic (via NOAA nowCOAST), not a fixed texture. Each frame is converted to a cloud mask, so the weather matches satellite imagery. The app checks NOAA every 5 minutes and loads a newer frame as real time moves forward. NOAA's global mosaic itself updates hourly, so cloud cover changes hourly, not every 5 minutes. Cloud cover is shown only while live; looking back with the slider or previewing another time hides it. The legend shows the actual satellite frame UTC time while live. A cloud button in the map tools turns current cloud cover on or off in live view and remembers the choice. GMGSI coverage is roughly 60°N–60°S with typical latency of 2–3 hours. If NOAA is unreachable in live view, the built-in fallback cloud layer is shown.
- **Santa near you** — uses your time zone to pick the nearest highlighted stop. It shows that stop's local arrival date and time and a live countdown. During Christmas night after the stop has been visited, the card shows **Visited** and counts down to the next visit.
- **Christmas countdown and launch moment** — while Santa rests, the status card counts down to 25 December, 00:00 UTC. When the viewed time is at the start of Christmas night, a short golden **Santa has launched!** banner appears.
- **Hidden 60× demo** — click the compass star in the top-left corner to play the full Christmas trek from 25 December 00:00 UTC at 60 times normal speed. A full trek takes 24 minutes. Click the star again to cancel and return to now, or press **Go live**.
- **Unattended big-screen mode** — add `?kiosk=1` to keep the screen awake, hide the cursor, return to live after a delay, and reload after a failure. See [Unattended big-screen mode](#unattended-big-screen-mode).
- **Day/night terminator** — calculated from the sun's position for the viewed UTC timestamp, with a warm twilight band and a twilight-to-night blend.
- **SUN marker** — a small golden sun icon and label at the subsolar point (high noon).
- **City lights** — a night-lights layer derived from NASA night imagery. Dense areas (Europe, US East, India, East Asia) glow the brightest, and the lights twinkle gently. Lights stay bright on the night side and appear only as a faint warm hint in daylight.
- **Golden sparkle trail** — great-circle legs from stop to stop, a glowing gold core, a dark contrast underlay, and animated four-point sparkles. The tail fades over one hour and never stays longer than that.
- **506 stops** — a 24-hour route that touches all 50 U.S. states plus Washington, D.C., all 13 Canadian provinces and territories, all 32 Mexican states and Mexico City, and dense sweeps of South America, the Caribbean, Central America, Europe, Africa, Asia, and Oceania. It includes Greenland, wide coverage of India, China, the Middle East, and Africa, and Pacific island nations with known Christian populations.
- **City callouts** — **107 major, well-known cities** get a highlight card. Names pop in when Santa arrives, show the local arrival time, and fade out after he leaves. A collision solver keeps tight groups readable (for example Atlanta, Valdosta, Tampa, Orlando, and Miami). Minor stops still shape the golden trail and update the HUD, but have no callout or city pin.
- **Mission HUD** — when Santa is flying: latest delivery, next stop with countdown, estimated gifts delivered, estimated houses visited, UTC time for the viewed moment, and your local clock. When Santa is resting: a clear resting status and next flight time.

## Run locally

Needs Node.js 18 or newer, a WebGL-capable browser, and an internet connection on the first run.

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:5173>.

On every `npm run dev` and `npm run build`, a small prep step (`scripts/prepare-assets.mjs`) downloads the public-domain source material and prepares the images, borders, and fonts into `public/assets/` and `src/assets/fonts/`. Those generated files are not committed. Downloads are cached in `.asset-cache/`, so later runs take only a few seconds. You can also run it by hand with `npm run assets`.

The live cloud layer is fetched in the browser from NOAA nowCOAST at runtime, so the page needs internet access for current clouds. Without it, the built-in fallback clouds are shown. Cloud cover is displayed only in live view, and the app does not record or keep a cloud history.

For a production build:

```bash
npm run build
npm run preview
```

The production site is plain static files in `dist/` and can be hosted anywhere.

## Controls

| Action | How |
| --- | --- |
| Look back up to 24 hours | Click or drag the slim bottom slider to the left; far right is now |
| Return to live now | Gold **Go live** button, or `L` |
| Start or cancel the 60× demo | Click the compass star in the top-left corner |
| Jump to 24 hours ago | `Home` (in a date preview, jumps 24 hours before the preview moment) |
| Step time | `←` / `→` = 5 minutes, `Shift` + arrows = 30 minutes |
| See a highlighted stop on the timeline | Hover a city tick |
| Pan the map | Drag. This switches to free look and turns off Follow Santa |
| Zoom | Mouse wheel, pinch, double-click, or the `+` / `−` buttons |
| Home view (your time zone) | Globe button |
| Follow Santa | Follow button (crosshair); available when Santa is flying on Christmas night |
| Show or hide cloud cover | Cloud button in the map tools (live view only); the choice is saved on this device |
| Fullscreen | Button in the top-right corner, or `F` |

With Follow Santa on during Christmas night, the camera keeps the sleigh near the center and follows him west around the world, including across the International Date Line. Zoom in to make the camera center more tightly on his latitude. Press the globe button to return to the home view centered on your time zone.

## Preview a moment with URL parameters

Useful while refining the look, testing Christmas night, or setting up a big-screen display:

| Parameter | Example | Meaning |
| --- | --- | --- |
| `t` | `?t=05:55` | Open at the most recent occurrence of that UTC time within the last 24 hours (`HH:MM` or `HH:MM:SS`) |
| `date` | `?date=2026-12-25&t=20:47` | Preview that UTC date, anchored at the given time (or the current UTC time of day if `t` is omitted) |
| `zoom` | `&zoom=2.6` | Initial zoom, from `1` to `7` |
| `follow` | `&follow=1` | Start by following Santa instead of the home time-zone view |
| `live` | `?live=1` | Force live mode, ignoring `t` and `date` |
| `kiosk` | `?kiosk=1` | Unattended big-screen mode: keep the screen awake, hide the cursor, return to live, and reload after a failure |
| `kioskReturn` | `&kioskReturn=45` | Seconds away from live before kiosk mode returns to live (2–600, default 60) |
| `kioskReload` | `&kioskReload=10` | Seconds to wait before kiosk mode reloads after a failure (1–120, default 12) |

Examples:

- `/` — live now, with the actual current day/night terminator, map centered on your time zone, and the slider at the far right
- `/?date=2026-12-25&t=20:47` — preview Christmas night at Lagos and West Africa
- `/?date=2026-12-25&t=15:00` — preview Christmas night at Wenzhou and eastern China
- `/?date=2026-12-25&t=16:42&zoom=2.2` — preview Kochi and southern India
- `/?date=2026-12-25&t=17:41&zoom=1.8` — preview Tehran and the Middle East
- `/?date=2026-12-25&t=01:14&zoom=2` — preview Nuuk, Greenland
- `/?t=05:55&zoom=1.6` — look back to Miami and Havana if that time is within the last 24 hours; on other dates Santa is resting
- `/?kiosk=1` — unattended big-screen mode with the screen kept awake and the cursor hidden
- `/?date=2026-12-25&t=00:00` — preview the start of Christmas night and see the launch banner

## Live satellite clouds

- **Hourly source, 5-minute checks.** NOAA/NESDIS GMGSI is a global mosaic that updates once per hour. The page checks NOAA nowCOAST every 5 minutes while open and loads a newer frame as time moves forward; the cloud image itself changes hourly.
- **Live view only.** Cloud cover is hidden whenever you look back with the slider or preview another time (for example `?date=2026-12-25`). Use **Go live** to show current clouds again.
- **Cloud button.** The cloud button in the map tools shows or hides current cloud cover while live. The choice is remembered in `localStorage`. The button is disabled while looking back or previewing.
- **Fallback.** If NOAA is unreachable in live view, the built-in cloud layer is shown until a current satellite frame loads.
- **No recording.** The app does not record or store cloud history. Older cloud frames saved by earlier versions are deleted when the page starts.

## Unattended big-screen mode

Add `?kiosk=1` to the link for a TV or projector that runs without help:

- **Screen stays awake.** The page asks the browser to keep the screen on while visible. This needs browser support and does not override system sleep settings.
- **Cursor hidden.** The mouse pointer is hidden in kiosk mode.
- **Return to live.** If someone looks back or opens a preview, the page returns to live after 60 seconds without interaction. Set `kioskReturn` to change the delay in seconds (2–600).
- **Failure reload.** If the page fails to start or stops drawing, it reloads after 12 seconds. Set `kioskReload` to change the delay in seconds (1–120).

Example: `/?kiosk=1` or `/?kiosk=1&kioskReturn=45`.

## How the live clock, time zone, and look-back slider work

- **Time zone centering** uses `Intl.DateTimeFormat().resolvedOptions().timeZone` and the time zone's current UTC offset. For example, `America/New_York` in December is UTC-5, so the map centers at longitude -75°; `Asia/Kolkata` is UTC+5:30, so it centers at 82.5°E. The home view keeps the whole world in frame.
- **Live mode** sets the simulated time to the real `Date.now()`. The sun position (declination and subsolar longitude) is calculated from that real timestamp each frame, so the day/night terminator and SUN marker are actual for the current moment.
- **Local card and countdown** use the viewed UTC moment. In live mode they move forward with the real clock; in preview or look-back they show that moment. The launch banner appears only near the start of 25 December UTC.
- **Slider window** is a rolling 24 hours ending at now. Position `100%` (far right) is live now; position `0%` is 24 hours ago. Dragging the slider sets the simulated timestamp to that past moment, and the terminator and SUN marker update to the actual sun position for that timestamp.
- **Christmas gate** checks whether the viewed timestamp falls on 25 December in UTC. Only then are Santa's position, trail, sparkles, and callouts drawn. The route position uses the UTC time of day, so the same 24-hour route runs once during Christmas night.
- **Date preview** (`?date=YYYY-MM-DD`) anchors the 24-hour window at the preview moment instead of the real clock. Dragging the slider then looks back 24 hours from that preview moment. **Go live** leaves preview mode and returns to the real clock.
- **Go live** resets the simulated time to now, puts the slider at the far right, and hides the button again.
- **60× demo** starts at 25 December 00:00 UTC and advances the viewed time 60 seconds for every real second. It cancels when you click the compass star again, press **Go live**, move the slider, or step the time with the keyboard. When the 24-hour trek ends, the page returns to now.
- **Callouts** stay for 20 minutes of simulated time so dense clusters remain readable, then fade out.

## Route data and year-2000 basis

Foreign stops are chosen from countries with substantial Christian populations in year-2000-era records. The selection uses Christian shares from the CIA World Factbook 2000 and census entries collected by ARDA, with absolute population context from Pew Research's Global Christianity tables and the World Christian Encyclopedia (2nd edition, 2001, mid-2000 data). Percentages are mostly nominal affiliation, and there is no single consistent year-2000 global absolute series, so the stop list is a representative selection rather than a formal census ranking. It includes both majority-Christian countries and countries with smaller Christian shares but large Christian populations, such as China, India, Indonesia, Nigeria, Ethiopia, Egypt, Russia, the Philippines, and Brazil.

The route adds Greenland (Nuuk and Sisimiut), Christian heartlands and major cities across India (Kerala, Goa, the Northeast, Tamil Nadu, and major cities), China (including Wenzhou, Fuzhou, Shantou, Macau, and inland centres), the Middle East (Egypt, the Levant, Iraq, Iran, the Gulf, Turkey, and Cyprus), Africa (including Nigeria, DRC, Ethiopia, Kenya, Uganda, Tanzania, South Africa, Sierra Leone, and Indian Ocean islands), and Asia (Indonesia, Philippines, Malaysia, Sri Lanka, Myanmar, Pakistan, Central Asia, Korea, Japan, and Taiwan). Pacific island nations are included too.

Within North America the route visits every U.S. state plus Washington, D.C., every Canadian province and territory, and every Mexican state plus Mexico City. Multiple stops are included in tightly known areas such as Florida, Georgia, Texas, and California. Only 107 major cities carry callout cards; the rest are trail stops. Local arrival times on cards use the city's IANA time zone for its latest visit in the rolling 24-hour window.

Sources: [CIA World Factbook 2000](https://worldfactbookarchive.org/archive/v457/topic/Religions?edition=2000), [Pew Research Global Christianity](https://www.pewresearch.org/religion/2011/12/19/table-christian-population-as-percentages-of-total-population-by-country/), [ARDA](https://www.thearda.com/world-religion/national-profiles?u=31c), [World Christian Encyclopedia 2001 summary](https://www.bible.ca/global-religion-statistics-world-christian-encyclopedia.htm).

## Make it yours

- **Stops and times:** edit [`src/data/route-stops-a.js`](src/data/route-stops-a.js) and [`src/data/route-stops-b.js`](src/data/route-stops-b.js); [`src/data/cities.js`](src/data/cities.js) combines them in order. Each entry is `[name, region, latitude, longitude, UTC arrival "HH:MM", IANA time zone, highlight, admin]`. Set `highlight` to `true` for a major city callout, or `false` to only bend the golden trail. `admin` is an ISO-style code (`US-FL`, `CA-ON`, `MX-JAL`, and so on). Keep times strictly increasing, start at `00:00`, and end at `24:00`.
- **Christmas window:** [`src/lib/route.js`](src/lib/route.js) has `isChristmasNight(ms)`. Change that function if you want a different date window.
- **Time zone centering:** [`src/lib/timezone.js`](src/lib/timezone.js) reads the browser time zone and converts its offset to the home longitude.
- **Colors and HUD:** edit CSS variables at the top of [`src/styles.css`](src/styles.css).
- **Earth look:** the shader in [`src/map/earth.js`](src/map/earth.js) controls daylight, city-light strength, clouds, twilight, and glint; [`src/lib/astro.js`](src/lib/astro.js) calculates the sun position.
- **Satellite clouds:** [`src/lib/satellite-clouds.js`](src/lib/satellite-clouds.js) fetches the latest NOAA GMGSI mosaic and converts it to a cloud mask. Change the brightness thresholds there, or the 5-minute check interval in [`src/lib/cloud-layer.js`](src/lib/cloud-layer.js). The built-in fallback clouds are generated by [`scripts/prepare-assets.mjs`](scripts/prepare-assets.mjs).
- **Trail, sparkles, and SUN marker:** [`src/map/overlay.js`](src/map/overlay.js).
- **Callout placement:** [`src/ui/labels.js`](src/ui/labels.js).
- **Source imagery:** edit [`scripts/prepare-assets.mjs`](scripts/prepare-assets.mjs). Keep the day, lights, fallback clouds, and water images at a 2:1 power-of-two size for WebGL mipmaps. You can also replace the generated files in `public/assets/` after running `npm run assets`.

## Project layout

```text
index.html                    16:9 stage and HUD markup
src/main.js                   state, look-back, camera, time zone, HUD wiring
src/styles.css                visual system and animations
src/data/cities.js            combines the two route data chunks
src/data/route-stops-a.js     stops 1-253 (Europe, Americas, Pacific, Indonesia)
src/data/route-stops-b.js     stops 254-506 (Asia, Middle East, Europe, Africa, North Pole)
src/lib/route.js              great-circle segments, schedule, rolling-window helpers, Christmas gate, 1-hour trail window
src/lib/timezone.js           browser time zone and home longitude
src/lib/astro.js              solar position for the terminator and SUN marker
src/lib/satellite-clouds.js   NOAA GMGSI satellite cloud fetch and cloud-mask conversion
src/lib/cloud-layer.js        live cloud refresh, live-only visibility, cloud toggle
src/lib/countdown.js          countdown text helpers
src/lib/local-guide.js        nearest highlighted stop and local arrival plan
src/lib/launch-moment.js      short launch banner at the start of Christmas night
src/lib/kiosk-mode.js         wake lock, hidden cursor, return to live, failure reload
src/lib/demo-trek.js          60x demo transport for the Christmas trek
src/lib/geo.js                spherical math and map projection
src/map/earth.js              WebGL Earth shader
src/map/overlay.js            borders, trail, sparkles, SUN marker, ring pulses, Santa glow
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

- **Earth day, night, fallback cloud, and water imagery:** downloaded at build time from the public examples in [three-globe](https://github.com/vasturiano/three-globe) (`example/img` and `example/clouds`), which use NASA imagery. NASA imagery is generally not copyrighted. The city-lights layer (`earth-lights.jpg`) and fallback cloud density layer (`earth-clouds.jpg`) are derived during asset preparation.
- **Live satellite clouds:** NOAA/NESDIS Global Mosaic of Geostationary Satellite Imagery (GMGSI) longwave-infrared mosaic, served by [NOAA nowCOAST](https://nowcoast.noaa.gov/), public domain. The app requests the current hourly frame directly from the NOAA WMS at runtime and shows it only in live view.
- **Country borders:** [Natural Earth](https://www.naturalearthdata.com/) 1:50m admin-0 countries, public domain, simplified for web display.
- **Fonts:** [Sora](https://fonts.google.com/specimen/Sora) and [DM Mono](https://fonts.google.com/specimen/DM+Mono), both under the SIL Open Font License 1.1. The prep step downloads the license texts into `src/assets/fonts/`.
- **Code:** MIT, see [`LICENSE`](LICENSE).

## License

MIT © 2026 N4ZXI
