import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// 复现（P1-6 + P0-2 附带）：
// 修复前运行列表每个 group 占三段：第一行状态/执行者/告警/耗时，第二行执行者
// 标题，第三行模型 + 次数。一屏只能扫到很少的 run，而且告警数只在第一段的
// title 属性里，收起行上根本看不见。Token 分账收在单 run 详情内部，标题
// 「Token 分账 · 本项目累计」读起来像这次 run 的用量。
//
// 源码级断言的原因：运行页是轮询大视图，web 测试不渲染整页；能守住的是结构、
// 列头、可见的告警文本与既有契约（aria-pressed / 搜索 / 失败过滤 /
// content-visibility）。
// 边界：不测像素宽度与容器查询的实际断点效果——列显隐由列表容器自身的
// @container 决定，窄栏先让出模型/开始列；也不断言组内历史次数，只要求它
// 不再是单独一行。选取仍按 group 走 selectGroup，行为不变。
const runs = await readFile(fileURLToPath(new URL('../src/views/Runs.tsx', import.meta.url)), 'utf8')

test('运行列表是 36px 单行表格，不再三段堆叠', () => {
  // 旧结构的两个堆叠行标记：执行者标题行、模型+次数行。它们必须消失，
  // 否则“单行表格”只是在外层套了个 h-9 仍然推高行内内容。
  assert.doesNotMatch(runs, /mt-1 truncate text-\[13px\] font-medium text-ink/)
  assert.doesNotMatch(runs, /mt-0\.5 flex items-center gap-2 text-\[11px\] text-ink-3/)
  // 36px = h-9，与 GraphListView 的行同高；列头与行共用一套间距常量。
  assert.match(runs, /const RUN_ROW = 'flex h-9 w-full min-w-0 items-center gap-x-1\.5 px-2 text-left'/)
  assert.match(runs, /const RUN_HEAD = 'flex shrink-0 items-center gap-x-1\.5 border-b border-hairline px-2 py-1/)
  // 一行仍是一个可点击选择按钮，保留 aria-pressed 的选中反馈。
  assert.match(runs, /<button\s+type="button"\s+onClick=\{\(\) => selectGroup\(group\.key\)\}\s+aria-pressed=\{active\}/)
})

test('单行表头列出建议的七列', () => {
  for (const label of ['状态', '意图 / 执行者', '模型', '开始', '耗时', 'tokens', '告警']) {
    assert.ok(runs.includes(`>${label}<`), `缺少表头：${label}`)
  }
  // 行与表头引用同一组列宽常量，避免隐藏列后表头错位。
  for (const col of ['status', 'model', 'start', 'duration', 'tokens', 'warnings']) {
    assert.ok(runs.includes(`RUN_COL.${col}`), `缺少列宽常量 RUN_COL.${col}`)
  }
  // 模型/开始是次要列：列表容器窄于断点时让位给意图列，而不是挤成一团。
  assert.match(runs, /model: 'hidden [^']*@sm:block'/)
  assert.match(runs, /start: 'hidden [^']*@md:block'/)
})

test('告警数是可见的紧凑列，不是只藏在 title 里', () => {
  assert.match(runs, /const warnCount = r\.warnings\?\.length \?\? 0/)
  // 可见文本：⚠N 本身渲染在行内，不看 title 也能读到条数。
  assert.match(runs, /⚠\{warnCount\}/, '告警数必须作为可见文本渲染')
  // 完整告警仍保留在 title 里；图标列还有可读名称。
  assert.match(runs, /title=\{\(r\.warnings \?\? \[\]\)\.join\('\\n'\)\}/)
  assert.match(runs, /aria-label=\{`\$\{warnCount\} 条告警`\}/)
})

test('Token 记账标题写明项目范围，不再暗示是这次 run 的', () => {
  assert.match(runs, /本项目 Token 记账（与所选 run 无关）/)
  assert.match(runs, /本项目累计，与所选 run 无关/)
  // 旧标题（把项目累计写成单 run 语境）不能再出现在源码里。
  assert.doesNotMatch(runs, /Token 分账 · 本项目累计/, '旧的单 run 语境标题必须消失')
  // 读取能力不能随标题一起删：卡片还在，且仍只在展开后聚合读取。
  assert.match(runs, /<TokenBreakdownCard breakdown=\{usage\.data\} error=\{usage\.error\} loading=\{usage\.loading\} \/>/)
  assert.match(runs, /open \? api\.usageBreakdown\(\) : Promise\.resolve\(undefined\)/)
  assert.match(runs, /<RunTokenSection key=\{`tokens-\$\{current\.id\}`\} runID=\{current\.id\} \/>/)
})

test('选中、搜索、失败过滤与虚拟化契约原样保留', () => {
  assert.match(runs, /aria-pressed=\{active\}/)
  assert.match(runs, /setFilter\(e\.target\.value\)/)
  assert.match(runs, /setFailedOnly\(!failedOnly\)/)
  // 前六行不虚拟化，之后的行走 content-visibility 并配对 contain-intrinsic-size。
  assert.match(runs, /index >= 6 \? '\[contain-intrinsic-size:auto_2\.25rem\] \[content-visibility:auto\]' : ''/)
  assert.match(runs, /<ul role="list"/)
  assert.match(runs, /aria-label="执行者与运行记录"/)
})

test('没有「必看」/配额/自动排序一类判断', () => {
  assert.doesNotMatch(runs, /必看/)
  assert.doesNotMatch(runs, /配额/)
  assert.doesNotMatch(runs, /自动排序/)
})
