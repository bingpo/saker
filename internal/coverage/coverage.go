// Package coverage projects the ledger's recorded facts and evidence into the
// host x selector x condition cells that were observed. It is a read-time
// projection: it writes nothing, mutates no ledger row, and reads only the
// structured fields already recorded (scope, entity ref, result tag, evidence
// conditions). Prose is never parsed.
//
// A cell is Tested only when a fact for it carries both a result and evidence.
// Conditions that were seen on a selector but never got that pairing are kept
// as Tested=false cells, so "the anonymous path was tested, the token path was
// only discovered" stays visible instead of collapsing into one tested route.
// Board/frontier, stamp receipts and the universal stop line can consume this
// as "what has a result" and "what was discovered but not tested".
package coverage

import (
	"sort"
	"strings"
	"time"

	"github.com/kksty/saker/internal/model"
	"github.com/kksty/saker/internal/store"
)

// Cell is one host x selector x condition slot accumulated from facts.
type Cell struct {
	// Key is stable across rebuilds and human-copyable for waivers:
	// host|selectorKind|selector|condition.
	Key            string    `json:"key"`
	Host           string    `json:"host"`
	SelectorKind   string    `json:"selector_kind"`
	Selector       string    `json:"selector"`
	Condition      string    `json:"condition,omitempty"`
	ConditionKnown bool      `json:"condition_known"`
	Result         string    `json:"result,omitempty"`
	Tested         bool      `json:"tested"`
	Fact           string    `json:"fact,omitempty"`
	EvidenceIDs    []string  `json:"evidence_ids,omitempty"`
	LastSeen       time.Time `json:"last_seen"`
}

// Coverage is the whole derived cell set plus the summary board wants to carry.
type Coverage struct {
	Cells      []Cell         `json:"cells"`
	Tested     int            `json:"tested"`
	Untested   int            `json:"untested"`
	BlindSpots []Cell         `json:"blind_spots"`
	Hosts      []HostCoverage `json:"hosts"`
}

// HostCoverage is the per-host summary. Selectors counts distinct selector
// values (a host cell's selector is the host itself).
type HostCoverage struct {
	Host      string `json:"host"`
	Tested    int    `json:"tested"`
	Untested  int    `json:"untested"`
	Selectors int    `json:"selectors"`
}

// Build derives cells from db.Facts and db.Evidence. Withdrawn facts are audit
// material and contribute nothing. Facts with nil applies_to never produce an
// endpoint/prefix cell; when their entity_ref is host:<h> they can still
// produce the separate host cell (selectorKind=host, selector=<h>).
func Build(db store.DB) Coverage {
	conditionsByEvidence := make(map[string]*model.EvidenceConditions, len(db.Evidence))
	for i := range db.Evidence {
		e := &db.Evidence[i]
		conditionsByEvidence[e.ID] = e.Conditions
	}

	// Group facts by host x selector first: an observed condition becomes an
	// untested cell only for the selector it was actually observed on.
	type selectorKey struct {
		host     string
		kind     string
		selector string
	}
	groups := make(map[selectorKey][]observedFact)
	for _, f := range db.Facts {
		if f.Withdrawn() {
			continue
		}
		host := hostOf(f.EntityRef)
		kind, selector, ok := selectorOf(f, host)
		if !ok {
			continue
		}
		k := selectorKey{host: host, kind: kind, selector: selector}
		conditions := conditionLabels(f.EvidenceIDs, conditionsByEvidence)
		groups[k] = append(groups[k], observedFact{
			fact:       f,
			conditions: conditions,
			tested:     claimCountsAsTested(f, conditions),
			at:         seenAt(f),
		})
	}

	var cells []Cell
	for k, facts := range groups {
		// One cell per distinct condition label. A fact with no recorded
		// condition contributes the single unknown-condition cell ("").
		byCondition := make(map[string][]observedFact)
		for _, of := range facts {
			for _, cond := range of.conditions {
				byCondition[cond] = append(byCondition[cond], of)
			}
		}
		for cond, contributors := range byCondition {
			cells = append(cells, mergeCell(k.host, k.kind, k.selector, cond, contributors))
		}
	}
	sortCells(cells)

	cov := Coverage{Cells: cells}
	for _, c := range cells {
		if c.Tested {
			cov.Tested++
			continue
		}
		cov.Untested++
		cov.BlindSpots = append(cov.BlindSpots, c)
	}
	// Cells are already sorted by Host/Selector/Condition, so the appended
	// blind spots keep the required stable order.
	sortCells(cov.BlindSpots)

	type hostAgg struct {
		tested    int
		untested  int
		selectors map[string]bool
	}
	byHost := make(map[string]*hostAgg)
	for _, c := range cells {
		h := byHost[c.Host]
		if h == nil {
			h = &hostAgg{selectors: make(map[string]bool)}
			byHost[c.Host] = h
		}
		if c.Tested {
			h.tested++
		} else {
			h.untested++
		}
		h.selectors[c.Selector] = true
	}
	hosts := make([]string, 0, len(byHost))
	for h := range byHost {
		hosts = append(hosts, h)
	}
	sort.Strings(hosts)
	for _, h := range hosts {
		agg := byHost[h]
		cov.Hosts = append(cov.Hosts, HostCoverage{
			Host:      h,
			Tested:    agg.tested,
			Untested:  agg.untested,
			Selectors: len(agg.selectors),
		})
	}
	return cov
}

