import { Link, router, usePage } from '@inertiajs/react'
import { ChevronLeftIcon, ChevronRightIcon, CopyIcon, PauseIcon, PlayIcon, XIcon } from 'lucide-react'
import * as React from 'react'

import { Container, SiteShell } from '@/components/layout'
import { FontFaces, V4_PALETTE } from '@/components/previews/fonts'
import { riwayahNote } from '@/components/previews/recitation-card'
import { Html } from '@/components/previews/text-preview'
import { PageHeader } from '@/components/qul/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, Label, Select } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/misc'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { highlight, type WordTime } from '@/lib/highlight'
import { usePlayer } from '@/lib/player'
import { cn } from '@/lib/utils'
import { search } from '@/routes'
import type { SiteAyahsShow } from '@/types/serializers'

type Tab = SiteAyahsShow['tab']
type Choice = { id: number; name: string; language: string | null }

const LABELS: Record<Tab, string> = {
  ayah: 'Ayah',
  translations: 'Translations',
  tafsirs: 'Tafsirs',
  words: 'Word by word',
  theme: 'Theme',
  transliteration: 'Transliteration',
  topics: 'Topics',
  recitation: 'Recitation',
}

const PROP: Record<Tab, keyof SiteAyahsShow> = {
  ayah: 'text',
  translations: 'translations',
  tafsirs: 'tafsirs',
  words: 'words',
  theme: 'theme',
  transliteration: 'transliteration',
  topics: 'topics',
  recitation: 'recitation',
}

const MAX = { translations: 10, tafsirs: 5 }

// Parsed without `window`, so it works on the server.
function queryOf(url: string): Record<string, string> {
  return Object.fromEntries(new URL(url, 'http://localhost').searchParams)
}

function ayahUrl(key: string, query: Record<string, string>): string {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== ''))
  // Built by hand so the colon stays unescaped (/ayah/2:255), as in the canonical URL.
  const search = params.toString()
  return `/ayah/${key}${search ? `?${search}` : ''}`
}

function ChoiceOptions({ choices, exclude = [] }: { choices: Choice[]; exclude?: number[] }) {
  const groups = new Map<string, Choice[]>()
  for (const choice of choices) {
    if (exclude.includes(choice.id)) continue
    const language = choice.language ?? 'Other'
    groups.set(language, [...(groups.get(language) ?? []), choice])
  }
  return [...groups].map(([language, list]) => (
    <optgroup key={language} label={language}>
      {list.map((choice) => (
        <option key={choice.id} value={choice.id}>
          {choice.name}
        </option>
      ))}
    </optgroup>
  ))
}

