import * as React from 'react'

import { Checkbox } from '@/components/ui/misc'
import { cn } from '@/lib/utils'
import type { PreviewsRecitation, PreviewsRecitationAyah, PreviewsRecitationPassage } from '@/types/serializers'

import { FontFaces } from './fonts'
import { PreviewToolbar, SurahSelect, type PreviewNavigation } from './navigation'
import { PlayButton, riwayahNote } from './recitation-card'
import { AyahWords } from './recitation-words'
import { clock, Scrubber } from './scrubber'
import { useRecitation } from './use-recitation'

const MESSAGES = {
  word: null,
  ayah: 'Ayah start and end times only, no word timings, so the whole ayah is highlighted.',
  none: 'This recitation has no segment data for this surah, so nothing is highlighted.',
}

// A recitation: the surah's audio with its words. The word being recited is lit, or the ayah where the
// recording has no word timings; a word or an ayah plays from its start, and the position can be
// moved along the whole surah, where a tick marks each ayah.
export function RecitationPlayer({
  preview,
  navigation,
}: {
  preview: PreviewsRecitation
  navigation: PreviewNavigation
}) {
  const { surah, ayahs, timing } = preview
  const { audio, events, track, ms, playing, failed, position, total, lit, play, pause, playFrom, seekTo, startOf } =
    useRecitation(preview, ayahs)
  const [showTiming, setShowTiming] = React.useState(false)
  const activeRef = React.useRef<HTMLLIElement>(null)
  const active = lit.ayah === null ? null : ayahs[lit.ayah]
  // The ayah whose file plays, for a recitation with a file per ayah.
  const filed = ayahs.find((ayah) => ayah.track === track) ?? ayahs[0]

  React.useEffect(() => {
    if (playing) activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active?.key, playing])

  const playWord = React.useEffectEvent((ayah: PreviewsRecitationPassage, number: number) => {
    const time = ayah.times.find(([word]) => word === number)
    if (time) playFrom(ayah, time[1])
  })
  // The same function on every render, so the ayahs that do not change are not drawn again.
  const [onWord] = React.useState(() => (ayah: PreviewsRecitationPassage, word: number) => playWord(ayah, word))

  const ticks = timing === 'none' ? [] : ayahs.slice(1).flatMap((ayah) => startOf(ayah) ?? [])

  return (
    <div
      className="flex flex-col gap-4"
      data-testid="recitation-preview"
      data-granularity={preview.granularity}
      data-highlights={preview.highlights}
      data-timing={timing}
      data-active-ayah={active?.key ?? ''}
      data-active-word={lit.word ?? ''}
    >
      <PreviewToolbar loading={navigation.loading}>
        <SurahSelect
          surah={surah.number}
          surahs={preview.surahs}
          onSelect={(number) => navigation.navigate({ surah: number })}
        />
      </PreviewToolbar>

      <div className="flex flex-col gap-1 rounded-xl border bg-card p-3 sm:p-4" data-testid="player">
        <audio ref={audio} preload="none" {...events} />
        <div className="flex items-center gap-3">
          <PlayButton
            playing={playing}
            label={playing ? 'Pause' : 'Play'}
            onClick={() => (playing ? pause() : play())}
            className="size-11 sm:size-11 [&_svg]:size-4"
          />
          <span className="font-mono text-xs text-muted-foreground tabular-nums" data-testid="position">
            {clock(position)}
            {total !== null && ` / ${clock(total)}`}
          </span>
          <p className="min-w-0 flex-1 truncate text-end text-sm text-muted-foreground">
            Surah {surah.name}
            {(active || preview.granularity === 'ayah') && `, ayah ${(active ?? filed)?.number ?? 1}`}
          </p>
        </div>
        <Scrubber
          label={`Position in Surah ${surah.name}`}
          position={position}
          total={total}
          ticks={total === null ? [] : ticks}
          onSeek={seekTo}
          className="flex-none"
        />
      </div>

      {failed && (
        <p role="status" className="rounded-lg bg-error-subtle p-3 text-sm text-error">
          This recording could not be loaded. Check your connection and press play to try again.
        </p>
      )}
      {MESSAGES[timing] && <p className="rounded-lg bg-warning-subtle p-3 text-sm">{MESSAGES[timing]}</p>}
      {!preview.hafs && <p className="rounded-lg bg-warning-subtle p-3 text-sm">{riwayahNote(preview.riwayah)}</p>}

      {preview.font && <FontFaces fonts={[preview.font]} />}
      {ayahs.length > 0 && (
        <ol
          dir="rtl"
          lang="ar"
          className={cn(
            'flex max-h-[60vh] overflow-y-auto rounded-xl bg-card p-2 text-[28px] leading-[2] tracking-normal shadow-xs sm:p-4',
            preview.hafs ? 'flex-col gap-1' : 'flex-wrap gap-2',
          )}
          style={{ fontFamily: preview.font ? `'${preview.font.family}'` : undefined }}
          data-testid="recitation-ayahs"
        >
          {ayahs.map((ayah, index) => (
            <Ayah
              key={ayah.key}
              ref={index === lit.ayah ? activeRef : undefined}
              ayah={ayah}
              current={index === lit.ayah}
              word={index === lit.ayah ? lit.word : null}
              timed={timing !== 'none'}
              onPlay={playFrom}
              onWord={timing === 'word' ? onWord : undefined}
            />
          ))}
        </ol>
      )}

      {timing !== 'none' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>
              {timing === 'word' && preview.hafs ? 'Select a word to play from it.' : 'Select an ayah to play from it.'}
            </span>
            <label className="flex h-11 cursor-pointer items-center gap-2 text-foreground sm:h-8">
              <Checkbox checked={showTiming} onCheckedChange={(checked) => setShowTiming(checked === true)} />
              Show timing JSON
            </label>
          </div>
          {showTiming && <TimingData preview={preview} ayah={active ?? ayahs[0]} word={lit.word} ms={ms} />}
        </div>
      )}
    </div>
  )
}

