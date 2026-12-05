import { ArrowRightIcon, DownloadIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Kbd,
  Separator,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/misc'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import type { CanvasGroup } from '../types'

// The cva options of buttonVariants and badgeVariants (components/ui/button.tsx, badge.tsx).
const buttonStyles = ['default', 'brand', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const
const badgeStyles = ['default', 'secondary', 'outline', 'brand', 'success', 'warning', 'info', 'error'] as const

function TabsSample({ variant }: { variant: 'pill' | 'line' }) {
  return (
    <Tabs defaultValue="preview" className="w-full">
      <TabsList variant={variant}>
        <TabsTrigger value="preview">Preview</TabsTrigger>
        <TabsTrigger value="data">Data</TabsTrigger>
        <TabsTrigger value="docs">Docs</TabsTrigger>
      </TabsList>
      <TabsContent value="preview" className="text-sm text-muted-foreground">
        The first page of the layout.
      </TabsContent>
      <TabsContent value="data" className="text-sm text-muted-foreground">
        The columns of each file.
      </TabsContent>
      <TabsContent value="docs" className="text-sm text-muted-foreground">
        How to read the format.
      </TabsContent>
    </Tabs>
  )
}

const rows = [
  { name: 'Sahih International', language: 'English', format: 'JSON' },
  { name: 'Tafsir Ibn Kathir', language: 'English', format: 'SQLite' },
  { name: 'KFGQPC V2 layout', language: '—', format: 'SQLite' },
]

export const uiGroups: CanvasGroup[] = [
  {
    id: 'button-variant',
    title: 'Button · variant',
    columns: 7,
    slotWidth: 160,
    components: ['Button'],
    examples: buttonStyles.map((variant) => ({
      id: variant,
      label: variant,
      render: () => <Button variant={variant}>Continue</Button>,
    })),
  },
  {
    id: 'button-size',
    title: 'Button · size',
    columns: 5,
    slotWidth: 160,
    components: ['Button'],
    examples: [
      ...(['default', 'sm', 'lg'] as const).map((size) => ({
        id: size,
        label: size,
        render: () => <Button size={size}>Continue</Button>,
      })),
      ...(['icon', 'icon-sm'] as const).map((size) => ({
        id: size,
        label: size,
        render: () => (
          <Button size={size} aria-label="Continue">
            <ArrowRightIcon />
          </Button>
        ),
      })),
    ],
  },
  {
    id: 'button-state',
    title: 'Button · state',
    columns: 5,
    slotWidth: 160,
    components: ['Button'],
    examples: [
      { id: 'enabled', label: 'enabled', render: () => <Button>Continue</Button> },
      { id: 'disabled', label: 'disabled', render: () => <Button disabled>Continue</Button> },
      { id: 'invalid', label: 'aria-invalid', render: () => <Button aria-invalid>Continue</Button> },
    ],
  },
  {
    id: 'button-content',
    title: 'Button · content',
    columns: 5,
    slotWidth: 160,
    components: ['Button'],
    examples: [
      { id: 'text', label: 'text', render: () => <Button>Continue</Button> },
      {
        id: 'leading-icon',
        label: 'icon, text',
        render: () => (
          <Button>
            <DownloadIcon /> Continue
          </Button>
        ),
      },
      {
        id: 'trailing-icon',
        label: 'text, icon',
        render: () => (
          <Button>
            Continue <ArrowRightIcon />
          </Button>
        ),
      },
    ],
  },
  {
    id: 'button-element',
    title: 'Button · element',
    columns: 5,
    slotWidth: 160,
    components: ['Button'],
    examples: [
      { id: 'button', label: '<button>', render: () => <Button>Continue</Button> },
      {
        id: 'as-child-link',
        label: 'asChild <a>',
        render: () => (
          <Button asChild>
            <a href="/resources">Continue</a>
          </Button>
        ),
      },
    ],
  },
  {
    id: 'badge-variant',
    title: 'Badge · variant',
    columns: 8,
    slotWidth: 120,
    components: ['Badge'],
    examples: badgeStyles.map((variant) => ({
      id: variant,
      label: variant,
      render: () => <Badge variant={variant}>New</Badge>,
    })),
  },
  {
    id: 'card-parts',
    title: 'Card · parts',
    columns: 3,
    slotWidth: 340,
    components: ['Card', 'CardHeader', 'CardTitle', 'CardDescription', 'CardAction', 'CardContent', 'CardFooter'],
    examples: [
      {
        id: 'all-parts',
        label: 'header, action, content, footer',
        render: () => (
          <Card>
            <CardHeader>
              <CardTitle>Sahih International</CardTitle>
              <CardDescription>English translation, ayah by ayah.</CardDescription>
              <CardAction>
                <Badge variant="secondary">JSON</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="text-sm">Download it as one file or add it to your bundle.</CardContent>
            <CardFooter>
              <Button>Continue</Button>
            </CardFooter>
          </Card>
        ),
      },
      {
        id: 'header-content',
        label: 'header, content',
        render: () => (
          <Card>
            <CardHeader>
              <CardTitle>Sahih International</CardTitle>
              <CardDescription>English translation, ayah by ayah.</CardDescription>
            </CardHeader>
            <CardContent className="text-sm">Download it as one file or add it to your bundle.</CardContent>
          </Card>
        ),
      },
      {
        id: 'content-only',
        label: 'content',
        render: () => (
          <Card>
            <CardContent className="text-sm">Download it as one file or add it to your bundle.</CardContent>
          </Card>
        ),
      },
    ],
  },
  {
    id: 'table-rows',
    title: 'Table · rows',
    columns: 1,
    slotWidth: 520,
    components: ['Table', 'TableHeader', 'TableBody', 'TableRow', 'TableHead', 'TableCell'],
    examples: [
      {
        id: 'three-rows',
        label: 'header and three rows',
        render: () => (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Language</TableHead>
                <TableHead>Format</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.name}>
                  <TableCell>{row.name}</TableCell>
                  <TableCell>{row.language}</TableCell>
                  <TableCell>{row.format}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ),
      },
    ],
  },
  {
    id: 'tabs-variant',
    title: 'Tabs · list variant',
    columns: 2,
    slotWidth: 360,
    components: ['Tabs', 'TabsList', 'TabsTrigger', 'TabsContent'],
    examples: (['pill', 'line'] as const).map((variant) => ({
      id: variant,
      label: variant,
      render: () => <TabsSample variant={variant} />,
    })),
  },
  {
    id: 'separator-orientation',
    title: 'Separator · orientation',
    columns: 2,
    slotWidth: 240,
    components: ['Separator'],
    examples: [
      {
        id: 'horizontal',
        label: 'horizontal',
        render: () => (
          <div className="flex flex-col gap-3 text-sm">
            <span>Translations</span>
            <Separator />
            <span>Tafsirs</span>
          </div>
        ),
      },
      {
        id: 'vertical',
        label: 'vertical',
        render: () => (
          <div className="flex h-6 items-center gap-3 text-sm">
            <span>Translations</span>
            <Separator orientation="vertical" />
            <span>Tafsirs</span>
          </div>
        ),
      },
    ],
  },
  {
    id: 'skeleton-placeholder',
    title: 'Skeleton · placeholder',
    columns: 1,
    slotWidth: 340,
    components: ['Skeleton'],
    examples: [
      {
        id: 'card-lines',
        label: 'three lines',
        render: () => (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        ),
      },
    ],
  },
  {
    id: 'kbd-keys',
    title: 'Kbd · keys',
    columns: 3,
    slotWidth: 120,
    components: ['Kbd'],
    examples: [
      { id: 'cmd-k', label: '⌘K', render: () => <Kbd>⌘K</Kbd> },
      { id: 'ctrl-k', label: 'Ctrl K', render: () => <Kbd>Ctrl K</Kbd> },
      { id: 'esc', label: 'Esc', render: () => <Kbd>Esc</Kbd> },
    ],
  },
]
