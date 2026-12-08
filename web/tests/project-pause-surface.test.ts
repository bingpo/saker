import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// 暂停说明曾经整行钉在共享页头的标题列下（data-testid="pause-reason"）：指挥
// 官的停手理由是自由文本，长理由在不到 200px 宽的标题列里折成十几行，把每个
// 页面都顶下去一大块。产品决定把它从页头整条移除——不是折叠、不是换横幅。
// 暂停状态仍然可见，靠的是既有展示：页头徽标的悬停 title（已收口 / 已完成 /
// 指挥官请求停止 · 目标仍未达成）、「继续项目」按钮的悬停原因、概览「项目状
// 态」卡与指挥官面板里的简短原因。这里用源码级断言守住新契约：页头没有
// pauseNote 槽位，GraphView 不再拼装说明句。

async function source(kind: 'views' | 'components', name: string): Promise<string> {
  return readFile(fileURLToPath(new URL(`../src/${kind}/${name}`, import.meta.url)), 'utf8')
}

test('共享页头不再携带暂停说明槽位', async () => {
  const page = await source('components', 'Page.tsx')
  assert.ok(!page.includes('pauseNote'), 'ProjectChrome 不再有 pauseNote 槽位')
  assert.ok(!page.includes('pause-reason'), '页头不再有 data-testid="pause-reason"')
  assert.ok(!page.includes('暂停原因'), '页头不出现暂停原因整句')
})

test('GraphView 不再拼装暂停说明句', async () => {
  const graph = await source('views', 'GraphView.tsx')
  assert.ok(!graph.includes('pauseNote'), '不再拼装 pauseNote，Provider 也不再供给')
  assert.ok(!graph.includes('暂停原因：'), '不再拼「暂停原因：…」整句')
})

test('暂停状态仍经徽标悬停与继续按钮悬停可见', async () => {
  const graph = await source('views', 'GraphView.tsx')
  // 已收口 / 已完成 / 指挥官请求停止 三个徽标都带 title={pauseReason}：
  // 悬停（与读屏）仍能看到后端记录的原因。
  const badges = graph.match(/<Badge[^>]*title=\{pauseReason\}[\s\S]*?<\/Badge>/g) ?? []
  assert.ok(badges.length >= 3, '三个状态徽标都带 title={pauseReason}')
  // 「继续项目」按钮的悬停原因仍在：后端恢复契约的原因（或原因 + 提示）。
  assert.match(graph, /resumeAction\?\.reason \?\?/, '按钮悬停仍给出恢复原因')
  assert.match(graph, /resumeLabel = commanderStoodBy \? '继续当前目标' : '继续项目'/, '继续按钮及其双形态保留')
})
