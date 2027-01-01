import { cn } from '@/lib/utils'

export function clock(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// A player's position, which a press, a drag or the arrow keys move. `ticks` mark positions in it
// (the start of each ayah), `total` is null while the length is unknown.
export function Scrubber({
  label,
  position,
  total,
  ticks = [],
  onSeek,
  className,
}: {
  label: string
  position: number
  total: number | null
  ticks?: number[]
  onSeek: (position: number) => void
  className?: string
}) {
  const length = total ?? 0
  const percent = (ms: number) => `${length > 0 ? Math.min((ms / length) * 100, 100) : 0}%`

  return (
    <div className={cn('relative flex h-11 min-w-0 flex-1 items-center sm:h-7', !length && 'opacity-50', className)}>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={length > 0 ? `${clock(position)} of ${clock(length)}` : undefined}
        min={0}
        max={length || 1}
        step={1000}
        value={Math.min(position, length)}
        disabled={!length}
        onChange={(event) => onSeek(Number(event.target.value))}
        className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      />
      <div className="relative h-1 w-full overflow-hidden rounded-full bg-foreground/15 ring-ring/50 peer-focus-visible:ring-[3px]">
        <div className="absolute inset-y-0 left-0 bg-foreground" style={{ width: percent(position) }} data-fill />
        {ticks.map((tick) => (
          <span key={tick} className="absolute inset-y-0 w-0.5 bg-card" style={{ left: percent(tick) }} data-tick />
        ))}
      </div>
    </div>
  )
}
