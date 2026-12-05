import { Logo, SearchInput, SiteFooter, SiteHeader } from '@/components/qul/chrome'
import { GitHubMark, QulIcon, ResourceIcon, type IconName } from '@/components/qul/icons'
import { MegaMenu, MobileNav, NavAnchor } from '@/components/qul/nav'
import { RequestStatusBadge } from '@/components/qul/request-dialog'
import { StatusBadge } from '@/components/qul/status-badge'
import { ThemeCycle, ThemeSwitch } from '@/components/qul/theme'
import { nav } from '@/test/shell'
import type { CatalogCategory } from '@/types/serializers'

import type { CanvasGroup } from '../types'

// The categories, glyphs and statuses the components' own types allow (components/qul/icons.tsx,
// status-badge.tsx, request-dialog.tsx).
const categories: CatalogCategory['key'][] = [
  'audio',
  'layout',
  'script',
  'translation',
  'tafsir',
  'linguistics',
  'topics',
  'metadata',
]
const iconNames: IconName[] = [
  ...categories,
  'reader',
  'audio-goal',
  'study',
  'learning',
  'research',
  'print',
  'proofread',
  'request',
  'bundle',
  'agent',
]
const requestStatuses = [
  { status: 'open', label: 'Open' },
  { status: 'planned', label: 'Planned' },
  { status: 'in_progress', label: 'In progress' },
  { status: 'added', label: 'Added' },
  { status: 'declined', label: 'Declined' },
] as const

