package store

import (
	"cmp"
	"container/heap"
	"slices"

	"github.com/kksty/saker/internal/model"
)

type EvidenceQuery struct {
	IntentID   string
	RunID      string
	Referenced *bool
	After      string
	Limit      int
}

type EvidencePage struct {
	Evidence   []model.Evidence `json:"evidence"`
	Total      int              `json:"total"`
	TotalBytes int64            `json:"total_bytes"`
	NextCursor string           `json:"next_cursor,omitempty"`
}

// EvidenceFactIDs returns, for every evidence id, the ids of the facts whose
// EvidenceIDs name it. It is the reverse index the evidence list needs to show
// "which claim does this original support"; it is derived on read, never stored,
// so a fact correction or withdrawal changes the answer without a migration.
func (s *Store) EvidenceFactIDs() map[string][]string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := map[string][]string{}
	for _, f := range s.db.Facts {
		for _, id := range f.EvidenceIDs {
			if id == "" {
				continue
			}
			out[id] = append(out[id], f.ID)
		}
	}
	for id := range out {
		// A declaration may cite the same file twice; the reverse index is a set,
		// not a repeat count (a duplicate id would also duplicate React keys in
		// the console's fact column).
		slices.Sort(out[id])
		out[id] = slices.Compact(out[id])
	}
	return out
}

// EvidencePage reads evidence and the current fact references under one ledger
// lock. The cursor identifies the last row's sort position even if a later
// fact update changes whether that row matches the filter.
func (s *Store) EvidencePage(q EvidenceQuery) (EvidencePage, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	var after model.Evidence
	if q.After != "" {
		index := slices.IndexFunc(s.db.Evidence, func(e model.Evidence) bool { return e.ID == q.After })
		if index < 0 {
			return EvidencePage{}, false
		}
		after = s.db.Evidence[index]
	}

	references := make(map[string]bool)
	if q.Referenced != nil {
		for _, fact := range s.db.Facts {
			for _, id := range fact.EvidenceIDs {
				references[id] = true
			}
		}
	}

	page := EvidencePage{Evidence: []model.Evidence{}}
	var candidates evidencePageHeap
	hasMore := false
	for _, e := range s.db.Evidence {
		if (q.IntentID != "" && e.IntentID != q.IntentID) ||
			(q.RunID != "" && e.RunID != q.RunID) ||
			(q.Referenced != nil && references[e.ID] != *q.Referenced) {
			continue
		}
		page.Total++
		page.TotalBytes += e.Size
		if q.After != "" && compareEvidence(e, after) <= 0 {
			continue
		}
		if q.Limit <= 0 {
			page.Evidence = append(page.Evidence, e)
			continue
		}
		if len(candidates) < q.Limit {
			heap.Push(&candidates, e)
			continue
		}
		hasMore = true
		if compareEvidence(e, candidates[0]) < 0 {
			candidates[0] = e
			heap.Fix(&candidates, 0)
		}
	}
	if len(candidates) > 0 {
		page.Evidence = candidates
	}
	slices.SortFunc(page.Evidence, compareEvidence)
	if hasMore {
		page.NextCursor = page.Evidence[len(page.Evidence)-1].ID
	}
	return page, true
}

// Hold only one page while scanning. The least preferred row sits at the
// root, so replacing it cannot disturb the ledger order or the page cursor.
type evidencePageHeap []model.Evidence

func (h evidencePageHeap) Len() int { return len(h) }
func (h evidencePageHeap) Less(i, j int) bool {
	return compareEvidence(h[i], h[j]) > 0
}
func (h evidencePageHeap) Swap(i, j int) { h[i], h[j] = h[j], h[i] }
func (h *evidencePageHeap) Push(row any) { *h = append(*h, row.(model.Evidence)) }
func (h *evidencePageHeap) Pop() any {
	rows := *h
	last := len(rows) - 1
	row := rows[last]
	rows[last] = model.Evidence{}
	*h = rows[:last]
	return row
}

func compareEvidence(a, b model.Evidence) int {
	if order := b.CreatedAt.Compare(a.CreatedAt); order != 0 {
		return order
	}
	return cmp.Compare(a.ID, b.ID)
}
