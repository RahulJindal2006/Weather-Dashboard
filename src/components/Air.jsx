import { AQI_NAMES, POLLUTANTS } from '../../shared/aqi.js'

// Air quality on OpenWeather's own five-step index. Each pollutant is shown with its concentration
// and the step that concentration falls in. Colour is never the only signal: every step is also
// named and numbered.

const round = (value) => (value >= 100 ? Math.round(value) : value >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100)

function Steps({ level }) {
  return (
    <span className="air-steps" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((step) => (
        <span key={step} className={step === level ? `on air-${level}` : undefined} />
      ))}
    </span>
  )
}

export default function Air({ air }) {
  return (
    <section id="air" className="section alt" aria-labelledby="air-title">
      <div className="wrap air">
        <div className="air-side">
          <h2 id="air-title">Air quality</h2>
          {!air ? (
            <p className="empty">There is no air quality reading for this place right now.</p>
          ) : (
            <>
              <p className="lead">On OpenWeather’s index, which runs from 1, good, to 5, very poor.</p>
              <div className="air-index">
                <p className="air-figure num">
                  {air.aqi}
                  <span className="quiet"> of 5</span>
                </p>
                <p className="air-name">{air.name}</p>
              </div>
              <ol className="air-scale" aria-label={`Level ${air.aqi} of 5: ${air.name}`}>
                {[1, 2, 3, 4, 5].map((step) => (
                  <li key={step} className={step === air.aqi ? `on air-${step}` : undefined} title={`${step}: ${AQI_NAMES[step]}`}>
                    <span className="num">{step}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>

        {air && (
          <table className="air-table">
            <caption className="quiet">Pollutants, in micrograms per cubic metre</caption>
            <thead>
              <tr>
                <th scope="col">Pollutant</th>
                <th scope="col" className="air-amount">
                  µg/m³
                </th>
                <th scope="col">Level</th>
              </tr>
            </thead>
            <tbody>
              {POLLUTANTS.filter(({ key }) => key in air.components).map(({ key, name, long }) => (
                <tr key={key}>
                  <th scope="row">
                    {name}
                    <small>{long}</small>
                  </th>
                  <td className="air-amount num">{round(air.components[key])}</td>
                  <td>
                    <span className="air-level">
                      <Steps level={air.levels[key]} />
                      {AQI_NAMES[air.levels[key]]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
