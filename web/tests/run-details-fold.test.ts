import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// 复现：改动前 Runs.tsx 在事件流下方直接堆了四个 <details> 标题条
// （运行配置与证据 / 工具调用审批 / 原生会话 / Token 分账），默认全收起也
// 固定占四行，而且四个入口没有统一位置。这里守住五点：
//   1) 只有一个外层入口；
//   2) 外层默认收起（并且按 run 记忆）；
//   3) 入口叫「运行诊断」，不与右侧面板的「运行详情」重名；
//   4) 四个子块仍在外层内部、内容与按钮可达；
//   5) 审批卡保持 autoLoad={false}——选中已结束的 run 不得自动拨宿主。
// 这些是源码级断言：运行页是轮询大视图，web 测试不渲染整页，靠结构断言守住
// 回归。边界：只断言结构和挂载，不覆盖视觉间距；子块保留二级 details 与各自
// 的记忆键，所以“可达”指外层展开后仍能逐块展开（不是一次全部平铺）。
const runs = await readFile(fileURLToPath(new URL('../src/views/Runs.tsx', import.meta.url)), 'utf8')

const OPEN = '<RunDetailsFold runID={current.id}>'
const CLOSE = '</RunDetailsFold>'

test('四个参考块收进唯一的外层入口', () => {
  // 改动前没有 RunDetailsFold，四个标题条各自是 <section> 的直接子节点。
  assert.equal((runs.match(/<RunDetailsFold\b/g) ?? []).length, 1, '这四个块必须共用一个外层入口')
  assert.equal(runs.split(CLOSE).length - 1, 1, '外层容器必须完整闭合')
  assert.ok(runs.indexOf(OPEN) >= 0, '运行诊断入口必须挂载')
})

test('外层入口叫「运行诊断」，不再和右侧面板标题重名', () => {
  // P0-2：右侧 Panel 的标题已经是「运行详情」，外层入口不能再叫同一个名字，
  // 否则两个折叠/面板在同一个视觉列里无法区分。副提示仍列出内部四块。
  const start = runs.indexOf('function RunDetailsFold')
  const end = runs.indexOf('function RunTokenSection')
  assert.ok(start >= 0 && end > start, 'RunDetailsFold 与 RunTokenSection 必须都还在')
  const fold = runs.slice(start, end)
  assert.match(fold, /运行诊断/, '外层入口必须改用「运行诊断」')
  assert.doesNotMatch(fold, /运行详情/, '外层入口不得复用右侧面板的「运行详情」')
  assert.match(fold, /配置与证据 · 工具审批 · 原生会话 · Token 分账/, '副提示保留')
})

test('外层默认收起，且按 run 记忆', () => {
  // 缺省展开就还是把四行推回事件流下方；默认值必须是 false。
  // useSessionState 的 key 带 runID，记忆范围再叠加当前路径。
  assert.match(
    runs,
    /useSessionState\(`runs\.details\.\$\{runID\}`, false\)/,
    '外层入口必须默认 false，并通过 runID 按 run 记忆',
  )
})

test('四个子块仍在外层内部且内容可达', () => {
  const start = runs.indexOf(OPEN)
  const end = runs.indexOf(CLOSE)
  assert.ok(start >= 0 && end > start, '外层容器必须完整闭合')
  const inner = runs.slice(start, end)
  assert.match(inner, /memoryKey=\{`runs\.metadata\.\$\{current\.id\}`\}/, '运行配置与证据必须在运行详情里')
  assert.match(inner, /<RunEvidenceView run=\{current\}/, '证据视图不能在收起时被删掉')
  assert.match(inner, /工具调用审批 · 会话 \{current\.session_id\.slice\(0, 10\)\}…/, '工具调用审批必须在运行详情里')
  assert.match(inner, /memoryKey=\{`runs\.native\.\$\{current\.id\}`\}/, '原生会话必须在运行详情里')
  assert.match(inner, /<RunCommandsPanel runID=\{current\.id\} sessionID=\{current\.session_id\} \/>/, '命令目录必须仍可达')
  assert.match(inner, /<RunHistoryPanel runID=\{current\.id\} sessionID=\{current\.session_id\} \/>/, '宿主历史必须仍可达')
  assert.match(inner, /<RunTokenSection key=\{`tokens-\$\{current\.id\}`\} runID=\{current\.id\} \/>/, 'Token 分账必须仍可达')
})

test('审批卡保持不自动拨宿主', () => {
  // 选中一条已结束的 run、打开运行详情，都不能触发对宿主待审批项的读取。
  assert.match(runs, /autoLoad=\{false\}/, 'GuardrailCard 的 autoLoad={false} 不能丢')
  assert.match(runs, /<GuardrailCard[\s\S]{0,200}?autoLoad=\{false\}/)
})
