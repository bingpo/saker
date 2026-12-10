import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useClock, useFullscreen } from '../../lib/hooks.ts'
import { workerTag, type FeedRow } from '../../data/adapt.ts'
import type { SceneWorker } from '../../data/scene.ts'
import { statusLabel } from '../../../src/lib/format.ts'
import type { WallThemeProps } from '../../themes.tsx'
import './scene.css'

export function FixedBoard({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    const fit = () => setScale(Math.min(element.clientWidth / 1920, element.clientHeight / 1080))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return <div className="scene-frame" ref={frame}>
    <div className="scene-board" style={{ '--scene-scale': scale } as CSSProperties}>{children}</div>
  </div>
}

export function SceneHeader({ data, onPickTheme, name, children }: WallThemeProps & { name: string; children?: ReactNode }) {
  const fullscreen = useFullscreen()
  const { date, time } = useClock(true)
  return <header className="scene-header">
    <div className="scene-brand">
      <span>SAKER / {name}</span>
      <h1 title={data.projectName}>{data.projectName}</h1>
    </div>
    {children}
    <time>{date} <b>{time}</b></time>
    <button type="button" onClick={onPickTheme}>换主题</button>
    <button type="button" onClick={fullscreen.toggle} aria-pressed={fullscreen.active}>
      {fullscreen.refused ? '不支持' : fullscreen.active ? '退出全屏' : '全屏'}
    </button>
  </header>
}

export function ScenePanel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`scene-panel ${className ?? ''}`}><h2>{title}</h2>{children}</section>
}

export function ContextMeter({ ratio, tokens, window }: Pick<SceneWorker, 'ratio' | 'tokens' | 'window'>) {
  return <div className="scene-context" title="上下文占用">
    <span>{tokens === undefined ? '—' : tokens.toLocaleString()} / {window ? window.toLocaleString() : '—'}</span>
    <i aria-hidden="true"><b style={{ width: `${(ratio ?? 0) * 100}%` }} /></i>
  </div>
}

export function WorkerCard({ slot, number, onSelect, selected }: {
  slot: SceneWorker | null
  number: number
  onSelect?: () => void
  selected?: boolean
}) {
  const details = <>
    <small>{String(number).padStart(2, '0')} / {slot ? workerTag(slot.worker) : '空位'}</small>
    <strong title={slot?.worker.title}>{slot?.worker.title || '—'}</strong>
    <span>{slot?.state === 'stopped' ? '已停止' : slot ? statusLabel(slot.state) : '—'}</span>
    <ContextMeter ratio={slot?.ratio ?? null} tokens={slot?.tokens} window={slot?.window} />
  </>
  const props = { className: 'scene-worker', 'data-state': slot?.state ?? 'empty' }
  return onSelect
    ? <button type="button" {...props} aria-pressed={selected} onClick={onSelect}>{details}</button>
    : <article {...props}>{details}</article>
}

export function SceneFeed({ rows, limit = 9 }: { rows: readonly FeedRow[]; limit?: number }) {
  return <ol className="scene-feed">{rows.slice(-limit).toReversed().map(({ n, verb, text }) =>
    <li key={n} data-verb={verb}><b>{verb}</b><span title={text}>{text}</span></li>,
  )}</ol>
}
