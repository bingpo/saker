// Rendering helpers for a goal's coverage receipt. The receipt answers the
// acceptance question in the shape the goal allowed: a mode=all manifest is a
// real denominator (清单 1/3), a mode=any manifest is an existence answer with
// no total, a declared scope without a manifest reports observed cells with
// the total unknown, and a prose scope stays a material census — never a
// percentage invented from discovered rows. A pre-manifest receipt
// (total_known=true, no manifest) keeps its legacy covered/total display.
import type { CoverageReceipt, ReceiptItem } from './types'

/** The material tail shared by every summary shape. */
function materialTail(r: CoverageReceipt): string {
  const full = r.full_evidence?.length ?? 0
  const partial = r.partial_material?.length ?? 0
  const excluded = r.excluded?.length ?? 0
  return `充分 ${full} · 部分 ${partial} · 排除 ${excluded}`
}

/** One-line summary, by priority: manifest all → manifest any → scope-only
 *  (observed cells) → legacy ratio → total unknown. */
export function receiptSummary(r: CoverageReceipt): string {
  if (r.manifest?.mode === 'all') {
    const m = r.manifest
    let head = `清单 ${m.observed}/${m.total}`
    if ((m.missing ?? 0) > 0) head += ` · 缺证据 ${m.missing}`
    if ((m.unattributed ?? 0) > 0) head += ` · 缺可归属证据 ${m.unattributed}`
    if ((m.excluded ?? 0) > 0) head += ` · 已排除 ${m.excluded}`
    return `${head} · ${materialTail(r)}`
  }
  if (r.manifest?.mode === 'any') {
    return `存在性目标：已找到 ${r.manifest.observed} 项有结果；不定义总量 · ${materialTail(r)}`
  }
  if (r.manifest === undefined && r.observed_cells !== undefined) {
    return `已观察 ${r.observed_cells} 项，验收总量未知 · ${materialTail(r)}`
  }
  if (r.manifest === undefined && r.total_known) {
    // A receipt stamped before manifests existed: the legacy ratio display.
    const covered = r.covered ?? 0
    const total = r.total ?? covered + (r.untested ?? 0)
    return `覆盖 ${covered}/${total} · ${materialTail(r)}`
  }
  return `总量未知 · ${materialTail(r)}`
}

/** One manifest bucket's member names. Manifest buckets are never clipped:
 *  the list IS the per-member answer — hiding member five would hide a
 *  missing item — so every member is emitted. The bucket label already says
 *  the reason, so member rows carry the name only; exclusions append their
 *  own per-member reason. (The material buckets below stay clipped to limit.)
 *  Zero-record members keep their row (by key when there is no title). */
function manifestNames(items: ReceiptItem[] | undefined, withReason = false): string[] {
  return (items ?? []).map((it) => {
    const name = it.title || it.key || it.fact || '—'
    return withReason && it.reason ? `${name}（${it.reason}）` : name
  })
}

/** Rows for the inspector: the manifest answer first (one unclipped line per
 *  non-empty bucket, exclusions with their reason), then the material buckets
 *  clipped to limit. */
export function receiptLines(r: CoverageReceipt, limit = 4): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = []
  const manifest = r.manifest
  if (manifest?.mode === 'all') {
    const buckets: [string, ReceiptItem[] | undefined][] = [
      ['清单·有结果', manifest.items?.filter((it) => it.status === 'observed')],
      ['清单·缺证据', manifest.items?.filter((it) => it.status === 'missing')],
      ['清单·缺可归属证据', manifest.items?.filter((it) => it.status === 'unattributed')],
    ]
    for (const [label, rows] of buckets) {
      const names = manifestNames(rows)
      if (names.length) out.push({ label, text: names.join('；') })
    }
    const exclusions = manifestNames(manifest.exclusions, true)
    if (exclusions.length) out.push({ label: '清单·已排除', text: exclusions.join('；') })
  }
  if (manifest?.mode === 'any') {
    const names = manifestNames(manifest.items)
    if (names.length) out.push({ label: '清单·有结果', text: names.join('；') })
  }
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
