import { isIntentStopped } from './format.ts'
import type { IntentStatus, WorkerView } from './types.ts'

const STATUS_ORDER: Record<string, number> = { running: 0, waiting: 2, pending: 3, parked: 4, done: 5 }

export function workerStopped(worker: Pick<WorkerView, 'status' | 'stopped_by' | 'stopped_reason'>) {
  return isIntentStopped({ ...worker, status: worker.status as IntentStatus })
}

function rank(worker: WorkerView) {
  return workerStopped(worker) ? 1 : (STATUS_ORDER[worker.status] ?? 6)
}

export function sortWorkers(workers: readonly WorkerView[]) {
  return workers.toSorted(
    (a, b) => rank(a) - rank(b) || (b.created_at > a.created_at ? 1 : b.created_at < a.created_at ? -1 : 0),
  )
}
