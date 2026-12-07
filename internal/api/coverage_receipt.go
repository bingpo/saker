package api

// The coverage receipt written with a goal stamp.
//
// A boolean "met" says the operator or commander accepted the endpoint; it does
// not say what the acceptance rested on. This receipt records the material the
// ledger and the operator's own scope file can account for, in three buckets:
//
//   - full: facts cited by the stamp whose originals are present and verify;
//   - partial: material that exists but cannot support a conclusion (a citation
//     with no bytes, declared evidence that never settled, an original whose
//     digest no longer matches, or a clue with evidence);
//   - excluded: operator-scope stop entries that explicitly removed entities.
//
// It deliberately does not invent a denominator. The acceptance scope is prose
// in the project documents; unless someone enumerates it, the honest total is
// "unknown", and the receipt says so instead of turning the discovered subset
// into 100%. The goal's document revision and the scope document revision are
// recorded so a later reader can tell which text was accepted.
//
// When the goal itself declares a CoverageScope (hosts/prefixes/conditions), the
// receipt also carries the surface counters: Covered/Untested/Total over the
// cells the coverage projection discovered inside that range, plus the untested
// cells as BlindSpots. The denominator is still "discovered inside the declared
// range", not the whole site, and the material lists stay in place beside it.

import (
	"fmt"
	"strings"
	"time"

	"github.com/kksty/saker/internal/coverage"
	"github.com/kksty/saker/internal/model"
	"github.com/kksty/saker/internal/store"
)

// maxReceiptItems bounds one receipt list. The lists are evidence, not a dump;
// a truncated list says how many were left out and stays queryable by fact id.
const maxReceiptItems = 30

// materialReceiptNote is the honest baseline for a goal whose acceptance range
// is prose: the receipt can list material, but it cannot name a denominator.
const materialReceiptNote = "充分证据是本次盖章引用的事实；部分材料是账本中不足以支撑结论的记录；操作员排除来自 operator-scope 停止条目。验收范围是项目文档里的散文，无法枚举总量：没有数字不表示已覆盖。"

// declaredScopeReceiptNote is used iff the goal declared a CoverageScope. The
// denominator is the discovered surface inside that declared range — not every
// endpoint on the target, and not an inferred site map.
const declaredScopeReceiptNote = "充分证据是本次盖章引用的事实；部分材料是账本中不足以支撑结论的记录；操作员排除来自 operator-scope 停止条目。目标声明了覆盖范围：分母是声明范围内已发现的 surface（host × selector × 条件），不是整站全部端点；盲区是其中未测的 surface，豁免的 Key 不改变计数。"

// coverageReceipt snapshots the material buckets for one goal stamp, plus the
// surface-cell counters when the goal declared a CoverageScope.
func (s *Server) coverageReceipt(goalID string, from []string) *model.CoverageReceipt {
	r := &model.CoverageReceipt{
		At:         time.Now(),
		TotalKnown: false,
		Note:       materialReceiptNote,
	}
	if s == nil || s.Store == nil {
		return r
	}
	r.GoalRevision = s.Store.GoalRevision(goalID)
	if doc, ok := s.Store.Document(store.DocumentScope); ok {
		r.ScopeRevision = doc.Revision
	}
	db := s.Store.Snapshot()
	byFact := make(map[string]model.Fact, len(db.Facts))
	for _, f := range db.Facts {
		byFact[f.ID] = f
	}
	byEvidence := make(map[string]model.Evidence, len(db.Evidence))
	for _, e := range db.Evidence {
		byEvidence[e.ID] = e
	}

	cited := make(map[string]bool, len(from))
	for _, id := range from {
		cited[id] = true
		f, ok := byFact[id]
		if !ok {
			r.Partial = append(r.Partial, model.ReceiptItem{Fact: id, Reason: "盖章引用的事实不在当前快照里"})
			continue
		}
		if len(r.Full) < maxReceiptItems {
			r.Full = append(r.Full, model.ReceiptItem{Fact: f.ID, Title: f.Title, Reason: "原件校验通过"})
		}
	}

	for _, f := range db.Facts {
		if f.Unusable() || cited[f.ID] {
			continue
		}
		reason := partialReason(f, byEvidence)
		if reason == "" {
			continue
		}
		if len(r.Partial) >= maxReceiptItems {
			r.Partial = append(r.Partial, model.ReceiptItem{Reason: fmt.Sprintf("其余材料未逐条列出；完整清单按 /api/facts?intent=%s 查询", f.IntentID)})
			break
		}
		r.Partial = append(r.Partial, model.ReceiptItem{Fact: f.ID, Title: f.Title, Reason: reason})
	}

	if scope, err := s.readOperatorScope(); err == nil {
		for _, e := range scope.Stops() {
			if len(e.EntityRefs) == 0 {
				continue
			}
			r.Excluded = append(r.Excluded, model.ReceiptExclusion{
				ID:       e.ID,
				At:       e.At,
				Entities: append([]string(nil), e.EntityRefs...),
				Summary:  e.Summary,
			})
		}
	}
	applyDeclaredCoverage(r, db, goalID)
	return r
}

