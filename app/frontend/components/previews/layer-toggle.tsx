import { setTimingLayer, type TimingLayer } from '@/lib/timing-layer'
import { cn } from '@/lib/utils'

const LAYERS: { value: TimingLayer; label: string }[] = [
  { value: 'letters', label: 'Letters' },
  { value: 'words', label: 'Words' },
]

/** What lights while a recording with letter timings plays. The choice holds for every player of the page. */
export function LayerToggle({ layer, small = false }: { layer: TimingLayer; small?: boolean }) {
  return (
    <div
      role="group"
      aria-label="Highlight"
      className={cn('relative z-10 inline-flex rounded-lg bg-foreground/5 p-0.5', small && '-my-1')}
    >
      {LAYERS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === layer}
          onClick={() => setTimingLayer(value)}
          className={cn(
            'relative font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            small
              ? "h-5 rounded-md px-1.5 text-xs after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']"
              : 'h-10 rounded-[10px] px-3 text-sm sm:h-8',
            value === layer && 'bg-card text-foreground shadow-xs dark:bg-input',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
