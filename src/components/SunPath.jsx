import { HORIZON, stretchesAbove, sunElevation } from '../../shared/sun.js'
import { clock, duration } from '../lib/format.js'
import { DEPTH, sunScales } from '../lib/sunchart.js'

// The sun's path over the place today, drawn across the sky it crosses: its height through the 24 hours
// of the local day, on a scale where the top of the sky is straight overhead (90°), so a low winter arc
// looks low and a tropical noon nearly reaches the top. The line carries on under the horizon through
// the three twilights (civil, nautical and astronomical, six degrees each); below them it is night and
// the path is not drawn. All of it is arithmetic on the date and the coordinates (shared/sun.js), not
// something the weather service sends.

const LABELS = 26 // pixels under the twilight bands for the hours
const HOURS = [0, 6, 12, 18, 24]
const GUIDES = [30, 60]
const seconds = (ms) => Math.round(ms / 1000)

/**
 * The diagram. `width` is how far it runs across, `horizon` how far down the horizon is (the height of
 * the sky above it), `perDegree` the pixels to one degree of height. `shownTime` is the moment the sun
 * is drawn at: now, or on its way there while the page opens. `side` is where the height labels go.
 */
export default function SunPath({ sun, utcOffset, lat, lon, now, shownTime, width, horizon, perDegree, side = 'start' }) {
  const { dayStart, path, day, elevation, up } = sun
  const shownElevation = shownTime === now ? elevation : sunElevation(shownTime, lat, lon)
  const shownUp = shownElevation >= HORIZON
  const { x, y } = sunScales({ width, horizon, perDegree, dayStart })
  const floor = horizon + DEPTH * perDegree
  const height = Math.round(floor + LABELS)
  const at = (point) => `${x(point.t).toFixed(1)},${y(point.elevation).toFixed(1)}`

  const under = stretchesAbove(path, -DEPTH)
    .map((run) => `M${run.map(at).join('L')}`)
    .join('')
  const runs = stretchesAbove(path, 0).filter((run) => run.length > 2)
  const over = runs.map((run) => `M${run.map(at).join('L')}`).join('')
  const daylight = runs.map((run) => `M${x(run[0].t).toFixed(1)},${horizon}L${run.map(at).join('L')}L${x(run.at(-1).t).toFixed(1)},${horizon}Z`).join('')

  const sunX = x(shownTime)
  const sunY = Math.min(y(shownElevation), floor - 12) // deep in the night it rests inside the last band
  const nearHorizon = shownElevation < 3 && shownElevation > -9
  // The times of rising and setting, written just under the horizon inside the arc, where the path
  // has not yet gone down. A day too short to hold both leaves them to the list under the diagram.
  const room = day.sunrise && day.sunset ? x(day.sunset) - x(day.sunrise) : 0
  const crossings =
    room > 190
      ? [
          { ms: day.sunrise, at: x(day.sunrise) + 10, anchor: 'start' },
          { ms: day.sunset, at: x(day.sunset) - 10, anchor: 'end' },
        ].filter((crossing) => !(nearHorizon && Math.abs(crossing.at - sunX) < 80))
      : []

  const degrees = Math.round(Math.abs(elevation))
  const where = up ? `${degrees}° above the horizon` : `${degrees}° below the horizon`
  const summary =
    day.polar === 'night'
      ? 'The sun does not rise here today.'
      : day.polar === 'day'
        ? 'The sun does not set here today.'
        : `Sunrise ${day.sunrise ? clock(seconds(day.sunrise), utcOffset) : 'before midnight'}, sunset ${day.sunset ? clock(seconds(day.sunset), utcOffset) : 'after midnight'}.`

  return (
    <svg className="sun-chart" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`The sun’s path today. ${summary} The sun is now ${where}.`}>
      {GUIDES.map((guide) => (
        <g key={guide}>
          {/* where the words lie over the diagram, the guides are kept to its far end */}
          <line x1={side === 'end' ? width - 64 : 0} x2={width} y1={y(guide)} y2={y(guide)} className="sun-guide" />
          <text x={side === 'end' ? width : 0} y={y(guide) - 7} textAnchor={side === 'end' ? 'end' : 'start'} className="sun-text">
            {guide}°
          </text>
        </g>
      ))}
      {daylight && <path d={daylight} className="sun-day" />}
      <path d={under} className="sun-curve under" />
      <path d={over} className="sun-curve" />
      {crossings.map((crossing) => (
        <text key={crossing.ms} x={crossing.at} y={horizon + Math.min(19, 3 * perDegree + 8)} textAnchor={crossing.anchor} className="sun-text">
          {clock(seconds(crossing.ms), utcOffset)}
        </text>
      ))}
      {HOURS.map((hour) => {
        const hx = x(dayStart + hour * 3600000)
        return (
          <g key={hour}>
            <line x1={hx} x2={hx} y1={floor} y2={floor + 6} className="sun-tick" />
            <text x={hx} y={floor + 21} textAnchor={hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle'} className="sun-text soft">
              {String(hour).padStart(2, '0')}
            </text>
          </g>
        )
      })}
      <line x1={sunX} x2={sunX} y1={sunY} y2={horizon} className="sun-drop" />
      <circle cx={sunX.toFixed(1)} cy={sunY.toFixed(1)} r="9" className={shownUp ? 'sun-disc' : 'sun-disc down'} />
    </svg>
  )
}

/** The day's sun in four figures. */
export function SunFacts({ sun, utcOffset }) {
  const { day, elevation, up } = sun
  const degrees = Math.round(Math.abs(elevation))
  return (
    <dl className="sun-facts">
      {day.polar ? (
        <div className="wide">
          <dt>Today</dt>
          <dd>{day.polar === 'night' ? 'The sun does not rise' : 'The sun does not set'}</dd>
        </div>
      ) : (
        <>
          <div>
            <dt>Sunrise</dt>
            <dd className="num">{day.sunrise ? clock(seconds(day.sunrise), utcOffset) : '–'}</dd>
          </div>
          <div>
            <dt>Sunset</dt>
            <dd className="num">{day.sunset ? clock(seconds(day.sunset), utcOffset) : '–'}</dd>
          </div>
          <div>
            <dt>Daylight</dt>
            <dd className="num">{duration(day.daylight) ?? '–'}</dd>
          </div>
        </>
      )}
      <div>
        <dt>Sun now</dt>
        <dd className="num">
          {degrees}° {up ? 'up' : 'down'}
        </dd>
      </div>
    </dl>
  )
}
