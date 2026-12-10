import { useEffect, useRef, useState } from 'react'
import { sunElevation } from '../../shared/sun.js'
import { clock, temp } from '../lib/format.js'
import { regionOf, samePlace } from '../lib/place.js'
import { css, skyColours } from '../sky/palette.js'
import { Icon, WeatherIcon } from './Icons.jsx'

// The saved places: each can be opened, given a label of your own, or deleted, in its own row.
// Beside each is its weather now on the colour of its sky now, and the time there.

const LABEL_MAX = 40
const MAX_PLACES = 12

function Row({ place, glance, units, now, here, onOpen, onRename, onRemove }) {
  const [mode, setMode] = useState('view') // view | rename | remove
  const [label, setLabel] = useState(place.label)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const field = useRef(null)

  useEffect(() => {
    if (mode === 'rename') field.current?.select()
  }, [mode])

  const run = async (work) => {
    setBusy(true)
    setProblem('')
    try {
      await work()
      setMode('view')
    } catch (error) {
      setProblem(error.message)
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'rename') {
    return (
      <li className="place-row editing">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            run(() => onRename(place.id, label.trim()))
          }}
        >
          <label htmlFor={`label-${place.id}`}>Label for {place.name}</label>
          <div className="place-edit">
            <input
              id={`label-${place.id}`}
              ref={field}
              className="field"
              type="text"
              value={label}
              maxLength={LABEL_MAX}
              placeholder={place.name}
              autoComplete="off"
              aria-describedby={`hint-${place.id}`}
              onChange={(event) => setLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setLabel(place.label)
                  setMode('view')
                }
              }}
            />
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Saving…' : 'Save label'}
            </button>
            <button
              type="button"
              className="btn second"
              onClick={() => {
                setLabel(place.label)
                setMode('view')
              }}
            >
              Cancel
            </button>
          </div>
          <p className="place-hint" id={`hint-${place.id}`}>
            Leave it empty to use the place’s own name.
          </p>
          {problem && (
            <p className="place-problem" role="alert">
              {problem}
            </p>
          )}
        </form>
      </li>
    )
  }

  if (mode === 'remove') {
    return (
      <li className="place-row editing">
        <p className="place-ask">Delete {place.label || place.name} from your saved places?</p>
        <div className="place-edit">
          <button type="button" className="btn danger" disabled={busy} onClick={() => run(() => onRemove(place.id))}>
            {busy ? 'Deleting…' : 'Delete place'}
          </button>
          <button type="button" className="btn second" autoFocus onClick={() => setMode('view')}>
            Keep it
          </button>
        </div>
        {problem && (
          <p className="place-problem" role="alert">
            {problem}
          </p>
        )}
      </li>
    )
  }

  // A small window onto the place's sky: its weather, on the colour of that weather in the light there now.
  const tile = glance ? css(skyColours(glance.condition.sky, sunElevation(now, place.lat, place.lon)).mid) : null

  return (
    <li className={here ? 'place-row here' : 'place-row'}>
      <span className="place-tile" style={tile ? { background: tile } : undefined} aria-hidden="true">
        {glance && <WeatherIcon kind={glance.condition.kind} isDay={glance.condition.isDay} size={22} />}
      </span>
      <button type="button" className="place-open" onClick={() => onOpen(place)} aria-current={here ? 'true' : undefined}>
        <span className="place-name">{place.label || place.name}</span>
        <span className="place-region">{[place.label ? place.name : null, regionOf(place)].filter(Boolean).join(', ')}</span>
      </button>
      <span className="place-time num">
        {glance && (
          <>
            <span className="quiet">Local time </span>
            {clock(Math.floor(now / 1000), glance.utcOffset)}
          </>
        )}
      </span>
      <span className="place-temp num">{glance ? temp(glance.temp, units) : ''}</span>
      <span className="place-acts">
        <button type="button" className="btn second" onClick={() => setMode('rename')}>
          <Icon name="edit" size={16} />
          Rename
        </button>
        <button type="button" className="btn second" onClick={() => setMode('remove')}>
          <Icon name="trash" size={16} />
          Delete
        </button>
      </span>
    </li>
  )
}

export default function Places({ places, glances, units, now, current, status, onOpen, onRename, onRemove, onReload }) {
  return (
    <section id="places" className="section" aria-labelledby="places-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="places-title">Saved places</h2>
          <p className="lead num">
            {places.length} of {MAX_PLACES} saved. They are kept for this browser, with no account.
          </p>
        </div>
        {status === 'error' ? (
          <div className="place-fail">
            <p className="empty">Your saved places could not be fetched.</p>
            <button type="button" className="btn second" onClick={onReload}>
              Try again
            </button>
          </div>
        ) : places.length === 0 ? (
          <p className="empty">{status === 'loading' ? 'Fetching your saved places…' : 'Nothing saved yet. Open a place and choose “Save place”.'}</p>
        ) : (
          <ul className="place-list">
            {places.map((place) => (
              <Row key={place.id} place={place} glance={glances[place.id]} units={units} now={now} here={samePlace(place, current)} onOpen={onOpen} onRename={onRename} onRemove={onRemove} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
