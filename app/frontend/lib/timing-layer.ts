import * as React from 'react'

/** Which timings a player follows where a recording has both: those of its letters, or of its words. */
export type TimingLayer = 'letters' | 'words'

// One choice for every player of the page, so another recording opens in the layer the listener chose.
let layer: TimingLayer = 'letters'
const listeners = new Set<() => void>()

export function setTimingLayer(next: TimingLayer) {
  layer = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTimingLayer(): TimingLayer {
  return React.useSyncExternalStore(
    subscribe,
    () => layer,
    () => 'letters',
  )
}
