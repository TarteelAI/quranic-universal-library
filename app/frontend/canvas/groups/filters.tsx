import { useState } from 'react'

import { FacetGroup, FilterChip, type FacetOption } from '@/components/qul/catalog'
import { FileDrop } from '@/components/qul/file-drop'
import { GatedForm } from '@/components/qul/gated-form'
import { Input, Label } from '@/components/ui/input'

import type { CanvasGroup } from '../types'

// Controlled components keep their state here, so every example still responds to input.

const languages: FacetOption[] = [
  { value: 'en', label: 'English', count: 12, checked: true },
  { value: 'ur', label: 'Urdu', count: 4, checked: false },
  { value: 'bn', label: 'Bengali', count: 3, checked: false },
  { value: 'ha', label: 'Hausa', count: 1, checked: false },
]
const withCategories: FacetOption[] = [
  { value: 'translation', label: 'Translation', count: 12, checked: true, category: 'translation' },
  { value: 'tafsir', label: 'Tafsir', count: 4, checked: false, category: 'tafsir' },
  { value: 'mushaf-layout', label: 'Mushaf layout', count: 3, checked: false, category: 'layout' },
  { value: 'recitation', label: 'Recitation', count: 1, checked: false, category: 'audio' },
]

function FacetSample({ title, initial, limit }: { title: string; initial: FacetOption[]; limit?: number }) {
  const [options, setOptions] = useState(initial)
  return (
    <FacetGroup
      title={title}
      limit={limit}
      options={options}
      onToggle={(value) =>
        setOptions((current) =>
          current.map((option) => (option.value === value ? { ...option, checked: !option.checked } : option)),
        )
      }
    />
  )
}

function ChipSample({ initial, count, disabled }: { initial: boolean; count?: number; disabled?: boolean }) {
  const [selected, setSelected] = useState(initial)
  return (
    <FilterChip
      option={{ key: 'ios', label: 'iOS' }}
      selected={selected}
      onClick={() => setSelected(!selected)}
      count={count}
      disabled={disabled}
    />
  )
}

const MAX_SIZE = 10 * 1024 * 1024

function FileDropSample({ withFiles, invalid }: { withFiles?: boolean; invalid?: boolean }) {
  // Made in the browser: nothing is read from or sent to anywhere.
  const [files, setFiles] = useState<File[]>(() =>
    withFiles
      ? [
          new File(['%PDF-1.4 sample'], 'mushaf-scan.pdf', { type: 'application/pdf' }),
          new File(['sample font'], 'indopak.ttf', { type: 'font/ttf' }),
        ]
      : [],
  )
  return (
    <FileDrop
      id={withFiles ? 'canvas-files-filled' : invalid ? 'canvas-files-invalid' : 'canvas-files-empty'}
      files={files}
      onChange={setFiles}
      accept=".pdf,.ttf,.otf"
      maxFiles={5}
      maxSize={MAX_SIZE}
      hint="PDF or font files, up to 10 MB each"
      aria-invalid={invalid}
    />
  )
}

export const filterGroups: CanvasGroup[] = [
  {
    id: 'facet-group-options',
    title: 'FacetGroup · options',
    columns: 3,
    slotWidth: 260,
    components: ['FacetGroup'],
    examples: [
      { id: 'plain', label: 'labels', render: () => <FacetSample title="Language" initial={languages} /> },
      {
        id: 'categories',
        label: 'with category icons',
        render: () => <FacetSample title="Type" initial={withCategories} />,
      },
      { id: 'limit', label: 'limit={2}', render: () => <FacetSample title="Language" initial={languages} limit={2} /> },
    ],
  },
  {
    id: 'filter-chip-state',
    title: 'FilterChip · state',
    columns: 3,
    slotWidth: 160,
    components: ['FilterChip'],
    examples: [
      { id: 'unselected', label: 'unselected', render: () => <ChipSample initial={false} /> },
      { id: 'selected', label: 'selected', render: () => <ChipSample initial /> },
      { id: 'disabled', label: 'disabled', render: () => <ChipSample initial={false} disabled /> },
    ],
  },
  {
    id: 'filter-chip-count',
    title: 'FilterChip · count',
    columns: 2,
    slotWidth: 160,
    components: ['FilterChip'],
    examples: [
      { id: 'none', label: 'no count', render: () => <ChipSample initial={false} /> },
      { id: 'count', label: 'count={12}', render: () => <ChipSample initial={false} count={12} /> },
    ],
  },
  {
    id: 'file-drop-state',
    title: 'FileDrop · state',
    columns: 3,
    slotWidth: 340,
    components: ['FileDrop'],
    examples: [
      { id: 'empty', label: 'no files', render: () => <FileDropSample /> },
      { id: 'files', label: 'two files', render: () => <FileDropSample withFiles /> },
      { id: 'invalid', label: 'aria-invalid', render: () => <FileDropSample invalid /> },
    ],
  },
  {
    // The canvas runs with the test shared props, so only the signed-out form shows: every field
    // disabled under a sign-in link. The submit handler stops the form from going anywhere.
    id: 'gated-form-auth',
    title: 'GatedForm · auth',
    columns: 1,
    slotWidth: 340,
    components: ['GatedForm'],
    examples: [
      {
        id: 'signed-out',
        label: 'signed out',
        render: () => (
          <GatedForm returnTo="/apps?submit=1" purpose="submit your app" onSubmit={(event) => event.preventDefault()}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="canvas-app-name">App name</Label>
              <Input id="canvas-app-name" placeholder="App name" />
            </div>
          </GatedForm>
        ),
      },
    ],
  },
]
