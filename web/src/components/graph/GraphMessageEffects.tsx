import { useEffect, useRef, type RefObject } from 'react'
import type { GraphControls } from '@/components/GraphCanvas'
import { newMessagePairs } from '@/graph/message-pulses'
import { useIOAStream } from '@/lib/ioa-stream'

/** Subscribe beside the canvas so a new communication snapshot does not
 * rerender the map and inspector. The canvas owns the lifetime of each pulse. */
export function GraphMessageEffects({ canvas }: { canvas: RefObject<GraphControls> }) {
  const { data, liveUpdate } = useIOAStream()
  const previous = useRef<typeof data>()
  useEffect(() => {
    if (!data) return
    const pairs = newMessagePairs(previous.current, data, liveUpdate)
    previous.current = data
    if (pairs.length) canvas.current?.playMessagePulses(pairs)
  }, [canvas, data, liveUpdate])
  return null
}
