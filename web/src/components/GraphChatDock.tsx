import { MessageSquare, X } from 'lucide-react'
import { Button } from '@cyber/ui'
import { ChatComposer } from './ChatComposer'
import { DockResizeHandle, type DockSize } from './graph/DockResize'

/**
 * The graph's 下发 dock: the same composer the 概览 and 通信 pages mount, placed
 * next to the map. Its width comes from the shared dock size and is clamped by
 * the map's own width (`saker-graph-dock`), not by 100vw: the rail and the dock
 * leave less room than the window reports. The corner and safe-area insets
 * match the other graph overlays so the same edge is where the operator
 * expects it.
 *
 * The dock is a shell only: the page supplies the composer's send callback and
 * its paused/running context. It does not grow a second send path and has no
 * fallback to the conversation page — before this, that button was the only
 * thing here and the dock could not send at all.
 */
export function GraphChatDock({dock,onClose,paused,runningExecutors,onSent}:{
  dock:DockSize
  onClose:()=>void
  paused:boolean
  runningExecutors:number
  onSent:()=>void
}) {
  return <div data-graph-chat className="saker-graph-dock saker-graph-dock-right saker-graph-under-toolbar absolute z-20 overflow-hidden rounded-xl border border-hairline bg-card shadow-elevated" style={{width:dock.width}}>
    <DockResizeHandle dock={dock}/>
    <div className="flex items-center gap-2 px-4 pb-2 pt-4"><MessageSquare className="h-4 w-4"/><span className="saker-section-title">下发</span><Button className="ml-auto" size="icon-sm" variant="ghost" onClick={onClose} aria-label="关闭下发"><X className="h-4 w-4"/></Button></div>
    {/* One send path: the page supplies the callback. Without it the dock stays
        a shell, never a composer whose send has nowhere to go. */}
    {onSent && <div className="border-t border-hairline"><ChatComposer compact autoFocus paused={paused} runningExecutors={runningExecutors} onSent={onSent}/></div>}
  </div>
}
