import * as React from 'react'
import { toast } from 'sonner'

import { catalogBundle } from '@/routes'
import type { CatalogBundle, CatalogBundleItem } from '@/types/serializers'

// The bundle: the resource ids a visitor has collected, kept in localStorage so the list
// survives a reload and is the same in every tab (the storage event). The server never sees it;
// the tray asks /bundle what the ids are now. When storage is blocked the bundle lasts as long as
// the page. The server and the first render in the browser see an empty bundle, so hydration
// matches whatever the browser holds; React renders again with the stored list right after.

export const BUNDLE_KEY = 'qul-bundle'
// The most ids the tray's lookup reads (Catalog::Bundle::MAX_IDS).
export const BUNDLE_LIMIT = 100

const EMPTY: number[] = []
const listeners = new Set<() => void>()
let current: number[] | null = null

function parse(raw: string | null): number[] {
  if (!raw) return EMPTY
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return EMPTY
    const ids = value.filter((id): id is number => Number.isInteger(id) && id > 0)
    return [...new Set(ids)].slice(0, BUNDLE_LIMIT)
  } catch {
    return EMPTY
  }
}

function load() {
  try {
    return parse(window.localStorage.getItem(BUNDLE_KEY))
  } catch {
    return EMPTY
  }
}

function getSnapshot() {
  return (current ??= load())
}

function getServerSnapshot() {
  return EMPTY
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== BUNDLE_KEY) return
    current = load()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function save(ids: number[]) {
  current = ids.slice(0, BUNDLE_LIMIT)
  try {
    window.localStorage.setItem(BUNDLE_KEY, JSON.stringify(current))
  } catch {
    // Storage is blocked or full: the bundle stays in this page only.
  }
  listeners.forEach((listener) => listener())
}

// A full bundle takes none of the ids and says so, rather than dropping some of them.
export function addToBundle(ids: number[]) {
  const bundle = getSnapshot()
  const added = ids.filter((id) => !bundle.includes(id))
  if (bundle.length + added.length > BUNDLE_LIMIT) {
    toast.error(`A bundle holds up to ${BUNDLE_LIMIT} resources. Remove some to add more.`, { id: 'bundle-full' })
    return
  }
  save([...bundle, ...added])
}

export function removeFromBundle(id: number) {
  save(getSnapshot().filter((other) => other !== id))
}

export function toggleInBundle(id: number) {
  if (getSnapshot().includes(id)) removeFromBundle(id)
  else addToBundle([id])
}

// Forgets the list read from storage, so the next read loads it again (tests).
export function resetBundle() {
  current = null
}

/** The ids in the bundle, oldest first. */
export function useBundle() {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/** What the ids are now (/bundle, Catalog::BundlesController): the tray's list and a kit's zip. */
export async function fetchBundle(ids: number[], signal?: AbortSignal): Promise<CatalogBundle> {
  const response = await fetch(catalogBundle({ query: { ids: ids.join(',') } }).url, {
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) throw new Error(`Bundle lookup failed: ${response.status}`)
  return response.json() as Promise<CatalogBundle>
}

/** The files of an item to list or zip: those in `formats` when the resource has any, else all. */
export function shownFiles(item: CatalogBundleItem, formats: string[] | null) {
  const matching = formats && item.files.filter((file) => formats.includes(file.format))
  return matching && matching.length > 0 ? matching : item.files
}
