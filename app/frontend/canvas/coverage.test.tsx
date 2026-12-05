import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'
import { componentNames } from '@/test/kit'

import { groups, omissions } from './groups'

describe('the component canvas groups', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  const shown = new Set(groups.flatMap((group) => group.components))
  const omitted = omissions.map((omission) => omission.component)

  it('shows or omits every exported component', () => {
    const missing = componentNames.filter((name) => !shown.has(name) && !omitted.includes(name))
    expect(missing, `not in any group or omission: ${missing.join(', ')}`).toEqual([])
  })

  it('names only exported components', () => {
    const unknown = [...shown, ...omitted].filter((name) => !componentNames.includes(name))
    expect(unknown).toEqual([])
  })

  it('never both shows and omits a component', () => {
    expect(omitted.filter((name) => shown.has(name))).toEqual([])
    expect(new Set(omitted).size).toBe(omitted.length)
  })

  it('gives every omission a reason', () => {
    expect(omissions.filter((omission) => !omission.reason.trim())).toEqual([])
  })

  it('has unique kebab-case group ids', () => {
    const ids = groups.map((group) => group.id)
    expect(ids.filter((id) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))).toEqual([])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(groups.map((group) => [group.id, group] as const))('%s has unique example ids', (_id, group) => {
    const ids = group.examples.map((example) => example.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(groups.map((group) => [group.id, group] as const))('%s renders inside the Inertia app', (_id, group) => {
    const Page = () => (
      <>
        {group.examples.map((example) => (
          <div key={example.id}>{example.render()}</div>
        ))}
      </>
    )
    // React reports a component that throws through console.error instead of rethrowing it.
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = renderPage(Page, { props: {}, url: '/' })
    const logged = errors.mock.calls.map((call) => call.map(String).join(' '))
    errors.mockRestore()

    expect(logged).toEqual([])
    expect(container.childElementCount).toBeGreaterThan(0)
  })
})
