import { describe, expect, it } from 'vitest'

import { gapBetween } from './measure-mushaf'

describe('gapBetween', () => {
  it('measures the space between two words in either order', () => {
    const right = { left: 100, right: 150 }
    const left = { left: 40, right: 90 }
    expect(gapBetween(right, left)).toBe(10)
    expect(gapBetween(left, right)).toBe(10)
  })
})
