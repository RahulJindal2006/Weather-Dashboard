// The dashboard shown inside another page (the project window of a portfolio, say).
//
// That page cannot see whether the dashboard loaded: a browser tells it nothing about a frame from
// another site. So the dashboard says so itself, once its first screen is drawn. The message says
// nothing about the visitor: only that this is the dashboard and that it is on screen.
//
// The page around it may load the dashboard before anyone has asked to see it, and keep it loaded
// while something else is in front. It says which with a message of its own (`shown`), and while the
// dashboard is put away its sky holds still.
//
// Any page may show the dashboard in a frame: vercel.json sends no rule against it (see the README).

export const READY = { app: 'weather-dashboard', state: 'ready' }

/** Whether a page is being shown inside another page. */
export function isFramed(view) {
  try {
    return Boolean(view.parent) && view.parent !== view
  } catch {
    return true // a browser that will not even say is one that has put the page in a frame
  }
}

/** Whether this page is. Inside another page the dashboard arrives all at once, without its entrance. */
export const framed = typeof window !== 'undefined' && isFramed(window)

const told = new WeakSet()

/**
 * Tells the page around this one that the dashboard is drawn: once, however often it is asked. True if
 * there was a page to tell and it has been told.
 */
export function announceReady(view = window) {
  try {
    if (!isFramed(view)) return false
    if (told.has(view)) return true
    view.parent.postMessage(READY, '*')
    told.add(view)
    return true
  } catch {
    return false
  }
}

/**
 * Hears the page around this one say whether the dashboard is on show: `{ app: 'weather-dashboard',
 * shown: true }` when it is in front of the visitor, `shown: false` when it is loaded but put away.
 * Only that page is listened to. Returns the function that stops listening.
 */
export function onShown(listener, view = window) {
  const heard = (event) => {
    const said = event.data
    if (event.source !== view.parent || !said || said.app !== READY.app || typeof said.shown !== 'boolean') return
    listener(said.shown)
  }
  view.addEventListener('message', heard)
  return () => view.removeEventListener('message', heard)
}
