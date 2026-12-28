import { router } from '@inertiajs/react'
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { settingsPageProps } from '@/test/account'
import { renderPage } from '@/test/inertia'
import { requestsNav, signedInAuth } from '@/test/shell'

import SettingsPage from './SettingsPage'

const shared = { nav: requestsNav, auth: signedInAuth }

describe('account/SettingsPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends the name and the about text on their own, as user fields', () => {
    const patch = vi.spyOn(router, 'patch').mockImplementation(() => {})
    renderPage(SettingsPage, { props: settingsPageProps, shared, url: '/profile/edit' })

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Faked' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(patch).toHaveBeenCalledTimes(1)
    const [url, data] = patch.mock.calls[0]
    expect(url).toBe('/profile')
    expect(data).toEqual({ user: { first_name: 'Faked', last_name: 'Reader', about_me: 'Building a study app.' } })
  })

  it('asks for the current password only once the email or the password changes', () => {
    renderPage(SettingsPage, { props: settingsPageProps, shared, url: '/profile/edit' })

    const save = screen.getByRole('button', { name: 'Save email and password' })
    const current = screen.getByLabelText('Current password')
    expect(save).toHaveProperty('disabled', true)
    expect(current).toHaveProperty('required', false)

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-new-password' } })
    expect(save).toHaveProperty('disabled', false)
    expect(current).toHaveProperty('required', true)
  })

  it('shows what was typed in a password field on request', () => {
    renderPage(SettingsPage, { props: settingsPageProps, shared, url: '/profile/edit' })

    const field = screen.getByLabelText('Current password')
    expect(field.getAttribute('type')).toBe('password')
    fireEvent.click(screen.getAllByRole('button', { name: 'Show the password' })[0])
    expect(field.getAttribute('type')).toBe('text')
  })

  it('says which email waits for confirmation', () => {
    renderPage(SettingsPage, {
      props: { ...settingsPageProps, emailStatus: 'pending', unconfirmedEmail: 'new@example.test' },
      shared,
      url: '/profile/edit',
    })

    expect(screen.getByText('Change pending')).toBeDefined()
    expect(screen.getByText('Waiting for you to verify new@example.test.')).toBeDefined()
  })

  it('lists the active CLI tokens by name, prefix and dates, and confirms before revoking one', () => {
    const destroy = vi.spyOn(router, 'delete').mockImplementation(() => {})
    renderPage(SettingsPage, { props: settingsPageProps, shared, url: '/profile/edit' })

    expect(screen.getByRole('link', { name: 'QUL CLI' }).getAttribute('href')).toBe(
      'https://www.npmjs.com/package/@tarteel-ai/qul',
    )
    const rows = within(screen.getByRole('list', { name: 'Active CLI tokens' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('qul CLI on laptop')
    expect(rows[0].textContent).toContain('qul_4fK9aQ2x…')
    const details = (row: HTMLElement) =>
      within(row)
        .getAllByRole('term')
        .map((term) => [term.textContent, term.nextElementSibling?.textContent])
    expect(details(rows[0])).toEqual([
      ['Created', '2 December 2026'],
      ['Last used', '3 December 2026'],
      ['Expires', '2 December 2027'],
    ])
    expect(details(rows[1])).toContainEqual(['Last used', 'Never'])

    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Revoke qul CLI on ci' }))
    expect(destroy).not.toHaveBeenCalled()
    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Cancel' }))
    expect(within(rows[1]).getByRole('button', { name: 'Revoke qul CLI on ci' })).toBeDefined()

    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Revoke qul CLI on ci' }))
    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Confirm revoke qul CLI on ci' }))
    expect(destroy).toHaveBeenCalledTimes(1)
    expect(destroy.mock.calls[0][0]).toBe('/profile/cli_tokens/8')
  })

  it('says so when there are no active CLI tokens', () => {
    renderPage(SettingsPage, { props: { ...settingsPageProps, cliTokens: [] }, shared, url: '/profile/edit' })

    expect(screen.queryByRole('list', { name: 'Active CLI tokens' })).toBeNull()
    expect(screen.getByText('No active CLI tokens.')).toBeDefined()
  })

  it('deletes the account only once the email is typed again', () => {
    const destroy = vi.spyOn(router, 'delete').mockImplementation(() => {})
    renderPage(SettingsPage, { props: settingsPageProps, shared, url: '/profile/edit' })

    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    const confirm = screen.getByRole('button', { name: 'Delete my account' })
    const field = screen.getByLabelText('Type reader@example.test to confirm')
    expect(confirm).toHaveProperty('disabled', true)

    fireEvent.change(field, { target: { value: 'someone@example.test' } })
    expect(confirm).toHaveProperty('disabled', true)

    fireEvent.change(field, { target: { value: ' Reader@Example.test ' } })
    expect(confirm).toHaveProperty('disabled', false)
    fireEvent.click(confirm)

    expect(destroy).toHaveBeenCalledTimes(1)
    const [url, options] = destroy.mock.calls[0]
    expect(url).toBe('/profile')
    expect(options).toMatchObject({ data: { email_confirmation: 'Reader@Example.test' } })
  })

  it('offers no deletion to staff', () => {
    renderPage(SettingsPage, { props: { ...settingsPageProps, canDelete: false }, shared, url: '/profile/edit' })

    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull()
  })
})
