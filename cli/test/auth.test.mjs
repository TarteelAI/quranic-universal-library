import assert from 'node:assert/strict'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { Server } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import { fakeQul, runCli, startCli, tempDir } from './helpers.mjs'

async function setup(t, options) {
  const qul = await fakeQul(t, options)
  const configDir = await tempDir(t)
  const env = { QUL_BASE_URL: qul.origin, QUL_CONFIG_DIR: configDir }
  const credentials = join(configDir, 'credentials.json')
  return { qul, env, credentials }
}

// Plays the browser: follows /cli/authorize to the loopback callback.
const browser = (url) => fetch(url)

test('auth login completes the PKCE loopback flow and stores the token 0600', async (t) => {
  const { qul, env, credentials } = await setup(t)
  let opened
  const result = await runCli(['auth', 'login'], { env, openUrl: (url) => browser((opened = url)) })

  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /Signed in to http:\/\/127\.0\.0\.1:\d+\. The token expires on 2027-12-04\./)
  const authorize = new URL(opened)
  assert.equal(authorize.origin + authorize.pathname, `${qul.origin}/cli/authorize`)
  assert.match(authorize.searchParams.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/callback$/)
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256')
  assert.match(authorize.searchParams.get('code_challenge'), /^[\w-]{43}$/)
  assert.ok(authorize.searchParams.get('state').length >= 22)
  assert.ok(result.stderr.includes(opened), 'the URL is printed for a browser on another machine')

  const exchange = qul.requests.find((r) => r.path === '/api/cli/token')
  assert.equal(exchange.body.redirect_uri, authorize.searchParams.get('redirect_uri'))
  assert.match(exchange.headers['x-qul-client'], /^qul-cli\/\d+\.\d+\.\d+$/)

  assert.equal((await stat(credentials)).mode & 0o777, 0o600)
  const stored = JSON.parse(await readFile(credentials, 'utf8'))
  assert.deepEqual(stored, {
    [qul.origin]: { access_token: 'qul_issued1', scope: 'read', expires_at: '2027-12-04T00:00:00Z' },
  })
  assert.ok(
    !result.stdout.includes('qul_issued1') && !result.stderr.includes('qul_issued1'),
    'the token is never printed',
  )
})

test('auth login ignores a stray callback with bad state and completes on the valid callback', async (t) => {
  const { qul, env, credentials } = await setup(t)
  const strayThenValid = async (url) => {
    const callback = new URL(new URL(url).searchParams.get('redirect_uri'))
    callback.search = '?code=code-1&state=forged'
    const bad = await fetch(callback)
    assert.equal(bad.status, 400)
    assert.ok(!qul.requests.some((r) => r.path === '/api/cli/token'), 'stray callback exchanges no code')
    await browser(url)
  }
  const result = await runCli(['auth', 'login'], { env, openUrl: strayThenValid })

  assert.equal(result.code, 0, result.stderr)
  assert.equal(JSON.parse(await readFile(credentials, 'utf8'))[qul.origin].access_token, 'qul_issued1')
})

test('auth login reports a denial in the browser', async (t) => {
  const { env } = await setup(t)
  const deny = (url) => {
    const params = new URL(url).searchParams
    const callback = new URL(params.get('redirect_uri'))
    callback.search = `?error=access_denied&state=${params.get('state')}`
    return fetch(callback)
  }
  const result = await runCli(['auth', 'login'], { env, openUrl: deny })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /cancelled in the browser/)
})

test('auth login --manual exchanges a pasted code without binding a port', async (t) => {
  const { qul, env, credentials } = await setup(t)
  const listen = t.mock.method(Server.prototype, 'listen')
  const cli = startCli(['auth', 'login', '--manual'], { env, openUrl: () => assert.fail('manual mode opens nothing') })

  const [url] = await cli.stderr.waitFor(/http:\/\/\S+\/cli\/authorize\S+/)
  const params = new URL(url).searchParams
  assert.equal(params.get('mode'), 'manual')
  assert.equal(params.get('redirect_uri'), null)
  assert.equal(params.get('state'), null)
  const code = await (await fetch(url)).text()
  await cli.stderr.waitFor(/Paste the code/)
  cli.stdin.write(`${code}\n`)

  assert.equal(await cli.exit, 0, cli.stderr.text)
  assert.equal(listen.mock.callCount(), 0)
  assert.equal(qul.requests.find((r) => r.path === '/api/cli/token').body.redirect_uri, undefined)
  assert.equal(JSON.parse(await readFile(credentials, 'utf8'))[qul.origin].access_token, 'qul_issued1')
})

test('auth login --manual takes a piped code with no trailing newline', async (t) => {
  const { qul, env, credentials } = await setup(t)
  const cli = startCli(['auth', 'login', '--manual'], { env })
  const [url] = await cli.stderr.waitFor(/http:\/\/\S+\/cli\/authorize\S+/)
  cli.stdin.end(await (await fetch(url)).text())

  assert.equal(await cli.exit, 0, cli.stderr.text)
  assert.equal(JSON.parse(await readFile(credentials, 'utf8'))[qul.origin].access_token, 'qul_issued1')
})

test('auth login --manual fails cleanly when stdin ends before a code', async (t) => {
  const { env } = await setup(t)
  const cli = startCli(['auth', 'login', '--manual'], { env })
  await cli.stderr.waitFor(/Paste the code/)
  cli.stdin.end()
  assert.equal(await cli.exit, 1)
  assert.match(cli.stderr.text, /qul: No code was entered\./)
})

