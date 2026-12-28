import { router } from '@inertiajs/react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '@/test/inertia'

import SignUpPage from './SignUpPage'

const props = { passwordMinLength: 12, passwordMaxLength: 128 }

function fill(password = 'a-long-password') {
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Amina' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Yusuf' } })
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'reader@example.test' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
}

describe('auth/SignUpPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('posts the names, the email, the password and the mailing list choice as user fields', () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {})
    renderPage(SignUpPage, { props, url: '/users/sign_up' })

    fill()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sign me up for the Tarteel mailing list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(post).toHaveBeenCalledTimes(1)
    const [url, data] = post.mock.calls[0]
    expect(url).toBe('/users')
    expect(data).toEqual({
      user: {
        first_name: 'Amina',
        last_name: 'Yusuf',
        email: 'reader@example.test',
        password: 'a-long-password',
        add_to_mailing_list: '1',
      },
    })
  })

  it('names the password length, shows the errors under their fields and clears the password', async () => {
    vi.spyOn(router, 'post').mockImplementation((_url, _data, options) => {
      options?.onError?.({ email: ['Email has already been taken'] })
    })
    renderPage(SignUpPage, { props, url: '/users/sign_up' })

    const password = screen.getByLabelText('Password')
    expect(password.getAttribute('minLength')).toBe('12')
    expect(screen.getByText('At least 12 characters.')).toBeTruthy()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true'))
    expect(screen.getByRole('alert').textContent).toBe('Email has already been taken')
    expect(password).toHaveProperty('value', '')
  })

  it('switches to sign-in', () => {
    renderPage(SignUpPage, { props, url: '/users/sign_up' })

    const switcher = within(screen.getByRole('navigation', { name: 'Account' }))
    expect(switcher.getByRole('link', { name: 'Create account' }).getAttribute('aria-current')).toBe('page')
    expect(switcher.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/users/sign_in')
  })

  it('shows the errors of a submit made without Inertia, which are only in the page props', () => {
    renderPage(SignUpPage, {
      props: { ...props, errors: { email: ['Email has already been taken'] } },
      url: '/users/sign_up',
    })

    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toBe('Email has already been taken')
  })
})
