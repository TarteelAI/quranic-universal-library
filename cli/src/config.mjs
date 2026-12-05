import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { CliError } from './errors.mjs'

export const DEFAULT_BASE_URL = 'https://qul.tarteel.ai'

// https, or plain http to this machine only (a local QUL): tokens and codes never cross a network
// in the clear.
export function isSecure(url) {
  const loopback = ['localhost', '[::1]'].includes(url.hostname) || /^127(\.\d{1,3}){3}$/.test(url.hostname)
  return url.protocol === 'https:' || (url.protocol === 'http:' && loopback)
}

// The QUL site the CLI talks to, as an origin (QUL_BASE_URL, else qul.tarteel.ai).
export function baseUrl(env) {
  const value = env.QUL_BASE_URL || DEFAULT_BASE_URL
  let url
  try {
    url = new URL(value)
  } catch {
    throw new CliError(`QUL_BASE_URL is not a URL: ${value}`)
  }
  if (!isSecure(url)) {
    throw new CliError(`QUL_BASE_URL must be an https URL (http only for localhost): ${value}`)
  }
  return url.origin
}

function credentialsPath(env) {
  const dir = env.QUL_CONFIG_DIR || join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'qul')
  return join(dir, 'credentials.json')
}

// credentials.json maps a site origin to its token, so a token is only ever sent to the site
// that issued it: { "<origin>": { access_token, scope, expires_at } }.
async function readCredentials(env) {
  let credentials
  try {
    credentials = JSON.parse(await readFile(credentialsPath(env), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    if (!(error instanceof SyntaxError)) throw error
  }
  if (typeof credentials !== 'object' || credentials === null || Array.isArray(credentials)) {
    throw new CliError(`${credentialsPath(env)} is not a valid credentials file. Delete it and run \`qul auth login\`.`)
  }
  return credentials
}

// Owner-only from the first byte: a fresh 0600 file renamed over the old one.
async function writeCredentials(env, credentials) {
  const path = credentialsPath(env)
  if (Object.keys(credentials).length === 0) {
    await rm(path, { force: true })
    return
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(tmp, `${JSON.stringify(credentials, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
    await rename(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}

export async function storedToken(env, origin) {
  return (await readCredentials(env))[origin]?.access_token ?? null
}

export async function saveToken(env, origin, { access_token, scope, expires_at }) {
  const credentials = await readCredentials(env)
  credentials[origin] = { access_token, scope, expires_at }
  await writeCredentials(env, credentials)
}

export async function forgetToken(env, origin) {
  const credentials = await readCredentials(env)
  delete credentials[origin]
  await writeCredentials(env, credentials)
}

// The token to send: QUL_TOKEN wins over the stored one. Null when there is neither.
export async function resolveToken(env, origin) {
  if (env.QUL_TOKEN) return { token: env.QUL_TOKEN, source: 'QUL_TOKEN' }
  const token = await storedToken(env, origin)
  return token ? { token, source: 'credentials file' } : null
}
