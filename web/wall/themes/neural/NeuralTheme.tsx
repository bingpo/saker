// HUD composition adapted from agent-display NEURAL.
// https://github.com/cyberdaddyleo/agent-display, commit b2f6cec, MIT License.
// Copyright (c) 2026 cyberdaddy.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { workerTag } from '../../data/adapt.ts'
import { PHASE_LABEL, isPhaseActive, phaseOf } from '../../../src/lib/decider.ts'
import { scenePulses, sceneWorkers, SLOT_COUNT } from '../../data/scene.ts'
import { contextHeat } from '../../../src/lib/context-history.ts'
import type { WallThemeProps } from '../../themes.tsx'
import { useRafLoop } from '../../lib/hooks.ts'
import { ContextMeter, FixedBoard, SceneFeed, SceneHeader, ScenePanel, WorkerCard } from '../shared/scene-ui.tsx'
import { makeNetwork, VIEW_NAMES } from './network.ts'
import './neural.css'

export default function NeuralTheme(props: WallThemeProps) {
  const { data } = props
  const { board, workers = [], feed } = data
  const slots = sceneWorkers(board, workers, data.slots)
  const [view, setView] = useState(0)
  const [selected, setSelected] = useState<string>()
  const [unavailable, setUnavailable] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const labels = useRef<(HTMLButtonElement | null)[]>([])
  const network = useRef<ReturnType<typeof makeNetwork>>()
  const seen = useRef(feed.at(-1)?.n ?? 0)
  const focused = selected != null ? slots.findIndex((slot) => slot?.worker.intent_id === selected) + 1 : 0

  useLayoutEffect(() => {
    const element = canvas.current
    if (!element) return
    let scene: ReturnType<typeof makeNetwork>
    try {
      scene = makeNetwork(element)
    } catch {
      setUnavailable(true)
      return
    }
    const lost = (event: Event) => {
      event.preventDefault()
      setUnavailable(true)
      network.current = undefined
    }
    const restored = () => {
      network.current = scene
      scene.resize()
      setUnavailable(false)
    }
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', restored)
    network.current = scene
    scene.resize()
    const observer = new ResizeObserver(scene.resize)
    if (element.parentElement) observer.observe(element.parentElement)
    const viewport = element.closest('.scene-frame')
    if (viewport) observer.observe(viewport)
    return () => {
      observer.disconnect()
      element.removeEventListener('webglcontextlost', lost)
      element.removeEventListener('webglcontextrestored', restored)
      scene.dispose()
      network.current = undefined
    }
  }, [])

  const rotateView = () => {
    setSelected(undefined)
    setView((index) => (index + 1) % VIEW_NAMES.length)
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'v' || event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.isComposing) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], [role=dialog]')) return
      rotateView()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])

  useEffect(() => {
    if (focused > 0) network.current?.focus(focused)
    else {
      network.current?.focus(null)
      network.current?.view(view)
    }
  }, [focused, view])

  useRafLoop((dt) => {
    const scene = network.current
    for (const event of scenePulses(feed, seen.current)) scene?.pulse(event, slots)
    seen.current = feed.at(-1)?.n ?? seen.current
    scene?.frame(dt, slots, labels.current)
  })

  const toggle = (id: string) => setSelected((current) => current === id ? undefined : id)
  const latest = feed.at(-1)
  const commander = board?.decider
  const phase = phaseOf(commander)
  const active = isPhaseActive(phase)
  const tokens = active ? commander?.context_tokens : undefined
  const window = active ? commander?.context_window : undefined
  const heat = slots.map((slot) => contextHeat(data.contextHistory, slot?.pulse?.run, Date.parse(board?.generated_at ?? '')))
  const peak = Math.max(1, ...heat.flat())
  const factCounts = [
    ['事实', board?.facts.total], ['带证据', board?.facts.with_evidence], ['仅引用', board?.facts.with_refs_only], ['已撤回', board?.facts.withdrawn],
  ] as const
  const footer = [
    ['意图', board?.intents.total], ['在跑执行者', workers.filter((worker) => worker.running).length],
    ['待处理意图', board ? board.intents.pending + (board.intents.waiting ?? 0) : 0],
    ['目标', board?.goals.total], ['已达成', board?.goals.met], ['事实', board?.facts.total],
  ] as const
  return <main className="neural-theme">
    <FixedBoard>
      <div className="neural-hud">
        <SceneHeader {...props} name="NEURAL">
          <button type="button" onClick={rotateView}>视角 · {VIEW_NAMES[view]} [V]</button>
        </SceneHeader>
        {latest && <div className="neural-last"><b>{latest.verb}</b><span title={latest.text}>{latest.text}</span></div>}
        <section className="neural-roster" aria-label="神经团">
          <h2>神经团 / 执行者</h2>
          <article className="scene-worker neural-commander" data-state={active ? 'running' : 'idle'}>
            <small>00</small><strong>指挥官</strong><span>{PHASE_LABEL[phase] ?? phase}</span>
            <ContextMeter tokens={tokens} window={window} ratio={tokens != null && window ? Math.min(1, tokens / window) : null} />
          </article>
          {slots.map((slot, i) => <WorkerCard number={i + 1} slot={slot} key={i}
            selected={Boolean(slot && i + 1 === focused)} onSelect={slot ? () => toggle(slot.worker.intent_id) : undefined} />)}
          {workers.length > SLOT_COUNT && <p>另有 {workers.length - SLOT_COUNT} 个执行者</p>}
        </section>
        <div className="neural-stage">
          <canvas className="neural-gl" ref={canvas} aria-label="神经星环，拖动环绕，滚轮缩放" />
          {!unavailable && [null, ...slots].map((slot, i) => <button type="button" key={i}
            ref={(element) => { labels.current[i] = element }}
            className="neural-anchor" title={slot?.worker.title} disabled={i > 0 && !slot}
            aria-pressed={Boolean(i > 0 && focused === i)}
            onClick={() => slot ? toggle(slot.worker.intent_id) : setSelected(undefined)}>
            <span>{slot ? workerTag(slot.worker) : i === 0 ? '指挥官' : '空位'}</span>
            {slot?.ratio != null && <progress aria-label="上下文占用" value={slot.ratio} max={1} />}
            {slot?.state === 'stopped' && <small>已停止</small>}
          </button>)}
          {unavailable && <p className="neural-unavailable" role="status">当前浏览器无法显示 WebGL 星环</p>}
        </div>
        <aside className="neural-aside">
          <ScenePanel title="上下文增长 · 近 30 秒">
            <div className="neural-heat">
              {heat.map((bins, i) => <div className="neural-heat-row" key={i}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                {bins.map((value, column) => <span key={column} className="neural-heat-cell" title={`+${value} tokens`}
                  style={{ '--heat': value ? Math.max(.16, value / peak) : 0 } as CSSProperties} />)}
              </div>)}
            </div>
          </ScenePanel>
          <ScenePanel title="突触日志"><SceneFeed rows={feed} limit={8} /></ScenePanel>
          <ScenePanel title="账本"><dl className="neural-ledger">
            {factCounts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 0}</dd></div>)}
          </dl></ScenePanel>
        </aside>
        <footer className="neural-metrics">
          {footer.map(([label, value]) => <div key={label}><span>{label}</span><b>{value ?? 0}</b></div>)}
        </footer>
      </div>
    </FixedBoard>
  </main>
}
