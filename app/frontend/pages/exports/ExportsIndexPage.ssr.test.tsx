// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { indexProps } from '@/test/exports'
import { renderPageOnServer } from '@/test/inertia'

import ExportsIndexPage from './ExportsIndexPage'

describe('exports/ExportsIndexPage on the server', () => {
  it('renders the export forms without browser globals', async () => {
    const { body } = await renderPageOnServer(ExportsIndexPage, { props: indexProps, url: '/exports' })

    expect(body).toContain('Export images')
    expect(body).toContain('action="/exports/mushaf_page"')
    expect(body).toContain('Indopak 16 lines')
  })
})
