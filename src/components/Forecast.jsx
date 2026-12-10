import { useId, useMemo, useRef, useState } from 'react'
import { useWidth } from '../hooks/useSize.js'
import { tempColor } from '../lib/color.js'
import { chance, clock, compass, dateToUnix, depth, monthDay, shortDate, shortDay, speed, temp } from '../lib/format.js'
import { bounds, clamp, linear, smoothPath, ticks } from '../lib/scale.js'
import { weatherRuns } from '../sky/strip.js'
import { Icon, WeatherIcon } from './Icons.jsx'
import SkyStrip from './SkyStrip.jsx'

// The next five days on one time axis, the way a forecaster's meteogram lays them out. From the top:
// each day's name, weather, high and low; a ribbon of the sky over the five days, coloured from the
// forecast and the sun (src/sky/strip.js), so day and night and clear and grey can be read off it;
// temperature as a line; the chance of rain or snow as bars; the wind as arrows. Each has its own
// scale; they share only the hours.
// Point at the chart, drag across it, or use the arrow keys to read any step.

const DAY = 86400
const TRACK = { tempTop: 30, gapRain: 36, rain: 50, rainHead: 14, gapWind: 24, wind: 22, bottom: 8 }

const inUnits = (celsius, units) => (units === 'imperial' ? (celsius * 9) / 5 + 32 : celsius)
const toCelsius = (value, units) => (units === 'imperial' ? ((value - 32) * 5) / 9 : value)
const localDay = (unix, offset) => Math.floor((unix + offset) / DAY)

/** One day's heading over its stretch of the chart: as much of it as the stretch has room for. */
function DayHead({ span, day, units }) {
  const room = span.x1 - span.x0
  const size = room >= 150 ? 'full' : room >= 58 ? 'mid' : room >= 36 ? 'min' : 'none'
  const noon = dateToUnix(span.date)
  const wet = day && day.pop !== null && day.pop >= 0.2
  const amount = day ? depth(day.rain + day.snow, units) : null
  return (
    <li className={`md md-${size}`} style={{ left: `${span.x0}px`, width: `${room}px` }}>
      <p className="md-name">
        <b>{span.first ? 'Today' : shortDay(noon, 0)}</b> <span>{monthDay(noon, 0)}</span>
      </p>
      {day && (
        <p className="md-temps num">
          <WeatherIcon kind={day.condition.kind} isDay={day.condition.isDay} size={22} />
          <span className="quiet">{day.condition.text}. High </span>
          <span className="md-high">{temp(day.max, units)}</span>
          <span className="quiet"> Low </span>
          <span className="md-low">{temp(day.min, units)}</span>
        </p>
      )}
      {day && (
        <p className="md-rain num">
          {wet ? (
            <>
              <Icon name="drop" size={14} />
              <span className="quiet">Chance of rain or snow </span>
              {chance(day.pop)}
              {amount && <span className="md-amount">{amount}</span>}
            </>
          ) : (
            <span className="quiet">Little chance of rain</span>
          )}
        </p>
      )}
    </li>
  )
}

