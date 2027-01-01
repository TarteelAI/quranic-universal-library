import * as React from 'react'

import { Checkbox } from '@/components/ui/misc'
import type { DrawWord } from '@/lib/letter-shapes'
import { unpackLetters } from '@/lib/letters'
import { cn } from '@/lib/utils'
import type { PreviewsRecitation, PreviewsRecitationAyah, PreviewsRecitationPassage } from '@/types/serializers'

import { FontFaces } from './fonts'
import { LayerToggle } from './layer-toggle'
import { PreviewToolbar, SurahSelect, type PreviewNavigation } from './navigation'
import { PlayButton, riwayahNote } from './recitation-card'
import { ayahLetters, type AyahLetters, AyahWords } from './recitation-words'
import { clock, Scrubber } from './scrubber'
import { useRecitation } from './use-recitation'

const MESSAGES = {
  letter: null,
  word: null,
  ayah: 'Ayah start and end times only, no word timings, so the whole ayah is highlighted.',
  none: 'This recitation has no segment data for this surah, so nothing is highlighted.',
}

// A recitation: the surah's audio with its words. The word being recited is lit (or its letters, where the
// recording has letter timings), or the ayah where there are no word timings; a word or an ayah plays from its start, and the position can be
// moved along the whole surah, where a tick marks each ayah.
export function RecitationPlayer({
  preview,
  navigation,
}: {
  preview: PreviewsRecitation
  navigation: PreviewNavigation
}) {
  const { surah, ayahs, timing } = preview
  const recitation = useRecitation(preview, ayahs)
  const { audio, events, track, ms, playing, started, failed, position, total, layer, draw, lit, words } = recitation
  const { play, pause, playFrom, seekTo, startOf, startOfWord } = recitation
  const byWord = timing === 'word' || timing === 'letter'
  const [showTiming, setShowTiming] = React.useState(false)
  const activeRef = React.useRef<HTMLLIElement>(null)
  const active = lit.ayah === null ? null : ayahs[lit.ayah]
  // The ayah whose timing data shows.
  const current = active ?? ayahs[0]
  // The ayah whose file plays, for a recitation with a file per ayah.
  const filed = ayahs.find((ayah) => ayah.track === track) ?? ayahs[0]

  React.useEffect(() => {
    if (playing) activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active?.key, playing])

  const playWord = React.useEffectEvent((ayah: PreviewsRecitationPassage, number: number) => {
    const start = startOfWord(ayah, number)
    if (start !== undefined) playFrom(ayah, start)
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

      {layer && (
        <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>Highlight</span>
          <LayerToggle layer={layer} />
        </div>
      )}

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
              letters={ayahLetters(lit, index)}
              // The shapes of one ayah at a time: a long surah has tens of thousands of letters.
              draw={index === lit.ayah ? draw : null}
              onWord={byWord ? onWord : undefined}
            />
          ))}
        </ol>
      )}

      {timing !== 'none' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>
              {byWord && preview.hafs ? 'Select a word to play from it.' : 'Select an ayah to play from it.'}
              {layer === 'letters' &&
                current.letters.length === 0 &&
                ` Ayah ${current.key} has no letter timings, so its words light up.`}
            </span>
            <label className="flex h-11 cursor-pointer items-center gap-2 text-foreground sm:h-8">
              <Checkbox checked={showTiming} onCheckedChange={(checked) => setShowTiming(checked === true)} />
              Show timing JSON
            </label>
          </div>
          {showTiming && (
            <div className={cn('grid gap-3', timing === 'letter' && 'md:grid-cols-2')}>
              <WordTimings preview={preview} ayah={current} word={words.word} ms={ms} titled={timing === 'letter'} />
              {timing === 'letter' && <LetterTimings preview={preview} ayah={current} ms={started ? ms : null} />}
            </div>
          )}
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
  letters,
  draw,
  onPlay,
  onWord,
}: {
  ref?: React.Ref<HTMLLIElement>
  ayah: PreviewsRecitationAyah
  current: boolean
  word: number | null
  timed: boolean
  letters?: AyahLetters
  draw: DrawWord | null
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
        <AyahWords
          ayah={ayah}
          word={word}
          lit={current && ayah.times.length === 0}
          letters={letters}
          draw={draw}
          onWord={onWord}
        />
      ) : (
        ayah.text && <span>{ayah.text}</span>
      )}
    </li>
  )
}