export default function AyahPage(props: SiteAyahsShow) {
  const { tab, tabs, ayah, font, surahs } = props
  const { url } = usePage()
  const query = queryOf(url)

  // Switches on click; the props catch up when the partial reload answers.
  const [active, setActive] = React.useState<Tab>(tab)
  const [syncedTab, setSyncedTab] = React.useState(tab)
  if (syncedTab !== tab) {
    setSyncedTab(tab)
    setActive(tab)
  }

  const visit = (nextTab: Tab, patch: Record<string, string> = {}) => {
    const next = { ...query, ...patch, tab: nextTab === 'ayah' ? '' : nextTab }
    router.get(
      ayahUrl(ayah.key, next),
      {},
      { only: [PROP[nextTab], 'tab', 'script'], preserveState: true, preserveScroll: true, replace: true },
    )
  }

  const select = (value: string) => {
    const next = value as Tab
    setActive(next)
    visit(next)
  }

  const neighbour = (key: string | null) => (key ? ayahUrl(key, query) : null)

  return (
    <SiteShell>
      <FontFaces fonts={[font]} />
      <Container className="flex flex-col gap-8 py-10">
        <PageHeader
          breadcrumb={[{ label: 'Search', href: search().url }, { label: `Ayah ${ayah.key}` }]}
          eyebrow={`Surah ${ayah.surah} · ${ayah.surahName}${ayah.surahTranslatedName ? ` (${ayah.surahTranslatedName})` : ''}`}
          title={`Ayah ${ayah.key}`}
          description={`Ayah ${ayah.number} of ${ayah.versesCount}.`}
          actions={<Jump ayah={ayah} surahs={surahs} query={query} />}
        />

        <section className="flex flex-col gap-4 rounded-xl border bg-card p-6">
          <p
            dir="rtl"
            lang="ar"
            className="text-right text-3xl leading-[2.2]"
            style={{ fontFamily: `'${font.family}', var(--font-arabic)` }}
          >
            {ayah.text}
          </p>
          <nav aria-label="Ayahs" className="flex items-center justify-between gap-2">
            <NeighbourLink href={neighbour(ayah.previousKey)} label={ayah.previousKey} direction="previous" />
            <NeighbourLink href={neighbour(ayah.nextKey)} label={ayah.nextKey} direction="next" />
          </nav>
        </section>

        <Tabs value={active} onValueChange={select} className="gap-6">
          <div className="-mx-4 overflow-x-auto px-4">
            <TabsList variant="line" className="min-w-max">
              {tabs.map((name) => (
                <TabsTrigger key={name} value={name}>
                  {LABELS[name as Tab] ?? name}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <div role="tabpanel" aria-label={LABELS[active]}>
            <TabBody active={active} props={props} visit={visit} />
          </div>
        </Tabs>
      </Container>
    </SiteShell>
  )
}

function NeighbourLink({
  href,
  label,
  direction,
}: {
  href: string | null
  label: string | null
  direction: 'previous' | 'next'
}) {
  if (!href || !label) return <span />
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href} preserveScroll rel={direction === 'next' ? 'next' : 'prev'}>
        {direction === 'previous' && <ChevronLeftIcon />}
        {direction === 'previous' ? `Previous · ${label}` : `Next · ${label}`}
        {direction === 'next' && <ChevronRightIcon />}
      </Link>
    </Button>
  )
}

function Jump({
  ayah,
  surahs,
  query,
}: {
  ayah: SiteAyahsShow['ayah']
  surahs: SiteAyahsShow['surahs']
  query: Record<string, string>
}) {
  const [surah, setSurah] = React.useState(ayah.surah)
  const [number, setNumber] = React.useState(String(ayah.number))
  const [syncedKey, setSyncedKey] = React.useState(ayah.key)
  if (syncedKey !== ayah.key) {
    setSyncedKey(ayah.key)
    setSurah(ayah.surah)
    setNumber(String(ayah.number))
  }
  const count = surahs.find((item) => item.number === surah)?.versesCount ?? 1

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const verse = Math.min(Math.max(Number.parseInt(number, 10) || 1, 1), count)
    router.get(ayahUrl(`${surah}:${verse}`, query))
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2" aria-label="Go to an ayah">
      <div className="flex flex-col gap-1">
        <Label htmlFor="jump-surah">Surah</Label>
        <Select
          id="jump-surah"
          value={surah}
          onChange={(event) => {
            setSurah(Number(event.target.value))
            setNumber('1')
          }}
          className="w-48"
        >
          {surahs.map((item) => (
            <option key={item.number} value={item.number}>
              {item.number}. {item.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="jump-ayah">Ayah</Label>
        <Input
          id="jump-ayah"
          type="number"
          min={1}
          max={count}
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          className="w-24"
        />
      </div>
      <Button type="submit" variant="outline">
        Go
      </Button>
    </form>
  )
}

type Visit = (tab: Tab, patch?: Record<string, string>) => void

function TabBody({ active, props, visit }: { active: Tab; props: SiteAyahsShow; visit: Visit }) {
  const loading = <Loading />
  switch (active) {
    case 'ayah':
      return props.text ? <TextTab props={props} visit={visit} /> : loading
    case 'translations':
      return props.translations ? <TranslationsTab data={props.translations} visit={visit} /> : loading
    case 'tafsirs':
      return props.tafsirs ? <TafsirsTab data={props.tafsirs} font={props.font.family} visit={visit} /> : loading
    case 'words':
      return props.words ? <WordsTab data={props.words} font={props.font.family} visit={visit} /> : loading
    case 'theme':
      return props.theme ? <ThemeTab data={props.theme} font={props.font.family} /> : loading
    case 'transliteration':
      return props.transliteration ? <TransliterationTab data={props.transliteration} visit={visit} /> : loading
    case 'topics':
      return props.topics ? <TopicsTab data={props.topics} /> : loading
    case 'recitation':
      return props.recitation ? (
        <RecitationTab data={props.recitation} font={props.font.family} visit={visit} />
      ) : (
        loading
      )
  }
}

function Loading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-3">
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex max-w-md flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  // Remembers what was copied, so another script or ayah shows "Copy" again.
  const [copied, setCopied] = React.useState<string | null>(null)
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setCopied(text))
      }}
    >
      <CopyIcon />
      {copied === text ? 'Copied' : 'Copy'}
    </Button>
  )
}

