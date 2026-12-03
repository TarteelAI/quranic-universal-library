import { CheckIcon, CopyIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'

// Copies `text()` to the clipboard and says so for a moment. `label` names what it copies for
// screen readers ("Copy code", "Copy link").
export function CopyButton({ text, label = 'Copy code' }: { text: () => string; label?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        // No clipboard outside a secure context, and writing can be refused: then nothing changes.
        try {
          await navigator.clipboard.writeText(text())
          setCopied(true)
        } catch {
          // Leave the button as it is.
        }
      }}
      aria-label={copied ? 'Copied' : label}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  )
}
