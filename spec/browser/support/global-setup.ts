import type { FullConfig } from '@playwright/test'

// A reused Rails server may have been started without the page groups the specs need, or be an
// old build that still serves the catalog from the ERB views.
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL
  // A server behind Cloudflare Access (staging) takes the service token from the environment.
  const { CF_ACCESS_CLIENT_ID: id, CF_ACCESS_CLIENT_SECRET: secret } = process.env
  const headers = id && secret ? { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret } : undefined
  for (const path of ['/resources/translation', '/start']) {
    const response = await fetch(`${baseURL}${path}`, { headers })
    const html = await response.text()
    if (!html.includes('data-page="app"')) {
      throw new Error(
        `${baseURL}${path} is not an Inertia page. Start Rails with QUL_PAGE_GROUPS=apps,start,requests,account.`,
      )
    }
  }
}
