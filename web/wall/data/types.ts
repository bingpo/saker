// What the shell polls and hands to the active theme. One object per render:
// themes read it and never fetch on their own.
import type { BoardResponse, Event, WorkerView } from '../../src/lib/types.ts'
import type { FeedRow } from './adapt.ts'
import type { ContextSample } from '../../src/lib/context-history.ts'

export interface WallData {
  projectID: string
  /** The project's name, or its id when the project list could not name it. */
  projectName: string
  board: BoardResponse | undefined
  workers: readonly WorkerView[] | undefined
  /** The newest events of the live or historical run the wall follows. */
  runEvents: RunEvents | undefined
  feed: readonly FeedRow[]
  slots: readonly (string | null)[]
  contextHistory: readonly ContextSample[]
}

export interface RunEvents {
  runID: string
  historical?: boolean
  /** Every event the run's journal holds, not just this window. */
  total: number
  events: readonly Event[]
}
