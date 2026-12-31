import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, posix, relative, resolve, sep } from 'node:path'
import { resolveToken } from './config.mjs'
import { checkDestination, download, fileBlob, matchesBlob, sameBlob } from './download.mjs'
import { CliError } from './errors.mjs'
import { getJson } from './http.mjs'
import { LOCK_FILE, readLock, writeLock } from './lock.mjs'
import { ask } from './prompt.mjs'
import { extractZip, isZip } from './zip.mjs'

// With no --format, the first of these a resource has, else its first file.
const FORMAT_PREFERENCE = ['json', 'sqlite', 'csv']

const blobOf = ({ md5, byte_size, updated_at }) => ({ md5, byte_size, updated_at })
const warn = (ctx, message) => ctx.stderr.write(`warning: ${message}\n`)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const supersededNote = (replacement) => `superseded${replacement ? ` by ${replacement}` : ''}`

function megabytes(bytes) {
  return `${(bytes / 1e6).toFixed(bytes < 1e5 ? 2 : 1)} MB`
}

// A lockfile is tied to the site it was written against, which must be the one qul is using.
function checkSite(ctx, lock) {
  if (!lock || lock.qul_base_url === ctx.baseUrl) return
  // A cloned lockfile does not choose the site: the user names any site but the default one.
  throw new CliError(
    `${LOCK_FILE} was written against ${lock.qul_base_url}, not ${ctx.baseUrl}. If you trust that site, set QUL_BASE_URL=${lock.qul_base_url}.`,
  )
}

async function requireLock(ctx) {
  const lock = await readLock(ctx.cwd)
  if (!lock) throw new CliError(`No ${LOCK_FILE} in ${ctx.cwd}. Add datasets with \`qul add <slug>\`.`)
  return lock
}

async function loadLocked(ctx, slugs = []) {
  const lock = await requireLock(ctx)
  checkSite(ctx, lock)
  const unknown = slugs.filter((slug) => !Object.hasOwn(lock.resources, slug))
  if (unknown.length) throw new CliError(`Not in ${LOCK_FILE}: ${unknown.join(', ')}. Add them with \`qul add\`.`)
  return { lock, resources: await manifest(ctx) }
}

async function manifest(ctx) {
  const body = await getJson(ctx, '/api/catalog/manifest.json')
  if (body.manifest_version !== 1) {
    throw new CliError(`QUL sent manifest version ${body.manifest_version}; this qul understands 1. Update qul.`)
  }
  // Slugs index this map, so `toString` or `__proto__` must not find Object.prototype.
  return Object.setPrototypeOf(body.resources, null)
}

// The requested names as slugs: each a published resource, else (or with --kit) a starter kit,
// whose items and their requires are added.
async function resolveNames(ctx, resources, names, kitsOnly) {
  let kits
  const slugs = []
  for (const name of names) {
    if (!kitsOnly && resources[name]) {
      slugs.push(name)
      continue
    }
    kits ??= (await getJson(ctx, '/api/catalog/kits.json')).kits
    const kit = kits.find((k) => k.key === name)
    if (!kit) {
      throw new CliError(`No ${kitsOnly ? 'starter kit' : 'published resource or starter kit'} is called "${name}".`)
    }
    slugs.push(...kit.items.map((item) => item.resource.slug))
  }
  return slugs
}

// The slugs and everything they require, transitively, each once (cycles stop at a seen slug).
function withRequires(ctx, resources, slugs) {
  const seen = new Set()
  const visit = (slug, requiredBy = 'the starter kit') => {
    if (seen.has(slug)) return
    seen.add(slug)
    if (!resources[slug]) {
      warn(ctx, `${requiredBy} requires ${slug}, which is not published; skipping it.`)
      seen.delete(slug)
      return
    }
    for (const dependency of resources[slug].requires) visit(dependency, slug)
  }
  for (const slug of slugs) visit(slug)
  return [...seen]
}

