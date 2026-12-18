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
})
