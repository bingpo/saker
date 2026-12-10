import { useEffect, useRef, useState } from 'react'
import { Activity } from 'lucide-react'
import { Callout, EmptyState, SkeletonList } from '@cyber/ui'
import { Page } from '@/components/Page'
import { api } from '@/lib/api'
import { appendContextSample, contextHeat, type ContextSample } from '@/lib/context-history'
import { fmtInt } from '@/lib/format'
import { usePoll } from '@/lib/hooks'
import type { BoardResponse } from '@/lib/types'

export function ContextWall({ onOpenGraphIntent }: { onOpenGraphIntent: (id: string) => void }) {
  const snapshot = usePoll(api.board, 5000)
  const previous = useRef<BoardResponse>()
  const [history, setHistory] = useState<readonly ContextSample[]>([])
  const board = snapshot.data
  useEffect(() => {
    if (!board || previous.current === board) return
    const last = previous.current
    previous.current = board
    setHistory((samples) => appendContextSample(samples, last, board))
  }, [board])

  const live = board?.running_intents ?? []
  const now = Date.parse(board?.generated_at ?? '')
  const rows = live.map((intent) => ({ intent, bins: contextHeat(history, intent.id, true, now) }))
  const peak = Math.max(1, ...rows.flatMap((row) => row.bins))
  return (
    <Page
      title="上下文"
      subtitle="在跑执行者的上下文占用，以及近 30 秒的增长"
    >
      <div className="space-y-4">
        {snapshot.error && <Callout tone="destructive">{snapshot.error}</Callout>}
        {snapshot.loading && !board && <SkeletonList count={4} />}
        {board && !live.length && <EmptyState icon={Activity} title="暂无在跑意图" />}
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {rows.map(({ intent, bins }) => {
            const current = intent.pulse?.context_tokens
            const budget = intent.pulse?.context_window
            const ratio = current != null && budget ? Math.min(1, current / budget) : null
            return <article key={intent.id} className="saker-panel min-w-0 space-y-3 rounded-xl p-4">
              <button type="button" className="block max-w-full truncate text-left font-medium text-ink hover:text-info"
                title={intent.title} onClick={() => onOpenGraphIntent(intent.id)}>{intent.title}</button>
              <div className="saker-nums flex items-baseline justify-between gap-2 font-mono text-[12px] text-ink-2">
                <span>{current == null ? '—' : fmtInt(current)} / {budget ? fmtInt(budget) : '—'} tokens</span>
                <span>{ratio == null ? '占用未知' : `${Math.round(ratio * 100)}%`}</span>
              </div>
              <progress className="saker-context-progress" aria-label={`上下文占用 · ${intent.title}`}
                max={1} value={ratio ?? undefined} hidden={ratio == null} />
              <div aria-label="每 5 秒上下文增长" className="grid grid-cols-6 gap-1.5">
                {bins.map((value, index) => <span key={index} className="saker-context-bin saker-nums"
                  title={`${30 - index * 5}–${25 - index * 5} 秒前`}
                  style={{ background: `color-mix(in srgb, var(--info) ${value ? Math.max(10, value / peak * 37) : 0}%, var(--card))` }}>
                  +{fmtInt(value)}
                </span>)}
              </div>
            </article>
          })}
        </div>
      </div>
    </Page>
  )
}
