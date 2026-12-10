import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useMedia } from '../hooks/useMedia.js'
import { useSpot } from '../hooks/useSpot.js'
import { clock, compass, countryName, speed, temp, weekday } from '../lib/format.js'
import { cleanPlace, coordinateName, regionOf } from '../lib/place.js'
import { Icon, WeatherIcon } from './Icons.jsx'

// The globe: turn it, click a spot, read the weather there. It is a large piece of drawing code, so
// it is fetched only when the visitor comes near this part of the page, and the page above it is no
// heavier for having it.

const GlobeStage = lazy(() => import('../globe/GlobeStage.jsx'))
const FlatStage = lazy(() => import('../globe/FlatStage.jsx'))

function canDrawGlobe() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
  } catch {
    return false
  }
}

/** What a picked spot is called, and the place to open for its full forecast (null until its weather is in). */
function naming(spot) {
  const where = coordinateName(spot.lat, spot.lon)
  if (spot.status !== 'ready') return { where, name: '', full: null }
  const name = spot.place?.name || spot.data.place.name || ''
  const full = cleanPlace({ name: name || where, state: spot.place?.state ?? '', country: spot.place?.country || spot.data.place.country || '', lat: spot.lat, lon: spot.lon })
  return { where, name, full }
}

/** The weather at the picked spot, in words and a few figures. */
function Report({ spot, units, now, sample }) {
  const { where, name } = naming(spot)
  if (spot.status === 'reading') {
    return (
      <div className="globe-report">
        <h3 className="num">{where}</h3>
        <p className="globe-wait" role="status">
          Reading the weather…
        </p>
      </div>
    )
  }
  if (spot.status === 'failed') {
    return (
      <div className="globe-report">
        <h3 className="num">{where}</h3>
        <p role="alert">{spot.error?.message || 'The weather could not be fetched for this spot.'}</p>
      </div>
    )
  }

  const { data, place } = spot
  const region = place ? regionOf(place) : countryName(data.place.country)
  const seconds = Math.floor(now / 1000)
  const offset = data.place.utcOffset
  const today = data.days.find((day) => day.isToday)
  const wind = speed(data.now.wind.speed, units)
  return (
    <div className="globe-report">
      <div>
        <h3 className={name ? undefined : 'num'}>{name || (spot.land ? where : 'Open sea')}</h3>
        <p className="globe-where">
          {region && <span>{region}</span>}
          {(name || !spot.land) && <span className="num">{where}</span>}
          {sample && (
            <span>
              <span className="tag" title="These numbers are made up for a demonstration. They are not real weather.">
                Sample data
              </span>
            </span>
          )}
        </p>
      </div>
      <p className="globe-now">
        <span className="globe-temp num">{temp(data.now.temp, units)}</span>
        <span className="globe-sky">
          <WeatherIcon kind={data.now.condition.kind} isDay={data.now.condition.isDay} size={28} />
          {data.now.condition.text}
        </span>
      </p>
      <dl className="globe-facts num">
        <div>
          <dt>Local time</dt>
          <dd>
            {weekday(seconds, offset)} {clock(seconds, offset)}
          </dd>
        </div>
        <div>
          <dt>Feels like</dt>
          <dd>{temp(data.now.feelsLike, units)}</dd>
        </div>
        <div>
          <dt>Wind</dt>
          <dd>
            {wind.value} {wind.unit}
            {wind.value > 0 && compass(data.now.wind.deg) ? `, from the ${compass(data.now.wind.deg).long}` : ''}
          </dd>
        </div>
        <div>
          <dt>Humidity</dt>
          <dd>{data.now.humidity}%</dd>
        </div>
        {today && today.steps > 0 && today.min !== today.max && (
          <div>
            <dt>Rest of today</dt>
            <dd>
              {temp(today.min, units)} to {temp(today.max, units)}
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

/**
 * `place` is the place the page is showing (the globe opens facing it); `shown` is false while a page
 * that has the dashboard in a frame has it put away. `settled` says the page above has its weather (or
 * has said why not): until then the page is short, and this section is near the top without having been
 * scrolled to. `onOpen` is given a place to show in full.
 */
export default function Globe({ place, units, now, shown = true, settled = true, onOpen }) {
  const band = useRef(null)
  const stage = useRef(null)
  const [near, setNear] = useState(false)
  const [flat, setFlat] = useState(() => !canDrawGlobe())
  const [ready, setReady] = useState(false)
  const reduced = useMedia('(prefers-reduced-motion: reduce)')
  const small = useMedia('(max-width: 719px)')
  const [wanted, setWanted] = useState(true) // the visitor's choice: may the globe turn by itself
  const [touched, setTouched] = useState(false) // a hand has been put to it: it stays where it is left
  const { spot, read, again } = useSpot()

  // The drawing code is fetched when this part of the page is within a screen or so of being seen.
  useEffect(() => {
    if (near || !settled) return undefined
    const watched = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '900px 0px' })
    watched.observe(band.current)
    return () => watched.disconnect()
  }, [near, settled])

  const onPick = useCallback((point, land) => read(point, land), [read])
  const onTouch = useCallback(() => setTouched(true), [])
  const onReady = useCallback(() => setReady(true), [])
  const onFail = useCallback(() => {
    setReady(false)
    setFlat(true)
  }, [])

  const canTurn = !flat && !reduced && !small
  const turning = canTurn && wanted && !touched && shown
  const sample = Boolean(spot?.data?.sample)
  const pin = spot ? { lon: spot.lon, lat: spot.lat } : null
  const named = spot ? naming(spot) : null
  const label = spot?.status === 'ready' ? [named.name, temp(spot.data.now.temp, units)].filter(Boolean).join(' ') : ''
  const Stage = flat ? FlatStage : GlobeStage

  // On a phone the globe comes before the report, so that what is picked appears under the finger's
  // work and never pushes the globe away from it; on a wide screen the words are on the left.
  return (
    <section id="globe" ref={band} className="section globe on-dark" aria-labelledby="globe-title">
      <div className="wrap globe-in">
        <div className="globe-head">
          <h2 id="globe-title">Globe</h2>
          <p className="lead">{flat ? 'Click any spot on the map to read the weather there.' : 'Turn it, then click any spot to read the weather there.'}</p>
        </div>

        <div className={flat ? 'globe-stage flat' : 'globe-stage'}>
          {near && (
            <Suspense fallback={null}>
              <Stage ref={stage} lookAt={place ? { lon: place.lon, lat: Math.max(-35, Math.min(45, place.lat)) } : undefined} pin={pin} label={label} turning={turning} still={reduced} now={now} onPick={onPick} onTouch={onTouch} onReady={onReady} onFail={onFail} />
            </Suspense>
          )}
          {!ready && (
            <p className="globe-loading" role="status">
              {near ? 'Loading the globe…' : ''}
            </p>
          )}
          {canTurn && ready && (
            <button type="button" className="globe-pause" aria-pressed={!turning} onClick={() => (turning ? setWanted(false) : (setWanted(true), setTouched(false)))} title={turning ? 'Stop the globe turning' : 'Let the globe turn'}>
              <Icon name={turning ? 'pause' : 'play'} size={16} />
              <span className="quiet">{turning ? 'Stop the globe turning' : 'Let the globe turn'}</span>
            </button>
          )}
          {!flat && ready && <p className="globe-note">Lit where it is day right now.</p>}
        </div>

        <div className="globe-side">
          <div className="globe-read" aria-live="polite">
            {spot && <Report spot={spot} units={units} now={now} sample={sample} />}
          </div>
          <div className="globe-acts">
            {named?.full && (
              <button type="button" className="btn" onClick={() => onOpen(named.full)}>
                Open full forecast
              </button>
            )}
            {spot?.status === 'failed' && (
              <button type="button" className="btn" onClick={again}>
                Try again
              </button>
            )}
            <button type="button" className="btn second" disabled={!ready} onClick={() => stage.current?.random()}>
              Pick a random spot
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