// claimCountsAsTested is the one rule that turns a recorded fact into a
// tested coverage cell. A result plus an original is necessary but not
// sufficient: a hypothesis is not a test, and a generalization is only a test
// when its evidence enumerates at least two distinct conditions. "This route
// is inaccessible" backed by one anonymous 403 is an over-generalization, so
// it stays a blind spot and a labelled 泛化（未枚举）, never a covered cell.
func claimCountsAsTested(f model.Fact, conditions []string) bool {
	if f.Result() == "" || len(f.EvidenceIDs) == 0 {
		return false
	}
	switch f.ClaimFormOrDefault() {
	case model.ClaimFormHypothesis:
		return false
	case model.ClaimFormGeneralization:
		distinct := 0
		for _, c := range conditions {
			if strings.TrimSpace(c) != "" {
				distinct++
			}
		}
		return distinct >= 2
	default:
		return true
	}
}

// observedFact is one live fact as seen from one selector group.
type observedFact struct {
	fact       model.Fact
	conditions []string // distinct labels, or [""] when none was recorded
	tested     bool
	at         time.Time
}

// mergeCell folds every fact that contributed to the same cell key. A tested
// fact wins over an untested one; among equals the most recent fact supplies
// Fact/Result/LastSeen (fact id breaks exact timestamp ties so output is
// deterministic). Evidence ids are the union over all contributors, sorted.
func mergeCell(host, kind, selector, cond string, contributors []observedFact) Cell {
	best := contributors[0]
	tested := false
	for _, of := range contributors {
		if of.tested {
			tested = true
		}
		if preferFact(of, best) {
			best = of
		}
	}

	seen := make(map[string]bool)
	var ids []string
	for _, of := range contributors {
		for _, id := range of.fact.EvidenceIDs {
			if id == "" || seen[id] {
				continue
			}
			seen[id] = true
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)

	return Cell{
		Key:            cellKey(host, kind, selector, cond),
		Host:           host,
		SelectorKind:   kind,
		Selector:       selector,
		Condition:      cond,
		ConditionKnown: cond != "",
		Result:         best.fact.Result(),
		Tested:         tested,
		Fact:           best.fact.ID,
		EvidenceIDs:    ids,
		LastSeen:       best.at,
	}
}

// preferFact reports whether a should supply the merged Fact/LastSeen. The
// ordering is: tested first, then the later observation, then the smaller fact
// id for determinism.
func preferFact(a, b observedFact) bool {
	if a.tested != b.tested {
		return a.tested
	}
	if !a.at.Equal(b.at) {
		return a.at.After(b.at)
	}
	return a.fact.ID < b.fact.ID
}

func cellKey(host, kind, selector, cond string) string {
	// Readable and copyable: a waiver is typed/pasted by a human from the
	// coverage panel, so the key cannot contain NUL or other invisible bytes.
	// '|' is not used by host identities, scope paths or condition labels.
	return host + "|" + kind + "|" + selector + "|" + cond
}

// hostOf takes the host identity recorded in entity_ref. Anything without the
// "host:" prefix leaves the host unknown (""), never inferred from prose or
// from another entity kind.
func hostOf(ref string) string {
	ref = strings.TrimSpace(ref)
	if !strings.HasPrefix(ref, "host:") {
		return ""
	}
	return strings.TrimSpace(strings.TrimPrefix(ref, "host:"))
}

// selectorOf maps a fact to the selector it tested. Nil applies_to is not an
// endpoint: a host-level legacy fact may only become a host cell. A host cell
// needs a recorded host identity; it never substitutes the scope value for the
// host, because Host is defined from entity_ref only.
func selectorOf(f model.Fact, host string) (kind, selector string, ok bool) {
	if f.AppliesTo == nil {
		if host == "" {
			return "", "", false
		}
		return model.ScopeHost, host, true
	}
	scopeKind := strings.ToLower(strings.TrimSpace(f.AppliesTo.Kind))
	switch scopeKind {
	case model.ScopeEndpoint, model.ScopePrefix:
		value := f.AppliesTo.Value
		if strings.TrimSpace(value) == "" {
			return "", "", false
		}
		return scopeKind, value, true
	case model.ScopeHost:
		if host == "" {
			return "", "", false
		}
		return model.ScopeHost, host, true
	default:
		return "", "", false
	}
}

// conditionLabels returns the distinct condition labels of the evidence a fact
// cites. Missing evidence rows and empty labels record no condition, so a fact
// with none contributes exactly one unknown-condition slot (""). A fact with
// several different labels contributes one cell per label.
func conditionLabels(evidenceIDs []string, byID map[string]*model.EvidenceConditions) []string {
	seen := make(map[string]bool, len(evidenceIDs))
	labels := make([]string, 0, len(evidenceIDs))
	for _, id := range evidenceIDs {
		cond := byID[id]
		label := cond.Label()
		if label == "" || seen[label] {
			continue
		}
		seen[label] = true
		labels = append(labels, label)
	}
	if len(labels) == 0 {
		return []string{""}
	}
	return labels
}

// seenAt is the fact's observed time when recorded, else its created time.
func seenAt(f model.Fact) time.Time {
	if f.ObservedAt != nil {
		return *f.ObservedAt
	}
	return f.CreatedAt
}

// sortCells orders cells by host, selector, condition, then kind and key so
// every rebuild produces the same list.
func sortCells(cells []Cell) {
	sort.SliceStable(cells, func(i, j int) bool {
		a, b := cells[i], cells[j]
		if a.Host != b.Host {
			return a.Host < b.Host
		}
		if a.Selector != b.Selector {
			return a.Selector < b.Selector
		}
		if a.Condition != b.Condition {
			return a.Condition < b.Condition
		}
		if a.SelectorKind != b.SelectorKind {
			return a.SelectorKind < b.SelectorKind
		}
		return a.Key < b.Key
	})
}