// The fields of an ayah and its rows as the download files hold them, with the rows being recited marked and
// kept in view.
function TimingJson({
  label,
  title,
  ayah,
  fields,
  rows,
  marked,
  testId,
}: {
  label: string
  /** Names the block, where there are two side by side */
  title?: string
  ayah: PreviewsRecitationAyah
  fields: [string, string | number | null][]
  rows: React.ReactNode[]
  marked: number[]
  testId: string
}) {
  const box = React.useRef<HTMLPreElement>(null)
  const first = marked.length > 0 ? marked[0] : null

  // Moves its own box alone, never the page.
  React.useEffect(() => {
    const element = box.current!
    const mark = first === null ? null : element.querySelector('mark')
    if (!mark) return
    const top = mark.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop
    if (top < element.scrollTop || top + mark.offsetHeight > element.scrollTop + element.clientHeight)
      element.scrollTop = top - element.clientHeight / 3
  }, [ayah.key, first])

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {title && <p className="text-sm text-muted-foreground">{title}</p>}
      <pre
        ref={box}
        tabIndex={0}
        aria-label={`${label} of ayah ${ayah.key}`}
        data-testid={testId}
        className="max-h-80 overflow-auto rounded-xl bg-secondary p-4 font-mono text-[13px] leading-relaxed tracking-normal"
      >
        {`{\n  "${ayah.key}": {\n`}
        {fields.map(([key, value]) => `    "${key}": ${JSON.stringify(value)},\n`).join('')}
        {rows.length === 0 ? '    "segments": []' : '    "segments": [\n'}
        {rows.map((row, index) => (
          <React.Fragment key={index}>
            {'      '}
            {marked.includes(index) ? <mark className="rounded-sm bg-highlight text-inherit">{row}</mark> : row}
            {index < rows.length - 1 ? ',\n' : '\n'}
          </React.Fragment>
        ))}
        {rows.length > 0 && '    ]'}
        {'\n  }\n}'}
      </pre>
    </div>
  )
}

// The word timings of the ayah being recited, its current word marked.
function WordTimings({
  preview,
  ayah,
  word,
  ms,
  titled,
}: {
  preview: PreviewsRecitation
  ayah: PreviewsRecitationAyah
  word: number | null
  /** The position in the track */
  ms: number
  titled: boolean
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
    <TimingJson
      testId="timing-json"
      label={titled ? 'Word timings' : 'Timing data'}
      title={titled ? 'Word timings' : undefined}
      ayah={ayah}
      fields={fields}
      rows={ayah.times.map((row) => `[${row.join(', ')}]`)}
      marked={started === -1 ? [] : [started]}
    />
  )
}

// The letter timings of the ayah being recited, every letter that sounds now marked.
function LetterTimings({
  preview,
  ayah,
  ms,
}: {
  preview: PreviewsRecitation
  ayah: PreviewsRecitationAyah
  /** The position in the track, or null before the first play */
  ms: number | null
}) {
  const rows = React.useMemo(() => unpackLetters(ayah.letters), [ayah])
  return (
    <TimingJson
      testId="letter-timing-json"
      label="Letter timings"
      title="Letter timings"
      ayah={ayah}
      fields={[
        ['surah_number', preview.surah.number],
        ['ayah_number', ayah.number],
      ]}
      // <bdi>: the letter's direction does not reorder the numbers after it.
      rows={rows.map(([word, letter, from, to]) => (
        <>
          [{word}, &quot;<bdi>{letter}</bdi>&quot;, {from}, {to}]
        </>
      ))}
      marked={rows.flatMap(([, , from, to], index) => (ms !== null && from <= ms && ms < to ? [index] : []))}
    />
  )
}
