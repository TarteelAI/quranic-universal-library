import { CheckIcon } from 'lucide-react'
import * as React from 'react'

import { Checkbox } from '@/components/ui/misc'
import { fold } from '@/lib/docs-search'
import { cn } from '@/lib/utils'
import type { CatalogCategory, CatalogOption } from '@/types/serializers'

import { QulIcon, ResourceIcon, type IconName } from './icons'

/* ---------------- FacetGroup ---------------- */

export interface FacetOption {
  value: string
  label: string
  count: number
  checked: boolean
  /** Shows the category icon before the label (resource types) */
  category?: CatalogCategory['key']
}

export interface FacetGroupProps {
  title: string
  options: FacetOption[]
  onToggle: (value: string) => void
  className?: string
}

// A facet longer than FOLD gets a field to find a value and shows its first SHOWN values, with a
// button for the rest. Checked values always show.
const FOLD = 8
const SHOWN = 7

/** One section of the catalog filter rail: a checkbox per value, with its result count. */
function FacetGroup({ title, options, onToggle, className }: FacetGroupProps) {
  const [expanded, setExpanded] = React.useState(false)
  const [find, setFind] = React.useState('')
  const wanted = fold(find).trim()
  const folds = options.length > FOLD
  const shown = options.filter((option, index) => {
    if (wanted) return fold(option.label).includes(wanted)
    return !folds || expanded || index < SHOWN || option.checked
  })

  return (
    <fieldset className={cn('flex min-w-0 flex-col', className)}>
      <legend className="mb-2 text-sm font-medium">{title}</legend>
      {folds && (
        <input
          type="search"
          aria-label={`Find in ${title.toLowerCase()}`}
          placeholder={`Filter ${title.toLowerCase()}`}
          value={find}
          onChange={(event) => setFind(event.target.value)}
          className="mb-1 h-11 w-full rounded-lg border bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/30 lg:h-8 lg:text-sm"
        />
      )}
      {shown.map((option) => (
        <label
          key={option.value}
          className="-mx-2 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 text-sm hover:bg-secondary lg:min-h-7"
        >
          <Checkbox checked={option.checked} onCheckedChange={() => onToggle(option.value)} />
          {option.category && (
            <ResourceIcon category={option.category} variant="plain" size="sm" className="[&_svg]:size-4" />
          )}
          <span className="min-w-0 flex-1 truncate" title={option.label}>
            {option.label}
          </span>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{option.count}</span>
        </label>
      ))}
      {wanted && shown.length === 0 && <p className="py-2 text-sm text-muted-foreground">No match.</p>}
      {folds && !wanted && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-11 w-fit text-start text-xs text-muted-foreground underline decoration-foreground/30 underline-offset-4 hover:text-foreground lg:min-h-7"
        >
          {expanded ? 'Show fewer' : `Show all ${options.length}`}
        </button>
      )}
    </fieldset>
  )
}

/* ---------------- EmptyState ---------------- */

export interface EmptyStateProps {
  icon?: IconName
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}

function EmptyState({ icon = 'research', title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-6 py-12 text-center',
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-lg bg-secondary">
        <QulIcon name={icon} size={24} />
      </span>
      <div>
        <p className="text-lg font-medium tracking-tight">{title}</p>
        {description && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/* ---------------- FilterChip ---------------- */

export interface FilterChipProps extends Omit<React.ComponentProps<'button'>, 'onClick'> {
  option: CatalogOption
  selected: boolean
  onClick: () => void
  /** The number of results the value gives, after the label. */
  count?: number
}

/** A pill that toggles one value: the apps directory's and type pages' filters, and the app submission form. */
function FilterChip({ option, selected, onClick, count, className, ...props }: FilterChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-sm whitespace-nowrap transition-colors outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5',
        selected && 'border-primary bg-primary text-primary-foreground hover:border-primary',
        className,
      )}
      {...props}
    >
      {selected && <CheckIcon />}
      {option.label}
      {count !== undefined && <span className="font-mono text-xs tabular-nums opacity-60">{count}</span>}
    </button>
  )
}

export { FacetGroup, EmptyState, FilterChip }
