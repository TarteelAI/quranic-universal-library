import { describe, expect, it } from 'vitest'

import { pageLocation } from './analytics'

const at = (href: string) => {
  const url = new URL(href)
  return { href: url.href, origin: url.origin, pathname: url.pathname }
}

describe('pageLocation', () => {
  it('drops the query string of the account pages', () => {
    expect(pageLocation(at('https://qul.tarteel.ai/users/sign_in?email=a%40b.test'))).toBe(
      'https://qul.tarteel.ai/users/sign_in',
    )
  })

  it('keeps the query string of other pages', () => {
    expect(pageLocation(at('https://qul.tarteel.ai/resources?q=ibn'))).toBe('https://qul.tarteel.ai/resources?q=ibn')
  })

  it('leaves the query out for the CLI consent page only', () => {
    expect(pageLocation(new URL('https://qul.tarteel.ai/cli/authorize?client_name=qul+on+laptop&state=s'))).toBe(
      'https://qul.tarteel.ai/cli/authorize',
    )
    expect(pageLocation(new URL('https://qul.tarteel.ai/resources?q=tafsir'))).toBe(
      'https://qul.tarteel.ai/resources?q=tafsir',
    )
  })
})
