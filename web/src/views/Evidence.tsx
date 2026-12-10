import { useRef, useState, type MouseEvent } from 'react'
import { ArrowUpRight, Download, Eye, FileArchive, RefreshCw } from 'lucide-react'
import { Button, Callout, EmptyState, Input, SkeletonList } from '@cyber/ui'
import { cn } from '@cyber/theme'
import { EvidencePreview } from '@/components/EvidencePreview'
import { Page, Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { evidencePreviewFile, type PreviewFile } from '@/lib/evidence-preview'
import { fmtBytes, fmtTime } from '@/lib/format'
import { useLoad } from '@/lib/hooks'
import type { Evidence } from '@/lib/types'

/**
 * Catalog selection shows recorded sources. Preview and download are explicit
 * actions that use the same file ID as the selected entry.
 *
 * Each request fetches one server-ordered page of metadata. Artifact bytes
 * are fetched on demand by the preview or download action.
 */
const PAGE_ROWS = 50

export function EvidenceView({ sourceRunID = '', onClearSourceRun, onOpenRun, onOpenFact }: {
  sourceRunID?: string
  onClearSourceRun?: () => void
  onOpenRun?: (id: string) => void
  onOpenFact?: (id: string) => void
} = {}) {
  const [preview, setPreview] = useState<PreviewFile | null>(null)
  const [selectedID, setSelectedID] = useState('')
  const detailsRef = useRef<HTMLDivElement>(null)
  const [filters, setFilters] = useState({ intent: '', run: '', referenced: '' })
  const [cursors, setCursors] = useState([''])
  const cursor = cursors.at(-1)
  const { intent, referenced } = filters
  const run = sourceRunID || filters.run
  const queryKey = JSON.stringify([intent, run, referenced, cursor])
  const list = useLoad(async () => ({
    queryKey,
    page: await api.evidencePage({
      limit: PAGE_ROWS, cursor, intent, run,
      referenced: referenced === '' ? undefined : referenced === 'true',
    }),
  }), [queryKey])
  const page = list.data?.queryKey === queryKey ? list.data.page : undefined
  const busy = list.loading || list.refreshing
  const selection = page?.evidence.find((file) => file.id === selectedID) ?? page?.evidence[0]

  return (
    <Page
      title="证据"
      headerClassName="saker-evidence-page-heading"
      actions={
        <Button size="sm" variant="outline" disabled={busy} onClick={() => {
          if (cursors.length > 1) setCursors([''])
          else list.reload()
        }}>
          <RefreshCw className={cn('h-3.5 w-3.5', list.refreshing && 'motion-safe:animate-spin')} /> 刷新
        </Button>
      }
    >
      {list.error && (
        <Callout tone="destructive" className="mb-3">
          <div className="flex flex-wrap items-center gap-2" role="alert">
            <span className="saker-break">{list.error}{page ? '，显示上次读到的结果。' : ''}</span>
            <Button size="xs" variant="outline" disabled={busy} onClick={list.reload}>
              {busy ? '重试中…' : '重试'}
            </Button>
          </div>
        </Callout>
      )}

      {sourceRunID && <div className="saker-evidence-run mb-4 flex flex-wrap items-center gap-2 text-caption">
        <span className="text-ink-3">来源运行</span>
        <Button size="xs" variant="outline" onClick={() => onOpenRun?.(sourceRunID)} disabled={!onOpenRun}>{sourceRunID} ↗</Button>
        {onClearSourceRun && <Button size="xs" variant="ghost" onClick={onClearSourceRun}>查看全部证据</Button>}
      </div>}
      <div className="saker-evidence-workbench">
        <Panel
          className="saker-evidence-library"
          title="证据文件"
          extra={page && (
            <span className="saker-nums font-mono text-[11px] text-ink-3">
              {page.total} 个 · 合计 {page.total_bytes === 0 ? '0 B' : fmtBytes(page.total_bytes)}
            </span>
          )}
          bodyClassName="p-0"
        >
          <details className="border-b border-hairline">
            <summary className="cursor-pointer px-3 py-2.5 text-caption font-medium text-ink-2 hover:bg-surface-2">
              按来源与引用筛选
              {(intent || run || referenced) && <span className="ml-2 font-normal text-primary">已筛选</span>}
            </summary>
            <form className="grid grid-cols-2 items-end gap-2.5 px-3 pb-3 sm:flex sm:flex-wrap" onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              setFilters({
                intent: String(data.get('intent') ?? '').trim(),
                run: sourceRunID ? '' : String(data.get('run') ?? '').trim(),
                referenced: String(data.get('referenced') ?? ''),
              })
              setCursors([''])
            }}>
              <label className="min-w-0 text-caption text-ink-2">
                来源意图 ID
                <Input name="intent" className="mt-1" />
              </label>
              <label className="min-w-0 text-caption text-ink-2">
                来源运行 ID
                <Input name="run" className="mt-1" defaultValue={run} readOnly={Boolean(sourceRunID)} />
              </label>
              <label className="min-w-0 text-caption text-ink-2">
                事实引用
                <select name="referenced" className="mt-1 block h-[var(--saker-control,36px)] w-full rounded-md border border-input bg-card px-2 text-ink">
                  <option value="">全部</option>
                  <option value="true">已引用</option>
                  <option value="false">未引用</option>
                </select>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button type="submit" variant="outline">筛选</Button>
                {(intent || filters.run || referenced) && (
                  <Button type="reset" variant="ghost" onClick={() => {
                    setFilters({ intent: '', run: '', referenced: '' })
                    setCursors([''])
                  }}>清空</Button>
                )}
              </div>
            </form>
          </details>

          {!page && busy && (
            <div className="p-4">
              <SkeletonList count={6} />
            </div>
          )}

          {!list.error && page?.evidence.length === 0 && (
            <EmptyState
              icon={Eye}
              title="没有符合条件的证据"
            />
          )}

          {page && page.evidence.length > 0 && (
            <ul role="list" aria-label="证据文件" className="saker-evidence-catalog divide-y divide-hairline">
              {page.evidence.map((file, index) => {
                const original = evidencePreviewFile(file)
                const active = selection?.id === file.id
                return (
                  <li key={file.id} className={cn(
                    'saker-catalog-row grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center',
                    index >= 8 && '[contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]',
                    active && 'saker-catalog-active',
                  )}>
                    <button type="button" aria-pressed={active} className="flex min-w-0 items-center gap-3 p-3 text-left"
                      onClick={() => {
                        setSelectedID(file.id)
                        if (window.matchMedia?.('(max-width: 1049px)').matches) {
                          detailsRef.current?.scrollIntoView({ block: 'start' })
                        }
                      }} title={original.name}>
                      <span className="saker-catalog-icon" aria-hidden="true"><FileArchive className="size-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{original.name}</span>
                        <span className="block truncate font-mono text-caption text-ink-3" title={original.uri}>
                          {fmtTime(file.created_at)} · {file.size === 0 ? '0 B' : fmtBytes(file.size)}
                        </span>
                      </span>
                    </button>
                    <Button asChild size="icon-sm" variant="ghost" className="mr-2">
                      <a href={api.evidenceDownloadURL(file.id)} download={original.name} aria-label={`下载 ${original.name}`} title="下载原文件">
                        <Download className="size-3.5" />
                      </a>
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}

          {(cursors.length > 1 || page?.next_cursor) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-hairline px-3 py-2.5 text-[11px] text-ink-3">
              <Button size="xs" variant="outline" disabled={busy || cursors.length === 1}
                onClick={() => setCursors(cursors.slice(0, -1))}>
                上一页
              </Button>
              <Button size="xs" variant="outline" disabled={busy || !page?.next_cursor} onClick={() => {
                if (page?.next_cursor) setCursors([...cursors, page.next_cursor])
              }}>
                下一页
              </Button>
              <span role="status" className="saker-nums font-mono">
                第 {cursors.length} 页 · 按时间倒序
              </span>
            </div>
          )}
        </Panel>
        {selection && (
          <div ref={detailsRef} className="saker-evidence-details-position">
            <EvidenceFileDetails item={selection} onPreview={setPreview} onOpenRun={onOpenRun} onOpenFact={onOpenFact} />
          </div>
        )}
      </div>

      <EvidencePreview file={preview} onOpenChange={(open) => !open && setPreview(null)} />
    </Page>
  )
}

function EvidenceFileDetails({ item, onPreview, onOpenRun, onOpenFact }: Pick<NonNullable<Parameters<typeof EvidenceView>[0]>, 'onOpenRun' | 'onOpenFact'> & {
  item: Evidence
  onPreview: (file: PreviewFile) => void
}) {
  const file = evidencePreviewFile(item)
  return (
    <section className="saker-evidence-inspector" aria-label="原件详情">
      <header className="saker-evidence-inspector-heading">
        <span className="saker-catalog-icon" aria-hidden="true"><FileArchive className="size-6" /></span>
        <div className="min-w-0">
          <span className="saker-reading-meta text-ink-3">原件详情</span>
          <h2 className="saker-break">{file.name}</h2>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => onPreview(file)}>
          <Eye className="size-4" aria-hidden="true" /> 预览原件
        </Button>
      </header>
      <dl className="saker-evidence-meta">
        <div><dt>类型</dt><dd>{item.mime || '未记录'}</dd></div>
        <div><dt>大小</dt><dd>{item.size === 0 ? '0 B' : fmtBytes(item.size)}</dd></div>
        <div><dt>入账时间</dt><dd><time dateTime={item.created_at}>{fmtTime(item.created_at)}</time></dd></div>
        <div className="saker-evidence-location"><dt>存储路径</dt><dd title={file.uri}>{file.uri}</dd></div>
        {item.source_uri && item.source_uri !== file.uri && <div className="saker-evidence-location">
          <dt>来源路径</dt><dd title={item.source_uri}>{item.source_uri}</dd>
        </div>}
      </dl>
      <div className="saker-evidence-trace">
        <h3 className="saker-section-title">来源与关联事实</h3>
        <ul className="grid gap-2">
          {item.intent_id && <li><EvidenceRelation label="意图" id={item.intent_id}
            href={`?view=graph#${encodeURIComponent(`s:${item.intent_id}`)}`} /></li>}
          {item.run_id && <li><EvidenceRelation label="运行" id={item.run_id}
            href={`?view=runs&run=${encodeURIComponent(item.run_id)}`} onOpen={onOpenRun} /></li>}
          {item.fact_ids?.map((id) => <li key={id}><EvidenceRelation label="关联事实" id={id}
            href={`?view=graph&fact=${encodeURIComponent(id)}`} onOpen={onOpenFact} /></li>)}
        </ul>
        {!item.intent_id && !item.run_id && !item.fact_ids?.length && <p className="text-caption text-ink-3">暂无来源与关联记录。</p>}
      </div>
    </section>
  )
}

function EvidenceRelation({ label, id, href, onOpen }: { label: string; id: string; href: string; onOpen?: (id: string) => void }) {
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onOpen(id)
  }
  return (
    <a href={href} onClick={click} title={`${label} · ${id}`} className="saker-evidence-relation">
      <span>{label}</span><b>{id}</b><ArrowUpRight className="size-3.5" aria-hidden="true" />
    </a>
  )
}