export const qulGroups: CanvasGroup[] = [
  {
    id: 'logo-variant',
    title: 'Logo · variant',
    columns: 3,
    slotWidth: 260,
    components: ['Logo'],
    examples: (['lockup', 'mark', 'wordmark'] as const).map((variant) => ({
      id: variant,
      label: variant,
      render: () => <Logo variant={variant} />,
    })),
  },
  {
    id: 'github-mark',
    title: 'GitHubMark · default',
    columns: 1,
    slotWidth: 120,
    components: ['GitHubMark'],
    examples: [{ id: 'default', label: 'default', render: () => <GitHubMark /> }],
  },
  {
    id: 'qul-icon-name',
    title: 'QulIcon · name',
    columns: 9,
    slotWidth: 96,
    components: ['QulIcon'],
    examples: iconNames.map((name) => ({ id: name, label: name, render: () => <QulIcon name={name} /> })),
  },
  {
    id: 'resource-icon-variant',
    title: 'ResourceIcon · variant',
    columns: 3,
    slotWidth: 120,
    components: ['ResourceIcon'],
    examples: (['tile', 'plain', 'ring'] as const).map((variant) => ({
      id: variant,
      label: variant,
      render: () => <ResourceIcon category="translation" variant={variant} />,
    })),
  },
  {
    id: 'resource-icon-size',
    title: 'ResourceIcon · size',
    columns: 4,
    slotWidth: 120,
    components: ['ResourceIcon'],
    examples: (['sm', 'md', 'lg', 'xl'] as const).map((size) => ({
      id: size,
      label: size,
      render: () => <ResourceIcon category="translation" size={size} />,
    })),
  },
  {
    id: 'resource-icon-category',
    title: 'ResourceIcon · category',
    columns: 8,
    slotWidth: 120,
    components: ['ResourceIcon'],
    examples: categories.map((category) => ({
      id: category,
      label: category,
      render: () => <ResourceIcon category={category} />,
    })),
  },
  {
    id: 'status-badge-status',
    title: 'StatusBadge · status',
    columns: 4,
    slotWidth: 240,
    components: ['StatusBadge'],
    examples: [
      { id: 'stable', label: 'stable', render: () => <StatusBadge status="stable" label="Stable" /> },
      { id: 'beta', label: 'beta', render: () => <StatusBadge status="beta" label="Beta" /> },
      { id: 'legacy', label: 'legacy', render: () => <StatusBadge status="legacy" label="Legacy" /> },
      {
        id: 'superseded',
        label: 'superseded, with replacement',
        render: () => (
          <StatusBadge
            status="superseded"
            label="Superseded"
            supersededBy={{ name: 'KFGQPC V2 layout', href: '/resources/mushaf-layout/kfgqpc-v2-layout' }}
          />
        ),
      },
    ],
  },
  {
    id: 'request-status-badge-status',
    title: 'RequestStatusBadge · status',
    columns: 6,
    slotWidth: 140,
    components: ['RequestStatusBadge'],
    examples: [
      ...requestStatuses.map(({ status, label }) => ({
        id: status.replace('_', '-'),
        label: status,
        render: () => <RequestStatusBadge status={status} label={label} />,
      })),
      {
        id: 'not-reviewed',
        label: 'reviewed={false}',
        render: () => <RequestStatusBadge status="open" label="Open" reviewed={false} />,
      },
    ],
  },
  {
    // Both change the theme of the whole canvas through lib/theme (the `qul-theme` key), as the
    // canvas's own theme toggle does.
    id: 'theme-control',
    title: 'Theme control · component',
    columns: 2,
    slotWidth: 200,
    components: ['ThemeSwitch', 'ThemeCycle'],
    examples: [
      { id: 'switch', label: 'ThemeSwitch', render: () => <ThemeSwitch /> },
      { id: 'cycle', label: 'ThemeCycle', render: () => <ThemeCycle /> },
    ],
  },
  {
    id: 'search-input-size',
    title: 'SearchInput · size',
    columns: 2,
    slotWidth: 320,
    components: ['SearchInput'],
    examples: (['default', 'lg'] as const).map((size) => ({
      id: size,
      label: size,
      render: () => <SearchInput size={size} aria-label="Search resources" placeholder="Search resources" />,
    })),
  },
  {
    id: 'search-input-shortcut',
    title: 'SearchInput · shortcut',
    columns: 2,
    slotWidth: 320,
    components: ['SearchInput'],
    examples: [
      {
        id: 'none',
        label: 'no shortcut',
        render: () => <SearchInput aria-label="Search resources" placeholder="Search resources" />,
      },
      {
        id: 'cmd-k',
        label: 'shortcut="⌘K"',
        render: () => <SearchInput aria-label="Search resources" placeholder="Search resources" shortcut="⌘K" />,
      },
    ],
  },
  {
    id: 'nav-anchor-link',
    title: 'NavAnchor · link',
    columns: 3,
    slotWidth: 200,
    components: ['NavAnchor'],
    examples: [
      {
        id: 'in-app',
        label: 'inertia (in-app visit)',
        render: () => (
          <NavAnchor link={{ href: '/resources', inertia: true }} className="text-sm underline underline-offset-4">
            Continue
          </NavAnchor>
        ),
      },
      {
        id: 'page',
        label: 'plain link (full page)',
        render: () => (
          <NavAnchor link={{ href: '/docs', inertia: false }} className="text-sm underline underline-offset-4">
            Continue
          </NavAnchor>
        ),
      },
      {
        id: 'external',
        label: 'external (new tab)',
        render: () => (
          <NavAnchor
            link={{ href: 'https://github.com/TarteelAI/quranic-universal-library', inertia: false, external: true }}
            className="text-sm underline underline-offset-4"
          >
            Continue
          </NavAnchor>
        ),
      },
    ],
  },
  {
    id: 'mega-menu-active',
    title: 'MegaMenu · active menu',
    columns: 1,
    slotWidth: 1000,
    components: ['MegaMenu'],
    examples: [
      { id: 'resources', label: 'url /resources', render: () => <MegaMenu menus={nav.menus} url="/resources" /> },
      { id: 'none', label: 'url / (no menu active)', render: () => <MegaMenu menus={nav.menus} url="/" /> },
    ],
  },
  {
    id: 'mobile-nav-active',
    title: 'MobileNav · active menu',
    columns: 2,
    slotWidth: 360,
    components: ['MobileNav'],
    examples: [
      { id: 'resources', label: 'url /resources', render: () => <MobileNav menus={nav.menus} url="/resources" /> },
      { id: 'none', label: 'url / (no menu active)', render: () => <MobileNav menus={nav.menus} url="/" /> },
    ],
  },
  {
    // Only one SiteHeader on the canvas: it mounts the Spotlight, which binds ⌘K / Ctrl K on window.
    id: 'site-header',
    title: 'SiteHeader · signed out',
    columns: 1,
    slotWidth: 1200,
    components: ['SiteHeader'],
    examples: [{ id: 'signed-out', label: 'signed out (test shared props)', render: () => <SiteHeader /> }],
  },
  {
    id: 'site-footer',
    title: 'SiteFooter · default',
    columns: 1,
    slotWidth: 1200,
    components: ['SiteFooter'],
    examples: [{ id: 'default', label: 'default', render: () => <SiteFooter /> }],
  },
]
