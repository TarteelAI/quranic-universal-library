import type { Page } from '@playwright/test'

// Fills and sends the sign-in form of the open page. The fields belong to React, so what is typed
// before the page has hydrated would be lost.
export async function sendSignIn(page: Page, email: string, password: string) {
  const field = page.getByLabel('Email')
  await field.waitFor()
  await page.waitForFunction(() => {
    const input = document.querySelector('input[type=email]')
    return input && Object.keys(input).some((key) => key.startsWith('__reactProps'))
  })
  await field.fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}
