import { describe, expect, it } from 'vitest'

import { pageLocation } from './analytics'

describe('pageLocation', () => {
  it('leaves the query out for the CLI consent page only', () => {
    expect(pageLocation(new URL('https://qul.tarteel.ai/cli/authorize?client_name=qul+on+laptop&state=s'))).toBe(
      'https://qul.tarteel.ai/cli/authorize',
    )
    expect(pageLocation(new URL('https://qul.tarteel.ai/resources?q=tafsir'))).toBe(
      'https://qul.tarteel.ai/resources?q=tafsir',
    )
  })
})
