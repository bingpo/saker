import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// P0-1 reproduction. These are source-level assertions on purpose: the web test
// runner has no DOM, and the defect is a missing slot rather than a broken
// render. On the pre-fix tree ProjectChrome only had stats/controls/error/
// projectName, GraphView put the pause cause nowhere but the resume button's
// hover `title` (hover only) and one row on the overview, and there was no
// `data-testid="pause-reason"` anywhere — so this file fails on the old tree
// and passes only when the shared header carries the sentence.

async function source(kind: 'views' | 'components', name: string): Promise<string> {
  return readFile(fileURLToPath(new URL(`../src/${kind}/${name}`, import.meta.url)), 'utf8')
}

test('shared page header renders the chrome pause note under the subtitle', async () => {
  const page = await source('components', 'Page.tsx')
  assert.match(page, /pauseNote\?: ReactNode/, 'ProjectChrome must carry pauseNote')
  assert.match(page, /data-testid="pause-reason"/, 'the note needs a stable hook')
  assert.match(page, /chrome\?\.pauseNote &&/, 'the note must only appear when supplied')
  assert.match(page, /\{chrome\.pauseNote\}/, 'the line renders the supplied note')
  // A warning line, not a second card: tone only, one border rule, no panel.
  assert.match(page, /text-warning/, 'the note must use the warning tone')
  assert.match(page, /border-warning/, 'the note is marked by a rule, not a new card')
  assert.match(page, /saker-break/, 'long reasons must wrap on a narrow header')
  // It belongs to the title column, after the subtitle line — not to the
  // right-hand actions row (stats/controls).
  const subtitle = page.indexOf('saker-subtitle')
  const note = page.indexOf('data-testid="pause-reason"')
  assert.ok(subtitle > 0 && note > subtitle, 'note must sit below the subtitle')
})

test('GraphView builds the pause note from the pause cause and the resume contract', async () => {
  const graph = await source('views', 'GraphView.tsx')
  assert.match(graph, /const pauseNote = paused/, 'the note is only for a paused project')
  // Scope the sentence assertions to the note itself: GraphView already had
  // `resumeAction.reason` in the button's hover title, so a file-wide match
  // would pass even without this fix (that title-only placement is the bug).
  const note = graph.slice(
    graph.indexOf('const resumeLabel'),
    graph.indexOf('// The board counters'),
  )
  assert.ok(note.length > 0, 'the pause note block must exist')
  assert.match(note, /暂停原因：/, 'the note must say why the project is paused')
  assert.match(note, /pauseReason\.trim\(\)/, 'the cause is the backend pause reason')
  assert.match(note, /pauseKindLabel\(pauseKind\)/, 'the machine kind is shown as a label')
  assert.match(
    note,
    /resumeAction\.enabled \? '可用' : '不可用'/,
    'the note must answer whether 继续项目 is available',
  )
  assert.match(note, /resumeAction\.reason/, 'the note must use the backend resume reason')
  // It is handed to every page through the shared chrome, not drawn once in a
  // single view (the old overview-only row is not enough).
  const provider = graph.slice(
    graph.indexOf('<ProjectChromeContext.Provider'),
    graph.indexOf('</ProjectChromeContext.Provider>'),
  )
  assert.ok(provider.length > 0, 'GraphView must render the chrome provider')
  assert.match(
    provider,
    /pauseNote:\s*pauseNote \|\| undefined/,
    'the note travels through ProjectChromeContext',
  )
})
