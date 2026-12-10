import { useCallback, useEffect, useMemo, useState } from 'react'
import { getHealth } from './api.js'
import Air from './components/Air.jsx'
import Footer from './components/Footer.jsx'
import Globe from './components/Globe.jsx'
import Forecast from './components/Forecast.jsx'
import Header from './components/Header.jsx'
import Hero from './components/Hero.jsx'
import Places from './components/Places.jsx'
import PlaceTabs from './components/PlaceTabs.jsx'
import Readings from './components/Readings.jsx'
import { useNow } from './hooks/useNow.js'
import { usePlace } from './hooks/usePlace.js'
import { useGlances, usePlaces } from './hooks/usePlaces.js'
import { useStored } from './hooks/useStored.js'
import { useWeather } from './hooks/useWeather.js'
import { temp } from './lib/format.js'
import { announceReady, framed, onShown } from './lib/frame.js'
import { cleanPlace, samePlace, timeName } from './lib/place.js'
import { readSky } from './lib/sky.js'
import { write } from './lib/storage.js'
import { css, skyColours } from './sky/palette.js'

const RECENT_MAX = 5
const SKY_WAIT_MS = 400 // how long a framed dashboard waits for its sky before saying it is drawn
const LOOK = 'weather.look'

/** Fahrenheit for visitors whose browser is set to American English; Celsius for everyone else. */
function unitsForVisitor() {
  try {
    return /-US$/i.test(navigator.language) ? 'imperial' : 'metric'
  } catch {
    return 'metric'
  }
}

