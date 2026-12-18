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
export function trackPageViews() {
  router.on('navigate', () => {
    window.setTimeout(() => {
      window.gtag?.('event', 'page_view', { page_location: pageLocation(window.location), page_title: document.title })
    }, 10)
  })
}

// The account pages' query strings can hold an email or a return path: GA gets the URL without them.
export function pageLocation(location: Pick<Location, 'href' | 'origin' | 'pathname'>) {
  return location.pathname.startsWith('/users/') ? location.origin + location.pathname : location.href
}