// The file of `resource` to download. `wanted` (--format) is a file type (`woff2`,
// `translation-with-footnote-tags.json`) or a format (`json`), which several files can share: a
// translation has a JSON file for each way of writing its footnotes.
function pickFile(ctx, slug, resource, wanted, locked) {
  const files = resource.files.filter((file) => file.download_url)
  if (files.length === 0) throw new CliError(`${slug} has no downloadable files.`)
  const type = wanted?.toLowerCase()
  const typed = files.filter((file) => file.file_type.toLowerCase() === type)
  const matches = typed.length ? typed : files.filter((file) => file.format === type)
  const same = locked && files.find((file) => file.id === locked.file_id)
  if (wanted && matches.length === 0) warn(ctx, `${slug} has no ${wanted} file (it has ${fileTypes(files)}).`)
  if (same && (matches.length === 0 || matches.includes(same))) return same
  const preferred = FORMAT_PREFERENCE.map((format) => files.find((file) => file.format === format)).find(Boolean)
  const file = matches[0] ?? preferred ?? files[0]
  const others = files.filter((f) => f.format === file.format && f.file_type !== file.file_type)
  // Naming one file type leaves nothing to choose, unless it is also the format (`json`).
  if (others.length && (!typed.length || type === file.format)) {
    ctx.stderr.write(
      `note: ${slug} has more than one ${file.format} file; using ${file.file_type}. For another, pass --format with its type: ${fileTypes(others)}.\n`,
    )
  }
  return file
}

const fileTypes = (files) => [...new Set(files.map((file) => file.file_type))].join(', ')

// A path segment taken from QUL (a slug, a file name) that cannot climb out of its directory.
function segment(value, what) {
  const name = posix.basename(String(value).replaceAll('\\', '/'))
  if (!name || name === '.' || name === '..') throw new CliError(`QUL sent an unusable ${what}: "${value}".`)
  return name
}

// --dir as a project-relative POSIX path (lockfiles are shared across machines).
function projectDir(ctx, dir) {
  const path = relative(ctx.cwd, resolve(ctx.cwd, dir))
  if (path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path))
    throw new CliError(`--dir must be inside ${ctx.cwd}.`)
  return path.split(sep).join('/')
}

// Unpacks a downloaded archive into its own directory. Not a ZIP: nothing to extract.
async function extract(ctx, slug, path, overwrite) {
  const buffer = await readFile(path)
  if (!isZip(buffer)) {
    warn(ctx, `${slug} is not a ZIP archive; nothing was extracted.`)
    return false
  }
  const count = await extractZip(buffer, dirname(path), { overwrite })
  const into = relative(ctx.cwd, dirname(path)) || '.'
  if (count > 0) ctx.stdout.write(`  extracted ${plural(count, 'file')} into ${into}\n`)
  return true
}

async function planAdd(ctx, lock, resources, names, { kit, format, dir }) {
  const slugs = withRequires(ctx, resources, await resolveNames(ctx, resources, names, kit))
  const restricted = slugs.filter((slug) => resources[slug].restricted)
  if (restricted.length) {
    const pages = restricted.map((slug) => `${ctx.baseUrl}/resources/${resources[slug].type}/${slug}`)
    throw new CliError(
      `Restricted resources cannot be downloaded with qul: ${restricted.join(', ')}. Request access on ${pages.join(', ')}.`,
    )
  }
  for (const slug of slugs) {
    const { status, superseded_by } = resources[slug]
    if (status === 'superseded') {
      const hint = superseded_by ? `; consider \`qul add ${superseded_by}\`` : ''
      warn(ctx, `${slug} is ${supersededNote(superseded_by)}${hint}.`)
    }
  }
  const base = projectDir(ctx, dir)
  const plan = slugs.map((slug) => {
    const locked = lock.resources[slug]
    const file = pickFile(ctx, slug, resources[slug], format, locked)
    const local_path =
      locked?.file_id === file.id
        ? locked.local_path
        : posix.join(base, segment(slug, 'slug'), segment(file.filename, 'file name'))
    return { slug, file, locked, local_path }
  })
  return { slugs, plan }
}