test('auth status uses QUL_TOKEN over the stored token', async (t) => {
  const { qul, env } = await setup(t, { users: { qul_fromenv: { name: 'Env User', email: 'e@example.com' } } })
  assert.equal((await runCli(['auth', 'status'], { env })).code, 1, 'nothing stored yet')
  await runCli(['auth', 'login'], { env, openUrl: browser })

  const stored = await runCli(['auth', 'status'], { env })
  assert.equal(stored.code, 0, stored.stderr)
  assert.match(
    stored.stdout,
    /as Test User <test@example\.com>\nToken: qul_issued1… from credentials file, expires 2027-12-04\nDownload mode: sign_in/,
  )

  const fromEnv = await runCli(['auth', 'status'], { env: { ...env, QUL_TOKEN: 'qul_fromenv' } })
  assert.equal(fromEnv.code, 0, fromEnv.stderr)
  assert.match(fromEnv.stdout, /as Env User <e@example\.com>/)
  assert.match(fromEnv.stdout, /from QUL_TOKEN/)
  assert.equal(qul.requests.at(-1).headers.authorization, 'Bearer qul_fromenv')
})

test('auth logout revokes the token on the server and deletes it locally', async (t) => {
  const { qul, env, credentials } = await setup(t)
  await runCli(['auth', 'login'], { env, openUrl: browser })

  const result = await runCli(['auth', 'logout'], { env })
  assert.equal(result.code, 0, result.stderr)
  const revoke = qul.requests.find((r) => r.method === 'DELETE')
  assert.equal(revoke.headers.authorization, 'Bearer qul_issued1')
  assert.equal(qul.tokens.has('qul_issued1'), false)
  await assert.rejects(stat(credentials), { code: 'ENOENT' })

  const status = await runCli(['auth', 'status'], { env })
  assert.equal(status.code, 1)
  assert.match(status.stderr, /Not signed in.*Download mode: sign_in \(downloads require an account\)/)
})

test('auth status reports download_mode when signed out in public mode', async (t) => {
  const { env } = await setup(t, { downloadMode: 'public' })
  const status = await runCli(['auth', 'status'], { env })
  assert.equal(status.code, 1)
  assert.match(status.stderr, /Not signed in.*Download mode: public \(downloads work without an account\)/)
})

test('auth status names a revoked token', async (t) => {
  const { env } = await setup(t)
  const result = await runCli(['auth', 'status'], { env: { ...env, QUL_TOKEN: 'qul_revoked' } })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /token from QUL_TOKEN was rejected/)
  assert.ok(!result.stderr.includes('qul_revoked'))
})

test('a stored token is only sent to the site that issued it', async (t) => {
  const { qul, env } = await setup(t)
  await runCli(['auth', 'login'], { env, openUrl: browser })
  const other = await fakeQul(t)
  const result = await runCli(['auth', 'status'], { env: { ...env, QUL_BASE_URL: other.origin } })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /Not signed in/)
  assert.equal(other.requests.length, 1)
  assert.equal(other.requests[0].headers.authorization, undefined)
  assert.ok(qul.tokens.has('qul_issued1'))
})

test('auth login again revokes the token it replaces, and still signs in when QUL already forgot it', async (t) => {
  const { qul, env, credentials } = await setup(t)
  await runCli(['auth', 'login'], { env, openUrl: browser })

  const again = await runCli(['auth', 'login'], { env, openUrl: browser })
  assert.equal(again.code, 0, again.stderr)
  const revoke = qul.requests.find((r) => r.method === 'DELETE')
  assert.equal(revoke.headers.authorization, 'Bearer qul_issued1')
  assert.deepEqual([...qul.tokens.keys()], ['qul_issued2'])
  assert.equal(JSON.parse(await readFile(credentials, 'utf8'))[qul.origin].access_token, 'qul_issued2')

  qul.tokens.clear()
  const third = await runCli(['auth', 'login'], { env, openUrl: browser })
  assert.equal(third.code, 0, third.stderr)
  assert.equal(third.stderr.includes('warning'), false)
  assert.equal(JSON.parse(await readFile(credentials, 'utf8'))[qul.origin].access_token, 'qul_issued3')
})

test('QUL_BASE_URL may only be plain http on this machine', async (t) => {
  const env = { QUL_CONFIG_DIR: await tempDir(t), QUL_TOKEN: 'qul_x' }
  for (const url of ['http://qul.tarteel.ai', 'http://10.0.0.5:3000', 'ftp://qul.tarteel.ai']) {
    const result = await runCli(['auth', 'status'], { env: { ...env, QUL_BASE_URL: url } })
    assert.equal(result.code, 1)
    assert.match(result.stderr, /QUL_BASE_URL must be an https URL \(http only for localhost\)/)
  }
  for (const url of ['http://localhost:9', 'http://127.0.0.1:9', 'http://[::1]:9']) {
    const result = await runCli(['auth', 'status'], { env: { ...env, QUL_BASE_URL: url } })
    assert.match(result.stderr, /Could not reach/, url)
  }
})

test('a credentials file that is not a JSON object is named, not a crash', async (t) => {
  const { env, credentials } = await setup(t)
  await mkdir(env.QUL_CONFIG_DIR, { recursive: true })
  for (const text of ['null', '[]', '"token"', '{ not json']) {
    await writeFile(credentials, text)
    const result = await runCli(['auth', 'status'], { env })
    assert.equal(result.code, 1, text)
    assert.match(
      result.stderr,
      /credentials\.json is not a valid credentials file\. Delete it and run `qul auth login`\./,
    )
  }
})

test('a success that is not JSON (a proxy, a captive portal) is a CLI error', async (t) => {
  const page = (_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Hi</h1>')
  const { env } = await setup(t, { routes: { 'GET /api/cli/me': page } })
  const result = await runCli(['auth', 'status'], { env: { ...env, QUL_TOKEN: 'qul_x' } })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /^qul: http:\/\/127\.0\.0\.1:\d+\/api\/cli\/me did not answer with JSON\.$/m)
})