function TextTab({ props, visit }: { props: SiteAyahsShow; visit: Visit }) {
  const text = props.text!
  const font = text.fonts[0]?.family
  const style = font ? { fontFamily: `'${font}', var(--font-arabic)` } : undefined
  return (
    <div className="flex flex-col gap-4">
      <FontFaces fonts={text.fonts} palette={text.colourPalette ? text.fonts : []} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field id="ayah-script" label="Script">
          <Select
            id="ayah-script"
            value={props.script}
            onChange={(event) => visit('ayah', { script: event.target.value })}
          >
            {props.scripts.map((script) => (
              <option key={script.value} value={script.value}>
                {script.label}
              </option>
            ))}
          </Select>
        </Field>
        {text.rendering === 'text' && text.text && <CopyButton text={text.text} />}
      </div>
      <div className="rounded-xl border bg-card p-6" data-script={text.script}>
        {text.rendering === 'text' &&
          (text.text ? (
            <p dir="rtl" lang="ar" className="text-right text-3xl leading-[2.2]" style={style}>
              {text.text}
            </p>
          ) : (
            <Empty>This script has no text for this ayah.</Empty>
          ))}
        {text.rendering === 'html' && text.text && (
          <p
            dir="rtl"
            lang="ar"
            className="tajweed text-right text-3xl leading-[2.2]"
            style={style}
            dangerouslySetInnerHTML={{ __html: text.text }}
          />
        )}
        {text.rendering === 'glyph' && (
          <p dir="rtl" lang="ar" className="text-right text-4xl leading-[2]">
            {text.glyphs.map((glyph, index) => (
              <span
                key={index}
                style={{
                  fontFamily: glyph.font ? `'${glyph.font}'` : undefined,
                  fontPalette: text.colourPalette ? V4_PALETTE : undefined,
                }}
              >
                {glyph.text}{' '}
              </span>
            ))}
          </p>
        )}
        {text.rendering === 'image' && text.imageUrl && (
          <img src={text.imageUrl} alt={`Ayah ${props.ayah.key}`} className="mx-auto max-h-64 dark:invert" />
        )}
      </div>
    </div>
  )
}

function MultiChoice({
  id,
  label,
  choices,
  selected,
  max,
  onChange,
}: {
  id: string
  label: string
  choices: Choice[]
  selected: number[]
  max: number
  onChange: (ids: number[]) => void
}) {
  const names = new Map(choices.map((choice) => [choice.id, choice.name]))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {selected.map((id) => (
          <Badge key={id} variant="secondary" className="gap-1 pr-1">
            {names.get(id) ?? id}
            {selected.length > 1 && (
              <button
                type="button"
                aria-label={`Remove ${names.get(id) ?? id}`}
                className="rounded-sm p-0.5 hover:bg-muted"
                onClick={() => onChange(selected.filter((other) => other !== id))}
              >
                <XIcon className="size-3" />
              </button>
            )}
          </Badge>
        ))}
      </div>
      {selected.length < max && (
        <Field id={id} label={label}>
          <Select
            id={id}
            value=""
            onChange={(event) => event.target.value && onChange([...selected, Number(event.target.value)])}
          >
            <option value="">Add…</option>
            <ChoiceOptions choices={choices} exclude={selected} />
          </Select>
        </Field>
      )}
    </div>
  )
}

function SingleChoice({
  id,
  label,
  choices,
  selected,
  onChange,
}: {
  id: string
  label: string
  choices: Choice[]
  selected: number[]
  onChange: (id: string) => void
}) {
  if (choices.length === 0) return null
  return (
    <Field id={id} label={label}>
      <Select id={id} value={selected[0] ?? ''} onChange={(event) => onChange(event.target.value)}>
        <ChoiceOptions choices={choices} />
      </Select>
    </Field>
  )
}