export async function add(ctx, names, { kit = false, format, dir = 'qul', extract: unpack = false, yes = false }) {
  if (names.length === 0) throw new CliError('Name at least one resource slug or starter kit.', { exitCode: 2 })
  const existing = await readLock(ctx.cwd)
  checkSite(ctx, existing)
  const lock = existing ?? { version: 1, qul_base_url: ctx.baseUrl, resources: {} }
  const resources = await manifest(ctx)
  const { slugs, plan } = await planAdd(ctx, lock, resources, names, { kit, format, dir })

  if (ctx.stdin.isTTY && !yes) {
    const total = plan.reduce((sum, { file }) => sum + file.byte_size, 0)
    const question = `Add ${plural(plan.length, 'resource')} (${megabytes(total)}): ${slugs.join(', ')}?`
    if (!/^y(es)?$/i.test(await ask(ctx, `${question} [y/N] `))) throw new CliError('Nothing was added.')
  }

  const auth = await resolveToken(ctx.env, ctx.baseUrl)
  for (const { slug, file, locked, local_path } of plan) {
    const target = resolve(ctx.cwd, local_path)
    await checkDestination(ctx.cwd, target, slug)
    let blob = blobOf(file)
    if (matchesBlob(await fileBlob(target), blob)) {
      ctx.stdout.write(`${slug}: ${local_path} is already up to date\n`)
    } else {
      blob = await download(ctx, {
        label: slug,
        path: file.download_url,
        auth,
        expected: blob,
        target,
        acceptLive: true,
      })
      ctx.stdout.write(`${slug}: downloaded ${file.format} (${megabytes(blob.byte_size)}) to ${local_path}\n`)
    }
    const extracted = unpack || Boolean(locked?.extracted) ? await extract(ctx, slug, target, true) : false
    lock.resources[slug] = {
      type: resources[slug].type,
      format: file.format,
      file_type: file.file_type,
      file_id: file.id,
      ...blob,
      local_path,
      extracted,
      licence: resources[slug].licence ?? null,
    }
    await writeLock(ctx.cwd, lock)
  }
  ctx.stdout.write(`Wrote ${LOCK_FILE} (${plural(Object.keys(lock.resources).length, 'resource')}).\n`)
}

export async function install(ctx, { force = false }) {
  const { lock, resources } = await loadLocked(ctx)
  const auth = await resolveToken(ctx.env, ctx.baseUrl)
  const moved = []
  let restored = 0
  for (const slug of Object.keys(lock.resources).sort()) {
    const entry = lock.resources[slug]
    const target = resolve(ctx.cwd, entry.local_path)
    await checkDestination(ctx.cwd, target, slug)
    if (!force && matchesBlob(await fileBlob(target), entry)) {
      if (entry.extracted) await extract(ctx, slug, target, false)
      continue
    }
    const file = resources[slug]?.files.find((f) => f.id === entry.file_id)
    if (!file) {
      moved.push(slug)
      continue
    }
    if (!file.download_url) throw new CliError(`${slug} is now restricted on QUL and cannot be downloaded with qul.`)
    try {
      await download(ctx, {
        label: slug,
        path: file.download_url,
        auth,
        expected: entry,
        target,
        acceptLive: false,
      })
    } catch (error) {
      if (error.code !== 'moved') throw error
      moved.push(slug)
      continue
    }
    ctx.stdout.write(`${slug}: restored ${entry.local_path}\n`)
    if (entry.extracted) await extract(ctx, slug, target, true)
    restored++
  }
  const total = Object.keys(lock.resources).length
  ctx.stdout.write(`${restored} restored, ${total - restored - moved.length} already present.\n`)
  if (moved.length) {
    throw new CliError(
      `QUL has moved past ${LOCK_FILE} for: ${moved.join(', ')}. Run \`qul check\` to see what changed, then \`qul update\`.`,
    )
  }
}

// One lockfile entry against the manifest: up_to_date, updated (another blob, or another file of the
// locked type, else format), restricted (still published, but not downloadable with qul) or removed
// (no longer published), with changelog entries newer than the lock.
function compare(slug, entry, resources) {
  const resource = resources[slug]
  const files = resource?.files.filter((file) => file.download_url) ?? []
  const file =
    files.find((f) => f.id === entry.file_id) ??
    files.find((f) => f.file_type === entry.file_type) ??
    files.find((f) => f.format === entry.format)
  const status = resource?.restricted
    ? 'restricted'
    : !file
      ? 'removed'
      : file.id === entry.file_id && sameBlob(blobOf(file), entry)
        ? 'up_to_date'
        : 'updated'
  return {
    slug,
    status,
    superseded: resource?.status === 'superseded',
    superseded_by: resource?.superseded_by ?? null,
    locked: { file_id: entry.file_id, ...blobOf(entry) },
    current: file ? { file_id: file.id, ...blobOf(file) } : null,
    changelog: (resource?.changelog ?? []).filter((change) => Date.parse(change.date) > Date.parse(entry.updated_at)),
    file,
  }
}

