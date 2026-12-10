import { clock } from '../lib/format.js'

/** The dark close of the page: where the numbers come from, what is worked out here, and who made it. */
export default function Footer({ data, sample, database, clockName = 'local time' }) {
  return (
    <footer className="foot on-dark">
      <div className="wrap">
        <p className="foot-name">Weather Dashboard</p>
        <div className="foot-cols">
          <div>
            <h2>Data</h2>
            {sample ? (
              <p className="foot-sample">
                <strong>Sample data.</strong> These numbers are made up to show the page working. They are not real weather.
              </p>
            ) : (
              <p>
                Weather and air quality from{' '}
                <a className="link" href="https://openweathermap.org/" target="_blank" rel="noreferrer">
                  OpenWeather
                </a>
                . Place search by OpenWeather and ©{' '}
                <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                  OpenStreetMap
                </a>{' '}
                contributors.
              </p>
            )}
          </div>
          <div>
            <h2>Worked out on this page</h2>
            <p>The sun’s path, the twilights and the dew point, from the place, the date and the readings.</p>
            <p>
              The globe’s coastlines are from{' '}
              <a className="link" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
                Natural Earth
              </a>
              .
            </p>
          </div>
          <div>
            <h2>Project</h2>
            <p>Built by Rahul Jindal.</p>
            <p>
              <a className="link" href="https://github.com/RahulJindal2006/PCAccelerator_WeatherAPP" target="_blank" rel="noreferrer">
                Source on GitHub
              </a>
            </p>
          </div>
        </div>
        <div className="foot-line">
          {data && (
            <p className="num">
              Reading taken at {clock(data.now.time, data.place.utcOffset)}, {clockName}.
            </p>
          )}
          {database === 'not_configured' && <p>Saving places is switched off on this server: it has no database connected.</p>}
          {database === 'unavailable' && <p>Saved places are unavailable right now: the database did not answer.</p>}
        </div>
      </div>
    </footer>
  )
}
