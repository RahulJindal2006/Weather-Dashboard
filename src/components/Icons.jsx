// Every icon on the page, drawn here on a 24-unit grid with one stroke weight so they sit together.
// Weather icons are chosen by `kind` (see shared/conditions.js); the sun gives way to a moon at night.

function Svg({ size = 24, title, children, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

// ── Pieces ─────────────────────────────────────────────────────────────────
const CLOUD = 'M7.2 18.5h9.6a3.9 3.9 0 0 0 .55-7.76 5.6 5.6 0 0 0-10.72-1.3A4.55 4.55 0 0 0 7.2 18.5z'
const CLOUD_HIGH = 'M7.2 15.5h9.6a3.9 3.9 0 0 0 .55-7.76 5.6 5.6 0 0 0-10.72-1.3A4.55 4.55 0 0 0 7.2 15.5z'
const CLOUD_SMALL = 'M9.6 20h7.7a3.2 3.2 0 0 0 .45-6.37 4.6 4.6 0 0 0-8.8-1.07A3.75 3.75 0 0 0 9.6 20z'

const Sun = () => (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3.2v1.9M12 18.9v1.9M3.2 12h1.9M18.9 12h1.9M5.78 5.78l1.34 1.34M16.88 16.88l1.34 1.34M5.78 18.22l1.34-1.34M16.88 7.12l1.34-1.34" />
  </>
)

const Moon = () => <path d="M19.4 14.3A7.9 7.9 0 0 1 9.7 4.6a7.9 7.9 0 1 0 9.7 9.7z" />

// A sun or a moon looking over the top left of a small cloud.
const PeekSun = () => (
  <>
    <path d="M5.5 9.6a3.3 3.3 0 0 1 5.9-2.75" />
    <path d="M8.4 1.9v1.5M1.9 8.4h1.5M3.8 3.8l1.05 1.05M13 3.8l-1.05 1.05" />
  </>
)
const PeekMoon = () => <path d="M10.7 7.3a3.9 3.9 0 0 1-4.8-4.8 3.9 3.9 0 1 0 4.8 4.8z" />

// ── Weather ────────────────────────────────────────────────────────────────
const WEATHER = {
  clear: (day) => (day ? <Sun /> : <Moon />),
  few: (day) => (
    <>
      {day ? <PeekSun /> : <PeekMoon />}
      <path d={CLOUD_SMALL} />
    </>
  ),
  scattered: (day) => (
    <>
      {day ? <PeekSun /> : <PeekMoon />}
      <path d={CLOUD_SMALL} />
    </>
  ),
  clouds: () => <path d={CLOUD} />,
  overcast: () => (
    <>
      <path d="M9.4 6.3a4.6 4.6 0 0 1 8.2 1.6 3.3 3.3 0 0 1 2.6 4.6" />
      <path d="M5.9 19.5h8.4a3.4 3.4 0 0 0 .48-6.77 4.9 4.9 0 0 0-9.38-1.13A4 4 0 0 0 5.9 19.5z" />
    </>
  ),
  drizzle: () => (
    <>
      <path d={CLOUD_HIGH} />
      <path d="M8.6 18.6v.01M12 20.4v.01M15.4 18.6v.01M10.3 21.9v.01M13.7 21.9v.01" strokeWidth="2.1" />
    </>
  ),
  rain: () => (
    <>
      <path d={CLOUD_HIGH} />
      <path d="M8.9 18.4l-.9 2.6M12.6 18.4l-.9 2.6M16.3 18.4l-.9 2.6" />
    </>
  ),
  'heavy-rain': () => (
    <>
      <path d={CLOUD_HIGH} />
      <path d="M7.6 18.2l-1.4 4M11.1 18.2l-1.4 4M14.6 18.2l-1.4 4M18.1 18.2l-1.4 4" />
    </>
  ),
  thunder: () => (
    <>
      <path d={CLOUD_HIGH} />
      <path d="M12.9 16.6l-2.5 3.3h3.2l-2.2 3" />
    </>
  ),
  snow: () => (
    <>
      <path d={CLOUD_HIGH} />
      <path d="M8.2 19v.01M12 19v.01M15.8 19v.01M10.1 22v.01M13.9 22v.01" strokeWidth="2.4" />
    </>
  ),
  sleet: () => (
    <>
      <path d={CLOUD_HIGH} />
      <path d="M8.9 18.4l-.9 2.6M16.3 18.4l-.9 2.6" />
      <path d="M12 19.2v.01M12 22.2v.01" strokeWidth="2.4" />
    </>
  ),
  fog: () => (
    <>
      <path d="M6.2 13.4a4.55 4.55 0 0 1 .43-6.96 5.6 5.6 0 0 1 10.72 1.3 3.9 3.9 0 0 1 1.5 5.66" />
      <path d="M4 16.6h16M6.5 19.6h11M9.5 22.4h5" />
    </>
  ),
  haze: () => (
    <>
      <path d="M7.4 10.6a4.6 4.6 0 0 1 9.2 0" />
      <path d="M12 2.6v1.6M4.9 5.5l1.15 1.15M19.1 5.5l-1.15 1.15" />
      <path d="M3.5 14h17M6 17.4h12M3.5 20.8h17" strokeDasharray="4.5 3" />
    </>
  ),
  wind: () => (
    <>
      <path d="M3 8.6h9.8a2.4 2.4 0 1 0-2.4-2.4" />
      <path d="M3 12.6h14.6a2.6 2.6 0 1 1-2.6 2.6" />
      <path d="M3 16.6h6.4a2.1 2.1 0 1 1-2.1 2.1" />
    </>
  ),
}

/** The icon for a kind of weather. Give `title` when the icon stands alone without words beside it. */
export function WeatherIcon({ kind, isDay = true, size = 24, title }) {
  const draw = WEATHER[kind] ?? WEATHER.clouds
  return (
    <Svg size={size} title={title} className="wx">
      {draw(isDay)}
    </Svg>
  )
}

// ── The rest ───────────────────────────────────────────────────────────────
const UI = {
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="M15.6 15.6l4.9 4.9" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="6.2" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M12 2.4v3.4M12 18.2v3.4M2.4 12h3.4M18.2 12h3.4" />
    </>
  ),
  save: <path d="M6.5 3.8h11a.9.9 0 0 1 .9.9v15.7l-6.4-4.3-6.4 4.3V4.7a.9.9 0 0 1 .9-.9z" />,
  saved: <path d="M6.5 3.8h11a.9.9 0 0 1 .9.9v15.7l-6.4-4.3-6.4 4.3V4.7a.9.9 0 0 1 .9-.9z" fill="currentColor" />,
  check: <path d="M4.8 12.6l4.6 4.6 9.8-10.4" />,
  close: <path d="M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />,
  edit: (
    <>
      <path d="M4.2 19.8l.9-4.1L15.8 5a2.26 2.26 0 0 1 3.2 3.2L8.3 18.9l-4.1.9z" />
      <path d="M13.9 6.9l3.2 3.2" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 6.8h15M9.6 6.8V4.9a.9.9 0 0 1 .9-.9h3a.9.9 0 0 1 .9.9v1.9" />
      <path d="M6.4 6.8l.9 12.4a.95.95 0 0 0 .95.88h7.5a.95.95 0 0 0 .95-.88l.9-12.4M10.2 10.6v5.8M13.8 10.6v5.8" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4V12l3 2" />
    </>
  ),
  pause: <path d="M8.6 5.4v13.2M15.4 5.4v13.2" />,
  play: <path d="M8.2 5.2l10.6 6.8-10.6 6.8z" />,
  drop: <path d="M12 3.6c3.1 3.6 5.6 6.6 5.6 10a5.6 5.6 0 0 1-11.2 0c0-3.4 2.5-6.4 5.6-10z" />,
  list: <path d="M8.6 6.5h11M8.6 12h11M8.6 17.5h11M4.4 6.5v.01M4.4 12v.01M4.4 17.5v.01" />,
  alert: (
    <>
      <path d="M12 4.2l8.6 14.9H3.4L12 4.2z" />
      <path d="M12 10v4.2M12 16.9v.01" />
    </>
  ),
}

export function Icon({ name, size = 20, title }) {
  return (
    <Svg size={size} title={title}>
      {UI[name]}
    </Svg>
  )
}

/** An arrow that points the way the wind is blowing. `from` is the bearing the wind comes from. */
export function WindArrow({ from, size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ transform: `rotate(${from + 180}deg)` }}>
      <path d="M12 20.5V4M6.4 9.4L12 3.6l5.6 5.8" />
    </svg>
  )
}
