import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Writable } from 'node:stream'
import { run } from '../src/cli.mjs'

export async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'qul-cli-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

// A real HTTP server on an ephemeral port, closed when the test ends.
export async function listen(t, handler) {
  const server = createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.closeAllConnections()
    return new Promise((resolve) => server.close(resolve))
  })
  return `http://127.0.0.1:${server.address().port}`
}

export function json(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers })
  response.end(JSON.stringify(body))
}

async function readBody(request) {
  let body = ''
  for await (const chunk of request) body += chunk
  return body ? JSON.parse(body) : {}
}

// A stand-in for the QUL site's CLI endpoints, as a signed-in user who allows every request:
// /cli/authorize issues a code (redirecting to the loopback callback, or showing it in manual
// mode), /api/cli/token checks PKCE and the redirect_uri, /api/cli/me and DELETE /api/cli/token
// check the Bearer token. Extra routes ("GET /path" => handler) are tried first, then `handle`
// (returns true when it answered). Every request is recorded with its headers and JSON body.
export async function fakeQul(t, { routes = {}, handle, users = {}, downloadMode = 'sign_in' } = {}) {
  const qul = { requests: [], codes: new Map(), tokens: new Map(Object.entries(users)), issued: 0, codesIssued: 0 }
  qul.origin = await listen(t, async (request, response) => {
    const url = new URL(request.url, qul.origin)
    const body = request.method === 'POST' ? await readBody(request) : undefined
    qul.requests.push({ method: request.method, path: url.pathname, url, headers: request.headers, body })
    const bearer = request.headers.authorization?.replace(/^Bearer /, '')
    const route = routes[`${request.method} ${url.pathname}`]
    if (route) return route(request, response, url)
    if (handle?.(request, response, url, bearer)) return

    switch (`${request.method} ${url.pathname}`) {
      case 'GET /cli/authorize': {
        const code = `code-${++qul.codesIssued}`
        const redirectUri = url.searchParams.get('redirect_uri')
        qul.codes.set(code, { challenge: url.searchParams.get('code_challenge'), redirectUri })
        if (url.searchParams.get('mode') === 'manual') {
          response.writeHead(200, { 'content-type': 'text/plain' }).end(code)
          return
        }
        const callback = new URL(redirectUri)
        callback.searchParams.set('code', code)
        callback.searchParams.set('state', url.searchParams.get('state'))
        response.writeHead(302, { location: callback.href }).end()
        return
      }
      case 'POST /api/cli/token': {
        const grant = qul.codes.get(body.code)
        qul.codes.delete(body.code)
        const challenge = createHash('sha256')
          .update(body.code_verifier ?? '')
          .digest('base64url')
        if (!grant || grant.challenge !== challenge || grant.redirectUri !== (body.redirect_uri ?? null)) {
          return json(response, 400, {
            error: 'invalid_grant',
            error_description: 'The code is unknown, expired or used.',
          })
        }
        const token = `qul_issued${++qul.issued}`
        qul.tokens.set(token, { name: 'Test User', email: 'test@example.com' })
        return json(response, 201, {
          access_token: token,
          token_type: 'Bearer',
          scope: 'read',
          expires_at: '2027-12-04T00:00:00Z',
        })
      }
      case 'GET /api/cli/me':
      case 'DELETE /api/cli/token': {
        const user = qul.tokens.get(bearer)
        if (!user)
          return json(response, 401, {
            error: 'invalid_token',
            error_description: 'Sign in with `qul auth login`, or set QUL_TOKEN.',
            download_mode: downloadMode,
          })
        if (request.method === 'DELETE') {
          qul.tokens.delete(bearer)
          response.writeHead(204).end()
          return
        }
        const token = {
          name: 'qul CLI',
          prefix: bearer.slice(0, 12),
          scopes: ['read'],
          created_at: '2026-12-04T00:00:00Z',
          expires_at: '2027-12-04T00:00:00Z',
        }
        return json(response, 200, { user, token, download_mode: downloadMode })
      }
      default:
        response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>Not found</h1>')
    }
  })
  return qul
}

class Capture extends Writable {
  text = ''
  _write(chunk, _encoding, callback) {
    this.text += chunk
    this.emit('text')
    callback()
  }

  // Resolves with the first match of `pattern` once it has been written.
  waitFor(pattern) {
    return new Promise((resolve) => {
      const check = () => {
        const match = this.text.match(pattern)
        if (!match) return
        this.off('text', check)
        resolve(match)
      }
      this.on('text', check)
      check()
    })
  }
}

// Starts qul in-process against `env` alone (never the developer's own environment).
export function startCli(argv, { env = {}, cwd, openUrl = () => {}, tty = false } = {}) {
  const stdout = new Capture()
  const stderr = new Capture()
  const stdin = new PassThrough()
  stdin.isTTY = tty
  const exit = run(argv, { env: { QUL_NO_OPEN: '1', ...env }, cwd, stdin, stdout, stderr, openUrl })
  return { stdout, stderr, stdin, exit }
}

export async function runCli(argv, options) {
  const cli = startCli(argv, options)
  const code = await cli.exit
  return { code, stdout: cli.stdout.text, stderr: cli.stderr.text }
}
