import * as React from 'react'

import { cn } from '@/lib/utils'
import type { PreviewsRecitationPassage } from '@/types/serializers'

// An ayah's words and its end sign, with the word being recited lit (its number, from 1), or the whole
// ayah (`lit`) where the recording has no word timings. With `onWord` a timed word can be pressed; it stays out
// of the tab order, since a long surah has thousands. A no-break space ties the end sign to the last
// word, so no line starts with it. Memoised: a surah's other ayahs do not render again as the
// highlight moves.
export const AyahWords = React.memo(function AyahWords({
  ayah,
  word,
  lit = false,
  onWord,
}: {
  ayah: PreviewsRecitationPassage
  word: number | null
  lit?: boolean
  onWord?: (ayah: PreviewsRecitationPassage, word: number) => void
}) {
  const timed = new Set(onWord ? ayah.times.map(([number]) => number) : [])
  return (
    <span
      data-words={ayah.key}
      data-lit={lit || undefined}
      className={cn('box-decoration-clone rounded-md', lit && 'bg-highlight')}
    >
      {ayah.words.map((text, index) => {
        const number = index + 1
        const current = number === word
        const className = cn('rounded-md px-0.5 py-1 transition-colors duration-100', current && 'bg-highlight')
        return (
          <React.Fragment key={number}>
            {index > 0 && ' '}
            {timed.has(number) ? (
              <button
                type="button"
                tabIndex={-1}
                data-word={number}
                data-lit={current || undefined}
                onClick={() => onWord?.(ayah, number)}
                className={cn(className, 'cursor-pointer', !current && 'hover:bg-foreground/5')}
              >
                {text}
              </button>
            ) : (
              <span data-word={number} data-lit={current || undefined} className={className}>
                {text}
              </span>
            )}
          </React.Fragment>
        )
      })}
      {ayah.marker && `\u00a0${ayah.marker}`}
    </span>
  )
})
