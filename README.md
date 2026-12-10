# Weather Dashboard

Live weather for any place on Earth, under a sky drawn for that place and hour.

**Live site:** https://weather-rahul-jindal.vercel.app

![The dashboard on a clear day in Vancouver: the temperature on the horizon of a blue sky, the sun's path for the day beside it, and six readings underneath](docs/day.png)

*The pictures in this file show the app's sample mode: the "Sample data" label on them means the numbers are made up.*

- **Search any place** and it opens on the current conditions, the sun's path for the day, the next five days and the air quality.
- **The sky is drawn live** in WebGL from the weather and the height of the sun at that place.
- **A globe** to turn and click for the weather at any spot on Earth.
- **The keys stay on the server.** The page only talks to its own API, which is Express on Vercel with MongoDB for saved places.

This is where I first wired a front end to an API and a database, in January 2025. I rebuilt it in November 2026.

Built with React, Vite, Express and MongoDB, on data from OpenWeather.

## What it does

- **Search** for a city as you type, or press Enter to find a landmark, an address or a postal code. "Use my location" opens where you are.
- **A live sky** fills the first screen: its colour comes from the weather and the light at the place, its cloud from the cloud cover reported, drifting the way the wind blows, with rain or snow when it is falling, stars on clear nights and the sun's glow where the sun really is. The temperature stands on the horizon.
- **The sun's path** for today at that place, on a scale that is the same everywhere, with the three twilights under the horizon and the sun where it is right now.
- **Now**: sky, "feels like", wind on a compass, humidity with its dew point, pressure, visibility, cloud cover in eighths of sky, and rain in the last hour.
- **The next five days** in three-hour steps on one chart: each day's weather, high and low; a ribbon of sky that shows day and night, clear and grey; temperature; chance of rain or snow; wind. Point at it, drag across it or use the arrow keys to read any step.
- **Air quality** on OpenWeather's five-step index, with each pollutant's concentration and level.
- **Saved places**: save up to 12, give each a label of your own, delete them. Each shows its weather, its local time and its temperature. They are kept in MongoDB for your browser, with no account.
- **A globe** at the foot of the page. Turn it, click any spot on Earth, and read the weather there; one more click opens that spot's full forecast. It is lit where it is day right now, with a small sun where the sun is overhead. The arrow keys turn it and Enter reads its centre; "Pick a random spot" chooses for you.
- **°C or °F**, remembered between visits.
- The whole page takes its colours from the place on screen, and goes dark when it is night there.

![The next five days: each day's weather over a ribbon of sky, then temperature, rain and wind](docs/forecast.png)

![The same page when it is night at the place](docs/night.png)

![The globe, with a spot picked and its weather beside it](docs/globe.png)

## How it is built

```
browser (React, Vite)  ──  /api  ──  Express  ──  OpenWeather          weather, forecast, air quality, place names
                                        ├──────  OpenStreetMap        landmark and address search (Enter only)
                                        └──────  MongoDB              saved places
```

- The page only ever talks to its own `/api`. The OpenWeather key and the database connection string live on the server and are never sent to the browser.
- One request, `GET /api/weather`, returns everything for a place in one tidy bundle: now, the forecast steps, the days and the air.
- Answers are cached for five minutes, so reloading or sharing a place does not spend more calls on OpenWeather.
- Every input is checked, every error has a code and a sentence, and requests are rate limited.
- The sun's path, sunrise, sunset and the dew point are worked out by the app itself from the place, the date and the readings.
- The sky is one WebGL shader (`src/sky`). Before its first frame it times a few small trial frames, so a slower graphics card gets a smaller picture and a browser drawing in software gets a small still one. It holds still on phones and for anyone who has asked their system for less motion, it can be paused, and where WebGL is missing the page keeps a plain sky painted in CSS.
- White text on the sky always meets WCAG AA: the palette is built that way, the shader holds the part of the sky behind the words to a brightness limit, and the tests check both.
- The globe (`src/globe`) is drawn by [Apache ECharts](https://echarts.apache.org) with ECharts GL, on a map the app draws for itself from Natural Earth's coastlines, so there is no photograph to fetch. Which spot is under the pointer, and where a spot is on the picture, is the app's own arithmetic (`src/globe/geometry.js`). The drawing code is large (about 240 KB compressed, with 45 KB of map), so the page fetches it only when the visitor comes near that part of the page: the page above is no heavier for it. Where WebGL is missing the same map lies flat and works the same way.
- The first weather is asked for by a few lines in `index.html`, while the page's own script is still on its way, so the two waits overlap.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
cp env.example .env      # then open .env and fill it in
npm run dev               # the page on http://localhost:5173
```

`.env` holds two things:

| Name | What it is |
| --- | --- |
| `OPENWEATHER_API_KEY` | Your key from [openweathermap.org](https://home.openweathermap.org/api_keys). The free plan is enough. |
| `MONGODB_URI` | A MongoDB connection string, for saved places. Leave it empty and everything else still works. |

`.env` is ignored by git. Never commit it.

### Without any keys

```bash
npm run sample
```

runs the whole app against a stand-in for OpenWeather, with saved places kept in memory, on
http://localhost:5173. The weather is made up (it suits each place and season, but it is not real) and
the page labels it "Sample data".

## Put it on Vercel

The repository deploys as one Vercel project: the page as static files, the API as one function.

1. In Vercel, choose **Add New**, then **Project**, and import this repository.
2. Under **Environment Variables**, add `OPENWEATHER_API_KEY` with your key. Choose **Deploy**.
3. For saved places, add a database. Choose **Add New**, then **Integration**, search for **MongoDB Atlas** and choose **Install**. Pick the **Free** cluster tier and the **Free** plan, create the cluster, and connect it to this project. That adds `MONGODB_URI` for you.
4. Redeploy, so the new variable takes effect: **Deployments**, the newest one, **Redeploy**.

`/api/health` on your site says what is set up: it reads `"weather":"configured"` and `"database":"ok"` when both are.

### Showing it inside another page

The dashboard may be shown inside another page, such as the project window of a portfolio: `vercel.json`
sends no rule against it. The dashboard has no accounts, so a rule would protect nothing, and it would
leave that window blank. When the dashboard is in a frame it tells the page around it once its first
screen is drawn (`src/lib/frame.js`), so that page can keep a still picture up until then.

Inside a frame the dashboard arrives whole: no entrance, no counting up, and its sky already drawn when
it says it is ready. The page around it may load it ahead of time and keep it loaded, and say when it
is in front of the visitor by sending the frame `{ app: 'weather-dashboard', shown: true }` (or
`false`). While it is put away the dashboard draws nothing and fetches nothing; brought back after ten
minutes or more, it fetches fresh weather.

To allow only pages you name, add this to the `headers` list in `vercel.json` and deploy again:

```json
{ "key": "Content-Security-Policy", "value": "frame-ancestors 'self' https://your-site.example" }
```

## The API

| Request | What it returns |
| --- | --- |
| `GET /api/health` | What is configured. Never any secret. |
| `GET /api/weather?lat=&lon=` | The weather for a point: `place`, `now`, `hours` (three-hour steps), `days`, `air`. |
| `GET /api/weather/glance?at=lat,lon;lat,lon` | Temperature and sky for up to 12 points, for the saved-places row. |
| `GET /api/geo/search?q=` | Towns and cities matching `q`. With `&full=1`, landmarks, addresses and postal codes too. |
| `GET /api/geo/reverse?lat=&lon=` | The nearest named place to a point. |
| `GET /api/geo/near` | Roughly where the visitor is, when the host knows (Vercel does). |
| `GET /api/places` | This browser's saved places. |
| `POST /api/places` | Save a place: `{ name, state, country, lat, lon }`. |
| `PATCH /api/places/:id` | Give a saved place a label: `{ label }`. |
| `DELETE /api/places/:id` | Delete a saved place. |

The four `places` requests carry an `X-Device-Id` header: a random id the browser makes up on its first
visit. It is what keeps one browser's places apart from another's. Errors look like
`{ "error": { "code": "bad_coordinates", "message": "..." } }`.

## Tests

```bash
npm test         # the API end to end, the data shaping, the sun arithmetic, the page's arithmetic, the sky's colours, the globe's arithmetic
npm run lint
```

The tests never reach the network: the API is run in-process against stand-ins for OpenWeather and the
place search. To also run the saved-places tests against a real MongoDB, give them one to use:

```bash
MONGODB_URI_TEST=mongodb://127.0.0.1:27017 npm test
```

## Layout

```
api/index.js        the API as a Vercel function
server/             the Express app: routes, the OpenWeather and place-search clients, cache, validation, stores
shared/             used by both sides: weather kinds, the air quality table, the sun arithmetic
src/                the page: components, hooks, the chart and colour arithmetic, styles
src/sky/            the sky: its palette, the shader, the renderer, the ribbon over the forecast
src/globe/          the globe: its arithmetic, the map it wears, the drawing, and the flat map that stands in without WebGL
tools/              the sample mode
tests/              node --test
```

## Where the numbers come from

- **OpenWeather**: current weather, the 5 day / 3 hour forecast, air pollution and geocoding.
- **OpenStreetMap Nominatim**, for landmarks and addresses, only when a search is submitted and OpenWeather cannot place it, at most once a second, and cached.
- **Worked out here**: the sun's position (the low-precision method of the Astronomical Almanac), so sunrise, sunset, daylight and the light on the page; and the dew point (the Magnus formula).

The globe's coastlines and borders are [Natural Earth](https://www.naturalearthdata.com/)'s 1:110 million
set (public domain), packed by the world-atlas package. It is drawn with Apache ECharts and ECharts GL,
both open source.

The typeface is [Host Grotesk](https://fonts.google.com/specimen/Host+Grotesk) (SIL Open Font License), bundled with the page.

Two things worth knowing about the forecast: it comes in three-hour steps, so a day's high and low are
the highest and lowest of those steps; and "Today" covers what is left of today.

## Author

**Rahul Jindal**, Computer Science and Business Administration at Wilfrid Laurier University. More of my work is at [rahul-jindal.vercel.app](https://rahul-jindal.vercel.app).
