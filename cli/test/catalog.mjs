import { createHash } from 'node:crypto'
import { crc32, deflateRawSync } from 'node:zlib'
import { fakeQul, json, listen } from './helpers.mjs'

export const md5 = (bytes) => createHash('md5').update(bytes).digest('hex')

// A ZIP of { name, data, method (0 Store, 8 Deflate), mode (Unix mode bits) } entries.
export function zip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data = Buffer.alloc(0), method = 8, mode = 0o100644 } of entries) {
    const bytes = Buffer.from(data)
    const stored = method === 8 ? deflateRawSync(bytes) : bytes
    const nameBytes = Buffer.from(name)
    const fields = (header, at) => {
      header.writeUInt16LE(0x0800, at) // UTF-8 names
      header.writeUInt16LE(method, at + 2)
      header.writeUInt32LE(crc32(bytes), at + 8)
      header.writeUInt32LE(stored.length, at + 12)
      header.writeUInt32LE(bytes.length, at + 16)
      header.writeUInt16LE(nameBytes.length, at + 20)
    }
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    fields(local, 6)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE((3 << 8) | 20, 4)
    central.writeUInt16LE(20, 6)
    fields(central, 8)
    central.writeUInt32LE(mode * 0x10000, 38)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, stored)
    centrals.push(central, nameBytes)
    offset += 30 + nameBytes.length + stored.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

let nextFileId = 100

// A file of a resource: its bytes and the blob facts QUL derives from them. `legacy` blobs have no
// checksum, like old uploads (md5 null, no X-QUL-File-MD5 header).
export function file(bytes, { format = 'json', filename, legacy = false, updated_at = '2026-11-01T00:00:00Z' } = {}) {
  const id = nextFileId++
  return { id, format, file_type: format, filename: filename ?? `file-${id}.${format}.zip`, bytes, legacy, updated_at }
}

// Replaces a file's blob, as a new export does: new bytes, a new creation time.
export function replaceBlob(f, bytes, updated_at = '2026-12-02T00:00:00Z') {
  Object.assign(f, { bytes, updated_at })
}

function fileJson(resource, f) {
  const fields = {
    id: f.id,
    name: f.filename,
    filename: f.filename,
    format: f.format,
    file_type: f.file_type,
    md5: f.legacy ? null : md5(f.bytes),
    byte_size: f.bytes.length,
    updated_at: f.updated_at,
  }
  if (resource.restricted) return fields
  return { ...fields, download_url: `/resources/${resource.type}/${resource.slug}/download/${f.id}` }
}

// A QUL site with a catalog, and a storage server on another origin that QUL's download route
// redirects to (or, for `sameOrigin` files, a path on QUL itself). `resources` are
// { slug, type, files, requires, status, superseded_by, restricted, licence, changelog }.
// `freeze()` pins the manifest as an edge cache would; `corrupt` makes storage flip a byte,
// `storageStatus` makes it fail with that status and `omitHeaders` drops those download headers.
export async function fakeCatalog(t, { resources, kits = [], downloadMode = 'public', users } = {}) {
  const catalog = { resources, kits, frozen: null, corrupt: false, storageRequests: [], omitHeaders: [] }
  const find = (id) => {
    for (const resource of catalog.resources) {
      const f = resource.files.find((candidate) => candidate.id === id)
      if (f) return { resource, f }
    }
    return {}
  }
  const manifest = () => ({
    manifest_version: 1,
    resources: Object.fromEntries(
      catalog.resources.map((r) => [
        r.slug,
        {
          type: r.type,
          name: r.slug,
          status: r.status ?? 'stable',
          superseded_by: r.superseded_by ?? null,
          restricted: Boolean(r.restricted),
          requires: r.requires ?? [],
          licence: r.licence ?? null,
          files: r.files.map((f) => fileJson(r, f)),
          changelog: r.changelog ?? [],
        },
      ]),
    ),
  })
  catalog.freeze = () => (catalog.frozen = JSON.parse(JSON.stringify(manifest())))
  catalog.thaw = () => (catalog.frozen = null)

  const serveBlob = (request, response) => {
    const { f } = find(Number(request.url.match(/\/blobs\/(\d+)/)[1]))
    if (catalog.storageStatus) return response.writeHead(catalog.storageStatus).end('<Error>Expired</Error>')
    const bytes = Buffer.from(f.bytes)
    if (catalog.corrupt) bytes[0] ^= 0xff
    response.writeHead(200, { 'content-type': 'application/zip', 'content-length': bytes.length }).end(bytes)
  }
  catalog.storage = await listen(t, (request, response) => {
    catalog.storageRequests.push({ url: request.url, headers: request.headers })
    serveBlob(request, response)
  })

  const qul = await fakeQul(t, {
    users,
    downloadMode,
    routes: {
      'GET /api/catalog/manifest.json': (_req, res) => json(res, 200, catalog.frozen ?? manifest()),
      'GET /api/catalog/kits.json': (_req, res) => json(res, 200, { kits: catalog.kits }),
      'GET /api/catalog/index.json': (_req, res) =>
        json(res, 200, { resources: catalog.resources.map((r) => ({ slug: r.slug, licence: r.licence ?? null })) }),
    },
    handle(request, response, url, bearer) {
      if (url.pathname.startsWith('/blobs/')) {
        serveBlob(request, response)
        return true
      }
      const match = url.pathname.match(/^\/resources\/[^/]+\/[^/]+\/download\/(\d+)$/)
      if (!match) return false
      const { resource, f } = find(Number(match[1]))
      if (!f) {
        response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>Not found</h1>')
        return true
      }
      if (bearer && !qul.tokens.has(bearer)) {
        const challenge = { 'www-authenticate': 'Bearer error="invalid_token"' }
        json(response, 401, { error: 'invalid_token', error_description: 'Sign in with `qul auth login`.' }, challenge)
        return true
      }
      if (!bearer && downloadMode === 'sign_in') {
        json(response, 401, { error: 'sign_in_required', error_description: 'Sign in with `qul auth login`.' })
        return true
      }
      if (resource.restricted) {
        json(response, 403, { error: 'restricted' })
        return true
      }
      const headers = {
        location: f.sameOrigin ? `/blobs/${f.id}` : `${catalog.storage}/blobs/${f.id}?signature=abc`,
        'x-qul-file-byte-size': String(f.bytes.length),
        // Rails sends created_at in the app's zone, not always UTC: here +03:00, the same instant.
        'x-qul-file-updated-at': new Date(Date.parse(f.updated_at) + 3 * 3600_000).toISOString().replace('Z', '+03:00'),
      }
      if (!f.legacy) headers['x-qul-file-md5'] = md5(f.bytes)
      for (const name of catalog.omitHeaders) delete headers[name]
      response.writeHead(302, headers).end()
      return true
    },
  })
  catalog.qul = qul
  catalog.origin = qul.origin
  return catalog
}
