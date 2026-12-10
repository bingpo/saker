import { useState } from 'react'
import { ChevronDown, FileArchive } from 'lucide-react'
import { Badge, Button, Callout, SkeletonList } from '@cyber/ui'
import { EvidencePreview } from '@/components/EvidencePreview'
import { api } from '@/lib/api'
import { evidencePreviewFile, type PreviewFile } from '@/lib/evidence-preview'
import { usePoll } from '@/lib/hooks'
import type { Run } from '@/lib/types'

const PAGE_SIZE = 12

export function RunOutputs({ run, onOpenFact, onOpenEvidence }: {
  run: Run
  onOpenFact: (factID: string) => void
  onOpenEvidence?: (runID: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className="min-w-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded px-2 py-1.5 text-caption text-ink-2 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
        <FileArchive className="size-3.5 shrink-0" aria-hidden="true" />
        本次运行的产出
        <ChevronDown className="ml-auto size-3.5 shrink-0" aria-hidden="true" />
      </summary>
      {open && <OutputList run={run} onOpenFact={onOpenFact} onOpenEvidence={onOpenEvidence} />}
    </details>
  )
}

function OutputList({ run, onOpenFact, onOpenEvidence }: Parameters<typeof RunOutputs>[0]) {
  const [cursors, setCursors] = useState([''])
  const cursor = cursors.at(-1) ?? ''
  const output = usePoll(async () => ({
    cursor,
    page: await api.factsPage({ run: run.id, cursor, limit: PAGE_SIZE }),
  }), run.status === 'running' && !cursor ? 5000 : 0, [run.id, cursor, run.status, run.ingest?.persisted_facts])
  const page = output.data?.cursor === cursor ? output.data.page : undefined
  return (
    <div className="grid min-w-0 gap-3 border-t border-hairline px-2 py-2 lg:grid-cols-2" data-testid="run-outputs">
      <section aria-label="产出事实" className="min-w-0 space-y-2">
        <h3 className="saker-section-title">产出事实</h3>
        {output.error && <Callout tone="destructive">
          {output.error}
          <Button size="xs" variant="ghost" onClick={output.reload}>重试</Button>
        </Callout>}
        {!page && output.loading && <SkeletonList count={2} />}
        {page && page.facts.length === 0 && <p className="text-caption text-ink-3">本次运行暂无已记录来源的事实。</p>}
        {page && page.facts.length > 0 && <ul aria-label="本次运行产出的事实" className="divide-y divide-hairline">
          {page.facts.map((fact) => (
            <li key={fact.id} className="flex min-w-0 items-baseline gap-2 py-1.5">
              <button type="button" onClick={() => onOpenFact(fact.id)} title={fact.title}
                className="min-w-0 flex-1 truncate text-left text-caption text-ink hover:underline">{fact.title}</button>
              {fact.withdrawn && <Badge size="sm" variant="warning">已撤回</Badge>}
              <span className="shrink-0 font-mono text-caption text-ink-3">{fact.kind}</span>
            </li>
          ))}
        </ul>}
        {page && (cursors.length > 1 || page.next_cursor) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="ghost" disabled={cursors.length < 2} onClick={() => setCursors(cursors.slice(0, -1))}>上一页</Button>
            <Button size="xs" variant="ghost" disabled={!page.next_cursor} onClick={() => {
              if (page.next_cursor) setCursors([...cursors, page.next_cursor])
            }}>下一页</Button>
            <span className="text-caption text-ink-3">共 {page.total} 条事实</span>
          </div>
        )}
      </section>
      <RunOriginals run={run} onOpenEvidence={onOpenEvidence} />
    </div>
  )
}

function RunOriginals({ run, onOpenEvidence }: Pick<Parameters<typeof RunOutputs>[0], 'run' | 'onOpenEvidence'>) {
  const [preview, setPreview] = useState<PreviewFile | null>(null)
  const originals = usePoll(() => api.evidencePage({ run: run.id, limit: 4 }),
    run.status === 'running' ? 5000 : 0, [run.id, run.status, run.ingest?.persisted_evidence])
  return (
    <section aria-label="原始证据" className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="saker-section-title">原始证据</h3>
        {onOpenEvidence && <Button size="xs" variant="ghost" onClick={() => onOpenEvidence(run.id)}>
          打开证据页{originals.data ? `（${originals.data.total}）` : ''}
        </Button>}
      </div>
      {originals.error && <Callout tone="destructive">
        {originals.error}
        <Button size="xs" variant="ghost" onClick={originals.reload}>重试</Button>
      </Callout>}
      {originals.loading && !originals.data && <SkeletonList count={2} />}
      {originals.data?.evidence.length === 0 && <p className="text-caption text-ink-3">本次运行暂无已入账原件。</p>}
      {Boolean(originals.data?.evidence.length) && (
        <ul className="min-w-0 divide-y divide-hairline">
          {originals.data?.evidence.map((item) => {
            const file = evidencePreviewFile(item)
            return <li key={item.id} className="min-w-0">
              <button type="button" className="block max-w-full truncate py-1.5 text-left text-caption text-ink hover:underline"
                title={file.name} onClick={() => setPreview(file)}>{file.name}</button>
            </li>
          })}
        </ul>
      )}
      <EvidencePreview file={preview} onOpenChange={(open) => { if (!open) setPreview(null) }} />
    </section>
  )
}
