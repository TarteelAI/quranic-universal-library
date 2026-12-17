// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderPageOnServer } from '@/test/inertia'

import SearchPage from './SearchPage'

describe('site/SearchPage on the server', () => {
  it('renders the results and the font without browser globals', async () => {
    const { body } = await renderPageOnServer(SearchPage, {
      props: {
        query: 'الله',
        exact: false,
        across: false,
        script: 'text_qpc_hafs',
        scripts: [{ value: 'text_qpc_hafs', label: 'QPC Hafs' }],
        minQueryLength: 2,
        font: {
          family: 'qpc-hafs',
          perPage: false,
          sources: [{ url: 'https://cdn.example.test/qul/fonts/UthmanicHafs_V22.woff2', format: 'woff2' }],
        },
        results: {
          page: 1,
          pages: 1,
          count: 1,
          ayahs: [{ key: '1:1', matchedIn: [], segments: [{ text: 'ٱللَّهِ', match: true }] }],
        },
      },
      url: '/search?q=الله',
    })

    expect(body).toContain('Search the Quran')
    expect(body).toContain('<mark')
    expect(body).toContain("font-family:'qpc-hafs'")
  })
})
