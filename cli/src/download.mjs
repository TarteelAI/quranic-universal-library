import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { CliError } from './errors.mjs'
import { clientHeaders, responseError, send } from './http.mjs'

const MAX_REDIRECTS = 5

// Two descriptions ({ md5, byte_size, updated_at }) of a file name the same blob: by MD5 when
// both have one, else by size and creation time (legacy blobs without a checksum).
export function sameBlob(a, b) {
  if (a.md5 && b.md5) return a.md5 === b.md5
  return a.byte_size === b.byte_size && Date.parse(a.updated_at) === Date.parse(b.updated_at)
}

// The MD5 and size of a file on disk, or null when it is missing.
export async function fileBlob(path) {
  const hash = createHash('md5')
  let byte_size = 0
  try {
    for await (const chunk of createReadStream(path)) {
      hash.update(chunk)
      byte_size += chunk.length
    }
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  return { md5: hash.digest('hex'), byte_size }
}

// Bytes on disk are the locked blob: by MD5, else by size when the blob has no MD5.
export function matchesBlob(local, blob) {
  return Boolean(local) && (blob.md5 ? local.md5 === blob.md5 : local.byte_size === blob.byte_size)
}

// The blob QUL is serving right now, from the headers of its (uncached) download redirect.
function liveBlob(response) {
  const byteSize = response.headers.get('x-qul-file-byte-size')
  if (!byteSize) return null
  const md5 = response.headers.get('x-qul-file-md5')?.toLowerCase()
  const updatedAt = new Date(response.headers.get('x-qul-file-updated-at'))
  if (Number.isNaN(updatedAt.getTime())) return null
  return {
    md5: /^[0-9a-f]{32}$/.test(md5) ? md5 : null,
    byte_size: Number(byteSize),
    // Rails sends the app's zone; the lockfile keeps UTC like the manifest.
    updated_at: updatedAt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
  }
}

// QUL's own statuses get guidance; storage gets a bare status (its URL may carry a signature).
async function downloadError(ctx, response, label, auth) {
  if (new URL(response.url).origin !== ctx.baseUrl) {
    return new CliError(`Downloading ${label} failed: the file storage answered ${response.status}.`)
  }
  switch (response.status) {
    case 401:
      return new CliError(
        auth
          ? `QUL rejected the token from ${auth.source} (revoked or expired). Run \`qul auth login\`, or set QUL_TOKEN.`
          : `Downloading ${label} requires signing in to ${ctx.baseUrl}. Run \`qul auth login\`, or set QUL_TOKEN.`,
      )
    case 403:
      return new CliError(`${label} is restricted; QUL does not allow this account to download it.`)
    case 404:
      return new CliError(`${label} was not found on ${ctx.baseUrl}; it may have been unpublished. Run \`qul check\`.`)
    case 429:
      return new CliError('QUL is rate limiting downloads. Wait a minute and try again.')
    default:
      return responseError(response)
  }
}

// GETs a QUL download URL one hop at a time. The first hop is QUL's own redirect, whose headers
// describe the live blob. The token goes to the QUL origin only: once a redirect leaves it
// (storage), Authorization is never sent again.
async function fetchDownload(ctx, path, label, auth) {
  let url = new URL(path, ctx.baseUrl)
  let token = auth?.token
  let live = null
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.origin !== ctx.baseUrl) token = undefined
    const response = await send(url, { headers: clientHeaders(token), redirect: 'manual' })
    if (hop === 0) live = liveBlob(response)
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel()
      const next = new URL(location, url)
      if (!['http:', 'https:'].includes(next.protocol) || (url.protocol === 'https:' && next.protocol === 'http:')) {
        throw new CliError(`Refusing to follow the download redirect for ${label} to ${next.protocol}//${next.host}.`)
      }
      url = next
      continue
    }
    if (response.ok) return { response, live }
    throw await downloadError(ctx, response, label, auth)
  }
  throw new CliError(`Too many redirects downloading ${label}.`)
}

function describe(blob) {
  return blob.md5 ? `MD5 ${blob.md5}` : `${blob.byte_size} bytes`
}

// Which blob the downloaded bytes are, given the blob we expected and the one QUL says it serves.
// Returns the verified blob, or throws: corrupt bytes are never accepted, and bytes of a newer blob
// than expected only when `acceptLive` (a stale edge-cached manifest); otherwise the error has
// code 'moved'.
function verify(ctx, label, got, expected, live, acceptLive) {
  const matches = (blob) => (blob.md5 ? got.md5 === blob.md5 : got.byte_size === blob.byte_size)
  const corrupt = (blob) => {
    const actual = blob.md5 ? `MD5 ${got.md5}` : `${got.byte_size} bytes`
    return new CliError(
      `${label} failed verification (expected ${describe(blob)}, got ${actual}). The download was discarded; try again.`,
    )
  }
  const newer = live && !sameBlob(live, expected)
  const blob = newer ? live : expected
  if (!matches(blob)) throw corrupt(blob)
  if (newer) {
    if (!acceptLive) {
      const error = new CliError(`${label} has changed on QUL since qul.lock was written.`)
      error.code = 'moved'
      throw error
    }
    ctx.stderr.write(`note: the catalog manifest is behind the live file for ${label}; recorded the live file.\n`)
  }
  if (!blob.md5)
    ctx.stderr.write(`warning: QUL has no MD5 for ${label}; only its size (${got.byte_size} bytes) was checked.\n`)
  return { md5: blob.md5, byte_size: got.byte_size, updated_at: blob.updated_at }
}

// Downloads `path` (a QUL download URL) to `target`: streamed into a temporary file beside it
// while hashing, verified, then renamed into place. Nothing is left behind on failure.
export async function download(ctx, { label, path, auth, expected, target, acceptLive }) {
  const { response, live } = await fetchDownload(ctx, path, label, auth)
  await mkdir(dirname(target), { recursive: true })
  const tmp = join(dirname(target), `.${basename(target)}.${randomBytes(6).toString('hex')}.part`)
  const hash = createHash('md5')
  let byteSize = 0
  try {
    const file = await open(tmp, 'wx')
    try {
      for await (const chunk of response.body) {
        hash.update(chunk)
        byteSize += chunk.length
        await file.write(chunk)
      }
    } catch (error) {
      throw new CliError(`The download of ${label} was interrupted: ${error.cause?.message ?? error.message}`)
    } finally {
      await file.close()
    }
    const blob = verify(ctx, label, { md5: hash.digest('hex'), byte_size: byteSize }, expected, live, acceptLive)
    await rename(tmp, target)
    return blob
  } finally {
    await rm(tmp, { force: true })
  }
}
