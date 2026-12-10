import { Component } from 'react'

/**
 * If drawing the page ever fails outright, this is shown in place of a blank screen: what happened,
 * in a sentence, and a way to try again.
 */
export default class Crash extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="crash on-sky">
        <div className="wrap">
          <h1>This page could not be drawn</h1>
          <p>Something went wrong while putting the weather on screen. Loading the page again usually clears it.</p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Load the page again
          </button>
        </div>
      </main>
    )
  }
}