function Ayah({
  ref,
  ayah,
  current,
  word,
  timed,
  onPlay,
  onWord,
}: {
  ref?: React.Ref<HTMLLIElement>
  ayah: PreviewsRecitationAyah
  current: boolean
  word: number | null
  timed: boolean
  onPlay: (ayah: PreviewsRecitationAyah) => void
  onWord?: (ayah: PreviewsRecitationPassage, word: number) => void
}) {
  return (
    <li
      ref={ref}
      data-ayah={ayah.key}
      aria-current={current || undefined}
      className="flex items-start gap-3 rounded-lg px-2 py-1 sm:px-3"
    >
      {timed && ayah.track !== null ? (
        <button
          type="button"
          className={cn(
            "relative mt-3.5 shrink-0 rounded-md border px-1.5 font-sans text-xs leading-5 text-muted-foreground outline-none after:absolute after:-inset-3 after:content-[''] hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
            current && 'border-foreground text-foreground',
          )}
          aria-label={`Play from ayah ${ayah.key}`}
          onClick={() => onPlay(ayah)}
          dir="ltr"
        >
          {ayah.key}
        </button>
      ) : (
        <span dir="ltr" className="mt-3.5 shrink-0 font-sans text-xs leading-5 text-muted-foreground">
          {ayah.key}
        </span>
      )}
      {ayah.words.length > 0 ? (
        <AyahWords ayah={ayah} word={word} lit={current && ayah.times.length === 0} onWord={onWord} />
      ) : (
        ayah.text && <span>{ayah.text}</span>
      )}
    </li>
  )
}

// The timing data of the ayah being recited as the download files hold it, its current word marked.
function TimingData({
  preview,
  ayah,
  word,
  ms,
}: {
  preview: PreviewsRecitation
  ayah: PreviewsRecitationAyah
  word: number | null
  /** The position in the track */
  ms: number
}) {
  const fields: [string, string | number | null][] =
    preview.granularity === 'surah'
      ? [
          ['timestamp_from', ayah.from],
          ['timestamp_to', ayah.to],
        ]
      : [
          ['surah_number', preview.surah.number],
          ['ayah_number', ayah.number],
          ['audio_url', ayah.track === null ? null : preview.tracks[ayah.track]],
        ]
  // A word recited twice has two rows; the one marked is the last that has started.
  const started = ayah.times.reduce((last, [number, from], index) => (number === word && from <= ms ? index : last), -1)

  return (
    <pre
      tabIndex={0}
      aria-label={`Timing data of ayah ${ayah.key}`}
      data-testid="timing-json"
      className="max-h-80 overflow-auto rounded-xl bg-secondary p-4 font-mono text-[13px] leading-relaxed tracking-normal"
    >
      {`{\n  "${ayah.key}": {\n`}
      {fields.map(([key, value]) => `    "${key}": ${JSON.stringify(value)},\n`).join('')}
      {ayah.times.length === 0 ? '    "segments": []' : '    "segments": [\n'}
      {ayah.times.map(([number, from, to], index) => (
        <React.Fragment key={index}>
          {'      '}
          {index === started ? (
            <mark className="rounded-sm bg-highlight text-inherit">{`[${number}, ${from}, ${to}]`}</mark>
          ) : (
            `[${number}, ${from}, ${to}]`
          )}
          {index < ayah.times.length - 1 ? ',\n' : '\n'}
        </React.Fragment>
      ))}
      {ayah.times.length > 0 && '    ]'}
      {'\n  }\n}'}
    </pre>
  )
}
