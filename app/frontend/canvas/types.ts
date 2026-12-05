import type { ReactNode } from 'react'

// One preview slot in a group. Every slot in a group has the same width.
export type CanvasExample = {
  id: string
  // Plain label shown above the slot, e.g. "outline" or "disabled".
  label: string
  render: () => ReactNode
}

// One comparison: a single prop or feature varies, everything else stays the same.
export type CanvasGroup = {
  // Stable, kebab-case. Also the hash target: #canvas/<id> moves the camera to it.
  id: string
  // Plain title, e.g. "Button · variant".
  title: string
  // Slots per row before wrapping.
  columns: number
  // Width of one slot in CSS px at zoom 1.
  slotWidth: number
  // Exported component names this group shows, for the coverage test.
  components: string[]
  examples: CanvasExample[]
}

// An exported component the canvas leaves out, with the reason shown in the report.
export type CanvasOmission = { component: string; reason: string }
