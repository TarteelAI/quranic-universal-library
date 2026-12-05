import { getJson } from './http.mjs'

// Every word of the query must appear in the resource's slug, name, summary, type or languages;
// each flag must match exactly (case-insensitive).
export function matches(resource, query, { type, language, format, script } = {}) {
  const lower = (value) => value?.toLowerCase()
  if (type && resource.type !== lower(type)) return false
  if (format && !resource.formats.includes(lower(format))) return false
  if (script && resource.script_family !== lower(script)) return false
  if (language && !resource.languages.some((l) => [lower(l.code), lower(l.name)].includes(lower(language)))) {
    return false
  }
  const text = [
    resource.slug,
    resource.name,
    resource.summary,
    resource.type,
    ...resource.languages.flatMap((l) => [l.code, l.name]),
  ]
    .join(' ')
    .toLowerCase()
  return lower(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word))
}

export async function search(ctx, query, options) {
  const { resources } = await getJson(ctx, '/api/catalog/index.json')
  const found = resources.filter((resource) => matches(resource, query, options))
  if (options.json) {
    ctx.stdout.write(`${JSON.stringify(found, null, 2)}\n`)
    return
  }
  if (found.length === 0) {
    ctx.stdout.write('No resources match.\n')
    return
  }
  const rows = found.map((r) => [
    r.slug,
    r.type,
    r.formats.join(','),
    r.languages.map((l) => l.code).join(','),
    label(r),
  ])
  const widths = rows[0].slice(0, -1).map((_, i) => Math.max(...rows.map((row) => row[i].length)))
  for (const row of rows) {
    ctx.stdout.write(`${row.map((cell, i) => (i < widths.length ? cell.padEnd(widths[i]) : cell)).join('  ')}\n`)
  }
  ctx.stdout.write(`\n${found.length} resource${found.length === 1 ? '' : 's'}. Add one with \`qul add <slug>\`.\n`)
}

function label(resource) {
  const notes = []
  if (resource.status === 'superseded') {
    notes.push(resource.superseded_by ? `superseded by ${resource.superseded_by}` : 'superseded')
  }
  if (resource.restricted) notes.push('restricted')
  return notes.length ? `${resource.name} (${notes.join('; ')})` : resource.name
}
