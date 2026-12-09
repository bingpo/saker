import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Data-page density round (P1-7/8/9/10). The web test runner does not render
// Tailwind or a browser here, so these are source-contract tests: they pin the
// default view, the toggle state, the table columns and the collapsed policy.
//
// The failures they reproduce:
//   P1-9 before: FrontierPanel mapped `ordered` directly, so every ready
//        direction looked as urgent as a stopped/failed one; there was no way to
//        see "all" because "all" was already the only view.
//   P1-8 before: each project was a full card, repeating 项目/状态/最近 run
//        labels once per card and pushing the cross-project comparison down.
//   P1-10 before: the peer policy was a permanent right-hand column, competing
//        with the live roster for space.
//   P1-7 before: the evidence list was three lines per file with only an intent
//        id. `model.Evidence` has no stored fact field; the reverse index lives
//        in `model.Fact.EvidenceIDs`, so the server derives `fact_ids` per
//        response (no stored field, no cursor change) and the column appears
//        only when a visible row actually has a citation.
async function source(kind: 'views' | 'lib', name: string): Promise<string> {
  return readFile(fileURLToPath(new URL(`../src/${kind}/${name}`, import.meta.url)), 'utf8')
}

test('P1-9 Overview frontier defaults to attention rows with an explicit 全部 N toggle', async () => {
  const overview = await source('views', 'Overview.tsx')
  assert.match(overview, /const \[showAll, setShowAll\] = useState\(false\)/)
  assert.match(overview, /const attention = ordered\.filter\(hasFrontierIssue\)/)
  assert.match(overview, /const visible = showAll \? ordered : attention/)
  // The list body renders the filtered rows, not the raw ordered list.
  assert.match(overview, /\{visible\.map\(\(f, index\) => \{/)
  assert.doesNotMatch(overview, /\{ordered\.map\(\(f, index\) => \{/)
  // The switch is an accessible state change with a visible label, not an
  // auto-dismiss or a "must read N" badge.
  assert.match(overview, /aria-expanded=\{showAll\}/)
  assert.match(overview, /aria-controls="overview-frontier-list"/)
  assert.match(overview, /全部 \$\{ordered\.length\}/)
  assert.match(overview, /只看需注意 \$\{attention\.length\}/)
  assert.doesNotMatch(overview, /必看/)
  // Waiting-for-human rows are their own always-visible section: filtering the
  // frontier must not hide them.
  assert.match(overview, /data-testid="overview-waiting-intents"/)
})

test('Fleet exposes one responsive project table that keeps links and pause reasons', async () => {
  const fleet = await source('views', 'Fleet.tsx')
  assert.doesNotMatch(fleet, /function ProjectCard/)
  assert.doesNotMatch(fleet, /<ProjectCard/)
  assert.match(fleet, /<caption id="fleet-projects-caption"/)
  for (const column of ['项目', '状态', '指挥官', '待处理', '最近活动', '累计']) {
    assert.match(fleet, new RegExp(`<th[^>]* scope="col"[^>]*>${column}</th>`), `missing project column ${column}`)
  }
  // The row keeps the project link and shows the pause reason, not just a dot.
  assert.match(fleet, /href=\{`\/p\/\$\{encodeURIComponent\(project\.id\)\}\/`\}/)
  assert.match(fleet, /dec\.paused_reason/)
  assert.match(fleet, /暂停原因/)
  // A fixed minimum made the rightmost fields inaccessible without swiping.
  assert.doesNotMatch(fleet, /min-w-\[48rem\]/)
  assert.match(fleet, /role="columnheader"/)
  assert.match(fleet, /saker-fleet-cell-label/)
  // The commander progress bar survives as a thin meter column.
  assert.match(fleet, /<Meter/)
})

test('P1-10 Workers moves peer policy into a collapsed 协作策略 details at the bottom', async () => {
  const workers = await source('views', 'Workers.tsx')
  assert.match(workers, /<details className="saker-panel group[^"]*">/)
  assert.match(workers, /<summary[^>]*>[\s\S]*?协作策略[\s\S]*?<\/summary>/)
  // Default collapsed: a bare <details> has no `open` attribute.
  assert.doesNotMatch(workers, /<details[^>]*\sopen[\s>]/)
  assert.equal((workers.match(/<PeerPolicyPanel \/>/g) ?? []).length, 1)
  // Moving the panel must not remove the read/save behavior.
  assert.match(workers, /api\.savePeers\(/)
  assert.match(workers, /保存策略/)
})

test('P1-7 Evidence renders rows as a table-style list and fact links once the server supplies fact_ids', async () => {
  const evidence = await source('views', 'Evidence.tsx')
  const types = await source('lib', 'types.ts')
  const api = await source('lib', 'api.ts')
  assert.match(types, /fact_ids\?: string\[\]/)
  assert.match(api, /row\.fact_ids === undefined/)
  // The header + every row share one grid template; the list contract stays.
  assert.match(evidence, /saker-evidence-list[\s\S]*?data-facts=\{showFacts\}/)
  assert.match(evidence, /<span>文件<\/span>[\s\S]*?<span>类型<\/span>[\s\S]*?<span>大小<\/span>[\s\S]*?<span>来源<\/span>/)
  assert.match(evidence, /<ul role="list" aria-label="证据文件"/)
  // The column appears only when at least one row carries the derived index.
  assert.match(evidence, /const showFacts = page\.evidence\.some\(\(row\) => \(row\.fact_ids\?\.length \?\? 0\) > 0\)/)
  assert.match(evidence, /href=\{`\?view=graph&fact=\$\{encodeURIComponent\(id\)\}`\}/)
  // The server derives the index per response; the view never joins a paged
  // fact list client-side.
  assert.match(evidence, /The server derives `fact_ids`/)
  // The old three-line <li> body is gone: metadata has its own cells.
  assert.doesNotMatch(evidence, /意图 \{shortID\(e\.intent_id\)\}/)
})
