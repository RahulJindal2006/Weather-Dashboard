import Search from './Search.jsx'

/** The bar fixed across the top, in the colour of the sky overhead: the name, the page's parts, the search box and the choice of units. */
export default function Header({ units, onUnits, onPick, recent, onClearRecent, sample, places }) {
  return (
    <header className="head on-sky">
      <div className="wrap head-in">
        <a className="brand" href="/" aria-label="Weather Dashboard, start page">
          {/* the sun on its path over the horizon: the same mark as the page's icon */}
          <svg className="brand-mark" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 17.5C7 7.5 17 7.5 20 17.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M2 17.5h20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <circle cx="15.8" cy="11.4" r="3" />
          </svg>
          <span className="brand-name">Weather Dashboard</span>
        </a>
        {sample && (
          <span className="tag head-sample" title="These numbers are made up for a demonstration. They are not real weather.">
            Sample data
          </span>
        )}
        <nav className="head-nav" aria-label="On this page">
          <a href="#forecast">Forecast</a>
          <a href="#air">Air quality</a>
          {places && <a href="#places">Saved places</a>}
          <a href="#globe">Globe</a>
        </nav>
        <Search onPick={onPick} recent={recent} onClearRecent={onClearRecent} />
        <div className="units" role="group" aria-label="Units" data-units={units}>
          <span className="units-ink" aria-hidden="true" />
          <button type="button" aria-pressed={units === 'metric'} onClick={() => onUnits('metric')} title="Celsius, km/h, hPa">
            °C
          </button>
          <button type="button" aria-pressed={units === 'imperial'} onClick={() => onUnits('imperial')} title="Fahrenheit, mph, inHg">
            °F
          </button>
        </div>
      </div>
    </header>
  )
}
