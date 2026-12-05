import type { Page } from '@inertiajs/core'
import { App } from '@inertiajs/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '@fontsource-variable/geist-mono'
import '@fontsource-variable/host-grotesk'
import '@fontsource-variable/noto-naskh-arabic'

import '@/styles/inertia.css'

import { followSystemTheme } from '@/lib/theme'
import { sharedProps } from '@/test/shell'
import type { SharedProps } from '@/types/serializers'

import { Canvas } from './Canvas'

// The theme before the first paint, as the inline script in app/views/layouts/inertia.html.erb
// does: a stored light or dark, else the system setting. lib/theme.ts keeps it in step after.
let stored: string | null = null
try {
  stored = window.localStorage.getItem('qul-theme')
} catch {
  // Storage blocked: follow the system.
}
const dark =
  stored === 'light' || stored === 'dark'
    ? stored === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches
document.documentElement.classList.toggle('dark', dark)
followSystemTheme()

// A real Inertia page, so components that call usePage work, with the test shell's shared props.
// Its url is the address the canvas is at, so the router leaves the address bar alone.
const page: Page<SharedProps> = {
  component: 'Canvas',
  props: { errors: {}, ...sharedProps },
  url: window.location.pathname + window.location.search,
  version: null,
  flash: {},
  rescuedProps: [],
  rememberedState: {},
}

createRoot(document.getElementById('canvas-root')!).render(
  <StrictMode>
    <App initialPage={page} initialComponent={Canvas} resolveComponent={() => Canvas} />
  </StrictMode>,
)
