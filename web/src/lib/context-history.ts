import type { BoardResponse } from './types.ts'

export type Growth = Readonly<Record<string, number>>
export interface ContextSample { at: number; growth: Growth }
const WINDOW_MS = 30_000

export function appendContextSample(history: readonly ContextSample[], previous: BoardResponse | undefined, next: BoardResponse) {
  const at = Date.parse(next.generated_at)
  if (!Number.isFinite(at) || (history.at(-1)?.at ?? -Infinity) >= at) return history
  const before = new Map(previous?.running_intents.map(({ id, pulse }) => [id, pulse]))
  const growth: Record<string, number> = {}
  for (const { id, pulse } of next.running_intents) {
    const prior = before.get(id)
    if (pulse && prior?.run === pulse.run && pulse.context_tokens != null && prior.context_tokens != null) {
      growth[id] = Math.max(0, pulse.context_tokens - prior.context_tokens)
    }
  }
  return [...history.filter((sample) => sample.at > at - WINDOW_MS), { at, growth }]
}

export function contextHeat(history: readonly ContextSample[], id: string | null, running: boolean, at: number) {
  const bins: number[] = Array(6).fill(0)
  if (id && running) {
    for (const sample of history) {
      const column = 5 - Math.floor((at - sample.at) / 5000)
      if (column >= 0 && column < bins.length) bins[column] += sample.growth[id] ?? 0
    }
  }
  return bins
}
