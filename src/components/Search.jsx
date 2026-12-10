import { useEffect, useId, useRef, useState } from 'react'
import { reversePlace, searchPlaces } from '../api.js'
import { useMedia } from '../hooks/useMedia.js'
import { coordinateName, regionOf } from '../lib/place.js'
import { Icon } from './Icons.jsx'

// The search box. While you type it suggests towns and cities; pressing Enter also looks for
// landmarks, addresses and postal codes. With the box empty it offers your own location and the
// places you looked at last. It works with the arrow keys, Enter and Escape.

const TYPING_PAUSE = 220 // ms to wait after a keystroke before asking for suggestions

export default function Search({ onPick, recent, onClearRecent }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState({ for: '', places: [] }) // suggestions, and the text they answer
  const [active, setActive] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('') // said under the box: nothing found, location refused, and so on
  const box = useRef(null)
  const input = useRef(null)
  const listId = useId()
  const narrow = useMedia('(max-width: 719px)')

  const query = text.trim()
  const typing = query.length >= 2
  const places = typing ? (found.for === query.toLowerCase() ? found.places : []) : recent
  // The rows of the list, in order: "use my location" first when the box is empty, then places.
  const rows = [...(typing ? [] : [{ kind: 'locate' }]), ...places.map((place) => ({ kind: 'place', place }))]

  // Suggestions follow the typing, a moment behind it.
  useEffect(() => {
    if (!typing) return undefined
    const wanted = query.toLowerCase()
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchPlaces(query, { signal: controller.signal })
        .then((result) => setFound({ for: wanted, places: result.places }))
        .catch(() => {}) // a missed suggestion is not worth a message: Enter still searches
    }, TYPING_PAUSE)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, typing])

  // A click anywhere else closes the list.
  useEffect(() => {
    if (!open) return undefined
    const onDown = (event) => !box.current?.contains(event.target) && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const pick = (place) => {
    setText('')
    setOpen(false)
    setActive(-1)
    setNote('')
    input.current?.blur()
    onPick(place)
  }

  // Enter with nothing highlighted: take the first suggestion, or search properly for what was typed.
  const submit = async () => {
    if (!typing) return
    if (places.length > 0) return pick(places[0])
    setBusy(true)
    setNote('')
    try {
      const result = await searchPlaces(query, { full: true })
      if (result.places.length === 1) pick(result.places[0])
      else if (result.places.length > 1) {
        setFound({ for: query.toLowerCase(), places: result.places })
        setOpen(true)
      } else setNote(`Nothing found for “${query}”. Try a city, a landmark or a postal code.`)
    } catch (error) {
      setNote(error.message)
    } finally {
      setBusy(false)
    }
  }

  const locate = () => {
    if (!('geolocation' in navigator)) return setNote('This browser cannot share its location. Search for a place.')
    setBusy(true)
    setNote('')
    setOpen(false)
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const lat = Math.round(coords.latitude * 1000) / 1000
        const lon = Math.round(coords.longitude * 1000) / 1000
        // The weather is for the exact spot; the name is the nearest town's, or the coordinates if there is none.
        const named = await reversePlace(lat, lon).then((result) => result.place).catch(() => null)
        setBusy(false)
        pick(named ?? { name: coordinateName(lat, lon), state: '', country: '', lat, lon })
      },
      (error) => {
        setBusy(false)
        setNote(error.code === error.PERMISSION_DENIED ? 'Location was not shared. Search for a place.' : 'Your location could not be found. Search for a place.')
      },
      { timeout: 10000, maximumAge: 600000 },
    )
  }

  const choose = (row) => (row.kind === 'locate' ? locate() : pick(row.place))

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) return setOpen(true)
      if (rows.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((index) => (index + step + rows.length + (index < 0 && step < 0 ? 1 : 0)) % rows.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (open && active >= 0 && rows[active]) choose(rows[active])
      else submit()
    } else if (event.key === 'Escape') {
      if (open) setOpen(false)
      else setText('')
      setActive(-1)
      setNote('')
    }
  }

  const showList = open && rows.length > 0
  const waiting = typing && found.for !== query.toLowerCase()

  return (
    <div
      className="search"
      ref={box}
      onBlur={(event) => {
        // Tabbing out of the box and its list closes the list, as a click elsewhere does.
        if (!box.current?.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <form
        className="search-field"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        onClick={() => input.current?.focus()} // the whole box takes the click, its edge and its icon included
      >
        <Icon name="search" size={20} />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Search for a place"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          placeholder={narrow ? 'Search a place' : 'Search a city, landmark or postal code'}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck="false"
          enterKeyHint="search"
          maxLength={80}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setOpen(true)
            setActive(-1)
            setNote('')
          }}
          onFocus={() => setOpen(true)}
          onClick={() => {
            // A click in the box when it already has the focus opens the list again, in place of any message.
            setOpen(true)
            setNote('')
          }}
          onKeyDown={onKeyDown}
        />
        {busy && <span className="search-busy" role="status">Looking…</span>}
      </form>

      {showList && (
        <ul className="search-list" id={listId} role="listbox" aria-label="Places">
          {rows.map((row, index) => (
            <li
              key={row.kind === 'locate' ? 'locate' : `${row.place.lat},${row.place.lon},${row.place.name}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? 'on' : undefined}
              onPointerMove={() => setActive(index)}
              onPointerDown={(event) => event.preventDefault()} // keep the box focused until the click lands
              onClick={() => choose(row)}
            >
              {row.kind === 'locate' ? (
                <>
                  <Icon name="locate" size={18} />
                  <span className="search-name">Use my location</span>
                </>
              ) : (
                <>
                  <Icon name={typing ? 'search' : 'clock'} size={18} />
                  <span className="search-name">{row.place.name}</span>
                  <span className="search-region">{regionOf(row.place)}</span>
                </>
              )}
            </li>
          ))}
          {!typing && recent.length > 0 && (
            <li role="presentation" className="search-clear">
              <button type="button" onPointerDown={(event) => event.preventDefault()} onClick={onClearRecent}>
                Clear recent places
              </button>
            </li>
          )}
        </ul>
      )}

      {open && typing && !waiting && places.length === 0 && !note && !busy && (
        <p className="search-note" role="status">
          No town or city by that name. Press Enter to search landmarks and postal codes too.
        </p>
      )}
      {note && !showList && (
        <p className="search-note" role="alert">
          {note}
        </p>
      )}
    </div>
  )
}
