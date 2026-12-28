import pkg from '../package.json' with { type: 'json' }
import { CliError } from './errors.mjs'

// Sent on every request: QUL's download route answers a request carrying it with JSON 401, 403
// and 429 bodies instead of a sign-in redirect.
export const CLIENT = `qul-cli/${pkg.version}`

export function clientHeaders(token) {
  const headers = { accept: 'application/json', 'user-agent': CLIENT, 'x-qul-client': CLIENT }
  if (token) headers.authorization = `Bearer ${token}`
  return headers
}

// fetch, with a CLI error naming the host instead of a bare "fetch failed".
export async function send(url, init) {
  try {
    return await fetch(url, init)
  } catch (error) {
    throw new CliError(`Could not reach ${new URL(url).origin}: ${error.cause?.message ?? error.message}`)
  }
}

// A request to the QUL site. `path` is a site path such as /api/cli/me.
export function api(ctx, path, { method = 'GET', token, json } = {}) {
  const headers = clientHeaders(token)
  const init = { method, headers }
  if (json) {
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(json)
  }
  return send(new URL(path, ctx.baseUrl), init)
}

export async function getJson(ctx, path) {
  const response = await api(ctx, path)
  if (!response.ok) throw await responseError(response)
  return readJson(response)
}

// A successful response's JSON body. A proxy or captive portal answering HTML gets a CLI error.
export async function readJson(response) {
  try {
    return await response.json()
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw new CliError(`${response.url} did not answer with JSON.`)
  }
}

// QUL's JSON errors are { error, error_description }; anything else is named by its status.
export async function responseError(response) {
  let body = {}
  if (response.headers.get('content-type')?.includes('json')) body = await response.json().catch(() => ({}))
  const error = new CliError(
    body.error_description || body.error || `${response.url} answered ${response.status} ${response.statusText}`.trim(),
  )
  error.status = response.status
  error.code = body.error
  return error
}
