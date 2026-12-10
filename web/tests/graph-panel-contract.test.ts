// The graph node panel's state vocabulary: readiness is only asked while a
// direction has mounted facts; the header and child rows speak the operator's
// words instead of graph enums; the latest run line and the collapsible
// warnings keep the panel from burying its own answer. These are source
// contracts because the panel is a React tree loaded lazily with API hooks; the
// pure rules behind the readiness rows are unit-tested in intent-detail.test.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const panel = await readFile(
  fileURLToPath(new URL('../src/components/graph/GraphNodePanel.tsx', import.meta.url)),
  'utf8',
)
// The claim record renders only inside the node panel, so it belongs to the
// panel's scale as much as the panel's own lines do.
const claimRecord = await readFile(
  fileURLToPath(new URL('../src/components/FactClaimDetail.tsx', import.meta.url)),
  'utf8',
)

test('readiness is only polled for a direction with mounted facts', () => {
  assert.match(panel, /showReadiness = \(intent\?\.from_fact_ids\?\.length \?\? 0\) > 0/)
  assert.match(panel, /showReadiness \? 10000 : 0/)
})

test('the header uses operator words', () => {
  assert.match(panel, /nodeTypeLabel\(node\.type, fact\?\.kind\)/)
})

// The inspector is one narrow column with a 12px body. Its title carried
// `saker-reading-title` (the page-title scale: 18px from 64rem up, ordered after
// the utilities, so it outranked the size the line declared) and its headings
// and copy took the 14px reading scale: a long fact title opened the panel as a
// three-line block over a 12px body. Only the sizes changed — the order and the
// blocks are the panel's own (the summary in full under the title, the body
// after it under its heading) — and no element takes the reading classes, whose
// rules come last and win.
test('the panel keeps its order and takes its own sizes, no page reading class', () => {
  assert.match(panel, /<h2 className="saker-break text-\[14px\] font-semibold leading-5 text-ink">\{node\.label\}<\/h2>/)
  assert.match(
    panel,
    /\{node\.label\}<\/h2>\s*\{node\.sub && <div className="saker-break mt-1 whitespace-pre-wrap text-\[12\.5px\] leading-5 text-ink-2">\{node\.sub\}<\/div>\}/,
  )
  assert.match(panel, /title="详情 \/ 复现"/)
  assert.match(panel, /<h3 className="min-w-0 text-\[12px\] font-semibold text-ink">\{title\}<\/h3>/)
  assert.doesNotMatch(panel, /className="[^"]*saker-reading-/)
  assert.doesNotMatch(panel, /className="[^"]*text-caption/)
  assert.doesNotMatch(claimRecord, /className="[^"]*saker-reading-/)
})

// One predicate decides both the 「操作」 block and its fact buttons: a
// withdrawn fact has no action, so it gets no title either. A button carrying
// its own withdrawn test could appear or vanish independently of the block,
// which is how the title came to sit over an empty row. The rendered cases are
// in graph-panel-actions.test.ts.
test('the 操作 block and its fact buttons share one standing test', () => {
  assert.match(panel, /const factStanding = Boolean\(fact && !fact\.withdrawn\)/)
  assert.match(
    panel,
    /\{!node\.subagent && \(intent \|\| factStanding\) && <div className="space-y-2 border-t border-hairline pt-3">/,
  )
  assert.equal(panel.split('!fact.withdrawn').length - 1, 1)
})

test('the latest run line and the collapsible warnings are wired', () => {
  assert.match(panel, /<IntentExecutor\s+intentID=\{intent\.id\}\s+run=\{latestRun\}/)
  assert.match(panel, /<RunSummaryLine run=\{run\} onOpenRun=\{onOpenRun\} \/>/)
  assert.match(panel, /<details className="group rounded-lg border border-warning\/25/)
  assert.match(panel, /group-open:hidden/)
})

// A stale handoff version is not a generic failure: refresh the intent and the
// handoff record, keep the operator's note, and submit again only after review.
test('a handoff version conflict refreshes the record and keeps the input', () => {
  assert.match(panel, /code === 'handoff_conflict'/)
  assert.match(panel, /const fresh = await api\.intent\(intent\.id\)/)
  assert.match(panel, /setHandoffVersion\(latest\)/)
  assert.match(panel, /说明已保留/)
  assert.match(panel, /setHandoffOpen\(true\)/)
})