export default function Forecast({ data, units, theme, clockName = 'local time', sample }) {
  const frame = useRef(null)
  const width = useWidth(frame)
  const [picked, setPicked] = useState(null) // the step being read, or null for "now"
  const [byKeys, setByKeys] = useState(false)
  const hintId = useId()
  const gradientId = useId()

  const { place, now, hours, days } = data
  const offset = place.utcOffset
  const compact = width < 620
  const tempHeight = compact ? 150 : 210
  const stripHeight = compact ? 32 : 40
  const left = compact ? 34 : 44
  const right = compact ? 8 : 12

  // The current reading leads the line, then each three-hour step still ahead of it.
  const points = useMemo(() => [{ ...now, pop: null, isNow: true }, ...hours.filter((hour) => hour.time > now.time)], [now, hours])

  const geometry = useMemo(() => {
    if (width === 0 || points.length < 2) return null
    const t0 = points[0].time
    const t1 = points.at(-1).time
    const x = linear([t0, t1], [left + 4, width - right - 4])
    const stepWidth = x(t0 + 10800) - x(t0)

    const values = points.map((point) => inUnits(point.temp, units))
    const spread = Math.max(...values) - Math.min(...values)
    const step = units === 'imperial' ? (spread > 45 ? 20 : 10) : spread > 28 ? 10 : 5
    const domain = bounds(values, step, step * 0.3)
    const tempBottom = TRACK.tempTop + tempHeight
    const y = linear(domain, [tempBottom, TRACK.tempTop])
    const rainTop = tempBottom + TRACK.gapRain
    const rainBottom = rainTop + TRACK.rain
    const windY = rainBottom + TRACK.gapWind + TRACK.wind / 2
    const height = rainBottom + TRACK.gapWind + TRACK.wind + TRACK.bottom

    const xy = points.map((point, i) => [x(point.time), y(values[i])])

    // Colour along the line follows the temperature scale, top of the chart to bottom.
    const stops = []
    for (let i = 0; i <= 16; i += 1) {
      const value = domain[1] - ((domain[1] - domain[0]) * i) / 16
      stops.push({ at: i / 16, color: tempColor(toCelsius(value, units), theme) })
    }

    // Each local day that the chart touches: where it starts and ends on the axis.
    const spans = []
    for (let day = localDay(t0, offset); day <= localDay(t1, offset); day += 1) {
      const start = Math.max(t0, day * DAY - offset)
      const end = Math.min(t1, (day + 1) * DAY - offset)
      if (end <= start) continue
      const date = new Date(day * DAY * 1000).toISOString().slice(0, 10)
      spans.push({ date, start, end, x0: x(start), x1: x(end), first: day === localDay(t0, offset), boundary: day * DAY - offset > t0 ? x(day * DAY - offset) : null })
    }

    // The warmest and coldest step of each full day get their value written on the line: every high
    // first, then each low that would not sit on top of a label already placed.
    const highs = []
    const lows = []
    for (const span of spans) {
      const inDay = points.map((point, i) => ({ point, i })).filter(({ point }) => !point.isNow && point.time >= span.start && point.time < span.end + 1)
      if (inDay.length < 6) continue
      const high = inDay.reduce((a, b) => (values[b.i] > values[a.i] ? b : a))
      const low = inDay.reduce((a, b) => (values[b.i] < values[a.i] ? b : a))
      highs.push({ key: `${span.date}-high`, x: xy[high.i][0], y: xy[high.i][1] - 10, text: temp(points[high.i].temp, units) })
      if (!compact) lows.push({ key: `${span.date}-low`, x: xy[low.i][0], y: xy[low.i][1] + 21, text: temp(points[low.i].temp, units) })
    }
    const labels = []
    for (const label of [...highs, ...lows]) {
      const inside = label.x > left + 14 && label.x < width - right - 14
      const clear = labels.every((placed) => Math.abs(placed.x - label.x) > 36 || Math.abs(placed.y - label.y) > 17)
      if (inside && clear) labels.push(label)
    }

    // The likeliest step for rain or snow in each day is the one that gets its chance written above it.
    const peaks = new Set()
    for (const span of spans) {
      let best = null
      points.forEach((point, i) => {
        if (point.pop === null || point.time < span.start || point.time >= span.end) return
        if (best === null || point.pop > points[best].pop) best = i
      })
      if (best !== null && points[best].pop >= 0.3) peaks.add(best)
    }

    return {
      t0,
      t1,
      x,
      y,
      xy,
      domain,
      step,
      stops,
      spans,
      stepWidth,
      tempBottom,
      rainTop,
      rainBottom,
      windY,
      height,
      line: smoothPath(xy),
      labels,
      runs: weatherRuns(points).map((run) => ({ ...run, x0: x(run.from), x1: x(run.to) })),
      peaks,
      barWidth: clamp(stepWidth * 0.56, 3, 18),
      windEvery: Math.max(1, Math.ceil(30 / stepWidth)),
    }
  }, [width, points, units, theme, offset, left, right, tempHeight, compact])

  const index = picked !== null && picked < points.length ? picked : 0
  const point = points[index]
  const wind = speed(point.wind.speed, units)
  const gust = point.wind.gust !== null && point.wind.gust > point.wind.speed + 1.5 ? speed(point.wind.gust, units).value : null
  const from = compass(point.wind.deg)
  const fallen = depth(point.rain + point.snow, units)
  const wet = point.isNow ? (fallen ? `${fallen} in the last hour` : 'No rain in the last hour') : `${chance(point.pop)} chance${fallen ? `, ${fallen}` : ''}`

  const nearest = (clientX) => {
    if (!geometry) return 0
    const px = clientX - frame.current.getBoundingClientRect().left
    let best = 0
    for (let i = 1; i < geometry.xy.length; i += 1) if (Math.abs(geometry.xy[i][0] - px) < Math.abs(geometry.xy[best][0] - px)) best = i
    return best
  }

  const onKeyDown = (event) => {
    const last = points.length - 1
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: last, PageDown: index + 8, PageUp: index - 8 }
    if (event.key in moves) {
      event.preventDefault()
      setByKeys(true)
      setPicked(clamp(moves[event.key], 0, last))
    } else if (event.key === 'Escape') setPicked(null)
  }

  const rainSeen = points.some((item) => item.pop !== null && item.pop >= 0.1)
  const marks = geometry ? geometry.spans.filter((span) => span.boundary !== null).map((span) => Math.round(span.boundary - geometry.x(geometry.t0))) : []

  return (
    <section id="forecast" className="section forecast" aria-labelledby="forecast-title">
      <div className="wrap">
        <div className="section-head forecast-head">
          <div className="forecast-title">
            <h2 id="forecast-title">The next five days</h2>
            <p className="lead">
              Every three hours, in {clockName}.{' '}
              {sample && (
                <span className="tag" title="These numbers are made up for a demonstration. They are not real weather.">
                  Sample data
                </span>
              )}
            </p>
          </div>

          <div className="readout" aria-live={byKeys ? 'polite' : 'off'}>
            <p className="readout-when label">{point.isNow ? 'Now' : `${shortDate(point.time, offset)}, ${clock(point.time, offset)}`}</p>
            <p className="readout-main">
              <span className="readout-temp num">{temp(point.temp, units)}</span>
              <span className="readout-sky">
                <WeatherIcon kind={point.condition.kind} isDay={point.condition.isDay} size={22} />
                {point.condition.text}
              </span>
            </p>
            <dl className="readout-facts num">
              <div>
                <dt>Feels like</dt>
                <dd>{temp(point.feelsLike, units)}</dd>
              </div>
              <div>
                <dt>Rain or snow</dt>
                <dd>{wet}</dd>
              </div>
              <div>
                <dt>Wind</dt>
                <dd>
                  {wind.value} {wind.unit}
                  {from ? ` ${from.short}` : ''}
                  {gust ? `, gusts ${gust}` : ''}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div
          className="meteo"
          ref={frame}
          role="group"
          tabIndex={0}
          aria-label="Forecast chart: temperature, chance of rain or snow, and wind for the next five days"
          aria-describedby={hintId}
          onKeyDown={onKeyDown}
          onBlur={() => setByKeys(false)}
          onPointerMove={(event) => {
            setByKeys(false)
            setPicked(nearest(event.clientX))
          }}
          onPointerDown={(event) => setPicked(nearest(event.clientX))}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setPicked(null)}
        >
          <p id={hintId} className="quiet">
            Use the left and right arrow keys to read each three-hour step. Escape returns to now.
          </p>
          {geometry && (
            <>
              <ol className="meteo-days" aria-label="Day by day">
                {geometry.spans.map((span) => (
                  <DayHead key={span.date} span={span} day={days.find((item) => item.date === span.date)} units={units} />
                ))}
              </ol>

              <div className="meteo-sky" style={{ height: `${stripHeight}px` }} aria-hidden="true">
                <SkyStrip points={points} lat={place.lat} lon={place.lon} t0={geometry.t0} t1={geometry.t1} left={Math.round(geometry.x(geometry.t0))} width={Math.round(geometry.x(geometry.t1) - geometry.x(geometry.t0))} height={stripHeight} marks={marks} />
                {geometry.runs.map(
                  (run) =>
                    run.x1 - run.x0 >= (compact ? 24 : 32) && (
                      <span key={run.from} className="meteo-sky-icon" style={{ left: `${(run.x0 + run.x1) / 2}px` }}>
                        <WeatherIcon kind={run.kind} isDay={run.isDay} size={compact ? 14 : 18} />
                      </span>
                    ),
                )}
              </div>

              <svg className="meteo-plot" width={width} height={geometry.height} viewBox={`0 0 ${width} ${geometry.height}`} aria-hidden="true">
                <defs>
                  <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={TRACK.tempTop} y2={geometry.tempBottom}>
                    {geometry.stops.map((stop) => (
                      <stop key={stop.at} offset={stop.at} stopColor={stop.color} />
                    ))}
                  </linearGradient>
                </defs>

                {/* midnight, where one day meets the next */}
                {geometry.spans.map((span) => span.boundary !== null && <line key={span.date} x1={span.boundary} x2={span.boundary} y1={0} y2={geometry.rainBottom} className="meteo-daymark" />)}

                {/* temperature: a scale down the left, then the line */}
                {ticks(geometry.domain, geometry.step).map((value) => (
                  <g key={value}>
                    <line x1={left} x2={width - right} y1={geometry.y(value)} y2={geometry.y(value)} className={toCelsius(value, units) === 0 ? 'meteo-grid zero' : 'meteo-grid'} />
                    <text x={left - 8} y={geometry.y(value) + 4} textAnchor="end" className="meteo-axis">
                      {value < 0 ? `−${Math.abs(value)}` : value}°
                    </text>
                  </g>
                ))}
                <path d={geometry.line} className="meteo-line" stroke={`url(#${gradientId})`} />
                {geometry.labels.map((label) => (
                  <text key={label.key} x={label.x} y={label.y} textAnchor="middle" className="meteo-label">
                    {label.text}
                  </text>
                ))}
                <circle cx={geometry.xy[0][0]} cy={geometry.xy[0][1]} r="4.5" className="meteo-now" />

                {/* chance of rain or snow */}
                <text x={left} y={geometry.rainTop - 10} className="meteo-track">
                  {rainSeen ? 'Chance of rain or snow' : 'No rain or snow expected'}
                </text>
                <line x1={left} x2={width - right} y1={geometry.rainBottom} y2={geometry.rainBottom} className="meteo-base" />
                {points.map((item, i) => {
                  if (item.pop === null || item.pop < 0.1) return null
                  const h = Math.max(2, item.pop * (TRACK.rain - TRACK.rainHead))
                  const w = geometry.barWidth
                  const x0 = geometry.xy[i][0] - w / 2
                  const r = Math.min(3, w / 2, h)
                  return (
                    <g key={item.time}>
                      <path
                        d={`M${x0},${geometry.rainBottom}V${geometry.rainBottom - h + r}Q${x0},${geometry.rainBottom - h} ${x0 + r},${geometry.rainBottom - h}H${x0 + w - r}Q${x0 + w},${geometry.rainBottom - h} ${x0 + w},${geometry.rainBottom - h + r}V${geometry.rainBottom}Z`}
                        className={i === index && picked !== null ? 'meteo-bar on' : 'meteo-bar'}
                      />
                      {geometry.peaks.has(i) && (
                        <text x={geometry.xy[i][0]} y={geometry.rainBottom - h - 5} textAnchor="middle" className="meteo-peak">
                          {chance(item.pop)}
                        </text>
                      )}
                    </g>
                  )
                })}

                {/* wind: each arrow points the way the air is moving, longer and heavier when it is stronger */}
                <text x={left} y={geometry.windY - 17} className="meteo-track">
                  Wind
                </text>
                {points.map((item, i) => {
                  if (item.isNow || i % geometry.windEvery !== 0 || item.wind.deg === null) return null
                  const reach = clamp(4 + item.wind.speed * 0.55, 4.5, 10)
                  return (
                    <g key={item.time} transform={`translate(${geometry.xy[i][0]},${geometry.windY}) rotate(${item.wind.deg + 180})`} className="meteo-wind" strokeWidth={clamp(1.2 + item.wind.speed * 0.07, 1.3, 2.3)}>
                      <path d={`M0,${reach}V${-reach}M${-3.2},${-reach + 3.6}L0,${-reach}L3.2,${-reach + 3.6}`} />
                    </g>
                  )
                })}

                {/* the step being read */}
                {picked !== null && (
                  <g>
                    <line x1={geometry.xy[index][0]} x2={geometry.xy[index][0]} y1={0} y2={geometry.height - TRACK.bottom} className="meteo-cursor" />
                    <circle cx={geometry.xy[index][0]} cy={geometry.xy[index][1]} r="5.5" className="meteo-dot" />
                  </g>
                )}
              </svg>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
