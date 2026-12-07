// 复现两处「入口摆错页」的回归：
//
// 1) Access 的授权详情页（?view=access&id=…）在修复前只把 pending 请求指向
//    概览收件箱：「去概览收件箱处理」。详情字段就在眼前，写操作却必须跨页。
//    现在详情内直接给出「标记已处理」，走 api.resolveOperatorRequest 的既有
//    契约（概览 OperatorInboxCard 用的同一调用、同一 resolution 文案）；它只是
//    关掉操作员自己的收件箱记录，不通知指挥官、不批准工具调用、不自动执行。
//
// 2) 图谱右侧「下发」dock 在修复前只显示说明和「打开通信页」，本身不发送；
//    现在 dock 内挂概览/通信页同一个 ChatComposer，发送仍由它自己的 api.directive
//    完成，页面只在成功后刷新 board/snapshot。旧的死入口与 GraphPanel 里为它
//    准备的跳转分支一并删除。
//
// 这些是源码级断言：Access / GraphPanel 都是轮询大视图，web 测试不渲染整页，
// 源码结构断住回归。边界：只断言入口存在、调用的是既有接口、成功/失败/忙碌分支
// 与刷新都在，不覆盖视觉样式；也不断言服务端权限——权限仍由服务端裁决。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const access = readFileSync(fileURLToPath(new URL('../src/views/Access.tsx', import.meta.url)), 'utf8')
const dock = readFileSync(fileURLToPath(new URL('../src/components/GraphChatDock.tsx', import.meta.url)), 'utf8')
const panel = readFileSync(fileURLToPath(new URL('../src/components/graph/GraphPanel.tsx', import.meta.url)), 'utf8')

test('Access 的 pending 详情就地处置，复用概览的 resolve 契约', () => {
  // 修复前这里只有跳转按钮；请求详情不能写，只能去概览。
  const pending = /focusedRequest\.status === 'pending' \? \(([\s\S]*?)\) : \(/.exec(access)
  assert.ok(pending, '授权详情必须区分 pending 与已关闭状态')
  assert.match(pending[1], /resolveFocusedRequest\(focusedRequest\)/, 'pending 详情必须有就地处置入口')
  assert.match(access, /api\.resolveOperatorRequest\(request\.id, '操作员已处理'\)/,
    '处置必须调用既有 resolveOperatorRequest，并使用概览卡同一条 resolution')
  // 跨页入口保留为次要操作，不能又变回唯一路径。
  assert.match(pending[1], /去概览收件箱处理/)
})

test('Access 的处置有 busy 态、失败提示，并在成功后刷新本页', () => {
  const handler = /async function resolveFocusedRequest\(request: AuthorizationRequest\) \{([\s\S]*?)\n  \}/.exec(access)
  assert.ok(handler, 'resolveFocusedRequest 必须存在')
  assert.match(handler[1], /setResolveBusy\(request\.id\)/, '写操作必须先进入 busy 态')
  assert.match(handler[1], /error: true/, '失败必须留下可显示的提示，不能静默')
  assert.match(handler[1], /refresh\(\)/, '成功后必须刷新当前页的请求/现场数据')
  // 请求完成前后都能显示结果；成功不是一句空操作。
  assert.match(access, /resolveReceipt\?\.id === focusedRequest\.id/)
  assert.match(access, /已标记处理：请求已从待办关闭/)
  // 二次确认是普通确认，不是审批闸门：文案说明不会通知指挥官、不会自动执行。
  assert.match(access, /不会通知指挥官，也不会自动执行或批准任何动作/)
})

test('图谱 dock 挂载 ChatComposer，死掉的「打开通信页」入口不再存在', () => {
  // 修复前 dock 只有说明 + onOpenConversation：按钮能点，但发不出任何消息。
  assert.match(dock, /import \{ ChatComposer \}/, 'dock 必须复用现有 composer')
  assert.match(dock, /<ChatComposer\b/, 'dock 必须在内部渲染 ChatComposer')
  assert.doesNotMatch(dock, /打开通信页/, '旧死入口必须删除，而不是留在下一个版本')
  assert.doesNotMatch(dock, /onOpenConversation/, '旧跳转 prop 必须删除')
})

test('GraphPanel 把 board 的 paused/running 与主刷新交给 dock，没有 messages 跳转分支', () => {
  const docked = /<GraphChatDock[\s\S]*?\/>/.exec(panel)
  assert.ok(docked, 'GraphPanel 必须渲染 dock')
  assert.match(docked[0], /paused=\{paused\}/, 'composer 的暂停提示来自 board')
  assert.match(docked[0], /runningExecutors=\{running\}/, 'composer 的在跑提示来自 board')
  assert.match(docked[0], /onSent=\{refresh\}/, '发送成功后刷新 board/snapshot')
  assert.doesNotMatch(docked[0], /onOpenConversation/)
  assert.doesNotMatch(panel, /onNavigate\('messages'\)/, 'dock 不再借 GraphPanel 跳通信页')
})
