import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { hostname } from 'node:os'
import { forgetToken, resolveToken, saveToken, storedToken } from './config.mjs'
import { CliError } from './errors.mjs'
import { api, readJson, responseError } from './http.mjs'
import { ask } from './prompt.mjs'

// Stop holding the loopback port open if the user abandons the browser sign-in.
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000

// PKCE (RFC 7636) with S256: the verifier stays here, QUL sees only its SHA-256.
export function pkce() {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}

// Opens a URL in the desktop browser, unless QUL_NO_OPEN=1 or the CLI is not on a terminal
// (CI, an agent, a pipe), where the printed URL is enough.
function browserOpener(env, stdout) {
  return (url) => {
    if (env.QUL_NO_OPEN === '1' || !stdout.isTTY) return
    const [command, args] = {
      darwin: ['open', [url]],
      win32: ['rundll32', ['url.dll,FileProtocolHandler', url]],
    }[process.platform] ?? ['xdg-open', [url]]
    spawn(command, args, { stdio: 'ignore', detached: true })
      .on('error', () => {})
      .unref()
  }
}

// Signs in and stores the new token for this site, then revokes the token it replaces.
export async function login(ctx, { manual = false } = {}) {
  const previous = await storedToken(ctx.env, ctx.baseUrl)
  const { verifier, challenge } = pkce()
  const params = {
    code_challenge: challenge,
    code_challenge_method: 'S256',
    client_name: `qul CLI on ${hostname()}`.slice(0, 100),
  }
  const { code, redirectUri } = manual ? await manualCode(ctx, params) : await loopbackCode(ctx, params)

  const json = { code, code_verifier: verifier }
  if (redirectUri) json.redirect_uri = redirectUri
  const response = await api(ctx, '/api/cli/token', { method: 'POST', json })
  if (response.status !== 201) throw await responseError(response)
  const token = await readJson(response)
  await saveToken(ctx.env, ctx.baseUrl, token)
  ctx.stdout.write(`Signed in to ${ctx.baseUrl}. The token expires on ${token.expires_at.slice(0, 10)}.\n`)
  if (previous && previous !== token.access_token) await revokeReplaced(ctx, previous)
}

async function revoke(ctx, token) {
  const response = await api(ctx, '/api/cli/token', { method: 'DELETE', token })
  if (!response.ok && response.status !== 401) throw await responseError(response)
}

// Best effort: the sign-in has succeeded, so a token QUL already rejects is fine and any other
// failure is only a warning.
async function revokeReplaced(ctx, token) {
  try {
    await revoke(ctx, token)
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    ctx.stderr.write(`warning: the token this sign-in replaces was not revoked: ${error.message}\n`)
  }
}

function authorizeUrl(ctx, params) {
  const url = new URL('/cli/authorize', ctx.baseUrl)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.href
}

// RFC 8252 loopback redirect: a one-shot listener on an ephemeral 127.0.0.1 port receives the
// code, and only with the state this run generated.
async function loopbackCode(ctx, params) {
  const state = randomBytes(16).toString('base64url')
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const redirectUri = `http://127.0.0.1:${server.address().port}/callback`
  let timer
  try {
    const callback = new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(new CliError('Timed out waiting for the browser sign-in. Run `qul auth login` again.')),
        LOGIN_TIMEOUT_MS,
      )
      server.on('request', (request, response) => {
        const { pathname, searchParams: query } = new URL(request.url, redirectUri)
        if (pathname !== '/callback') {
          response.writeHead(404, { connection: 'close' }).end()
          return
        }
        if (query.get('state') !== state) {
          page(response, 400, 'This sign-in response does not belong to the qul command that is waiting.')
          return
        }
        const error = query.get('error')
        const code = query.get('code')
        if (error || !code) {
          page(response, 400, 'Sign-in was not completed. You can close this tab.')
          reject(
            new CliError(
              error === 'access_denied'
                ? 'Sign-in was cancelled in the browser.'
                : `Sign-in failed: ${error ?? 'no code returned'}.`,
            ),
          )
          return
        }
        page(response, 200, 'qul received the sign-in. You can close this tab and return to your terminal.')
        resolve(code)
      })
    })
    const url = authorizeUrl(ctx, { ...params, redirect_uri: redirectUri, state })
    ctx.stderr.write(`Open this URL to sign in to QUL:\n\n  ${url}\n\nWaiting for the browser...\n`)
    ;(ctx.openUrl ?? browserOpener(ctx.env, ctx.stdout))(url)
    return { code: await callback, redirectUri }
  } finally {
    clearTimeout(timer)
    server.close()
    server.closeIdleConnections()
  }
}

function page(response, status, message) {
  // connection: close lets the response reach the browser before the listener shuts down.
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'close',
  })
  response.end(`${message}\n`)
}

// Headless or remote machines: QUL shows the code on the page and the user pastes it here.
async function manualCode(ctx, params) {
  const url = authorizeUrl(ctx, { ...params, mode: 'manual' })
  ctx.stderr.write(`Open this URL in any browser, sign in and allow access:\n\n  ${url}\n\n`)
  const code = await ask(ctx, 'Paste the code shown on the page: ')
  if (!code) throw new CliError('No code was entered.')
  return { code }
}

export async function status(ctx) {
  const auth = await resolveToken(ctx.env, ctx.baseUrl)
  const response = await api(ctx, '/api/cli/me', auth ? { token: auth.token } : {})
  if (response.status === 401) {
    const body = await response.json().catch(() => null)
    const mode = body?.download_mode
    const modeNote = mode
      ? ` Download mode: ${mode} (${mode === 'public' ? 'downloads work without an account' : 'downloads require an account'}).`
      : ''
    if (!auth) {
      throw new CliError(`Not signed in to ${ctx.baseUrl}.${modeNote} Run \`qul auth login\`, or set QUL_TOKEN.`)
    }
    throw new CliError(
      `The token from ${auth.source} was rejected (revoked or expired).${modeNote} Run \`qul auth login\`.`,
    )
  }
  if (!response.ok) throw await responseError(response)
  const { user, token, download_mode } = await readJson(response)
  ctx.stdout.write(
    `Signed in to ${ctx.baseUrl} as ${user.name} <${user.email}>\n` +
      `Token: ${token.prefix}… from ${auth.source}, expires ${token.expires_at.slice(0, 10)}\n` +
      `Download mode: ${download_mode}\n`,
  )
}

// Revokes the stored token on QUL, then forgets it. A token QUL already rejects is just
// forgotten; any other failure keeps it so logout can be retried.
export async function logout(ctx) {
  const token = await storedToken(ctx.env, ctx.baseUrl)
  if (token) {
    await revoke(ctx, token)
    await forgetToken(ctx.env, ctx.baseUrl)
    ctx.stdout.write(`Signed out of ${ctx.baseUrl}. The token is revoked.\n`)
  } else {
    ctx.stdout.write(`No stored token for ${ctx.baseUrl}.\n`)
  }
  if (ctx.env.QUL_TOKEN) ctx.stderr.write('QUL_TOKEN is still set in this environment; unset it to stop using it.\n')
}
