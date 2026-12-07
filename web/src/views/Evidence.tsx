import { useState } from 'react'
import { Download, Eye, RefreshCw } from 'lucide-react'
import { Button, Callout, EmptyState, Input, SkeletonList } from '@cyber/ui'
import { cn } from '@cyber/theme'
import { EvidencePreview } from '@/components/EvidencePreview'
import { Page, Panel } from '@/components/Page'
import { api } from '@/lib/api'
import { evidencePreviewFile, type PreviewFile } from '@/lib/evidence-preview'
import { fmtBytes, fmtTime, shortID } from '@/lib/format'
import { useLoad } from '@/lib/hooks'

/**
 * The evidence list is a reading surface, not a download tray: a click previews
 * the original in the sheet, and the row's download button is the only action
 * that saves a file. See EvidencePreview for why HTML is shown as source.
 *
 * Each request fetches one server-ordered page of metadata. Artifact bytes
 * are fetched on demand by the preview or download action.
 */
const PAGE_ROWS = 200

export function EvidenceView() {
  const [preview, setPreview] = useState<PreviewFile | null>(null)
  const [filters, setFilters] = useState({ intent: '', run: '', referenced: '' })
  const [cursors, setCursors] = useState([''])
  const cursor = cursors.at(-1)
  const { intent, run, referenced } = filters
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

  return (
    <Page
      title="证据"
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

      <Panel
        title="证据文件"
        extra={page && (
          <span className="saker-nums font-mono text-[11px] text-ink-3">
            {page.total} 个 · 合计 {page.total_bytes === 0 ? '0 B' : fmtBytes(page.total_bytes)}
          </span>
        )}
        bodyClassName="p-0"
      >
        <form className="flex flex-wrap items-end gap-2 border-b border-hairline px-3 py-2.5" onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          setFilters({
            intent: String(data.get('intent') ?? '').trim(),
            run: String(data.get('run') ?? '').trim(),
            referenced: String(data.get('referenced') ?? ''),
          })
          setCursors([''])
        }}>
          <label className="text-[11px] text-ink-3">
            来源意图 ID
            <Input name="intent" className="mt-1 h-8" />
          </label>
          <label className="text-[11px] text-ink-3">
            来源运行 ID
            <Input name="run" className="mt-1 h-8" />
          </label>
          <label className="text-[11px] text-ink-3">
            事实引用
            <select name="referenced" className="mt-1 block h-8 rounded-md border border-hairline bg-card px-2 text-ink">
              <option value="">全部</option>
              <option value="true">已引用</option>
              <option value="false">未引用</option>
            </select>
          </label>
          <Button type="submit" size="sm" variant="outline">筛选</Button>
        </form>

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

        {page && page.evidence.length > 0 && (() => {
          // The server derives `fact_ids` from model.Fact.EvidenceIDs per
          // response (no stored field, no cursor change). A row no fact cites
          // keeps the field absent; the column appears as soon as any visible
          // row has a citation instead of showing an empty column everywhere.
          const showFacts = page.evidence.some((row) => (row.fact_ids?.length ?? 0) > 0)
          // One grid template is shared by the header and every row, so the
          // columns line up while the surface stays a real list (role=list +
          // aria-label). Each cell also names itself for a screen reader; the
          // visible header is decorative.
          const columns = showFacts
            ? 'grid-cols-[minmax(0,2.6fr)_minmax(0,0.7fr)_minmax(0,0.5fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_2rem]'
            : 'grid-cols-[minmax(0,3.3fr)_minmax(0,0.8fr)_minmax(0,0.55fr)_minmax(0,0.9fr)_minmax(0,0.85fr)_2rem]'
          return (
            <div
              role="region"
              aria-label="证据文件表"
              tabIndex={0}
              className="@container overflow-x-auto overscroll-x-contain [scrollbar-color:var(--ink-3)_transparent] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <div
                aria-hidden="true"
                className={cn('grid min-w-[54rem] gap-2 border-b border-hairline bg-surface-2 px-3 py-2 text-[11px] font-medium text-ink-3', columns)}
              >
                <span>文件</span>
                <span>类型</span>
                <span>大小</span>
                <span>意图</span>
                {showFacts && <span>关联事实</span>}
                <span>时间</span>
                <span />
              </div>
              <ul role="list" aria-label="证据文件" className="min-w-[54rem] divide-y divide-hairline/70">
                {page.evidence.map((e, index) => {
                  const active = preview?.key === e.id
                  const file = evidencePreviewFile(e)
                  const source = e.source_uri || file.uri
                  const factIDs = e.fact_ids ?? []
                  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toUpperCase() : ''
                  const kind = e.mime || ext || '—'
                  return (
                    <li
                      key={e.id}
                      className={cn(
                        'grid items-start gap-2 px-3 py-2 transition-colors',
                        columns,
                        index >= 8 && '[contain-intrinsic-size:auto_2.5rem] [content-visibility:auto]',
                        active
                          ? 'bg-primary/[0.09] shadow-[inset_2px_0_0_var(--primary)]'
                          : 'hover:bg-surface-2 focus-within:bg-surface-2',
                      )}
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setPreview(file)}
                          title={`预览 ${file.name}`}
                          className="flex min-w-0 items-start gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />
                          <span className="min-w-0">
                            <span className="saker-break block text-[13px] font-medium leading-5 text-ink">
                              {file.name}
                            </span>
                            {source !== file.name && (
                              <span className="saker-break mt-0.5 block font-mono text-[10px] leading-4 text-ink-3" title={source}>
                                {source}
                              </span>
                            )}
                          </span>
                        </button>
                      </div>
                      <div className="min-w-0 text-[11px] leading-5 text-ink-3">
                        <span className="sr-only">类型：</span>
                        <span className="saker-break" title={e.mime}>{kind}</span>
                      </div>
                      <div className="saker-nums font-mono text-[11px] leading-5 text-ink-2">
                        <span className="sr-only">大小：</span>
                        {e.size === 0 ? '0 B' : fmtBytes(e.size)}
                      </div>
                      <div className="min-w-0 font-mono text-[11px] leading-5">
                        <span className="sr-only">意图：</span>
                        {e.intent_id ? (
                          <a
                            href={`?view=graph#${encodeURIComponent(`s:${e.intent_id}`)}`}
                            title={`在图谱中打开意图 ${e.intent_id}`}
                            className="text-ink-2 underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                          >
                            {shortID(e.intent_id)}
                          </a>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </div>
                      {showFacts && (
                        <div className="min-w-0 text-[11px] leading-5">
                          <span className="sr-only">关联事实：</span>
                          {factIDs.length > 0 ? (
                            <span className="flex flex-wrap gap-x-2 gap-y-0.5">
                              {factIDs.map((id) => (
                                <a
                                  key={id}
                                  href={`?view=graph&fact=${encodeURIComponent(id)}`}
                                  title={`查看事实 ${id}`}
                                  className="font-mono text-ink-2 underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                >
                                  {shortID(id)}
                                </a>
                              ))}
                            </span>
                          ) : (
                            <span className="text-ink-3">—</span>
                          )}
                        </div>
                      )}
                      <div>
                        <span className="sr-only">时间：</span>
                        <time dateTime={e.created_at} className="saker-nums whitespace-nowrap font-mono text-[11px] leading-5 text-ink-2">
                          {fmtTime(e.created_at)}
                        </time>
                      </div>
                      <div className="text-right">
                        <Button asChild size="icon-xs" variant="ghost">
                          <a
                            href={api.evidenceDownloadURL(e.id)}
                            download={file.name}
                            title="下载原文件"
                            aria-label={`下载 ${file.name}`}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })()}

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

      <EvidencePreview file={preview} onOpenChange={(open) => !open && setPreview(null)} />
    </Page>
  )
}
