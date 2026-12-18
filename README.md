# Santa Tracker — North Pole Flight Command

A modern, realistic **16:9 Santa tracker** made for a TV, projector, or big monitor. It shows a satellite-style Earth centered on the viewer's time zone, a live day/night terminator tied to the real clock, a small **SUN** marker at the point where the sun is at high noon, warm city lights, and a golden sparkle trail that fades within one hour. Santa and his sleigh are visible only during the global Christmas Day flight.

**Live site:** <https://n4zxi.github.io/santa-tracker/>

> **Entertainment only.** This is a fictional simulation, not a real tracking service. It is not affiliated with NORAD, U.S. Northern Command, Google, or any other tracker. The route, arrival times, gift counter, and local-time schedule are invented for fun.

## Time zone, live daylight, and SUN marker

- **Your time zone is centered by default.** On load the page reads the browser's IANA time zone, for example `America/New_York`, converts its current UTC offset to a central longitude, and centers the world map there. The whole world stays visible at the default zoom, so the map is centered on your clock band without cutting off the rest of the planet.
- **Live day/night terminator.** The sun position is calculated from the real UTC timestamp for the moment you are viewing. The terminator moves over the map accurately while the map stays centered on your time zone. Dragging the map or zooming does not change the sun position.
- **SUN marker.** A small sun icon with a **SUN** label sits at the subsolar point: the latitude and longitude where the sun is directly overhead at high noon. It moves westward through the day as the Earth turns.
- **Live by default.** The page opens at now. The **UTC time** in the dock and the **UTC now** clock at top right agree in live mode.
- **Look-back slider.** The slim slider at the bottom sits at the far right for **now / live**. Drag it left to look back up to 26 hours. The map stays the main focus; there is no play button, speed control, or video-style transport. The slider is only a way to inspect the past window.
- **Go live.** When you look back, the gold **Go live** button appears at the top right. Press it to return to now at the far right. `L` does the same, and `Home` jumps 26 hours back.
- **Preview a date.** Use `?date=YYYY-MM-DD` to preview a UTC date, optionally with `?t=HH:MM` to pick a time. The slider then looks back 26 hours from that preview moment. For example, `/?date=2026-12-24&t=23:32` opens Christmas Day at Lagos, and `/?date=2026-12-24&t=10:00` opens the start of the flight at UTC+14.

## Christmas Day around the world

- **Santa flies for one 26-hour Christmas window:** 24 December, 10:00 UTC to 25 December, 12:00 UTC. Santa leaves the North Pole at 00:00 on 25 December in UTC+14 (the Line Islands in Kiribati) and flies 20 minutes to Kiritimati (Christmas Island). He then sweeps west one time zone per hour. After the last stop at Pago Pago, he flies home to the North Pole and arrives at 00:00 on 25 December in UTC-12.
- **Every stop is reached on 25 December in local time.** The route first flies from the North Pole to Kiritimati, Kiribati (UTC+14), arriving at 00:20 local time. It then visits each community just after midnight as Christmas Day starts in its time zone. The last community stop is Pago Pago (UTC-11) at local midnight. The route ends at the North Pole at 26:00.
- **Outside that window Santa rests.** No sleigh marker, golden trail, sparkles, arrival pulses, or city callouts appear. The status card shows **Resting**, the North Pole, and the next Christmas flight. The daylight map, time-zone centering, city lights, and SUN marker keep working all year.
- **Looking back across Christmas.** The slider covers the last 26 hours. After the flight, you can pull the slider back to see Santa where he was at that past moment. When the viewed moment is outside the Christmas window, Santa is hidden again.

## What is in the app