export default function App() {
  const [storedUnits, setUnits] = useStored('weather.units', unitsForVisitor)
  const units = storedUnits === 'imperial' ? 'imperial' : 'metric'
  const [storedRecent, setRecent] = useStored('weather.recent', [])
  const recent = useMemo(() => (Array.isArray(storedRecent) ? storedRecent.map(cleanPlace).filter(Boolean).slice(0, RECENT_MAX) : []), [storedRecent])
  const [storedMotion, setMotion] = useStored('weather.sky', 'moving')
  const moving = storedMotion !== 'paused'

  // Inside another page, that page says when the dashboard is in front of the visitor and when it is put away.
  const [onShow, setOnShow] = useState(true)
  useEffect(() => (framed ? onShown(setOnShow) : undefined), [])

  const { place, choose } = usePlace()
  const weather = useWeather(place, onShow)
  const now = useNow()

  // What the server can do: is the weather a sample, and is there a database to save places in?
  const [health, setHealth] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then(setHealth)
      .catch(() => {})
    return () => controller.abort()
  }, [])
  const canSave = health?.database === 'ok'

  const saved = usePlaces(canSave)
  const glances = useGlances(saved.places)
  const [saving, setSaving] = useState(false)
  const [saveProblem, setSaveProblem] = useState('')

  // While the next place is on its way, the last one stays on screen (dimmed) so nothing blinks away.
  const view = weather.data ? { place, data: weather.data } : !weather.error && weather.last ? weather.last : null
  const pending = Boolean(view) && !weather.data
  const shown = view?.place ?? place

  // The page takes its colours from the sky at the place on screen: the kind of weather, and how high
  // the sun is there. Until there is weather it keeps the sky this browser saw last (index.html).
  const [firstTheme] = useState(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  const live = view ? readSky(view.data, now) : null
  const theme = live ? live.theme : firstTheme
  const sky = live?.sky
  const height = live ? Math.round(live.elevation * 4) / 4 : null // the colours follow the sun in quarter degrees
  const look = useMemo(() => {
    if (!sky || height === null) return null
    const colours = skyColours(sky, height)
    return { top: css(colours.top), mid: css(colours.mid), low: css(colours.low), ground: css(colours.ground), b1: css(colours.bands[0]), b2: css(colours.bands[1]), b3: css(colours.bands[2]) }
  }, [sky, height])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    if (!look) return
    const names = { top: '--sky-top', mid: '--sky-mid', low: '--sky-low', ground: '--sky-ground', b1: '--sky-band-1', b2: '--sky-band-2', b3: '--sky-band-3' }
    for (const [key, name] of Object.entries(names)) root.style.setProperty(name, look[key])
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look.top)
    write(LOOK, { theme, ...look })
  }, [look, theme])

  // Shown inside another page? Tell it once there is something to see: the weather with its sky, or why
  // there is none. The sky is not waited for long: a browser may give no frames to a page that is loaded
  // but not yet on show, and then the sky is drawn the moment the page is.
  const drawn = Boolean(view) || Boolean(weather.error)
  const [skyDrawn, setSkyDrawn] = useState(false)
  const onSkyDrawn = useCallback(() => setSkyDrawn(true), [])
  const whole = drawn && (skyDrawn || !view)
  useEffect(() => {
    if (!framed || !drawn) return undefined
    if (whole) {
      announceReady()
      return undefined
    }
    const timer = setTimeout(announceReady, SKY_WAIT_MS)
    return () => clearTimeout(timer)
  }, [drawn, whole])

  const title = view ? `${view.place.name} ${temp(view.data.now.temp, units)} – Weather Dashboard` : 'Weather Dashboard'
  useEffect(() => {
    document.title = title
  }, [title])

  const open = useCallback(
    (next) => {
      setSaveProblem('')
      choose(next)
    },
    [choose],
  )

  // A place found by searching is also kept in "recent places", newest first.
  const pick = useCallback(
    (next) => {
      const clean = cleanPlace(next)
      if (!clean) return
      open(clean)
      setRecent((list) => [clean, ...(Array.isArray(list) ? list : []).filter((item) => !samePlace(cleanPlace(item), clean))].slice(0, RECENT_MAX))
    },
    [open, setRecent],
  )

  // Opening a place from the list at the foot of the page goes back up to it.
  const openFromList = useCallback(
    (next) => {
      open(next)
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      document.getElementById('place-name')?.focus({ preventScroll: true })
    },
    [open],
  )

  const savedHere = Boolean(view) && saved.places.some((item) => samePlace(item, view.place))
  const save = async () => {
    setSaving(true)
    setSaveProblem('')
    try {
      await saved.save(view.place)
    } catch (error) {
      if (error.code !== 'already_saved') setSaveProblem(error.message)
    } finally {
      setSaving(false)
    }
  }

  const sample = Boolean(health?.sample || view?.data.sample)

  return (
    <>
      <a className="skip" href="#forecast">
        Skip to the forecast
      </a>

      <Header units={units} onUnits={setUnits} onPick={pick} recent={recent} onClearRecent={() => setRecent([])} sample={sample} places={canSave} />

      <main>
        <div className="hero-screen">
          <Hero
            place={shown}
            next={pending ? place : null}
            data={view?.data ?? null}
            error={weather.error}
            pending={pending}
            units={units}
            now={now}
            saved={savedHere}
            canSave={canSave && saved.status === 'ready'}
            saving={saving}
            saveProblem={saveProblem}
            onSave={save}
            onRetry={weather.reload}
            sample={sample}
            moving={moving}
            shown={onShow}
            onMoving={(value) => setMotion(value ? 'moving' : 'paused')}
            onSkyDrawn={onSkyDrawn}
            tabs={<PlaceTabs places={saved.places} glances={glances} current={shown} units={units} onPick={open} />}
          />
          {view && <Readings data={view.data} units={units} />}
        </div>

        {view && (
          <div className={pending ? 'pending' : undefined} aria-busy={pending}>
            <Forecast key={`${view.data.place.lat},${view.data.place.lon}`} data={view.data} units={units} theme={theme} clockName={timeName(view.place)} sample={sample} />
            <Air air={view.data.air} />
          </div>
        )}

        {canSave && <Places places={saved.places} glances={glances} units={units} now={now} current={shown} status={saved.status} onOpen={openFromList} onRename={saved.rename} onRemove={saved.remove} onReload={saved.reload} />}

        <Globe place={shown} units={units} now={now} shown={onShow} settled={drawn} onOpen={pick} />
      </main>

      <Footer data={view?.data ?? null} sample={sample} database={health?.database ?? null} clockName={timeName(view?.place)} />
    </>
  )
}