// Returns 1 under --exit-code when something is updated, restricted or removed, like
// `git diff --exit-code`.
export async function check(ctx, { json = false, 'exit-code': exitCode = false }) {
  const { lock, resources } = await loadLocked(ctx)
  const report = Object.keys(lock.resources)
    .sort()
    .map((slug) => compare(slug, lock.resources[slug], resources))
  const updates = report.filter((r) => r.status === 'updated').length
  const removed = report.filter((r) => r.status === 'removed').length
  const restricted = report.filter((r) => r.status === 'restricted').length

  if (json) {
    const body = { updates, removed, restricted, resources: report.map(({ file, ...row }) => row) }
    ctx.stdout.write(`${JSON.stringify(body, null, 2)}\n`)
  } else {
    const width = Math.max(0, ...report.map((r) => r.slug.length))
    for (const row of report) {
      const state = {
        up_to_date: 'up to date',
        updated: `update available (${row.locked.updated_at.slice(0, 10)} → ${row.current?.updated_at.slice(0, 10)})`,
        restricted: 'restricted on QUL (cannot be downloaded with qul)',
        removed: 'no longer published',
      }[row.status]
      const superseded = row.superseded ? `; ${supersededNote(row.superseded_by)}` : ''
      ctx.stdout.write(`${row.slug.padEnd(width)}  ${state}${superseded}\n`)
      for (const change of row.changelog) {
        ctx.stdout.write(
          `    ${change.date.slice(0, 10)}  ${change.title}${change.excerpt ? `: ${change.excerpt}` : ''}\n`,
        )
      }
    }
    const summary = []
    if (updates) summary.push(`${plural(updates, 'update')} available. Run \`qul update\` to download.`)
    if (restricted)
      summary.push(`${plural(restricted, 'resource')} ${restricted === 1 ? 'is' : 'are'} now restricted on QUL.`)
    if (removed)
      summary.push(`${plural(removed, 'resource')} ${removed === 1 ? 'is' : 'are'} no longer published on QUL.`)
    ctx.stdout.write(`\n${summary.length ? summary.join('\n') : 'Everything is up to date.'}\n`)
  }
  return exitCode && (updates || restricted || removed) ? 1 : 0
}

export async function update(ctx, slugs) {
  const { lock, resources } = await loadLocked(ctx, slugs)
  const auth = await resolveToken(ctx.env, ctx.baseUrl)
  let updated = 0
  for (const slug of slugs.length ? slugs : Object.keys(lock.resources).sort()) {
    const entry = lock.resources[slug]
    const row = compare(slug, entry, resources)
    if (row.superseded) warn(ctx, `${slug} is ${supersededNote(row.superseded_by)}.`)
    if (row.status === 'restricted') warn(ctx, `${slug} is now restricted on QUL; keeping the locked copy.`)
    if (row.status === 'removed') warn(ctx, `${slug} is no longer published; keeping the locked copy.`)
    if (row.status !== 'updated') continue
    const target = resolve(ctx.cwd, entry.local_path)
    const { file } = row
    const blob = await download(ctx, {
      label: slug,
      path: file.download_url,
      auth,
      expected: blobOf(file),
      target,
      acceptLive: true,
    })
    ctx.stdout.write(`${slug}: updated ${entry.local_path} (${entry.md5 ?? 'no MD5'} → ${blob.md5 ?? 'no MD5'})\n`)
    const extracted = entry.extracted ? await extract(ctx, slug, target, true) : false
    lock.resources[slug] = {
      ...entry,
      format: file.format,
      file_type: file.file_type,
      file_id: file.id,
      ...blob,
      extracted,
    }
    await writeLock(ctx.cwd, lock)
    updated++
  }
  ctx.stdout.write(updated ? `Updated ${plural(updated, 'resource')} in ${LOCK_FILE}.\n` : 'Nothing to update.\n')
}
