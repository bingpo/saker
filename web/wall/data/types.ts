// What the shell polls and hands to the active theme. One object per render:
// themes read it and never fetch on their own.
import type { BoardResponse, Event, WorkerView } from '../../src/lib/types.ts'

export interface WallData {
  projectID: string
  /** The project's name, or its id when the project list could not name it. */
  projectName: string
  board: BoardResponse | undefined
  workers: readonly WorkerView[] | undefined
  /** The newest events of the run the wall follows; absent until an executor run is live. */
  runEvents: RunEvents | undefined
}

export interface RunEvents {
  runID: string
  /** Every event the run's journal holds, not just this window. */
  total: number
  events: readonly Event[]
}
