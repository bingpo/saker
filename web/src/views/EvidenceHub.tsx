// 证据/发现 group (docs/34 §1.2): 漏洞 / 证据 / HTTP 流量 / 资产 share one page.
// A container, not a rewrite: each child keeps its own <Page> header and logic.
// 漏洞排在 tab 条首位，但默认 tab 仍是证据：`?view=evidence` 这条既有深链不能
// 因为合并而落到漏洞页，深链 `?view=vulns` 由 GraphView 的别名显式指向漏洞 tab。

import { TabBar, type TabItem } from '@/components/TabBar'
import { Assets } from './Assets'
import { EvidenceView } from './Evidence'
import { Traffic } from './Traffic'
import { Vulns } from './Vulns'

export type EvidenceTab = 'vulns' | 'evidence' | 'traffic' | 'assets'

const EVIDENCE_TABS: readonly TabItem<EvidenceTab>[] = [
  { id: 'vulns', label: '漏洞' },
  { id: 'evidence', label: '证据' },
  { id: 'traffic', label: 'HTTP 流量' },
  { id: 'assets', label: '资产' },
]

export function EvidenceHub({
  tab,
  onTab,
  lockedProject,
  evidenceRunID,
  onClearEvidenceRun,
  onOpenRun,
  onOpenFact,
}: {
  tab: EvidenceTab
  onTab: (t: EvidenceTab) => void
  /** The open project, passed through to the shared vulnerability library so the
   *  tab reads that project's slice instead of the instance-wide list. */
  lockedProject: string
  evidenceRunID?: string
  onClearEvidenceRun?: () => void
  onOpenRun?: (id: string) => void
  onOpenFact?: (id: string) => void
}) {
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-background">
      <TabBar tabs={EVIDENCE_TABS} tab={tab} onTab={onTab} ariaLabel="证据" />
      <div className="isolate min-h-0 min-w-0 flex-1 overflow-hidden">
        {tab === 'vulns' ? (
          <Vulns lockedProject={lockedProject} />
        ) : tab === 'evidence' ? (
          <EvidenceView key={evidenceRunID ?? ''} sourceRunID={evidenceRunID} onClearSourceRun={onClearEvidenceRun}
            onOpenRun={onOpenRun} onOpenFact={onOpenFact} />
        ) : tab === 'traffic' ? (
          <Traffic />
        ) : (
          <Assets />
        )}
      </div>
    </div>
  )
}
