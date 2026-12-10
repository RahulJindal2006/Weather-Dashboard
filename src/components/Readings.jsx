import { compass, depth, dewPoint, pressure, speed, temp, visibility } from '../lib/format.js'

// The readings behind "now", docked under the sky like a row of instruments: a compass for the wind,
// eighths of sky for the cloud, and plain numbers for the rest.

/** A compass with a needle pointing to where the wind comes from. */
function Compass({ from }) {
  return (
    <svg className="compass" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="18" className="compass-ring" />
      {[0, 90, 180, 270].map((angle) => (
        <line key={angle} x1="22" y1="4" x2="22" y2="8" transform={`rotate(${angle} 22 22)`} className="compass-mark" />
      ))}
      {from !== null && (
        <g className="compass-needle" style={{ transform: `rotate(${from}deg)` }}>
          <path d="M22 6.5l4 9.5h-8z" className="compass-head" />
          <line x1="22" y1="16" x2="22" y2="34" />
        </g>
      )}
    </svg>
  )
}

/** Cloud cover in oktas: eighths of the sky, the unit weather observers use. */
function Oktas({ percent }) {
  const filled = Math.round(percent / 12.5)
  return (
    <span className="oktas" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} className={i < filled ? 'on' : undefined} />
      ))}
    </span>
  )
}

function Reading({ label, value, unit, note, aside, children }) {
  return (
    <div className="reading">
      <dt>{label}</dt>
      <dd>
        <span className="reading-line">
          <span className="reading-value num">
            {value}
            {unit && <small>{unit}</small>}
          </span>
          {aside}
        </span>
        {note && <span className="reading-note num">{note}</span>}
        {children}
      </dd>
    </div>
  )
}

export default function Readings({ data, units }) {
  const { now } = data
  const wind = speed(now.wind.speed, units)
  const gust = now.wind.gust !== null && now.wind.gust > now.wind.speed + 1.5 ? speed(now.wind.gust, units) : null
  const from = compass(now.wind.deg)
  const dew = dewPoint(now.temp, now.humidity)
  // "1012 hPa" and "10 km or more" are shown as a large figure with its unit small beside it.
  const split = (text) => {
    const [figure, ...rest] = text.split(' ')
    return { value: figure, unit: rest.join(' ') }
  }
  const air = split(pressure(now.pressure, units))
  const sight = split(visibility(now.visibility, units))
  const fallen = depth(now.rain + now.snow, units)
  const wet = !fallen ? { value: 'None', unit: '' } : fallen === 'a trace' ? { value: 'Trace', unit: '' } : split(fallen)

  return (
    <section className="readings-band on-sky" aria-labelledby="now-title">
      <div className="wrap">
        <h2 id="now-title" className="quiet">
          Right now
        </h2>
        <dl className="readings">
          <Reading
            label="Wind"
            value={wind.value ?? '–'}
            unit={wind.unit}
            note={[from ? `From the ${from.long}` : null, gust ? `gusts ${gust.value} ${gust.unit}` : null].filter(Boolean).join(', ')}
            aside={<Compass from={now.wind.deg} />}
          />
          <Reading label="Humidity" value={now.humidity ?? '–'} unit="%" note={dew !== null ? `Dew point ${temp(dew, units)}` : ''} />
          <Reading label="Pressure" value={air.value} unit={air.unit} note="At sea level" />
          <Reading label="Visibility" value={sight.value} unit={sight.unit} />
          <Reading label="Cloud cover" value={now.clouds ?? '–'} unit="%">
            {now.clouds !== null && <Oktas percent={now.clouds} />}
          </Reading>
          <Reading label={now.snow > 0 ? 'Snow, last hour' : 'Rain, last hour'} value={wet.value} unit={wet.unit} />
        </dl>
      </div>
    </section>
  )
}
