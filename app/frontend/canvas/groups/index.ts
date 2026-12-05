import type { CanvasGroup, CanvasOmission } from '../types'

import { cardGroups } from './cards'
import { filterGroups } from './filters'
import { formGroups } from './forms'
import { overlayGroups } from './overlays'
import { qulGroups } from './qul'
import { uiGroups } from './ui'

// Primitives (components/ui) first, then the shared QUL components (components/qul).
export const groups: CanvasGroup[] = [
  ...uiGroups,
  ...formGroups,
  ...overlayGroups,
  ...qulGroups,
  ...filterGroups,
  ...cardGroups,
]

const PAGE_SPECIFIC = 'page-specific'

export const omissions: CanvasOmission[] = [
  {
    component: 'SiteShell',
    reason:
      'The page frame: a second SiteHeader (⌘K bound twice) and a second Toaster. SiteHeader and SiteFooter are shown on their own.',
  },
  { component: 'Container', reason: 'A max-width wrapper with padding and no look of its own.' },
  {
    component: 'Spotlight',
    reason:
      'Not a group of its own: it shows only inside the SiteHeader example (the search button and ⌘K / Ctrl K open it). When it opens it fetches /spotlight from the canvas host, which serves no such index: the answer is not OK, so it shows no popular resources and a search shows its own failure note (Resources could not be loaded) while pages and tools still match. On a static host the request is a 404 the browser logs in the console.',
  },
  {
    component: 'BundleTray',
    reason: 'Fetches the bundle from the server when it opens, and is hidden while the bundle is empty.',
  },
  { component: 'BundleFormats', reason: 'A context for BundleTray only; it renders nothing of its own.' },
  {
    component: 'ZipDownload',
    reason: 'Pressing it fetches every file and saves a zip; no prop stops that.',
  },
  {
    component: 'CardPreview',
    reason: 'Fetches its url once on screen; no prop supplies the data. ResourceCard is shown without a preview.',
  },
  {
    component: 'LayoutThumbnail',
    reason: `${PAGE_SPECIFIC} (home page); also loads the mushaf fonts from the CDN.`,
  },
  { component: 'DocsNav', reason: 'Its docs search fetches the docs index when the field gets focus.' },
  {
    component: 'DocsLayout',
    reason: 'Holds DocsNav, whose search fetches the docs index; its layout is set by viewport breakpoints.',
  },
  {
    component: 'RequestDialogProvider',
    reason:
      'Its dialog posts the request form to the server with no callback prop; with the test nav it renders only its children.',
  },
  { component: 'AppSubmissionDialog', reason: `${PAGE_SPECIFIC} (apps page); its form posts to the server.` },
  { component: 'ShardRing', reason: `${PAGE_SPECIFIC} (home page hero; WebGL).` },
  { component: 'DownloadPanel', reason: `${PAGE_SPECIFIC} (resource page).` },
  { component: 'WorksWith', reason: `${PAGE_SPECIFIC} (resource page).` },
]

// What a fixed-width slot cannot show. The components are not changed to fake these.
export const limits: string[] = [
  'Breakpoints follow the browser viewport, not the slot: SiteHeader, SiteFooter, PageHeader, ResourceCard (compact formats) and DialogContent show the layout for the current window width. The mobile menu sheet appears in SiteHeader only below the lg breakpoint; MobileNav is shown on its own.',
  'SiteHeader is shown once: it mounts Spotlight, which binds ⌘K / Ctrl K on window.',
  'The canvas uses the test shared props (signed out, nav.request is the GitHub link): signed-in states (the account DropdownMenu, GatedForm enabled) and the in-app request dialog are not shown.',
  'Hover, focus and pressed states come from real input only.',
  'AppIcon is shown with initials only: icon images are QUL paths the canvas origin does not serve.',
  'ResourceCard and ResultCard are shown without a preview (CardPreview fetches; LayoutThumbnail loads CDN fonts); muted is shown on the compact card, where it greys the icon.',
  'BundleToggle, AddToBundle and the ResourceCard bundle toggle write the qul-bundle key in this browser only. A non-empty bundle shows the Bundle button in SiteHeader, and opening that tray fetches the bundle.',
  'ThemeSwitch and ThemeCycle change the theme of the whole canvas (the qul-theme key), as the canvas theme toggle does.',
  'Not used by any page, shown because they are exported and supported: Drawer (all parts), SchemaTable, Button variant destructive and link, Badge variant default, brand and error, ResourceIcon variant ring, Logo variant wordmark, SearchInput size lg.',
]
