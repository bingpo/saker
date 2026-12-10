// The node panel's 「操作」 block. It used to be drawn for every node that was
// not a subagent, while each of its buttons needs a direction or a fact that
// still stands: on a project, a goal or a withdrawn fact the title sat alone
// over an empty row. The block now waits for something to act on. These tests
// render the real panel: the rule is which buttons a node really gets, and
// that is only visible in the tree.
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'
import type { Intent, IntentStatus } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let NodePanel: React.ComponentType<any>
let api: any
let renderer: ReactTestRenderer | undefined
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  NodePanel = (await server.ssrLoadModule('/src/components/graph/GraphNodePanel.tsx')).GraphNodePanel
  api = (await server.ssrLoadModule('/src/lib/api.ts')).api
  // The panel's neighbours: nothing here is about them, they just must not fetch.
  api.facts = async () => []
  api.children = async () => []
  api.intentUsage = async () => null
  api.intentReadiness = async () => null
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { pathname: '/p/fixture/', search: '', hash: '' }, setInterval, clearInterval },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      visibilityState: 'visible',
      addEventListener() {},
      removeEventListener() {},
      getElementById() {
        return null
      },
    },
  })
})

afterEach(async () => {
  await unmount()
})

after(async () => {
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
  else Reflect.deleteProperty(globalThis, 'window')
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
  else Reflect.deleteProperty(globalThis, 'document')
  await server?.close()
})

// The panel reads its width from the graph page's shared dock size.
const dock = { width: 360, min: 300, max: 760, resizing: false, onResizeStart() {}, onResizeKey() {} }

const fact = { id: 'f_a', title: '示例结论', kind: 'vuln', declared_confidence: 'observed', created_at: '' }
const factNode = (record = fact) => ({
  id: `f:${record.id}`,
  type: 'fact',
  label: record.title,
  meta: { fact: record },
})

function direction(status: IntentStatus, over: Partial<Intent> = {}): Intent {
  return {
    id: `i_${status}`,
    title: `示例方向 ${status}`,
    description: '',
    status,
    attempts: 0,
    created_at: '',
    updated_at: '',
    ...over,
  }
}

async function unmount() {
  await act(async () => {
    renderer?.unmount()
    renderer = undefined
  })
}

async function renderPanel(node: any) {
  await act(async () => {
    renderer = create(
      React.createElement(NodePanel, {
        node,
        facts: [],
        runs: [],
        dock,
        onSelectFact() {},
        onClose() {},
        onChanged() {},
      }),
    )
  })
  await act(async () => {
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
  })
}

/** The block titled 「操作」, when the panel renders one. */
function actionsBlock(): any | undefined {
  return renderer!.root
    .findAll((n: any) => n.type === 'div' && n.children.join('') === '操作')
    .map((n: any) => n.parent)[0]
}

/** Labels of the buttons in a block. An icon renders as an element, not text. */
function buttonLabels(block: any): string[] {
  return block.findAllByType('button').map((n: any) =>
    n.children.map((child: any) => (typeof child === 'string' ? child : '')).join('').trim(),
  )
}

test('a fact that still stands keeps its three actions under the 操作 title', async () => {
  api.fact = async () => ({ fact, evidence: [], reviews: [] })
  await renderPanel(factNode())
  const block = actionsBlock()
  assert.ok(block, 'a standing fact has actions')
  assert.deepEqual(buttonLabels(block), ['核验', '判定不成立', '撤回记录'])
})

test('a withdrawn fact has no 操作 block: none of its actions is left', async () => {
  const withdrawn = { ...fact, withdrawn: true }
  api.fact = async () => ({ fact: withdrawn, evidence: [], reviews: [] })
  await renderPanel(factNode(withdrawn))
  assert.equal(actionsBlock(), undefined, 'the 操作 title is not drawn over an empty row')
})

test('a node with neither a direction nor a fact has no 操作 block', async () => {
  for (const node of [
    { id: 'p:fixture', type: 'project', label: '示例项目', sub: '示例范围' },
    { id: 'g:g1', type: 'goal', label: '示例目标', status: 'met', meta: { goal: { id: 'g1', statement: '示例目标', met: true, closed: false } } },
  ]) {
    await renderPanel(node)
    assert.equal(actionsBlock(), undefined, `${node.type}: the 操作 title is not drawn over an empty row`)
    await unmount()
  }
})

// The block is drawn for any direction, on the strength of this table: each
// status must keep an action, or the title is alone again.
test('every direction status keeps at least one action under 操作', async () => {
  const cases: [string, Intent][] = [
    ...(['pending', 'running', 'waiting', 'done', 'parked'] as IntentStatus[]).map(
      (status): [string, Intent] => [status, direction(status)],
    ),
    // A stopped direction is a pending row carrying the stop fields.
    ['stopped', direction('pending', { stopped_by: 'operator', stopped_reason: '示例停手' })],
  ]
  for (const [name, intent] of cases) {
    await renderPanel({
      id: intent.id,
      type: 'intent',
      label: intent.title,
      status: intent.status,
      meta: { intent },
    })
    const block = actionsBlock()
    assert.ok(block, `${name}: the block is drawn for a direction`)
    assert.ok(buttonLabels(block).length > 0, `${name}: the 操作 title has no button under it`)
    await unmount()
  }
})
