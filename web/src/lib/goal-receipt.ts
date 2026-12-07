// Rendering helpers for a goal's coverage receipt. The receipt is a material
// census, not a coverage percentage: when the acceptance scope is prose the
// server reports total_known=false, and the console must say "总量未知" rather
// than turning the discovered rows into 100%.
import type { CoverageReceipt } from './types'

/** One-line summary. A declared scope gives covered/total over discovered
 *  cells; a prose scope stays "总量未知" — material rows are never a ratio. */
export function receiptSummary(r: CoverageReceipt): string {
  const full = r.full_evidence?.length ?? 0
  const partial = r.partial_material?.length ?? 0
  const excluded = r.excluded?.length ?? 0
  const covered = r.covered ?? 0
  const total = r.total ?? covered + (r.untested ?? 0)
  const head = r.total_known ? `覆盖 ${covered}/${total}` : '总量未知'
  return `${head} · 充分 ${full} · 部分 ${partial} · 排除 ${excluded}`
}

/** Rows for the inspector: what each bucket contains, clipped to a few lines. */
export function receiptLines(r: CoverageReceipt, limit = 4): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = []
  const items = (xs: { fact?: string; title?: string; reason?: string }[] | undefined) =>
    (xs ?? []).slice(0, limit).map((it) => {
      const name = it.title || it.fact || '—'
      return it.reason ? `${name}（${it.reason}）` : name
    })
  const full = items(r.full_evidence)
  if (full.length) out.push({ label: '充分证据', text: full.join('；') })
  const blind = items(r.blind_spots)
  if (blind.length) out.push({ label: '未测盲区', text: blind.join('；') })
  const partial = items(r.partial_material)
  if (partial.length) out.push({ label: '部分材料', text: partial.join('；') })
  const excluded = (r.excluded ?? []).slice(0, limit).map((e) => {
    const what = (e.entity_refs ?? []).join('、') || e.id
    return e.summary ? `${what}（${e.summary}）` : what
  })
  if (excluded.length) out.push({ label: '操作员排除', text: excluded.join('；') })
  return out
}
