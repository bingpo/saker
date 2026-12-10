import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appendContextSample, contextHeat } from '../src/lib/context-history.ts'
import { intentHue, DEFAULT_GRAPH_PALETTE } from '../src/graph/palette.ts'
import { edgeStyle, nodeColor } from '../src/graph/render.ts'
import type { GraphEdge, GraphNode } from '../src/graph/model.ts'
import type { BoardResponse, WorkerView } from '../src/lib/types.ts'
import { EMPTY_SLOTS, reconcileWorkers, scenePulses } from '../wall/data/scene.ts'
import { latestFinishedRun } from '../wall/data/typer.ts'

function worker(id: string, running = false): WorkerView {
  return { intent_id: id, participant_id: `pt_${id}`, title: id, created_at: '', status: running ? 'running' : 'pending', running, can_kill: false }
}

test('a reorder keeps current workers at their desks and admits a newly running worker into a freed slot', () => {
  // Sorting into new positions on every poll made event paths hit the wrong desk.
  const workers = Array.from({ length: 13 }, (_, i) => worker(String(i)))
  const initial = reconcileWorkers(EMPTY_SLOTS, workers)
  const updated = reconcileWorkers(initial, [worker('12', true), worker('1', true), ...workers.filter((w) => !['12', '1'].includes(w.intent_id))])
  assert.deepEqual(updated, [...initial.slice(0, 11), '12'])
  assert.deepEqual(reconcileWorkers(updated, [workers[1]]), [null, '1', ...Array(10).fill(null)])
})

test('context heat records same-run growth, ages out old readings and blanks inactive workers', () => {
  const at = (second: number, context_tokens: number, run = 'run1') => ({
    generated_at: new Date(second * 1000).toISOString(),
    running_intents: [{ id: 'intent', pulse: { context_tokens, run } }],
  }) as BoardResponse
  let samples = appendContextSample([], undefined, at(1, 500))
  samples = appendContextSample(samples, at(1, 500), at(6, 580))
  // Compaction and a replacement run must not turn absolute context into growth.
  samples = appendContextSample(samples, at(6, 580), at(11, 5))
  samples = appendContextSample(samples, at(11, 5), at(16, 1500, 'run2'))
  assert.deepEqual(contextHeat(samples, 'intent', true, 16000), [0, 0, 0, 80, 0, 0])
  assert.deepEqual(contextHeat(samples, 'intent', false, 16000), [0, 0, 0, 0, 0, 0])
  assert.deepEqual(contextHeat(samples, 'intent', true, 36000), [0, 0, 0, 0, 0, 0])
})

test('a theme mount never replays history and a later stop drives a pulse', () => {
  const history = [{ n: 1, verb: '落账' as const, text: 'old' }]
  const stop = { n: 2, verb: '停止' as const, text: 'same title', intentID: 'intent' }
  assert.deepEqual(scenePulses([...history, stop], 1), [stop])
  assert.deepEqual(scenePulses([...history, stop], 2), [])
})

test('the latest historical run is selected by settlement, ignoring runs without an end', () => {
  // Newest start and newest end can be different when runs overlap.
  const runs = [
    { id: 'live' },
    { id: 'newer-start', ended_at: '2026-12-10T03:00:00Z' },
    { id: 'latest-end', ended_at: '2026-12-10T03:15:00+00:00' },
  ]
  assert.equal(latestFinishedRun(runs), 'latest-end')
  assert.equal(latestFinishedRun([runs[0]]), undefined)
})

test('intent color follows the stable source ID across facts, intents and produced edges', () => {
  const intent = { id: 'in_source' }
  const fact = { id: 'fact', type: 'fact', kind: 'vuln', meta: { fact: { intent_id: intent.id } } } as unknown as GraphNode
  const step = { type: 'step', status: 'done', meta: { intent } } as unknown as GraphNode
  const edge = { kind: 'intent', status: 'done', intent } as GraphEdge
  const grouped = { ...DEFAULT_GRAPH_PALETTE, colorByIntent: true }
  assert.equal(nodeColor(fact), DEFAULT_GRAPH_PALETTE.facts.vuln)
  assert.equal(nodeColor(fact, grouped), intentHue(intent.id))
  assert.equal(nodeColor(step, grouped), nodeColor(fact, grouped))
  assert.equal(edgeStyle(edge, grouped).color, nodeColor(step, grouped))
  assert.equal(nodeColor({ ...fact, meta: undefined }, grouped), DEFAULT_GRAPH_PALETTE.facts.vuln)
})