function TranslationsTab({ data, visit }: { data: NonNullable<SiteAyahsShow['translations']>; visit: Visit }) {
  return (
    <div className="flex flex-col gap-6">
      <MultiChoice
        id="ayah-translations"
        label="Add a translation"
        choices={data.choices}
        selected={data.selected}
        max={MAX.translations}
        onChange={(ids) => visit('translations', { translations: ids.join(',') })}
      />
      {data.entries.length === 0 ? (
        <Empty>No translation of this ayah in the chosen resources.</Empty>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.entries.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
              <h3 className="text-sm font-semibold text-muted-foreground">{entry.name}</h3>
              <Html html={entry.html} locale={entry.locale} className="text-lg leading-relaxed" />
              {entry.footnotes.length > 0 && (
                <ol className="flex flex-col gap-1 border-t pt-3 text-sm text-muted-foreground">
                  {entry.footnotes.map((note, index) => (
                    <li key={note.id} className="flex gap-2">
                      <span className="font-mono">{index + 1}.</span>
                      <Html html={note.text} locale={entry.locale} />
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AyahGroup({ ayahs, font }: { ayahs: { key: string; text: string }[]; font: string }) {
  if (ayahs.length === 0) return null
  return (
    <details className="rounded-lg bg-muted/50 p-3">
      <summary className="cursor-pointer text-sm text-muted-foreground">
        Covers {ayahs.length} ayahs: {ayahs[0].key} to {ayahs[ayahs.length - 1].key}
      </summary>
      <ol className="mt-3 flex flex-col gap-2">
        {ayahs.map((item) => (
          <li key={item.key} className="flex items-baseline gap-3">
            <span className="font-mono text-xs text-muted-foreground">{item.key}</span>
            <span
              dir="rtl"
              lang="ar"
              className="flex-1 text-right text-xl leading-[2]"
              style={{ fontFamily: `'${font}'` }}
            >
              {item.text}
            </span>
          </li>
        ))}
      </ol>
    </details>
  )
}

function TafsirsTab({
  data,
  font,
  visit,
}: {
  data: NonNullable<SiteAyahsShow['tafsirs']>
  font: string
  visit: Visit
}) {
  return (
    <div className="flex flex-col gap-6">
      <MultiChoice
        id="ayah-tafsirs"
        label="Add a tafsir"
        choices={data.choices}
        selected={data.selected}
        max={MAX.tafsirs}
        onChange={(ids) => visit('tafsirs', { tafsirs: ids.join(',') })}
      />
      {data.entries.length === 0 ? (
        <Empty>No tafsir of this ayah in the chosen resources.</Empty>
      ) : (
        data.entries.map((entry) => (
          <article key={entry.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
            <h3 className="text-sm font-semibold text-muted-foreground">{entry.name}</h3>
            <AyahGroup ayahs={entry.ayahs} font={font} />
            <Html
              html={entry.html}
              locale={entry.locale}
              className="preview-html flex flex-col gap-3 text-lg leading-relaxed"
            />
          </article>
        ))
      )}
    </div>
  )
}

function WordsTab({ data, font, visit }: { data: NonNullable<SiteAyahsShow['words']>; font: string; visit: Visit }) {
  return (
    <div className="flex flex-col gap-6">
      <SingleChoice
        id="ayah-word-translation"
        label="Word translation"
        choices={data.choices}
        selected={data.selected}
        onChange={(id) => visit('words', { word_translation: id })}
      />
      <ol dir="rtl" className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
        {data.rows.map((word) => (
          <li
            key={word.location}
            className="flex flex-col items-center gap-2 rounded-lg border bg-card p-3 text-center"
          >
            <span lang="ar" className="text-2xl leading-[2]" style={{ fontFamily: `'${font}', var(--font-arabic)` }}>
              {word.arabic}
            </span>
            <span dir="auto" className="text-sm">
              {word.translation ?? '—'}
            </span>
            <span dir="ltr" className="font-mono text-xs text-muted-foreground">
              {word.location}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function ThemeTab({ data, font }: { data: NonNullable<SiteAyahsShow['theme']>; font: string }) {
  const theme = data.theme
  if (!theme) return <Empty>No theme covers this ayah yet.</Empty>
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <Html html={theme.html} locale={{ code: 'en', direction: 'ltr' }} className="text-lg leading-relaxed" />
      {theme.keywords.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {theme.keywords.map((keyword) => (
            <Badge key={keyword} variant="outline">
              {keyword}
            </Badge>
          ))}
        </div>
      )}
      <AyahGroup ayahs={theme.ayahs} font={font} />
    </div>
  )
}

function TransliterationTab({ data, visit }: { data: NonNullable<SiteAyahsShow['transliteration']>; visit: Visit }) {
  return (
    <div className="flex flex-col gap-6">
      <SingleChoice
        id="ayah-transliteration"
        label="Transliteration"
        choices={data.choices}
        selected={data.selected}
        onChange={(id) => visit('transliteration', { transliteration: id })}
      />
      {data.html ? (
        <div className="rounded-xl border bg-card p-5">
          <Html html={data.html} locale={{ code: 'en', direction: 'ltr' }} className="text-lg leading-relaxed" />
        </div>
      ) : (
        <Empty>No transliteration of this ayah in the chosen resource.</Empty>
      )}
    </div>
  )
}

function TopicsTab({ data }: { data: NonNullable<SiteAyahsShow['topics']> }) {
  if (data.items.length === 0) return <Empty>No topics are tagged on this ayah yet.</Empty>
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {data.items.map((topic) => (
        <li key={topic.id} className="flex flex-col gap-1 rounded-xl border bg-card p-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-semibold">{topic.name}</span>
            {topic.arabicName && (
              <span dir="rtl" lang="ar" className="font-arabic text-lg">
                {topic.arabicName}
              </span>
            )}
          </div>
          {topic.description && <p className="text-sm text-muted-foreground">{topic.description}</p>}
        </li>
      ))}
    </ul>
  )
}

function RecitationTab({
  data,
  font,
  visit,
}: {
  data: NonNullable<SiteAyahsShow['recitation']>
  font: string
  visit: Visit
}) {
  return (
    <div className="flex flex-col gap-6">
      <SingleChoice
        id="ayah-reciter"
        label="Reciter"
        choices={data.choices}
        selected={data.selected}
        onChange={(id) => visit('recitation', { reciter: id })}
      />
      {data.audio ? (
        <AyahPlayer key={data.audio.url + data.audio.from} audio={data.audio} font={font} />
      ) : (
        <Empty>This reciter has no audio for this ayah.</Empty>
      )}
    </div>
  )
}

type Audio = NonNullable<NonNullable<SiteAyahsShow['recitation']>['audio']>

function AyahPlayer({ audio, font }: { audio: Audio; font: string }) {
  const { audio: element, events, started, play, pause, playing, failed, ms } = usePlayer([audio.url])
  const start = audio.from ?? 0
  const end = audio.to

  React.useEffect(() => {
    if (playing && end !== null && ms >= end) pause()
  }, [playing, ms, end, pause])

  // A word plays from its first time; a word the reciter repeats is highlighted each time.
  const firstTimes = React.useMemo(() => {
    const times = new Map<number, number>()
    for (const word of audio.words) if (!times.has(word.position)) times.set(word.position, word.from)
    return times
  }, [audio.words])
  const timed = React.useMemo(
    () => [{ track: 0, from: start, to: end, times: audio.words.map((w): WordTime => [w.position, w.from, w.to]) }],
    [audio.words, start, end],
  )
  const over = end !== null && ms >= end
  const current = started && !over ? highlight(timed, 0, ms).word : null
  const elapsed = Math.max(ms - start, 0)
  const playAt = (at: number) => play(0, at)

  const toggle = () => {
    if (playing) pause()
    else playAt(!started || over || ms < start ? start : ms)
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <audio ref={element} preload="none" {...events} />
      <div className="flex items-center gap-3">
        <Button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <PauseIcon /> : <PlayIcon />}
          {playing ? 'Pause' : 'Play'}
        </Button>
        <span className="font-mono text-sm text-muted-foreground">
          {Math.floor(elapsed / 1000)}s{end !== null && ` / ${Math.round((end - start) / 1000)}s`}
        </span>
        <Badge variant="outline">{audio.granularity === 'surah' ? 'From the surah file' : 'Ayah file'}</Badge>
      </div>
      {!audio.hafs && <p className="text-sm text-muted-foreground">{riwayahNote(audio.riwayah)}</p>}
      <p
        dir="rtl"
        lang="ar"
        className="text-right text-3xl leading-[2.2] empty:hidden"
        style={{ fontFamily: `'${font}'` }}
      >
        {audio.ayahWords.map((word) => {
          const from = firstTimes.get(word.position)
          return (
            <React.Fragment key={word.position}>
              {from !== undefined ? (
                <button
                  type="button"
                  className={cn(
                    'rounded-md px-0.5 transition-colors hover:bg-muted',
                    current === word.position && 'bg-highlight',
                  )}
                  onClick={() => playAt(from)}
                >
                  {word.text}
                </button>
              ) : (
                <span>{word.text}</span>
              )}{' '}
            </React.Fragment>
          )
        })}
      </p>
      {failed && (
        <p role="status" className="text-sm text-error">
          This recording could not be loaded. Press play to try again.
        </p>
      )}
      {audio.hafs && audio.words.length === 0 && (
        <p className="text-sm text-muted-foreground">This recitation has no word times, so no word is highlighted.</p>
      )}
    </div>
  )
}
