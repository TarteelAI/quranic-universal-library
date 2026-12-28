import { router } from '@inertiajs/react'

declare global {
  interface Window {
    // Defined by the GA4 snippet in app/views/layouts/inertia.html.erb.
    gtag?: (...args: unknown[]) => void
  }
}

// GA4 page views for the Inertia pages: one on the first load and one after every Inertia visit.
// The layout's gtag config sends none itself (send_page_view: false). Inertia swaps the head a
// moment after the navigate event, so the title is read a little later.
//
// The CLI's consent page is sent without its query, which names the user's computer, and so are
// the account pages, whose query strings can hold an email or a return path.
export function pageLocation({ origin, pathname, href }: Pick<Location, 'origin' | 'pathname' | 'href'>) {
  return pathname === '/cli/authorize' || pathname.startsWith('/users/') ? origin + pathname : href
}

export function trackPageViews() {
  router.on('navigate', () => {
    window.setTimeout(() => {
      const page_location = pageLocation(window.location)
      // Also for the events GA4 sends on its own (scroll, engagement).
      window.gtag?.('set', { page_location })
      window.gtag?.('event', 'page_view', { page_location, page_title: document.title })
    }, 10)
  })
}
