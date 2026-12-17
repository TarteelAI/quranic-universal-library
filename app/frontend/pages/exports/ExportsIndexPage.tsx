import { Link } from '@inertiajs/react'
import { ArrowRightIcon, BookOpenIcon, FileTextIcon, ImageDownIcon, ScanLineIcon, WholeWordIcon } from 'lucide-react'
import { useState } from 'react'

import { Container, SiteShell } from '@/components/layout'
import { PageHeader } from '@/components/qul/page-header'
import { Button } from '@/components/ui/button'
import { Input, Label, Select } from '@/components/ui/input'
import { exportsAyah, exportsImages, exportsMushaf, exportsMushafPage, exportsWord } from '@/routes'
import type { ExportsPagesIndex } from '@/types/serializers'

const OUTLINE_FONT_LABELS: Record<string, string> = { 'qpc-dotted': 'Dotted', 'qpc-outline': 'Outline' }

type Script = { value: string; label: string }
type Mushaf = ExportsPagesIndex['mushafs'][number]

// /exports: a contribution tool that opens the export pages. Each form is a plain GET form, so
// the export page loads in full in its own bare layout, with the query string scripts/export.js
// sends.
export default function ExportsIndexPage({ wordScripts, ayahScripts, mushafs, outlineFonts }: ExportsPagesIndex) {
  return (
    <SiteShell>
      <Container className="pt-12 pb-2">
        <PageHeader
          title="Export images"
          description="Draw a word, an ayah or a mushaf page alone on the page, in any Quran script, to capture it as a picture or check how it renders. Each page has a toolbar to step through the Quran and change the look."
        />
        <Link
          href={exportsImages().url}
          className="group mt-8 flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-foreground/30"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted [&_svg]:size-5">
            <ImageDownIcon />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Save Quran images</span>
            <span className="block text-sm text-muted-foreground">
              Download a word, an ayah or a mushaf page as a PNG, JPEG or WebP picture, with its colour, size and
              padding, one at a time or a range in a zip.
            </span>
          </span>
          <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>
      </Container>
      <Container className="grid gap-4 py-10 md:grid-cols-2">
        <ExportForm
          id="word"
          icon={<WholeWordIcon />}
          title="Word"
          description="One word in one script, by location (2:255:3) or word index."
          action={exportsWord().url}
        >
          <Field id="word-key" label="Word">
            <Input id="word-key" name="word" defaultValue="1:1:1" required />
          </Field>
          <ScriptField id="word-script" scripts={wordScripts} />
          <SizeField id="word-size" />
        </ExportForm>

        <ExportForm
          id="ayah"
          icon={<FileTextIcon />}
          title="Ayah"
          description="One ayah in one script, by key (2:255) or ayah index."
          action={exportsAyah().url}
        >
          <Field id="ayah-key" label="Ayah">
            <Input id="ayah-key" name="ayah" defaultValue="1:1" required />
          </Field>
          <ScriptField id="ayah-script" scripts={ayahScripts} />
          <SizeField id="ayah-size" />
        </ExportForm>

        <MushafForm
          id="mushaf-page"
          icon={<BookOpenIcon />}
          title="Mushaf page"
          description="One page of a mushaf, line by line as its layout sets it. Draw it in an outline font for tracing sheets."
          action={exportsMushafPage().url}
          mushafs={mushafs}
        >
          {(mushaf) => (
            <>
              <Field id="mushaf-page-number" label={`Page (1 to ${mushaf?.pagesCount || 1})`}>
                <Input
                  id="mushaf-page-number"
                  name="page_number"
                  type="number"
                  min={1}
                  max={mushaf?.pagesCount || undefined}
                  defaultValue={1}
                  required
                />
              </Field>
              <Field id="mushaf-page-font" label="Font">
                <Select id="mushaf-page-font" name="font" defaultValue="">
                  <option value="">The mushaf&apos;s own</option>
                  {outlineFonts.map((font) => (
                    <option key={font} value={font}>
                      {OUTLINE_FONT_LABELS[font] ?? font}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          )}
        </MushafForm>

        <MushafForm
          id="mushaf-checks"
          icon={<ScanLineIcon />}
          title="Mushaf line checks"
          description="Many pages of a mushaf at once, to find lines whose words are spaced unevenly or that are shorter than the page."
          action={exportsMushaf().url}
          mushafs={mushafs}
        >
          {() => (
            <Field id="mushaf-checks-per-page" label="Pages at a time">
              <Input
                id="mushaf-checks-per-page"
                name="per_page"
                type="number"
                min={1}
                max={1000}
                defaultValue={100}
                required
              />
            </Field>
          )}
        </MushafForm>
      </Container>
      <Container className="pb-16">
        <p className="max-w-3xl text-sm text-muted-foreground">
          To capture many pictures at once, <code>scripts/export.js</code> in the QUL repository opens these pages in a
          headless browser and saves the drawing of each one. Pages a script opens show no toolbar; add{' '}
          <code>bare=1</code> to the address to hide it yourself.
        </p>
      </Container>
    </SiteShell>
  )
}

function ExportForm({
  id,
  icon,
  title,
  description,
  action,
  children,
}: {
  id: string
  icon: React.ReactNode
  title: string
  description: string
  action: string
  children: React.ReactNode
}) {
  const headingId = `${id}-heading`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-0.5 text-muted-foreground [&_svg]:size-5">
          {icon}
        </span>
        <div>
          <h2 id={headingId} className="headline text-xl">
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <form method="get" action={action} className="mt-auto flex flex-wrap items-end gap-3">
        {children}
        <Button type="submit">Open</Button>
      </form>
    </section>
  )
}

function MushafForm({
  mushafs,
  children,
  ...props
}: {
  id: string
  icon: React.ReactNode
  title: string
  description: string
  action: string
  mushafs: Mushaf[]
  children: (mushaf: Mushaf | undefined) => React.ReactNode
}) {
  const [mushafId, setMushafId] = useState(String(mushafs[0]?.id ?? ''))
  const mushaf = mushafs.find((item) => String(item.id) === mushafId)
  return (
    <ExportForm {...props}>
      <Field id={`${props.id}-mushaf`} label="Mushaf">
        <Select
          id={`${props.id}-mushaf`}
          name="mushaf_id"
          className="max-w-64"
          value={mushafId}
          onChange={(event) => setMushafId(event.target.value)}
        >
          {mushafs.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </Field>
      {children(mushaf)}
    </ExportForm>
  )
}

function ScriptField({ id, scripts }: { id: string; scripts: Script[] }) {
  return (
    <Field id={id} label="Script">
      <Select
        id={id}
        name="script"
        defaultValue={scripts.some((script) => script.value === 'code_v1') ? 'code_v1' : scripts[0]?.value}
      >
        {scripts.map((script) => (
          <option key={script.value} value={script.value}>
            {script.label}
          </option>
        ))}
      </Select>
    </Field>
  )
}

function SizeField({ id }: { id: string }) {
  return (
    <Field id={id} label="Size (px)">
      <Input id={id} name="font_size" type="number" min={8} max={200} defaultValue={36} className="w-20" />
    </Field>
  )
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  )
}
