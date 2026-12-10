import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { sunElevation } from '../../shared/sun.js'
import { useCountTo } from '../hooks/useCountTo.js'
import { useGlide } from '../hooks/useGlide.js'
import { useMedia } from '../hooks/useMedia.js'
import { useSunToday } from '../hooks/useSunToday.js'
import { clock, degrees, temp, weekday } from '../lib/format.js'
import { framed } from '../lib/frame.js'
import { regionOf } from '../lib/place.js'
import { clamp } from '../lib/scale.js'
import { DEPTH, sunScales } from '../lib/sunchart.js'
import { skyLook } from '../sky/look.js'
import { Icon, WeatherIcon } from './Icons.jsx'
import SkyCanvas from './SkyCanvas.jsx'
import SunPath, { SunFacts } from './SunPath.jsx'

// The first screen, laid out as the sky it describes. Above the horizon: the sky itself, rendered live
// from the weather (src/sky), with the place, the hour there and the temperature standing on the
// horizon, and beside them the sun on today's path, at its true height. Under the horizon: the three
// twilights, then the ground, with what the sky is doing in words.

const TOP = 28 // pixels of sky above 90°, straight overhead
const ARRIVAL_MS = 1900 // the entrance plays once, then its class comes off

/** "minus 1 degree Celsius": the temperature in words, for a screen reader. */
const spoken = (value, units) => `${value < 0 ? 'minus ' : ''}${Math.abs(value)} ${Math.abs(value) === 1 ? 'degree' : 'degrees'} ${units === 'imperial' ? 'Fahrenheit' : 'Celsius'}`

const FIGURE_FACE = "400 200px 'Host Grotesk Variable'"
const bearings = new Map()

/**
 * How far in from its left edge a character's ink begins, as a share of the type size. The figures all
 * sit in the middle of equal boxes, so a 1 begins further in than a 4; the large temperature is moved
 * left by this much, and its ink starts exactly under the place's name whatever its first figure is.
 */
function leftBearing(char) {
  if (bearings.has(char)) return bearings.get(char)
  try {
    if (!document.fonts.check(FIGURE_FACE)) return 0.06 // the face has not arrived yet: a middling guess, not kept
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.font = FIGURE_FACE
    const bearing = -ctx.measureText(char).actualBoundingBoxLeft / 200
    bearings.set(char, Number.isFinite(bearing) ? bearing : 0.06)
  } catch {
    bearings.set(char, 0.06)
  }
  return bearings.get(char)
}

/**
 * The temperature as one very large number. It counts up when the page opens and runs to a new value
 * when it changes. Inside another page it does not count up: there the dashboard arrives all at once.
 */
function BigTemp({ celsius, units, size }) {
  const target = degrees(celsius, units)
  const value = useCountTo(target, { from: framed ? null : 0 })
  const [, setFaceReady] = useState(false)
  useEffect(() => {
    let live = true
    document.fonts?.ready.then(() => live && setFaceReady(true))
    return () => {
      live = false
    }
  }, [])
  if (value === null) return null
  const first = target < 0 ? '−' : String(Math.abs(target))[0]
  // Read aloud in words; the figures themselves are for the eye.
  return (
    <p className="hero-temp" style={{ fontSize: size ? `${size}px` : undefined, marginLeft: `${-leftBearing(first).toFixed(4)}em` }}>
      <span className="quiet">{spoken(value, units)}</span>
      <span aria-hidden="true" className="hero-figures">
        {value < 0 && <span className="hero-minus">{'−'}</span>}
        {Math.abs(value)}
        <span className="hero-degree">°</span>
      </span>
    </p>
  )
}

