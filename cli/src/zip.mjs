import { constants } from 'node:fs'
import { lstat, mkdir, open } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'
import { CliError } from './errors.mjs'

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const S_IFMT = 0o170000
const S_IFLNK = 0o120000
// Bounds on what one archive may expand to in memory, far above any QUL export.
const MAX_ENTRIES = 20_000
const MAX_TOTAL_SIZE = 1024 ** 3
// O_NOFOLLOW (Windows has none) backs extractZip's lstat check against a link made in between.
const { O_CREAT, O_EXCL, O_NOFOLLOW = 0, O_TRUNC, O_WRONLY } = constants

// A ZIP starts with a local file header, or is an empty archive (its end record alone).
export function isZip(buffer) {
  if (buffer.length < 4) return false
  const signature = buffer.readUInt32LE(0)
  return signature === LOCAL || (signature === EOCD && buffer.length >= 22)
}

function fail(message) {
  throw new CliError(`Cannot extract the archive: ${message}.`)
}

// The end of central directory record sits in the last 22 + 65535 (comment) bytes.
function endOfCentralDirectory(buffer) {
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 22 - 0xffff); at--) {
    if (buffer.readUInt32LE(at) === EOCD) return at
  }
  return fail('no ZIP end of central directory')
}

// A relative path that stays inside `root`, or a failure naming the entry.
function safePath(root, name) {
  const path = name.replaceAll('\\', '/')
  if (path.includes('\0') || path.startsWith('/') || /^[a-z]:/i.test(path) || path.split('/').includes('..')) {
    fail(`entry "${name}" points outside the destination`)
  }
  const target = resolve(root, path)
  if (!target.startsWith(root + sep)) fail(`entry "${name}" points outside the destination`)
  return target
}

// Every entry of a ZIP (Store or Deflate, no ZIP64, no encryption), checked against its size and
// CRC-32. Nothing is written until the whole archive has been read and every path checked. The
// declared sizes are capped before anything is inflated, so a small archive cannot exhaust memory.
export function readZip(buffer, root, { maxEntries = MAX_ENTRIES, maxTotalSize = MAX_TOTAL_SIZE } = {}) {
  const eocd = endOfCentralDirectory(buffer)
  const count = buffer.readUInt16LE(eocd + 10)
  let at = buffer.readUInt32LE(eocd + 16)
  if (count === 0xffff || at === 0xffffffff) fail('ZIP64 archives are not supported')
  if (count > maxEntries) fail(`it has more than ${maxEntries} entries`)
  const entries = []
  let totalSize = 0
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CENTRAL) fail('corrupt central directory')
    const flags = buffer.readUInt16LE(at + 8)
    const method = buffer.readUInt16LE(at + 10)
    const crc = buffer.readUInt32LE(at + 16)
    const compressedSize = buffer.readUInt32LE(at + 20)
    const size = buffer.readUInt32LE(at + 24)
    const nameLength = buffer.readUInt16LE(at + 28)
    const next = at + 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32)
    const mode = buffer.readUInt32LE(at + 38) >>> 16
    const offset = buffer.readUInt32LE(at + 42)
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength)
    at = next

    const path = safePath(root, name)
    if ((mode & S_IFMT) === S_IFLNK) fail(`entry "${name}" is a symbolic link`)
    if (name.endsWith('/')) {
      entries.push({ name, path, directory: true })
      continue
    }
    if (flags & 1) fail(`entry "${name}" is encrypted`)
    if (method !== 0 && method !== 8) fail(`entry "${name}" uses compression method ${method}`)
    if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== LOCAL)
      fail(`entry "${name}" has no local header`)
    const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28)
    const raw = buffer.subarray(start, start + compressedSize)
    if (raw.length !== compressedSize) fail(`entry "${name}" is truncated`)
    totalSize += size
    if (totalSize > maxTotalSize) fail(`it expands to more than ${maxTotalSize} bytes`)
    let data
    try {
      data = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) })
    } catch {
      fail(`entry "${name}" does not inflate to its declared size`)
    }
    if (data.length !== size || crc32(data) !== crc) fail(`entry "${name}" fails its CRC-32 check`)
    entries.push({ name, path, data })
  }
  return entries
}

export async function lstatOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// Makes `root` and the directories below it down to `path`, one at a time, refusing a symbolic
// link among them: a link already in the destination (a cloned repository's) must not carry a
// write outside it. Links above `root` are the user's own and are followed. `refuse` throws.
export async function makeDirectories(root, path, refuse = fail) {
  let dir = root
  for (const part of ['', ...relative(root, path).split(sep).filter(Boolean)]) {
    dir = join(dir, part)
    const stats = await lstatOrNull(dir)
    if (!stats) await mkdir(dir, { recursive: dir === root })
    else if (stats.isSymbolicLink()) refuse(`${dir} is a symbolic link`)
    else if (!stats.isDirectory()) refuse(`${dir} is not a directory`)
  }
}

// Extracts a ZIP into `dir`. Existing files are replaced, or kept when `overwrite` is false; a
// symbolic link in the way is never followed. Returns the number of files written.
export async function extractZip(buffer, dir, { overwrite = true, ...limits } = {}) {
  const root = resolve(dir)
  let written = 0
  for (const entry of readZip(buffer, root, limits)) {
    await makeDirectories(root, entry.directory ? entry.path : dirname(entry.path))
    if (entry.directory) continue
    if ((await lstatOrNull(entry.path))?.isSymbolicLink()) fail(`${entry.path} is a symbolic link`)
    let file
    try {
      file = await open(entry.path, O_WRONLY | O_CREAT | O_NOFOLLOW | (overwrite ? O_TRUNC : O_EXCL))
    } catch (error) {
      if (error.code === 'EEXIST') continue
      if (error.code === 'ELOOP') fail(`${entry.path} is a symbolic link`)
      throw error
    }
    try {
      await file.writeFile(entry.data)
    } finally {
      await file.close()
    }
    written++
  }
  return written
}
