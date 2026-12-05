import { ArrowDownUpIcon } from 'lucide-react'
import { useId, type ComponentProps } from 'react'

import { Input, Label, Select, Textarea } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/misc'

import type { CanvasGroup } from '../types'

// The same fields in every state: only the state prop changes.
const fieldStates = [
  { id: 'empty', label: 'placeholder', props: {} },
  { id: 'filled', label: 'filled', props: { defaultValue: 'Urdu' } },
  { id: 'disabled', label: 'disabled', props: { defaultValue: 'Urdu', disabled: true } },
  { id: 'invalid', label: 'aria-invalid', props: { defaultValue: 'Urdu', 'aria-invalid': true } },
] as const

function SortSelect(props: Omit<ComponentProps<typeof Select>, 'children'>) {
  return (
    <Select aria-label="Sort" defaultValue="popular" {...props}>
      <option value="popular">Most downloaded</option>
      <option value="name">Name</option>
      <option value="updated">Recently updated</option>
    </Select>
  )
}

function InputRow() {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Language</Label>
      <Input id={id} placeholder="Language" />
    </div>
  )
}

function TextareaRow() {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Language</Label>
      <Textarea id={id} placeholder="Language" />
    </div>
  )
}

function SelectRow() {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Sort</Label>
      <SortSelect id={id} aria-label={undefined} />
    </div>
  )
}

function CheckboxRow() {
  return (
    <Label>
      <Checkbox />
      Language
    </Label>
  )
}

export const formGroups: CanvasGroup[] = [
  {
    id: 'input-state',
    title: 'Input · state',
    columns: 4,
    slotWidth: 280,
    components: ['Input'],
    examples: fieldStates.map(({ id, label, props }) => ({
      id,
      label,
      render: () => <Input aria-label="Language" placeholder="Language" {...props} />,
    })),
  },
  {
    id: 'textarea-state',
    title: 'Textarea · state',
    columns: 4,
    slotWidth: 280,
    components: ['Textarea'],
    examples: fieldStates.map(({ id, label, props }) => ({
      id,
      label,
      render: () => <Textarea aria-label="Language" placeholder="Language" {...props} />,
    })),
  },
  {
    id: 'select-state',
    title: 'Select · state',
    columns: 4,
    slotWidth: 280,
    components: ['Select'],
    examples: [
      { id: 'enabled', label: 'enabled', render: () => <SortSelect /> },
      { id: 'disabled', label: 'disabled', render: () => <SortSelect disabled /> },
    ],
  },
  {
    id: 'select-icon',
    title: 'Select · icon',
    columns: 4,
    slotWidth: 280,
    components: ['Select'],
    examples: [
      { id: 'none', label: 'no icon', render: () => <SortSelect /> },
      { id: 'icon', label: 'icon', render: () => <SortSelect icon={ArrowDownUpIcon} /> },
    ],
  },
  {
    id: 'checkbox-state',
    title: 'Checkbox · state',
    columns: 4,
    slotWidth: 160,
    components: ['Checkbox'],
    examples: [
      { id: 'unchecked', label: 'unchecked', render: () => <Checkbox aria-label="Madani" /> },
      { id: 'checked', label: 'checked', render: () => <Checkbox aria-label="Madani" defaultChecked /> },
      { id: 'disabled', label: 'disabled', render: () => <Checkbox aria-label="Madani" disabled /> },
      {
        id: 'disabled-checked',
        label: 'disabled, checked',
        render: () => <Checkbox aria-label="Madani" disabled defaultChecked />,
      },
    ],
  },
  {
    id: 'label-field',
    title: 'Label · field',
    columns: 4,
    slotWidth: 280,
    components: ['Label'],
    examples: [
      { id: 'input', label: 'Input', render: () => <InputRow /> },
      { id: 'textarea', label: 'Textarea', render: () => <TextareaRow /> },
      { id: 'select', label: 'Select', render: () => <SelectRow /> },
      { id: 'checkbox', label: 'Checkbox', render: () => <CheckboxRow /> },
    ],
  },
]
