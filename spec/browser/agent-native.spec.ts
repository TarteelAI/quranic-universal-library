import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { APIRequestContext, Page } from '@playwright/test'

import { expect, test } from './support/test'

// The qul CLI's sign-in page (/cli/authorize) with a real loopback listener, the CLI tokens on
// /profile/edit, and the "Use with an AI agent" card on resource, kit and setup pages. Needs the
// fake accounts (bin/rails dev:fake_accounts) and the `account`, `catalog` and `start` page groups
// on the server.

const READER = { email: 'reader@example.test', password: 'fake-account-password' }
const KIT = 'madani-reader'

async function hydrated(page: Page) {
  await page.waitForFunction(() =>
    Object.keys(document.getElementById('app') ?? {}).some((key) => key.startsWith('__reactContainer')),
  )
}

const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

async function signIn(page: Page) {
  await page.locator('#user_email').fill(READER.email)
  await page.locator('#user_password').fill(READER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

// What `qul auth login` sends: a PKCE S256 pair, a state and a client name this test can find
// its token by.
function pkce(clientName: string) {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const query = { code_challenge: challenge, code_challenge_method: 'S256', client_name: clientName }
  return { verifier, query }
}

const clientName = (title: string) => `Playwright ${title} ${randomBytes(3).toString('hex')}`

// The CLI's listener: answers 127.0.0.1:<port>/callback and hands over the query it was sent.
async function loopback() {
  let received: (query: URLSearchParams) => void
  const callback = new Promise<URLSearchParams>((resolve) => (received = resolve))
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    response
      .writeHead(200, { 'content-type': 'text/plain', connection: 'close' })
      .end('Signed in. Back to the terminal.')
    if (url.pathname === '/callback') received(url.searchParams)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`
  return { redirectUri, callback, close: () => new Promise((resolve) => server.close(resolve)) }
}

async function exchange(request: APIRequestContext, data: Record<string, string>) {
  const response = await request.post('/api/cli/token', { data })
  expect(response.status()).toBe(201)
  return ((await response.json()) as { access_token: string }).access_token
}

const me = (request: APIRequestContext, token: string) =>
  request.get('/api/cli/me', { headers: { Authorization: `Bearer ${token}` } })

// Revokes a token the test minted, so a failed run leaves no active token on the shared account.
async function revoke(request: APIRequestContext, token: string | undefined) {
  if (token) await request.delete('/api/cli/token', { headers: { Authorization: `Bearer ${token}` } })
}

test.describe('qul auth login in the browser', () => {
  test('a signed-out CLI login signs in, comes back to the consent and sends the code to the loopback', async ({
    page,
    request,
  }, testInfo) => {
    const listener = await loopback()
    const name = clientName(testInfo.project.name)
    const { verifier, query } = pkce(name)
    const state = randomBytes(16).toString('base64url')
    const params = new URLSearchParams({ ...query, redirect_uri: listener.redirectUri, state })
    let token: string | undefined

    try {
      await page.goto(`/cli/authorize?${params}`)
      await expect(page).toHaveURL(/\/users\/sign_in\?user_return_to=%2Fcli%2Fauthorize%3F/)
      await signIn(page)

      await expect(page).toHaveURL(/\/cli\/authorize\?/)
      await expect(page.getByText('Authorize the QUL CLI')).toBeVisible()
      await expect(page.getByText(`${name} asks to use your QUL account.`)).toBeVisible()
      await expect(page.getByText(listener.redirectUri)).toBeVisible()
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
      await hydrated(page)

      await page.getByRole('button', { name: 'Authorize' }).click()
      const sent = await listener.callback
      await expect(page).toHaveURL(new RegExp(`^${listener.redirectUri}\\?`))
      await expect(page.getByText('Signed in. Back to the terminal.')).toBeVisible()
      expect(sent.get('state')).toBe(state)

      token = await exchange(request, {
        code: sent.get('code')!,
        code_verifier: verifier,
        redirect_uri: listener.redirectUri,
      })
      expect((await (await me(request, token)).json()).token.name).toBe(name)
    } finally {
      await revoke(request, token)
      await listener.close()
    }
  })

  test('Cancel sends access_denied to the loopback and issues no code', async ({ page }, testInfo) => {
    const listener = await loopback()
    const { query } = pkce(clientName(testInfo.project.name))
    const state = randomBytes(16).toString('base64url')
    const params = new URLSearchParams({ ...query, redirect_uri: listener.redirectUri, state })

    try {
      await page.goto(`/users/sign_in?user_return_to=${encodeURIComponent(`/cli/authorize?${params}`)}`)
      await signIn(page)
      await hydrated(page)

      await page.getByRole('button', { name: 'Cancel' }).click()
      const sent = await listener.callback
      expect(Object.fromEntries(sent)).toEqual({ error: 'access_denied', state })
    } finally {
      await listener.close()
    }
  })
})

test.describe('CLI tokens on the account settings', () => {
  test('a manual-mode login shows a code; its token is listed and one click revokes it', async ({
    page,
    request,
  }, testInfo) => {
    const name = clientName(testInfo.project.name)
    const { verifier, query } = pkce(name)
    const params = new URLSearchParams({ ...query, mode: 'manual' })

    await page.goto(`/users/sign_in?user_return_to=${encodeURIComponent(`/cli/authorize?${params}`)}`)
    await signIn(page)
    await expect(page.getByText('Shown on this page for you to paste into your terminal')).toBeVisible()
    await hydrated(page)
    await page.getByRole('button', { name: 'Authorize' }).click()

    await expect(page.getByText('Paste this code into your terminal')).toBeVisible()
    const code = (await page.locator('code').filter({ hasNotText: 'qul' }).first().innerText()).trim()
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
    const token = await exchange(request, { code, code_verifier: verifier })
    try {
      expect((await me(request, token)).status()).toBe(200)

      await page.goto('/profile/edit')
      const tokens = page.getByRole('list', { name: 'Active CLI tokens' })
      const row = tokens.getByRole('listitem').filter({ hasText: name })
      await expect(row).toContainText(token.slice(0, 12))
      await expect(row).toContainText('Created')
      await expect(row).not.toContainText(token)
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
      await hydrated(page)

      await row.getByRole('button', { name: `Revoke ${name}` }).click()
      await expect(page.getByRole('region', { name: /^Notifications/ }).getByText(`Revoked ${name}.`)).toBeVisible()
      await expect(tokens.getByRole('listitem').filter({ hasText: name })).toHaveCount(0)
      expect((await me(request, token)).status()).toBe(401)
    } finally {
      await revoke(request, token)
    }
  })
})

test.describe('Use with an AI agent', () => {
  // A published resource with files that can be downloaded, and one that is view only, from the catalog JSON.
  async function resources(request: APIRequestContext) {
    const { resources } = (await (await request.get('/api/catalog/index.json')).json()) as {
      resources: { slug: string; type: string; name: string; restricted: boolean; formats: string[] }[]
    }
    return {
      open: resources.find((resource) => !resource.restricted && resource.formats.length > 0)!,
      restricted: resources.find((resource) => resource.restricted),
    }
  }

  async function expectAgentCard(page: Page, prompt: string, command: string | null) {
    const card = page.getByRole('region', { name: 'Use with an AI agent' })
    await expect(card).toBeVisible()
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
    const box = (await card.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await hydrated(page)

    const origin = new URL(page.url()).origin
    await card.getByRole('button', { name: 'Copy agent prompt' }).click()
    await expect(card.getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `Read ${origin}/skill/SKILL.md and follow it to ${prompt}`,
    )

    if (command) {
      await expect(card.getByText(command, { exact: true })).toBeVisible()
      await card.getByRole('button', { name: 'Copy qul command' }).click()
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(command)
    } else {
      await expect(card.getByRole('button', { name: 'Copy qul command' })).toHaveCount(0)
    }

    const skill = await page.request.get(`${origin}/skill/SKILL.md`)
    expect(skill.status()).toBe(200)
  }

  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  })

  test('a resource page offers the prompt and its qul add command; a restricted one offers neither', async ({
    page,
    request,
  }) => {
    const { open, restricted } = await resources(request)

    await page.goto(`/resources/${open.type}/${open.slug}`)
    await expectAgentCard(
      page,
      `add the QUL resource ${open.name} (${open.slug}) to this project.`,
      `qul add ${open.slug}`,
    )

    test.skip(!restricted, 'the catalog has no restricted resource')
    await page.goto(`/resources/${restricted!.type}/${restricted!.slug}`)
    await expect(page.getByText('View only')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Use with an AI agent' })).toHaveCount(0)
    await expect(page.getByText(/qul add/)).toHaveCount(0)
  })

  test('a kit page offers the prompt and qul add --kit', async ({ page }) => {
    await page.goto(`/kits/${KIT}`)
    const title = (await page.getByRole('heading', { level: 1 }).innerText()).trim()

    await expectAgentCard(page, `add the QUL starter kit ${title} (${KIT}) to this project.`, `qul add --kit ${KIT}`)
  })

  test('the guided setup offers the prompt to choose and add the data', async ({ page }) => {
    await page.goto('/start')

    await expectAgentCard(page, 'choose the QUL data this project needs and add it.', null)
  })
})