- **16:9 stage** that scales to any screen and letterboxes cleanly on other shapes. Fullscreen button included.
- **Realistic Earth** — NASA Blue Marble satellite imagery, current clouds, ocean sun glint, and soft country borders. Base imagery is prepared locally at build time; there is no map API key.
- **Current satellite clouds, live view only** — the cloud layer comes from the latest hourly NOAA/NESDIS GMGSI global longwave-infrared mosaic (via NOAA nowCOAST), not a fixed texture. Each frame is converted to a cloud mask, so the weather matches satellite imagery. The app checks NOAA every 5 minutes and loads a newer frame as real time moves forward. NOAA's global mosaic itself updates hourly, so cloud cover changes hourly, not every 5 minutes. Cloud cover is shown only while live; looking back with the slider or previewing another time hides it. The legend shows the actual satellite frame UTC time while live. A cloud button in the map tools turns current cloud cover on or off in live view and remembers the choice. GMGSI coverage is roughly 60°N–60°S with typical latency of 2–3 hours. If NOAA is unreachable in live view, the built-in fallback cloud layer is shown.
- **Christmas countdown and launch moment** — while Santa rests, the status card counts down to 25 December, 00:00 UTC+14 (24 December, 10:00 UTC). When the viewed time is at the start of the Christmas flight, a short golden **Santa has launched!** banner appears.
- **Hidden 60× demo** — click the compass star in the top-left corner to play the full Christmas trek from 25 December 00:00 UTC+14 (24 December, 10:00 UTC) at 60 times normal speed. A full trek takes 26 minutes. Santa's arrival at the North Pole stays on screen for a few seconds before the page returns to now. Click the star again to cancel and return to now, or press **Go live**.
- **Unattended big-screen mode** — add `?kiosk=1` to keep the screen awake, hide the cursor, return to live after a delay, and reload after a failure. See [Unattended big-screen mode](#unattended-big-screen-mode).
- **Day/night terminator** — calculated from the sun's position for the viewed UTC timestamp, with a warm twilight band and a twilight-to-night blend.
- **SUN marker** — a small golden sun icon and label at the subsolar point (high noon).
- **City lights** — a night-lights layer derived from NASA night imagery. Dense areas (Europe, US East, India, East Asia) glow the brightest, and the lights twinkle gently. Lights stay bright on the night side and appear only as a faint warm hint in daylight.
- **Golden sparkle trail** — great-circle legs from stop to stop, a glowing gold core, a dark contrast underlay, and animated four-point sparkles. The tail fades over one hour and never stays longer than that.
- **507 stops** — a 26-hour route that launches from the North Pole, flies to Kiritimati in Kiribati (UTC+14), and touches all 50 U.S. states plus Washington, D.C., all 13 Canadian provinces and territories, all 32 Mexican states and Mexico City, and dense sweeps of South America, the Caribbean, Central America, Europe, Africa, Asia, and Oceania. It includes Greenland, wide coverage of India, China, the Middle East, and Africa, and Pacific island nations with known Christian populations.
- **City callouts** — **108 major, well-known cities** get a highlight card. Names pop in when Santa arrives, show the local arrival time, and fade out after he leaves. A collision solver keeps tight groups readable (for example Atlanta, Valdosta, Tampa, Orlando, and Miami). Minor stops still shape the golden trail and update the HUD, but have no callout or city pin.
- **Mission HUD** — when Santa is flying: latest delivery, next stop with countdown, estimated gifts delivered, estimated houses visited, UTC time for the viewed moment, and your local clock. The gift and house counters follow each stop's population. Homes are delivered during a 90-second window at each stop, so the numbers stay still on long legs over water. After the last delivery, the status reads **Flying home** while Santa returns to the North Pole. When Santa is resting: a clear resting status and next flight time.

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
| Look back up to 26 hours | Click or drag the slim bottom slider to the left; far right is now |
| Return to live now | Gold **Go live** button, or `L` |
| Start or cancel the 60× demo | Click the compass star in the top-left corner |
| Jump 26 hours back | `Home` (in a date preview, jumps 26 hours before the preview moment) |
| Step time | `←` / `→` = 5 minutes, `Shift` + arrows = 30 minutes |
| See a highlighted stop on the timeline | Hover a city tick |
| Pan the map | Drag. This switches to free look and turns off Follow Santa |
| Zoom | Mouse wheel, pinch, double-click, or the `+` / `−` buttons |
| Home view (your time zone) | Globe button |
| Follow Santa | Follow button (crosshair); available while Santa is flying at Christmas |
| Show or hide cloud cover | Cloud button in the map tools (live view only); the choice is saved on this device |
| Fullscreen | Button in the top-right corner, or `F` |

With Follow Santa on during the Christmas flight, the camera keeps the sleigh near the center and follows him west around the world, including across the International Date Line. Zoom in to make the camera center more tightly on his latitude. Press the globe button to return to the home view centered on your time zone.

## Preview a moment with URL parameters

Useful while refining the look, testing the Christmas flight, or setting up a big-screen display:

| Parameter | Example | Meaning |
| --- | --- | --- |
| `t` | `?t=05:55` | Open at the most recent occurrence of that UTC time within the last 24 hours (`HH:MM` or `HH:MM:SS`) |
| `date` | `?date=2026-12-24&t=23:32` | Preview that UTC date, anchored at the given time (or the current UTC time of day if `t` is omitted) |
| `zoom` | `&zoom=2.6` | Initial zoom, from `1` to `7` |
| `follow` | `&follow=1` | Start by following Santa instead of the home time-zone view |
| `live` | `?live=1` | Force live mode, ignoring `t` and `date` |
| `kiosk` | `?kiosk=1` | Unattended big-screen mode: keep the screen awake, hide the cursor, return to live, and reload after a failure |
| `kioskReturn` | `&kioskReturn=45` | Seconds away from live before kiosk mode returns to live (2–600, default 60) |
| `kioskReload` | `&kioskReload=10` | Seconds to wait before kiosk mode reloads after a failure (1–120, default 12) |

Examples:

- `/` — live now, with the actual current day/night terminator, map centered on your time zone, and the slider at the far right
- `/?date=2026-12-24&t=10:00` — preview the launch in UTC+14 and see the launch banner
- `/?date=2026-12-24&t=23:32` — preview Christmas Day at Lagos and West Africa
- `/?date=2026-12-24&t=16:44` — preview Christmas Day at Wenzhou and eastern China
- `/?date=2026-12-24&t=18:44&zoom=2.2` — preview Kochi and southern India
- `/?date=2026-12-24&t=20:30&zoom=1.8` — preview Tehran and the Middle East
- `/?date=2026-12-25&t=02:00&zoom=2` — preview Nuuk, Greenland
- `/?date=2026-12-24&t=22:56` — preview Cape Town and South Africa
- `/?t=05:30&zoom=1.6` — look back to Miami and Havana if that time is within the last 24 hours; on other dates Santa is resting
- `/?kiosk=1` — unattended big-screen mode with the screen kept awake and the cursor hidden
- `/?date=2026-12-25&t=00:10` — preview Christmas morning in London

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
- **Countdown** uses the viewed UTC moment. In live mode it moves forward with the real clock; in preview or look-back it shows that moment. The launch banner appears only near the start of the Christmas flight (24 December, 10:00 UTC).
- **Slider window** is a rolling 26 hours ending at now. Position `100%` (far right) is live now; position `0%` is 26 hours ago. Dragging the slider sets the simulated timestamp to that past moment, and the terminator and SUN marker update to the actual sun position for that timestamp.
- **Christmas gate** checks whether the viewed timestamp falls in the 26-hour Christmas window (24 December, 10:00 UTC to 25 December, 12:00 UTC). Only then are Santa's position, trail, sparkles, and callouts drawn. The route position uses elapsed time from launch, so the 26-hour route runs once during Christmas Day around the world.
- **Date preview** (`?date=YYYY-MM-DD`) anchors the 26-hour look-back window at the preview moment instead of the real clock. Dragging the slider then looks back 26 hours from that preview moment. **Go live** leaves preview mode and returns to the real clock.
- **Go live** resets the simulated time to now, puts the slider at the far right, and hides the button again.
- **60× demo** starts at 25 December, 00:00 UTC+14 (24 December, 10:00 UTC) and advances the viewed time 60 seconds for every real second. It cancels when you click the compass star again, press **Go live**, move the slider, or step the time with the keyboard. When the 26-hour trek ends, the page returns to now after a short hold on Santa's arrival.
- **Callouts** stay for 20 minutes of simulated time so dense clusters remain readable, then fade out.
- **Delivery counters** use each stop's estimated population from `src/data/stop-populations.js`. Homes are delivered during the 90 seconds after Santa reaches a stop, and gifts follow at 2.45 gifts per home. The totals are the sum of the visited stops, so the numbers rise at communities and stay steady over long legs and open water. When the last delivery finishes, Santa flies home to the North Pole and the finale shows his arrival.

## Route data and year-2000 basis

Foreign stops are chosen from countries with substantial Christian populations in year-2000-era records. The selection uses Christian shares from the CIA World Factbook 2000 and census entries collected by ARDA, with absolute population context from Pew Research's Global Christianity tables and the World Christian Encyclopedia (2nd edition, 2001, mid-2000 data). Percentages are mostly nominal affiliation, and there is no single consistent year-2000 global absolute series, so the stop list is a representative selection rather than a formal census ranking. It includes both majority-Christian countries and countries with smaller Christian shares but large Christian populations, such as China, India, Indonesia, Nigeria, Ethiopia, Egypt, Russia, the Philippines, and Brazil.

The route adds Greenland (Nuuk and Sisimiut), Christian heartlands and major cities across India (Kerala, Goa, the Northeast, Tamil Nadu, and major cities), China (including Wenzhou, Fuzhou, Shantou, Macau, and inland centres), the Middle East (Egypt, the Levant, Iraq, Iran, the Gulf, Turkey, and Cyprus), Africa (including Nigeria, DRC, Ethiopia, Kenya, Uganda, Tanzania, South Africa, Sierra Leone, and Indian Ocean islands), and Asia (Indonesia, Philippines, Malaysia, Sri Lanka, Myanmar, Pakistan, Central Asia, Korea, Japan, and Taiwan). Pacific island nations are included too.

Within North America the route visits every U.S. state plus Washington, D.C., every Canadian province and territory, and every Mexican state plus Mexico City. Multiple stops are included in tightly known areas such as Florida, Georgia, Texas, and California. Only 108 major cities carry callout cards; the rest are trail stops. Local arrival times on cards use the city's IANA time zone for its visit on the 26-hour route.

City population estimates for the delivery counters come from GeoNames `cities500` (CC BY 4.0). Each stop gets households at about four people per home. Kiritimati uses 7,369 people and about 1,250 homes from the 2020 Kiribati census. The North Pole has no homes and is the launch point and finish marker only.

Sources: [CIA World Factbook 2000](https://worldfactbookarchive.org/archive/v457/topic/Religions?edition=2000), [Pew Research Global Christianity](https://www.pewresearch.org/religion/2011/12/19/table-christian-population-as-percentages-of-total-population-by-country/), [ARDA](https://www.thearda.com/world-religion/national-profiles?u=31c), [World Christian Encyclopedia 2001 summary](https://www.bible.ca/global-religion-statistics-world-christian-encyclopedia.htm).

## Make it yours

- **Stops and schedule:** edit the place list in [`src/data/route-stops-a.js`](src/data/route-stops-a.js) and [`src/data/route-stops-b.js`](src/data/route-stops-b.js). Each entry is `[name, region, latitude, longitude, time, IANA time zone, highlight, admin]`. The `time` column is kept for reference only. [`src/data/cities.js`](src/data/cities.js) sorts the stops west by UTC offset, adds Kiritimati (UTC+14), and assigns arrival times across the 26-hour route so every stop falls on 25 December in its own time zone. Each stop also needs an entry in [`src/data/stop-populations.js`](src/data/stop-populations.js), keyed `Name|Admin`, for its delivery weight. Set `highlight` to `true` for a major city callout, or `false` to only bend the golden trail. `admin` is an ISO-style code (`US-FL`, `CA-ON`, `MX-JAL`, and so on).
- **Christmas window:** [`src/lib/route.js`](src/lib/route.js) has `routeStartForYear(year)` and `routeEndForYear(year)`. `isChristmasNight(ms)` checks that 26-hour window. Change those functions if you want a different date window.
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
src/data/cities.js            combines the stop list and builds the 26-hour Christmas Day schedule
src/data/stop-populations.js   city population estimates for delivery weighting
src/data/route-stops-a.js     source stops 1-253 (Europe, Americas, Pacific, Indonesia)
src/data/route-stops-b.js     source stops 254-506 (Asia, Middle East, Europe, Africa, North Pole)
src/lib/route.js              great-circle segments, 26-hour timing helpers, look-back helpers, Christmas gate, 1-hour trail window
src/lib/timezone.js           browser time zone and home longitude
src/lib/astro.js              solar position for the terminator and SUN marker
src/lib/satellite-clouds.js   NOAA GMGSI satellite cloud fetch and cloud-mask conversion
src/lib/cloud-layer.js        live cloud refresh, live-only visibility, cloud toggle
src/lib/countdown.js          countdown text helpers
src/lib/launch-moment.js      short launch banner at the start of the Christmas flight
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
- **City population data:** [GeoNames](https://www.geonames.org/) `cities500` (CC BY 4.0), with Kiritimati from the 2020 Kiribati Population and Housing Census.
- **Fonts:** [Sora](https://fonts.google.com/specimen/Sora) and [DM Mono](https://fonts.google.com/specimen/DM+Mono), both under the SIL Open Font License 1.1. The prep step downloads the license texts into `src/assets/fonts/`.
- **Code:** MIT, see [`LICENSE`](LICENSE).

## License

MIT © 2026 N4ZXI
