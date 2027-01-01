import { PauseIcon, PlayIcon } from 'lucide-react'
import * as React from 'react'

import type { DrawWord } from '@/lib/letter-shapes'
import { cn } from '@/lib/utils'
import type { PreviewsCardRecitation } from '@/types/serializers'

import { LayerToggle } from './layer-toggle'
import { ayahLetters, AyahWords } from './recitation-words'
import { clock, Scrubber } from './scrubber'
import { type Lit, useRecitation } from './use-recitation'

// The text shows two lines at a time, each of this height (px).
const LINE = 48

/** Why a recording's words are not shown: the sample text is Hafs, and its riwayah is another. */
export function riwayahNote(riwayah: string | null) {
  return `Recited in ${riwayah ?? 'another riwayah'}. The sample text is Hafs, so it is not shown.`
}

/** Plays and pauses a recitation from outside its well (a row of the list). */
export interface RecitationHandle {
  toggle: () => void
}

export interface RecitationControls {
  /** Starts to play as soon as the preview is in: a press on a row asked for it */
  autoPlay?: boolean
  /** Hides the well's own play button, for a well whose rows have them */
  rows?: boolean
  onPlaying?: (playing: boolean) => void
  ref?: React.Ref<RecitationHandle>
}

export function PlayButton({
  playing,
  label,
  onClick,
  className,
}: {
  playing: boolean
  label: string
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-transform outline-none after:absolute after:-inset-0.5 after:content-[''] hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9 [&_svg]:size-3.5 [&_svg]:fill-current",
        className,
      )}
    >
      {playing ? <PauseIcon /> : <PlayIcon className="ms-0.5" />}
    </button>
  )
}

// The passage in two lines that move on by whole lines, so the word being recited is always in view.
function Stage({ preview, lit, draw }: { preview: PreviewsCardRecitation; lit: Lit; draw: DrawWord | null }) {
  const text = React.useRef<HTMLParagraphElement>(null)
  const { ayah, word } = lit

  React.useEffect(() => {
    const element = text.current!
    const showLine = (line: number) => (element.style.transform = `translateY(${-line * LINE}px)`)
    if (ayah === null) {
      showLine(0)
      return
    }
    const target = element.querySelector('[data-reading], [data-lit]')
    if (!target) return
    // The first line of the word, or of the ayah, goes to the top, until the last two lines fill the stage.
    const top = target.getClientRects()[0]?.top ?? 0
    const at = Math.round((top - element.getBoundingClientRect().top) / LINE)
    showLine(Math.max(Math.min(at, Math.round(element.scrollHeight / LINE) - 2), 0))
  }, [ayah, word])

  return (
    <div className="h-24 overflow-hidden">
      <p
        ref={text}
        dir="rtl"
        lang="ar"
        className="text-2xl leading-[48px] tracking-normal transition-transform duration-300 motion-reduce:transition-none"
        style={{ fontFamily: preview.font ? `'${preview.font.family}'` : undefined }}
      >
        {preview.passage.map((entry, index) => (
          <React.Fragment key={entry.key}>
            {index > 0 && ' '}
            <AyahWords
              ayah={entry}
              word={index === ayah ? word : null}
              lit={index === ayah && entry.times.length === 0}
              letters={ayahLetters(lit, index)}
              draw={draw}
            />
          </React.Fragment>
        ))}
      </p>
    </div>
  )
}

// A recitation's Al-Fatihah on a card: its words, lit from the recording's own timings as it plays,
// and the position, which can be moved. The audio loads only when the listener presses play
// (usePlayer).
export function RecitationCard({
  preview,
  controls: { autoPlay = false, rows = false, onPlaying, ref } = {},
}: {
  preview: PreviewsCardRecitation
  controls?: RecitationControls
}) {
  const { audio, events, playing, started, failed, play, pause, position, total, layer, draw, lit, seekTo } =
    useRecitation(preview, preview.passage)
  const toggle = () => (playing ? pause() : play())
  const current = lit.ayah === null ? null : preview.passage[lit.ayah]

  React.useImperativeHandle(ref, () => ({ toggle }))
  React.useEffect(() => {
    if (autoPlay) play()
    // Only the press that mounted this well asks for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const report = React.useEffectEvent((now: boolean) => onPlaying?.(now))
  React.useEffect(() => report(playing), [playing])

  return (
    <div data-testid="recitation-card" data-playing={playing}>
      <audio ref={audio} preload="none" {...events} />
      <div className="mb-1.5 flex h-4.5 items-center gap-2.5 text-xs text-muted-foreground">
        {failed ? (
          <span role="status" className="truncate text-error">
            This recording could not be loaded.
          </span>
        ) : (
          <span className="truncate">
            {current && preview.timing !== 'none' ? `Ayah ${current.key}` : preview.surah.name}
          </span>
        )}
        <span className="ms-auto" />
        {layer && <LayerToggle layer={layer} small />}
        <span className="font-mono whitespace-nowrap tabular-nums" data-testid="card-clock">
          {started && `${clock(position)}${total ? ' / ' : ''}`}
          {total !== null && clock(total)}
        </span>
      </div>
      {preview.hafs ? (
        <Stage preview={preview} lit={lit} draw={draw} />
      ) : (
        <p className="h-24 pt-1 text-sm text-pretty text-muted-foreground">{riwayahNote(preview.riwayah)}</p>
      )}
      <div className="relative z-10 mt-1.5 flex h-10 items-center gap-3">
        {!rows && (
          <PlayButton
            playing={playing}
            label={playing ? 'Pause' : `Play Surah ${preview.surah.name}`}
            onClick={toggle}
          />
        )}
        <Scrubber label="Position" position={position} total={total} onSeek={seekTo} />
      </div>
    </div>
  )
}
