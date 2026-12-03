import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

afterEach(cleanup)

// jsdom has no ResizeObserver; Radix measures a checkbox inside a <form> with one.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// jsdom has no IntersectionObserver; resource cards load their preview once on screen. This one
// never reports an element on screen (card-preview.test.tsx replaces it to say when).
globalThis.IntersectionObserver ??= class {
  root = null
  rootMargin = ''
  scrollMargin = ''
  thresholds = []
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return []
  }
}

// jsdom has no font loading. Previews wait for their fonts; by default every font loads at once
// (a test that needs a font to fail or to stay loading defines document.fonts itself).
globalThis.FontFace ??= class {
  loaded = Promise.resolve(this)
  constructor(
    public family: string,
    public source: string,
  ) {}
} as unknown as typeof FontFace
beforeEach(() => {
  if (typeof document === 'undefined') return
  Object.defineProperty(document, 'fonts', {
    value: { add() {}, delete() {}, load: () => Promise.resolve([{}]) },
    configurable: true,
  })
})
