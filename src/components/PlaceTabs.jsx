import { useSlideInk } from '../hooks/useSlideInk.js'
import { temp } from '../lib/format.js'
import { samePlace } from '../lib/place.js'

/** The saved places as a row to switch between, each with its temperature now. One line marks the place on screen and slides to the next. */
export default function PlaceTabs({ places, glances, current, units, onPick }) {
  const here = places.find((place) => samePlace(place, current))
  const { row, ink } = useSlideInk(`${here?.id}|${places.map((place) => place.id + (place.label || place.name)).join()}|${units}|${Object.keys(glances).length}`)
  if (places.length === 0) return null
  return (
    <nav className="tabs" aria-label="Saved places">
      <div className="tabs-row slide" ref={row}>
        <ul>
          {places.map((place) => {
            const on = place.id === here?.id
            const glance = glances[place.id]
            return (
              <li key={place.id}>
                <button type="button" className="tab" data-on={on} aria-current={on ? 'true' : undefined} onClick={() => onPick(place)}>
                  <span className="tab-name">{place.label || place.name}</span>
                  <span className="tab-temp num">{glance ? temp(glance.temp, units) : ''}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <span className="slide-ink" ref={ink} aria-hidden="true" />
      </div>
      <a className="tabs-manage link" href="#places">
        Manage
      </a>
    </nav>
  )
}
