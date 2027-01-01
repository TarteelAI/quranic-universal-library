import { router } from '@inertiajs/react'
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { licenceTerms, resourcePageProps as props } from '@/test/catalog'
import { renderPage } from '@/test/inertia'
import { layoutPreview } from '@/test/previews'

import ResourcePage from './ResourcePage'

const url = '/resources/tafsir/tafsir-ibn-kathir'

describe('catalog/ResourcePage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows the type, name and status in the header, and the language and licence further down', () => {
    renderPage(ResourcePage, { props, url })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tafsir Ibn Kathir')
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(breadcrumb).getByRole('link', { name: 'Tafsirs' }).getAttribute('href')).toBe('/resources/tafsir')
    expect(within(breadcrumb).queryByText('Tafsir Ibn Kathir')).toBeNull()
    // No icon box beside the title column: the eyebrow shows the type's icon.
    expect(screen.getByRole('heading', { level: 1 }).parentElement!.previousElementSibling).toBeNull()
    expect(screen.getByText('Stable')).toBeDefined()
    const header = screen.getByRole('heading', { level: 1 }).parentElement!
    expect(within(header).queryByText(/Licence/)).toBeNull()
    expect(within(header).queryByText('English')).toBeNull()
    // The overview has the language, the download panel the licence.
    expect(within(screen.getByRole('region', { name: 'Overview' })).getByText('English')).toBeDefined()
    const panel = screen.getByRole('complementary', { name: 'Download' })
    expect(within(panel).getByText('Licence').nextElementSibling?.textContent).toBe('Not yet confirmed')
    expect(screen.getByText('English tafsir, ayah by ayah. JSON and SQLite files.')).toBeDefined()
    expect(screen.queryByText(/not yet reviewed/)).toBeNull()
  })

  it('keeps the ayah by ayah clips of a gapless recitation in a block of their own near the end', () => {
    const clip = { id: 90, name: 'A Reciter (Ayah by Ayah)', type: 'recitation', toParam: 'a-reciter-ayah-by-ayah' }
    renderPage(ResourcePage, { props: { ...props, clips: [clip] }, url })

    const block = screen.getByRole('region', { name: 'Ayah by ayah clips' })
    expect(block.textContent).toMatch(/repeating one ayah or cutting a clip.*legacy timings/)
    expect(within(block).getByRole('link', { name: clip.name }).getAttribute('href')).toBe(
      '/resources/recitation/a-reciter-ayah-by-ayah',
    )
    expect(within(block).getByRole('button', { name: `Add ${clip.name} to bundle` })).toBeDefined()
    const overview = screen.getByRole('region', { name: 'Overview' })
    expect(overview.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('names the gapless recording on the page of its clips', () => {
    const gapless = { id: 91, name: 'A Reciter', type: 'recitation', toParam: 'a-reciter' }
    renderPage(ResourcePage, { props: { ...props, gapless }, url })

    expect(screen.getByRole('link', { name: 'A Reciter' }).getAttribute('href')).toBe('/resources/recitation/a-reciter')
    expect(screen.queryByRole('region', { name: 'Ayah by ayah clips' })).toBeNull()
  })

  it('lists the files of the picked format with size, MD5 and a nofollow download link', () => {
    renderPage(ResourcePage, { props, url })

    const files = screen.getByRole('list', { name: 'Files' })
    expect(within(files).getAllByRole('listitem')).toHaveLength(2)
    expect(within(files).getByText('5.1 MB').getAttribute('title')).toBe('5347738 bytes')
    expect(within(files).getByText('1 MB')).toBeDefined()
    expect(within(files).getByText('d41d8cd98f00b204e9800998ecf8427e')).toBeDefined()
    expect(within(files).getAllByText(/MD5 \(hex\)/)).toHaveLength(2)
    const link = within(files).getByRole('link', { name: 'Download simple.sqlite, 5.1 MB' })
    expect(link.getAttribute('href')).toBe('/resources/tafsir/tafsir-ibn-kathir/download/11')
    expect(link.getAttribute('rel')).toBe('nofollow')

    fireEvent.click(screen.getByRole('button', { name: 'JSON' }))
    expect(within(files).getAllByRole('listitem')).toHaveLength(1)
    expect(within(files).getByText('812 bytes')).toBeDefined()
    expect(screen.getByRole('button', { name: 'JSON' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('tells an anonymous visitor in sign-in mode that a download needs an account', () => {
    renderPage(ResourcePage, { props, url })

    expect(screen.getByText(/Downloads need a free account/)).toBeDefined()
  })

  it('offers sign-in for update emails in public mode', () => {
    renderPage(ResourcePage, { props: { ...props, downloadMode: 'public' }, url })

    const panel = screen.getByRole('complementary', { name: 'Download' })
    const signIn = within(panel).getByRole('link', { name: 'Sign in' })
    expect(signIn.getAttribute('href')).toBe(`/users/sign_in?user_return_to=${encodeURIComponent(url)}`)
    expect(screen.getByText(/to get an email when this resource is updated/)).toBeDefined()
  })

  it('shows the reason and no download link for a restricted resource', () => {
    renderPage(ResourcePage, {
      props: { ...props, canDownload: false, restriction: '<h5>Copyright notice</h5>Ask the publisher first.' },
      url,
    })

    const panel = screen.getByRole('complementary', { name: 'Download' })
    expect(within(panel).queryByRole('link', { name: /^Download/ })).toBeNull()
    expect(within(panel).getByText('Copyright notice')).toBeDefined()
    expect(screen.getByText('View only')).toBeDefined()
  })

  it('offers a coding agent the skill prompt and the qul add command for the resource', () => {
    renderPage(ResourcePage, { props, url })

    const agent = screen.getByRole('region', { name: 'Use with an AI agent' })
    expect(within(agent).getByRole('link', { name: '/skill/SKILL.md' }).getAttribute('href')).toBe('/skill/SKILL.md')
    expect(within(agent).getByText('qul add tafsir-ibn-kathir')).toBeDefined()
  })

  it('points no agent or CLI at a restricted resource', () => {
    renderPage(ResourcePage, {
      props: { ...props, canDownload: true, restriction: 'Ask the publisher first.' },
      url,
    })

    expect(screen.queryByRole('region', { name: 'Use with an AI agent' })).toBeNull()
    expect(screen.queryByText(/qul add/)).toBeNull()
  })

  it('says so when the resource has no files, and points no agent or CLI at it', () => {
    renderPage(ResourcePage, { props: { ...props, files: [] }, url })

    expect(screen.getByText('This resource has no files to download yet.')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Use with an AI agent' })).toBeNull()
  })

  it('lists what it works with, requires first', () => {
    renderPage(ResourcePage, { props, url })

    const section = screen.getByRole('region', { name: 'Works with' })
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Requires', 'Pairs with'])
    const requires = within(section).getByRole('list', { name: 'Requires' })
    expect(within(requires).getByRole('link').getAttribute('href')).toBe('/resources/font/digital-khatt')
    expect(within(requires).getByText('Font')).toBeDefined()
    expect(within(within(section).getByRole('list', { name: 'Pairs with' })).getByText('Quran script')).toBeDefined()
  })

  it('opens the tab from the props and puts a picked tab in the URL', () => {
    const push = vi.spyOn(router, 'push').mockImplementation(() => {})
    renderPage(ResourcePage, { props: { ...props, tab: 'docs' }, url: `${url}?tab=docs` })

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Data', 'Docs', 'Licence', 'Changelog'])
    expect(screen.getByRole('tab', { name: 'Docs' }).getAttribute('aria-selected')).toBe('true')

    // Radix tabs switch on mouse down.
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Licence' }))
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ url: `${url}?tab=licence`, preserveState: true, preserveScroll: true }),
    )
    const [{ props: update }] = push.mock.calls[0]
    expect(typeof update === 'function' && update({ ...props, tab: 'docs' }, {})).toMatchObject({ tab: 'licence' })

    // Data is the default tab: no `?tab=`.
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Data' }))
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ url }))
  })

  it('opens on Data: the facts and field names of the format doc, then the preview; the whole doc is on Docs', () => {
    const push = vi.spyOn(router, 'push').mockImplementation(() => {})
    const { unmount } = renderPage(ResourcePage, { props, url })

    expect(screen.getByRole('tab', { name: 'Data' }).getAttribute('aria-selected')).toBe('true')
    const overview = screen.getByRole('region', { name: 'Overview' })
    expect(within(overview).getByText('SQLite, JSON')).toBeDefined()
    const fields = overview.querySelector<HTMLElement>('dl[aria-label="Fields"]')!
    expect(within(fields).getByText('SQLite columns')).toBeDefined()
    expect([...fields.querySelectorAll('code')].map((code) => code.textContent)).toEqual(['ayah_key', 'text'])
    expect(within(overview).queryByText('the ayah this row is for.')).toBeNull()
    // The fields stand in for the example, which is on the Docs tab.
    expect(screen.queryByRole('region', { name: 'Example' })).toBeNull()
    expect(within(overview).getByRole('link', { name: 'the tafsir guide' }).getAttribute('href')).toBe(
      '/docs/resource-tafsirs',
    )
    fireEvent.click(within(overview).getByRole('button', { name: 'Docs tab' }))
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ url: `${url}?tab=docs` }))
    unmount()

    renderPage(ResourcePage, { props: { ...props, tab: 'docs' }, url: `${url}?tab=docs` })
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByRole('heading', { name: 'About tafsir data' })).toBeDefined()
    expect(within(panel).getByText('{ "2:4": "2:3" }')).toBeDefined()
  })

  it('shows the example on Data when the format doc lists no fields, and says so when there is no format doc', () => {
    const { unmount } = renderPage(ResourcePage, { props: { ...props, schemas: [] }, url })
    const example = screen.getByRole('region', { name: 'Example' })
    expect(within(example).getByText('{ "2:4": "2:3" }')).toBeDefined()
    unmount()

    renderPage(ResourcePage, { props: { ...props, formatGuide: null, schemas: [], codeSample: null }, url })
    expect(screen.getByText('There is no format guide for this resource yet.')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Example' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Docs' })).toBeNull()
  })

  it('shows the content notice on translations and tafsirs only', () => {
    const notice = { name: 'Important notice' }
    const withType = (type: string) => ({ ...props, resource: { ...props.resource, type } })

    for (const type of ['tafsir', 'translation']) {
      const { unmount } = renderPage(ResourcePage, { props: withType(type), url })
      const aside = screen.getByRole('complementary', notice)
      expect(aside.textContent).toContain(type === 'tafsir' ? 'No tafsir can' : 'No translation of the')
      expect(within(aside).getByRole('link', { name: 'please report it to us' }).getAttribute('href')).toBe(
        props.issueUrl,
      )
      unmount()
    }
    for (const type of ['transliteration', 'surah-info', 'recitation', 'quran-script']) {
      const { unmount } = renderPage(ResourcePage, { props: withType(type), url })
      expect(screen.queryByRole('complementary', notice)).toBeNull()
      unmount()
    }
  })

  it('shows the version and updated date in the download panel, and no empty label without them', () => {
    const { unmount } = renderPage(ResourcePage, { props, url })
    const panel = screen.getByRole('complementary', { name: 'Download' })
    expect(within(panel).getByText('Version').nextElementSibling?.textContent).toBe('1703808000')
    expect(within(panel).getByText('Updated').nextElementSibling?.textContent).toBe('29 December 2023')
    unmount()

    renderPage(ResourcePage, { props: { ...props, release: { version: null, updatedOn: null } }, url })
    const bare = screen.getByRole('complementary', { name: 'Download' })
    expect(within(bare).queryByText('Version')).toBeNull()
    expect(within(bare).queryByText('Updated')).toBeNull()
  })

  it('copies the full download URL of a file', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPage(ResourcePage, { props, url })

    const files = screen.getByRole('list', { name: 'Files' })
    const full = `${window.location.origin}/resources/tafsir/tafsir-ibn-kathir/download/11`
    expect(within(files).getByText(full)).toBeDefined()
    fireEvent.click(within(files).getAllByRole('button', { name: 'Copy link' })[0])
    expect(writeText).toHaveBeenCalledWith(full)
    expect(await within(files).findByRole('button', { name: 'Copied' })).toBeDefined()
  })

  it('has no Changelog tab without entries, and lists the entries when there are some', () => {
    const { unmount } = renderPage(ResourcePage, { props: { ...props, changelog: [] }, url })
    expect(screen.queryByRole('tab', { name: 'Changelog' })).toBeNull()
    unmount()

    renderPage(ResourcePage, { props: { ...props, tab: 'changelog' }, url })
    const entries = screen.getByRole('list', { name: 'Changelog' })
    expect(within(entries).getByRole('link', { name: 'Fixed footnotes' }).getAttribute('href')).toBe('/change_logs/31')
    expect(within(entries).getByText('4 March 2026')).toBeDefined()
  })

  it('says the licence is not yet confirmed on the Licence tab', () => {
    renderPage(ResourcePage, { props: { ...props, tab: 'licence' }, url })

    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByRole('heading', { name: 'Licence not yet confirmed' })).toBeDefined()
    // The credit line and the link to this tab are there without a licence too, with the source.
    expect(within(panel).getByText(/^For the full licence, see /).textContent).toContain('?tab=licence')
    expect(within(panel).getByRole('link', { name: 'Quran.com' }).getAttribute('href')).toBe('https://quran.com')
    // The notice at the foot puts the terms on the developer and links the issue form.
    expect(within(panel).getByText(/^Availability on QUL does not imply permission/)).toBeDefined()
    expect(within(panel).getByRole('link', { name: 'contact us' }).getAttribute('href')).toBe(props.issueUrl)
  })

  it('shows the full terms of a licence on the Licence tab', () => {
    const attribution = { ...props.attribution, line: 'King Fahd Glorious Quran Printing Complex.' }
    renderPage(ResourcePage, { props: { ...props, tab: 'licence', licence: licenceTerms, attribution }, url })

    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByRole('heading', { name: 'QCF V4 Tajweed font notice' })).toBeDefined()
    expect(within(panel).queryByText('Confirmed')).toBeNull()
    for (const [title, item] of [
      ['Allowed', 'Charitable, non-commercial use'],
      ['Ask first', 'Printing or publishing'],
      ['Not allowed', 'Selling the fonts'],
    ]) {
      const card = within(panel).getByRole('heading', { name: title }).parentElement as HTMLElement
      expect(within(card).getByText(item)).toBeDefined()
    }
    expect(within(panel).getByRole('heading', { name: 'Terms and conditions' })).toBeDefined()
    expect(within(panel).getByText('NOT FOR SALE.')).toBeDefined()
    expect(within(panel).getByText('Bundled with the V4 fonts.')).toBeDefined()
    expect(within(panel).getByText('Font development: KFGQPC')).toBeDefined()
    expect(within(panel).getByText('Dar Al-Maarifah')).toBeDefined()
    expect(within(panel).getByText('King Fahd Glorious Quran Printing Complex.')).toBeDefined()
    // Credits sit in the How to credit section, under the line to copy.
    const credit = within(panel).getByRole('heading', { name: 'How to credit' }).closest('section') as HTMLElement
    expect(within(credit).getByText('Font development: KFGQPC')).toBeDefined()
    expect(within(panel).queryByRole('heading', { name: 'Credits' })).toBeNull()
    expect(within(panel).getAllByRole('link', { name: 'hello@qul.tarteel' })[0].getAttribute('href')).toBe(
      'mailto:hello@qul.tarteel',
    )
    expect(
      within(panel)
        .getByRole('link', { name: /Read the full licence/ })
        .getAttribute('href'),
    ).toBe('https://example.test/licence')
    expect(within(panel).queryByRole('heading', { name: 'Know the licence?' })).toBeNull()
  })

  it.each([
    ['confirmed', 'Confirmed', null, 'What you can do'],
    [
      'published',
      'Published terms',
      /^These terms come from the source\. QUL shares this resource under them/,
      "What the source's terms say",
    ],
    ['unverified', 'Unverified', /^This is our best reading of the licence/, 'What we understand the terms to be'],
  ] as const)('says how sure QUL is of a %s licence', (confidence, badge, line, usage) => {
    renderPage(ResourcePage, { props: { ...props, tab: 'licence', licence: { ...licenceTerms, confidence } }, url })

    const panel = screen.getByRole('tabpanel')
    const header = within(panel)
      .getByRole('heading', { name: 'QCF V4 Tajweed font notice' })
      .closest('section') as HTMLElement
    expect(within(header).getByText(badge)).toBeDefined()
    if (line) expect(within(header).getByText(line)).toBeDefined()
    else expect(header.textContent).not.toMatch(/confirmed these terms|published terms|best reading/)
    expect(within(panel).getByRole('heading', { name: usage })).toBeDefined()
  })

  it('leaves out the parts a licence has nothing for', () => {
    const licence = { ...licenceTerms, allowed: null, terms: null, notes: null, credits: [], specialThanks: [] }
    renderPage(ResourcePage, { props: { ...props, tab: 'licence', licence }, url })

    const panel = screen.getByRole('tabpanel')
    expect(within(panel).queryByRole('heading', { name: 'Allowed' })).toBeNull()
    expect(within(panel).getByRole('heading', { name: 'Not allowed' })).toBeDefined()
    expect(within(panel).queryByRole('heading', { name: 'Terms and conditions' })).toBeNull()
    expect(within(panel).queryByText('Special thanks')).toBeNull()
  })

  it('starts the download sign-in returned for in a hidden frame, and takes it out of the URL', async () => {
    const replace = vi.spyOn(router, 'replace').mockImplementation(() => {})
    renderPage(ResourcePage, { props: { ...props, download: 12 }, url: `${url}?download=12` })

    expect(screen.getByTitle('Download of simple.json').getAttribute('src')).toBe(
      '/resources/tafsir/tafsir-ibn-kathir/download/12',
    )
    expect(replace).toHaveBeenCalledWith(expect.objectContaining({ url, preserveState: true }))
    // The history entry keeps no download, so Back to this page does not start it again.
    const [{ props: update }] = replace.mock.calls[0]
    expect(typeof update === 'function' && update({ ...props, download: 12 }, {})).toMatchObject({ download: null })
    // The message is a toast, outside the page flow.
    const toasts = screen.getByRole('region', { name: /^Notifications/ })
    expect(await within(toasts).findByText('Your download of simple.json has started.')).toBeDefined()
    expect(screen.getByRole('main').contains(toasts)).toBe(false)
  })

  it('starts no download without the parameter', () => {
    const replace = vi.spyOn(router, 'replace').mockImplementation(() => {})
    renderPage(ResourcePage, { props, url })

    expect(document.querySelector('iframe')).toBeNull()
    expect(replace).not.toHaveBeenCalled()
  })

  it('links to the content issue form', () => {
    renderPage(ResourcePage, { props, url })

    const link = screen.getByRole('link', { name: 'Report an issue with this resource' })
    expect(link.getAttribute('href')).toBe(props.issueUrl)
    expect(link.getAttribute('target')).toBe('_blank')
  })

  describe('the preview', () => {
    const layout = { ...props, resource: { ...props.resource, type: 'mushaf-layout', toParam: 'v2' } }
    const layoutUrl = '/resources/mushaf-layout/v2'

    it('pages by reloading only the preview prop, with the page in the URL', () => {
      Object.defineProperty(document, 'fonts', { value: { load: () => Promise.resolve([]) }, configurable: true })
      const get = vi.spyOn(router, 'get').mockImplementation(() => {})
      renderPage(ResourcePage, { props: { ...layout, preview: layoutPreview }, url: `${layoutUrl}?page=2` })

      fireEvent.click(screen.getByRole('button', { name: /Next page/ }))
      expect(get).toHaveBeenCalledWith(
        `${layoutUrl}?page=3`,
        {},
        expect.objectContaining({ only: ['preview'], preserveState: true, preserveScroll: true }),
      )
    })

    it('keeps the page shown when another tab opens', () => {
      const push = vi.spyOn(router, 'push').mockImplementation(() => {})
      renderPage(ResourcePage, { props: layout, url: `${layoutUrl}?page=7&download=x` })

      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Docs' }))
      expect(push).toHaveBeenCalledWith(expect.objectContaining({ url: `${layoutUrl}?tab=docs&page=7` }))
    })
  })
})
