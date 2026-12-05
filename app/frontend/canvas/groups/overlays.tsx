import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/overlays'

import type { CanvasGroup } from '../types'

// Every overlay is closed until its "Open" trigger is used; none is rendered open.

function DialogSample({ side }: { side?: 'right' | 'bottom' }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Open</Button>
      </DialogTrigger>
      <DialogContent side={side}>
        <DialogHeader>
          <DialogTitle>Download the bundle</DialogTitle>
          <DialogDescription>Every resource in your bundle, as one zip.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button>Continue</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// TooltipContent's `side` is Radix's placement prop.
function TooltipSample({ side }: { side: 'top' | 'right' | 'bottom' | 'left' }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline">Open</Button>
        </TooltipTrigger>
        <TooltipContent side={side}>Copy the link</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

const toastTypes = [
  { id: 'message', label: 'toast()', show: () => toast('The bundle is saved.') },
  { id: 'success', label: 'toast.success', show: () => toast.success('The bundle is saved.') },
  { id: 'warning', label: 'toast.warning', show: () => toast.warning('The bundle is saved.') },
  { id: 'error', label: 'toast.error', show: () => toast.error('The bundle is saved.') },
]

export const overlayGroups: CanvasGroup[] = [
  {
    id: 'dialog-side',
    title: 'Dialog · side',
    columns: 3,
    slotWidth: 160,
    components: [
      'Dialog',
      'DialogTrigger',
      'DialogContent',
      'DialogHeader',
      'DialogTitle',
      'DialogDescription',
      'DialogFooter',
      'DialogClose',
    ],
    examples: [
      { id: 'centred', label: 'centred (no side)', render: () => <DialogSample /> },
      { id: 'right', label: 'right', render: () => <DialogSample side="right" /> },
      { id: 'bottom', label: 'bottom', render: () => <DialogSample side="bottom" /> },
    ],
  },
  {
    id: 'tooltip-side',
    title: 'Tooltip · side',
    columns: 4,
    slotWidth: 160,
    components: ['Tooltip', 'TooltipProvider', 'TooltipTrigger', 'TooltipContent'],
    examples: (['top', 'right', 'bottom', 'left'] as const).map((side) => ({
      id: side,
      label: side,
      render: () => <TooltipSample side={side} />,
    })),
  },
  {
    id: 'drawer-default',
    title: 'Drawer · default',
    columns: 1,
    slotWidth: 160,
    components: [
      'Drawer',
      'DrawerTrigger',
      'DrawerContent',
      'DrawerHeader',
      'DrawerTitle',
      'DrawerDescription',
      'DrawerFooter',
      'DrawerClose',
    ],
    examples: [
      {
        id: 'bottom',
        label: 'bottom (vaul)',
        render: () => (
          <Drawer>
            <DrawerTrigger asChild>
              <Button variant="outline">Open</Button>
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>Download the bundle</DrawerTitle>
                <DrawerDescription>Every resource in your bundle, as one zip.</DrawerDescription>
              </DrawerHeader>
              <DrawerFooter>
                <DrawerClose asChild>
                  <Button>Continue</Button>
                </DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>
        ),
      },
    ],
  },
  {
    // The canvas shell mounts the one <Toaster />, outside the camera transform: sonner renders
    // its list in place with position: fixed, which a transformed ancestor would move and scale.
    id: 'toast-type',
    title: 'Toast · type',
    columns: 4,
    slotWidth: 160,
    components: ['Toaster'],
    examples: toastTypes.map(({ id, label, show }) => ({
      id,
      label,
      render: () => (
        <Button variant="outline" onClick={show}>
          Open
        </Button>
      ),
    })),
  },
]
