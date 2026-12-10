import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// P1-5 reproduction, source-level (the runner has no DOM). On the pre-fix tree
// 漏洞 was a 13th rail entry with its own view: EvidenceTab had no 'vulns',
// EVIDENCE_TABS started with 'evidence', and `?view=vulns` still resolved to
// `{ view: 'vulns' }`. The global rail also carried 漏洞库, which is what this
// file pins after the merge.

async function source(kind: 'views' | 'components', name: string): Promise<string> {
  return readFile(fileURLToPath(new URL(`../src/${kind}/${name}`, import.meta.url)), 'utf8')
}

/** Tab ids in the order they appear in a `const …_TABS = [...]` literal. */
function tabOrder(literal: string): string[] {
  return [...literal.matchAll(/\{ id: '([^']+)'/g)].map((match) => match[1])
}

test('project evidence group starts with vulns and keeps evidence as its default tab', async () => {
  const hub = await source('views', 'EvidenceHub.tsx')
  const graph = await source('views', 'GraphView.tsx')

  assert.match(hub, /export type EvidenceTab = 'vulns' \| 'evidence' \| 'traffic' \| 'assets'/)
  const hubTabs = hub.match(/const EVIDENCE_TABS[^=]*= \[[\s\S]*?\]/)
  assert.ok(hubTabs, 'EvidenceHub must define the tab strip')
  assert.deepEqual(tabOrder(hubTabs[0]), ['vulns', 'evidence', 'traffic', 'assets'], '漏洞 must lead the tab strip')
  assert.match(
    hub,
    /tab === 'vulns' \? \(\s*<Vulns lockedProject=\{lockedProject\} \/>/,
    'the vulns tab renders the same component locked to the open project',
  )

  // The shell's copy of the order and its default must agree with the container.
  assert.match(
    graph,
    /const EVIDENCE_TABS = \['vulns', 'evidence', 'traffic', 'assets'\] as const satisfies readonly EvidenceTab\[\]/,
  )
  assert.match(graph, /evidence: \{ tabs: EVIDENCE_TABS, default: 'evidence' \}/, 'default tab stays evidence')
  assert.match(
    graph,
    /<EvidenceHub\s+tab=\{tab as EvidenceTab\}\s+onTab=\{selectTab\}\s+lockedProject=\{current\}/,
    'the shell must pass the open project through the evidence group',
  )
  assert.doesNotMatch(graph, /id: 'vulns'/, 'vulns is a tab now, not a rail row')
})

test('project deep links: ?view=vulns opens the vulns tab and leaves ?view=evidence on evidence', async () => {
  const graph = await source('views', 'GraphView.tsx')
  // Old project bookmark/alias keeps working, but lands inside the merged page.
  assert.match(graph, /vulns: \{ view: 'evidence', tab: 'vulns' \}/)
  // A bare evidence deep link keeps its default tab (evidence), not vulns.
  assert.match(graph, /evidence: \{ view: 'evidence' \}/)
  // One vulnerability record is still addressed by `?vuln=`; the tab follows it.
  assert.match(graph, /if \(view === 'evidence' && params\.get\('vuln'\)\) return 'vulns'/)
  assert.match(graph, /const raw = params\.get\('view'\) \?\? \(params\.get\('vuln'\) \? 'vulns' : ''\)/)
  // The record owner follows the merged view so the parameter survives navigation.
  assert.match(graph, /vuln: 'evidence'/)
  assert.match(graph, /evidence_run: 'evidence'/)
  assert.match(graph, /if \(view === 'evidence' && params\.get\('evidence_run'\)\) return 'evidence'/)
})

test('global vuln library leaves the rail but /g/?view=vulns stays reachable', async () => {
  const shell = await source('views', 'GlobalShell.tsx')

  const rail = shell.slice(shell.indexOf('const GLOBAL_NAV'), shell.indexOf('const GLOBAL_HIDDEN_VIEWS'))
  assert.doesNotMatch(rail, /id: 'vulns'/, '漏洞库 must not be a first-level rail item anymore')
  // The URL stays a real route: it keeps a label (document title) and a loader.
  assert.match(shell, /const GLOBAL_HIDDEN_VIEWS = \[\s*\{ id: 'vulns', label: '漏洞库'/)
  assert.match(shell, /const GLOBAL_VIEWS = \[\.\.\.GLOBAL_NAV, \.\.\.GLOBAL_HIDDEN_VIEWS, SETTINGS\] as const/)
  assert.match(
    shell,
    /vulns: \(\) => import\('@\/views\/Vulns'\)\.then\(\(m\) => \(\{ default: m\.Vulns \}\)\)/,
    'the /g/ loader must stay',
  )
  assert.match(shell, /view === 'vulns' \? \(\s*<Vulns projects=\{list\} \/>/, 'the route must still render the cross-project library')

  // The explicit entrance for a project operator is the project vulns tab's
  // 「全局漏洞库」 link; if this link or the route goes away, the library would
  // only be reachable by typing the URL.
  const vulns = await source('views', 'Vulns.tsx')
  assert.match(vulns, /href=\{`\/g\/\?view=vulns&project=\$\{encodeURIComponent\(lockedProject\)\}`\}/)
  assert.match(vulns, /全局漏洞库/)
})
