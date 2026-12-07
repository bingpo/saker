import test from 'node:test'
import assert from 'node:assert/strict'
import { receiptLines, receiptSummary } from '../src/lib/goal-receipt.ts'
import type { CoverageReceipt } from '../src/lib/types.ts'

// 复现：目标盖章只显示「已达成 + 理由」。读者看不出这次达成靠的是哪几条原件、
// 哪些材料不完整、哪些是操作员明确排除的；一旦验收范围是散文，把已发现条目
// 当成 100% 会把「没发现」读成「已覆盖」。这里守住回执的读法：总量未知时
// 不出现比例，三类材料分别列出且可裁剪。
function receipt(overrides: Partial<CoverageReceipt> = {}): CoverageReceipt {
  return { at: '2026-12-07T10:00:00Z', total_known: false, ...overrides }
}

test('散文验收范围回执写总量未知，不给假比例', () => {
  const s = receiptSummary(receipt({
    full_evidence: [{ fact: 'f_1', title: '匿名 /admin 403' }],
    partial_material: [{ fact: 'f_2', title: '只有 URL', reason: '只有引用' }],
  }))
  assert.match(s, /^总量未知/)
  assert.match(s, /充分 1/)
  assert.match(s, /部分 1/)
  assert.ok(!s.includes('%'))
  assert.ok(!s.includes('覆盖 1/'))
})

test('可枚举范围才显示分子/分母', () => {
  assert.match(
    receiptSummary(receipt({ total_known: true, total: 3, covered: 1, untested: 2, full_evidence: [{ fact: 'f_1' }] })),
    /^覆盖 1\/3/,
  )
})

test('三类材料分行列出并裁剪', () => {
  const lines = receiptLines(receipt({
    full_evidence: [{ fact: 'f_1', title: 'A' }, { fact: 'f_2', title: 'B' }, { fact: 'f_3', title: 'C' }],
    blind_spots: [{ key: 'h|endpoint|/x|auth=anonymous', title: 'h /x auth=anonymous', reason: '未测' }],
    partial_material: [{ fact: 'f_4', title: 'D', reason: '原件未入账' }],
    excluded: [{ id: 'os_1', at: '2026-12-07T10:00:00Z', entity_refs: ['host:10.0.0.9'], summary: '测试窗口外' }],
  }), 2)
  assert.equal(lines.length, 4)
  assert.equal(lines[0].label, '充分证据')
  assert.match(lines[0].text, /A；B/)
  assert.ok(!lines[0].text.includes('C'), '裁剪后不应出现第三条')
  assert.match(lines[1].text, /未测/)
  assert.match(lines[2].text, /原件未入账/)
  assert.match(lines[3].text, /host:10\.0\.0\.9（测试窗口外）/)
})

test('没有材料时不出空行', () => {
  assert.deepEqual(receiptLines(receipt()), [])
})
