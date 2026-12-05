import type { ReactNode } from 'react'
import { FileText } from 'lucide-react'
import { Button, Callout, SkeletonList, StatTile } from '@cyber/ui'
import { api } from '@/lib/api'
import { fmtBytes, fmtInt } from '@/lib/format'
import { usePoll } from '@/lib/hooks'
import { useSessionState } from '@/lib/session-state'
import type { Run } from '@/lib/types'

interface GraphSnapshot {
  scope?: string
  facts?: unknown[]
  goals?: unknown[]
  intents?: { open?: unknown[]; running?: unknown[] }
}

export function RunCase({ run }: { run: Run }) {
  const [open, setOpen] = useSessionState(`runs.case.${run.id}`, false)
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="rounded-md border border-hairline">
      <summary className="cursor-pointer px-2.5 py-2 text-caption text-ink-2 hover:bg-surface-2">派发输入与意图目录</summary>
      {open && <RunCaseContent run={run} />}
    </details>
  )
}

function RunCaseContent({ run }: { run: Run }) {
  const context = usePoll(() => api.runContext(run.id), run.status === 'running' ? 4000 : 0, [run.id])
  const data = context.data
  const graph = data?.graph as GraphSnapshot | null | undefined
  const files = data?.files
  return (
    <div className="space-y-3 px-2.5 pb-2.5">
      <p className="text-[11px] text-ink-3">简报和文件按意图共享。任务书归档路径见上方运行记录。</p>
      {context.error && (
        <Callout tone="destructive">
          <div className="flex flex-wrap items-center gap-2">
            <span className="saker-break">读取失败：{context.error}{data ? '。显示上次读到的结果。' : ''}</span>
            <Button size="xs" variant="outline" onClick={context.reload} disabled={context.refreshing}>重试读取</Button>
          </div>
        </Callout>
      )}
      {context.loading && !data && <SkeletonList count={3} />}
      {data && (
        <div className="grid gap-4 md:grid-cols-2">
          <CaseBlock title="意图目录中的简报">
            {data.prompt ? (
              <pre className="saker-break max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2/50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-2">
                {data.prompt}
              </pre>
            ) : (
              <p className="text-[11px] text-ink-3">意图目录未返回简报正文。</p>
            )}
          </CaseBlock>

          <CaseBlock title="只读图 · graph.json">
            {graph ? (
              <>
                {graph.scope && <p className="saker-break mb-2 text-[11px] text-ink-3">{graph.scope}</p>}
                <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <StatTile label="事实" value={snapshotCount(graph.facts)} />
                  <StatTile label="开放意图" value={snapshotCount(graph.intents?.open)} />
                  <StatTile label="正在运行" value={snapshotCount(graph.intents?.running)} />
                  <StatTile label="目标" value={snapshotCount(graph.goals)} />
                </div>
              </>
            ) : (
              <p className="text-[11px] text-ink-3">未读到只读图。</p>
            )}
          </CaseBlock>

          <CaseBlock title="意图目录文件" extra={files && <span className="font-mono saker-nums">{files.length} 个</span>}>
            {!files?.length ? (
              <p className="text-[11px] text-ink-3">{files ? '目录为空。' : '未返回文件清单。'}</p>
            ) : (
              <ul className="max-h-56 divide-y divide-hairline overflow-y-auto rounded-lg border border-hairline">
                {files.map((file) => (
                  <li key={file.name} className="flex items-center gap-2 px-3 py-1.5">
                    <FileText aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" />
                    <span className="saker-break min-w-0 flex-1 font-mono text-[11px] text-ink-2">{file.name}</span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-3">{file.size === 0 ? '0 B' : fmtBytes(file.size)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CaseBlock>
        </div>
      )}
    </div>
  )
}

function snapshotCount(items?: unknown[]) {
  return Array.isArray(items) ? fmtInt(items.length) : '—'
}

function CaseBlock({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-hairline pt-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-caption font-semibold text-ink">{title}</h3>
        {extra && <span className="ml-auto text-[11px] text-ink-3">{extra}</span>}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  )
}