// applyDeclaredCoverage fills Covered/Untested/Total/BlindSpots when the goal
// declared a CoverageScope. With no scope the receipt stays the material census
// it was: TotalKnown=false, Total=0, and no surface counters are invented.
//
// The cells come from coverage.Build, so duplicate facts for one
// host/selector/condition are already merged into one cell: a re-observed
// endpoint does not inflate the denominator.
func applyDeclaredCoverage(r *model.CoverageReceipt, db store.DB, goalID string) {
	scope := declaredCoverageScope(db.Goals, goalID)
	if scope == nil {
		return
	}
	cells := filterCoverageCells(coverage.Build(db).Cells, scope)
	if len(cells) == 0 {
		// A declared range with no derivable surface is not "0/0 covered":
		// the ledger has not discovered an endpoint in that range yet, so the
		// honest answer stays total-unknown and the stop line has nothing to
		// judge. It must not silently pass as a fully covered scope.
		r.TotalKnown = false
		r.Note = "目标声明了覆盖范围，但账本里还没有可派生的 surface（host × selector × 条件）；总量未知，先产生带作用域的事实再收口。"
		return
	}
	tested, blind := 0, make([]coverage.Cell, 0, len(cells))
	for _, c := range cells {
		if c.Tested {
			tested++
			continue
		}
		blind = append(blind, c)
	}
	r.TotalKnown = true
	r.Covered = tested
	r.Untested = len(blind)
	r.Total = tested + len(blind)
	r.Note = declaredScopeReceiptNote
	for i, c := range blind {
		if i >= maxReceiptItems {
			r.BlindSpots = append(r.BlindSpots, model.ReceiptItem{
				Reason: fmt.Sprintf("另有 %d 个未测 surface 未逐条列出；补测或缩小声明的覆盖范围后再收口", len(blind)-maxReceiptItems),
			})
			break
		}
		r.BlindSpots = append(r.BlindSpots, model.ReceiptItem{
			Key:    c.Key,
			Title:  strings.TrimSpace(c.Host + " " + c.Selector + " " + c.Condition),
			Reason: "未测",
		})
	}
}

// declaredCoverageScope returns the scope of one goal, or nil when that goal
// declared none.
func declaredCoverageScope(goals []model.Goal, goalID string) *model.GoalCoverage {
	for i := range goals {
		if goals[i].ID == goalID {
			return goals[i].CoverageScope
		}
	}
	return nil
}

// filterCoverageCells keeps the cells inside the declared surface. Every list is
// an OR-set; the lists are ANDed. Empty means "not declared", never "match
// nothing". Matching reads recorded strings only: host with an optional
// "host:" prefix, selector prefixes, and condition labels (the scope may name
// the whole label or just its auth value).
func filterCoverageCells(cells []coverage.Cell, scope *model.GoalCoverage) []coverage.Cell {
	hosts := make(map[string]bool, len(scope.Hosts))
	for _, h := range scope.Hosts {
		hosts[normalizeHost(h)] = true
	}
	prefixes := make([]string, 0, len(scope.PathPrefixes))
	for _, p := range scope.PathPrefixes {
		if p = strings.TrimSpace(p); p != "" {
			prefixes = append(prefixes, p)
		}
	}
	conds := make([]string, 0, len(scope.Conditions))
	for _, c := range scope.Conditions {
		if c = strings.TrimSpace(c); c != "" {
			conds = append(conds, c)
		}
	}

	out := make([]coverage.Cell, 0, len(cells))
	seen := make(map[string]bool, len(cells))
	for _, c := range cells {
		// One row per cell key: a repeated observation is the same surface,
		// not a second denominator slot.
		if seen[c.Key] {
			continue
		}
		if len(hosts) > 0 && !hosts[normalizeHost(c.Host)] {
			continue
		}
		if len(prefixes) > 0 && !hasAnyPrefix(c.Selector, prefixes) {
			continue
		}
		if len(conds) > 0 && !conditionInCell(c.Condition, conds) {
			continue
		}
		seen[c.Key] = true
		out = append(out, c)
	}
	return out
}

func normalizeHost(h string) string {
	h = strings.TrimSpace(h)
	return strings.TrimSpace(strings.TrimPrefix(h, "host:"))
}

func hasAnyPrefix(selector string, prefixes []string) bool {
	for _, p := range prefixes {
		if strings.HasPrefix(selector, p) {
			return true
		}
	}
	return false
}

// conditionInCell matches the recorded condition label against a declared
// condition. The scope may spell the label exactly ("auth=anonymous") or only
// its auth value ("anonymous"); no other interpretation is invented.
func conditionInCell(label string, wanted []string) bool {
	for _, w := range wanted {
		if label == w || strings.Contains(label, w) {
			return true
		}
	}
	return false
}

// partialReason says why one fact is only partial material, or "" when it is
// not material this receipt classifies. It reads recorded fields only: the
// declared citations, the pending declaration list, and the evidence rows.
func partialReason(f model.Fact, byEvidence map[string]model.Evidence) string {
	if len(f.EvidenceIDs) == 0 {
		if len(f.PendingEvidence) > 0 {
			return "声明了原件但尚未入账"
		}
		if len(f.Refs) > 0 {
			return "只有引用，没有可核对的原件"
		}
		return ""
	}
	for _, id := range f.EvidenceIDs {
		e, ok := byEvidence[id]
		if !ok {
			return "引用的证据行不在账本里"
		}
		if !store.EvidenceVerifiable(e) {
			return "原件没有保全摘要，不能复核"
		}
	}
	if !model.ReviewableKind(f.Kind) {
		// A clue with a verified original is still a clue: material to read,
		// not a conclusion the goal can rest on.
		return "线索（" + f.Kind + "），不是结论"
	}
	return ""
}
