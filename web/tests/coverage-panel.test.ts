import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// 复现：状态页只有意图列表与运行详情，读者看不出账本里已经发现、却还没有
// 结果+证据的作用域。这里守住一个只读区块的存在与它的边界：从 /api/coverage
// 拉 blind，数字用服务端全量计数，失败显示失败；不提供「一键补测」，也不
// 用已发现条目算出一个覆盖率。
const view = await readFile(fileURLToPath(new URL('../src/views/ProjectState.tsx', import.meta.url)), 'utf8')

test('状态页有覆盖与盲区块，数据来自只读 coverage 接口', () => {
  assert.match(view, /aria-label="覆盖与盲区"/, '缺少覆盖与盲区块')
  assert.match(view, /data-testid="state-coverage"/)
  assert.match(view, /fetchCoverage\(\{ layer: 'blind', limit: COVERAGE_BLIND_PREVIEW \}\)/)
  assert.match(view, /coverageSummaryText\(data\)/, '摘要必须来自服务端计数')
  assert.match(view, /coverageBlindPreview\(data\)/, '盲区列表必须走有界 helper')
  assert.match(view, /coverageReadError\(state\.error\)/, '读取失败必须显示读取失败')
  assert.match(view, /COVERAGE_EMPTY_TEXT/)
})

test('覆盖区块只是展示，不新增一级入口也不替模型补测', () => {
  // The doc comment above the panel states these boundaries; only rendered
  // code counts, so strip comments before scanning for an affordance.
  const rendered = view.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  assert.ok(!/一键补测|补测按钮/.test(rendered), '不能提供一键补测')
  assert.ok(!/覆盖率/.test(rendered), '不能把账本派生数字写成覆盖率')
  assert.ok(!/已发现 \$\{spots\.length\}/.test(rendered), '已发现不能取盲区页长度')
  assert.ok(!/view=coverage|navigate\([^)]*coverage/.test(rendered), '不能新增一级入口')
})
