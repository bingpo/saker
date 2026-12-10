import type { BoardResponse, WorkerView } from '../../src/lib/types.ts'
import { sortWorkers, workerStopped } from '../../src/lib/worker-order.ts'
import { matchingRunPulse, type FeedRow } from './adapt.ts'

export const SLOT_COUNT = 12
export const FACT_KINDS = ['vuln', 'cred', 'host', 'service', 'loot', 'artifact', 'note'] as const
export const EMPTY_SLOTS: readonly (string | null)[] = Array(SLOT_COUNT).fill(null)

export function reconcileWorkers(previous: readonly (string | null)[], workers: readonly WorkerView[]) {
  const available = new Set(sortWorkers(workers).slice(0, SLOT_COUNT).map((worker) => worker.intent_id))
  const slots = previous.map((id) => (id && available.delete(id) ? id : null))
  const remaining = available.values()
  return slots.map((id) => id ?? remaining.next().value ?? null)
}

export function sceneWorkers(board: BoardResponse | undefined, workers: readonly WorkerView[], slots: readonly (string | null)[]) {
  const roster = new Map(workers.map((worker) => [worker.intent_id, worker]))
  const running = new Map(board?.running_intents.map((intent) => [intent.id, intent.pulse]))
  const stopped = new Set(board?.stopped_intents?.map((intent) => intent.id))
  return slots.map((id) => {
    const worker = id ? roster.get(id) : undefined
    if (!worker) return null
    const pulse = matchingRunPulse(worker, running.get(worker.intent_id))
    const tokens = pulse?.context_tokens
    const window = pulse?.context_window
    const state = worker.running ? 'running' : stopped.has(worker.intent_id) || workerStopped(worker) ? 'stopped' : worker.status
    return { worker, pulse, tokens, window, ratio: window && tokens !== undefined ? Math.min(1, tokens / window) : null, state }
  })
}

export type SceneWorker = NonNullable<ReturnType<typeof sceneWorkers>[number]>
export function scenePulses(rows: readonly FeedRow[], after: number) {
  return rows.filter((row) => row.n > after && (row.intentID || row.factKind) && row.verb !== '目标达成')
}