/** What to say, and what to offer, when the weather cannot be shown. */
function Problem({ error, onRetry }) {
  const setup = error.code === 'weather_not_configured' || error.code === 'weather_key_rejected' || error.code === 'no_server'
  const title =
    error.code === 'weather_not_configured'
      ? 'The weather is not set up yet'
      : error.code === 'weather_key_rejected'
        ? 'OpenWeather has not accepted this site’s key'
        : error.code === 'no_weather'
          ? 'There is no weather data for this spot'
          : error.code === 'no_server'
            ? 'This page is running without its server'
            : 'The weather could not be fetched'
  return (
    <div className="hero-problem" role="alert">
      <Icon name="alert" size={28} />
      <div>
        <h2>{title}</h2>
        <p>{error.message}</p>
        {!setup && (
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  )
}

/** The sizes the first screen is drawn to, read from the page and kept up to date. */
function useMeasure(air, slot, text) {
  const [box, setBox] = useState(null)
  useLayoutEffect(() => {
    const measure = () => {
      if (!air.current || !slot.current || !text.current) return
      const a = air.current.getBoundingClientRect()
      const s = slot.current.getBoundingClientRect()
      const t = text.current.getBoundingClientRect()
      const next = { airHeight: Math.round(a.height), airWidth: Math.round(a.width), slotLeft: Math.round(s.left - a.left), slotWidth: Math.round(s.width), textBottom: Math.round(t.bottom - a.top), textWidth: Math.round(t.width) }
      setBox((old) => (old && Object.keys(next).every((key) => old[key] === next[key]) ? old : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const element of [air.current, slot.current, text.current]) observer.observe(element)
    document.fonts?.ready.then(measure)
    return () => observer.disconnect()
  }, [air, slot, text])
  return box
}

/**
 * `place` and `data` are what is on screen. While another place is being fetched, they are still the
 * last one (shown dimmed, `pending`) and `next` is the place on its way. `tabs` is the row of saved
 * places. `moving` is whether the visitor lets the sky move; `shown` is false while a page that has the
 * dashboard in a frame has it put away, and then the sky draws nothing, whatever the visitor chose.
 * `onSkyDrawn` hears that the rendered sky is on screen (or that this browser will not draw one).
 */
export default function Hero({ place, next, data, error, pending, units, now, saved, canSave, saving, saveProblem, onSave, onRetry, tabs, sample, moving, shown = true, onMoving, onSkyDrawn }) {
  const stacked = useMedia('(max-width: 719px)')
  const reduced = useMedia('(prefers-reduced-motion: reduce)')
  const still = stacked || reduced // one frame per change on a phone, and for anyone who asks for less motion
  const [skyState, setSkyState] = useState('none') // moving | still | none

  const air = useRef(null)
  const slot = useRef(null)
  const text = useRef(null)
  const box = useMeasure(air, slot, text)

  const lat = data?.place.lat ?? 0
  const lon = data?.place.lon ?? 0
  const offset = data?.place.utcOffset ?? 0
  const sun = useSunToday({ lat, lon, utcOffset: offset, now })
  // When a place opens, the sun runs along today's path from midnight to where it is now. Not for the
  // first place inside another page: there the dashboard arrives all at once.
  const spot = data ? `${lat},${lon}` : 'none'
  const [firstSpot, setFirstSpot] = useState(null)
  if (data && firstSpot === null) setFirstSpot(spot)
  const shownTime = useGlide(now, sun.dayStart, spot, 1100, framed && (firstSpot === null || spot === firstSpot))

  // One degree of the sun's height is the same number of pixels above the horizon and below it, and
  // 90° reaches the top of the sky. The temperature takes the room that is left under the words.
  const perDegree = box ? clamp((box.airHeight - TOP) / (90 + DEPTH), 1.5, 6) : 3.6
  const bands = Math.round(DEPTH * perDegree)
  const horizon = box ? box.airHeight - bands : 0
  const figure = box ? Math.round(clamp(Math.min((horizon - box.textBottom - 28) / 0.7, box.textWidth / 2.3), 84, 320)) : null

  const kind = data?.now.condition.kind
  const sky = data?.now.condition.sky
  const clouds = data?.now.clouds
  const windSpeed = data?.now.wind.speed
  const windFrom = data?.now.wind.deg
  const look = useMemo(() => {
    if (!kind || !box) return null
    const { x } = sunScales({ width: box.slotWidth, horizon, perDegree, dayStart: sun.dayStart })
    const shown = shownTime === now ? sun.elevation : sunElevation(shownTime, lat, lon)
    return skyLook({
      now: { condition: { kind, sky }, clouds, wind: { speed: windSpeed, deg: windFrom } },
      elevation: sun.elevation,
      sun: [box.slotLeft + x(shownTime), horizon - shown * perDegree],
      calm: stacked ? 1 : box.slotLeft / box.airWidth,
      calmTop: 64, // the row of saved places
      lift: stacked ? 0.35 : 1,
      seed: 1 + ((Math.abs(lat * 7.3 + lon * 3.1) * 10) % 40),
    })
  }, [kind, sky, clouds, windSpeed, windFrom, box, horizon, perDegree, sun.dayStart, sun.elevation, shownTime, now, lat, lon, stacked])

  // The entrance plays once, when the first weather arrives. Inside another page there is none.
  const [arrived, setArrived] = useState(framed)
  const has = Boolean(data)
  useEffect(() => {
    if (!has || arrived) return undefined
    const timer = setTimeout(() => setArrived(true), ARRIVAL_MS)
    return () => clearTimeout(timer)
  }, [has, arrived])

  const today = data?.days.find((day) => day.isToday)
  const nowSeconds = Math.floor(now / 1000)
  const region = place ? regionOf(place) : ''
  const name = place ? place.name : 'Finding your place'
  const classes = ['hero', 'on-sky', framed && 'framed', pending && 'pending', !arrived && 'enter'].filter(Boolean).join(' ')

  return (
    <section className={classes} aria-labelledby="place-name">
      <div className="hero-air" ref={air}>
        <div className="hero-sky">
          {data && <SkyCanvas look={look} still={still} paused={!moving} away={!shown} onState={setSkyState} onDrawn={onSkyDrawn} />}
          <div className="wrap hero-grid">
            <div className="hero-bar">
              {tabs}
              {data && skyState === 'moving' && (
                <button type="button" className="sky-pause" aria-pressed={!moving} onClick={() => onMoving(!moving)} title={moving ? 'Pause the moving sky' : 'Let the sky move'}>
                  <Icon name={moving ? 'pause' : 'play'} size={16} />
                  <span className="quiet">{moving ? 'Pause the moving sky' : 'Let the sky move'}</span>
                </button>
              )}
            </div>

            <div className="hero-text" ref={text}>
              <h1 id="place-name" tabIndex={-1}>
                {name.split(' ').map((word, i) => (
                  <Fragment key={`${word}-${i}`}>
                    <span className="rise" style={{ '--i': i }}>
                      <span>{word}</span>
                    </span>{' '}
                  </Fragment>
                ))}
              </h1>
              <p className="hero-where">
                {region && <span>{region}</span>}
                {next ? (
                  <span role="status">Fetching {next.name}…</span>
                ) : (
                  data && (
                    <span className="num">
                      {weekday(nowSeconds, offset)} {clock(nowSeconds, offset)}, local time
                    </span>
                  )
                )}
                {sample && data && (
                  <span>
                    <span className="tag" title="These numbers are made up for a demonstration. They are not real weather.">
                      Sample data
                    </span>
                  </span>
                )}
              </p>
              {error && <Problem error={error} onRetry={onRetry} />}
            </div>

            {data && <BigTemp celsius={data.now.temp} units={units} size={figure} />}

            <div className="hero-slot" ref={slot}>
              {data && box && box.slotWidth > 0 && (
                <SunPath sun={sun} utcOffset={offset} lat={lat} lon={lon} now={now} shownTime={shownTime} width={box.slotWidth} horizon={horizon} perDegree={perDegree} side={stacked ? 'end' : 'start'} />
              )}
            </div>
          </div>
        </div>

        {/* under the horizon: civil, nautical and astronomical twilight, six degrees each */}
        <div className="hero-bands" style={{ height: `${bands}px` }} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>

      <div className="hero-ground">
        <div className="wrap hero-ground-in">
          {data ? (
            <>
              <div className="hero-said">
                <p className="hero-cond">
                  <WeatherIcon kind={data.now.condition.kind} isDay={data.now.condition.isDay} size={32} />
                  {data.now.condition.text}
                </p>
                <p className="hero-more num">
                  Feels like {temp(data.now.feelsLike, units)}.
                  {today && today.steps > 0 && today.min !== today.max && (
                    <>
                      {' '}
                      Rest of today {temp(today.min, units)} to {temp(today.max, units)}.
                    </>
                  )}
                </p>
              </div>
              {canSave && (
                <div className="hero-actions">
                  {saved ? (
                    <span className="hero-saved">
                      <Icon name="saved" size={18} />
                      Saved
                    </span>
                  ) : (
                    <button type="button" className="btn" onClick={onSave} disabled={saving}>
                      <Icon name="save" size={18} />
                      {saving ? 'Saving…' : 'Save place'}
                    </button>
                  )}
                  {saveProblem && (
                    <p className="hero-note" role="alert">
                      {saveProblem}
                    </p>
                  )}
                </div>
              )}
              <SunFacts sun={sun} utcOffset={offset} />
            </>
          ) : (
            !error && (
              <p className="hero-fetching" role="status">
                Fetching the weather…
              </p>
            )
          )}
        </div>
      </div>
    </section>
  )
}
