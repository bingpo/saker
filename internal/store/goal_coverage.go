package store

import (
	"fmt"
	"strings"

	"github.com/kksty/saker/internal/model"
)

// SetGoalCoverageScope records the acceptance surface a goal declared, or
// clears it when the scope is empty. The scope is an input to the work, not a
// verdict: it says which hosts/path prefixes/conditions the operator expects to
// be covered, and which discovered surface cells (ReceiptItem.Key values) the
// operator explicitly excused. Nothing here decides whether the goal is met.
//
// The write normalises recorded strings only: blank entries are dropped and
// exact duplicates keep their first position. It never parses prose into a
// surface. Path prefixes are address prefixes, so a value that does not start
// with "/" is refused instead of being silently kept as a non-matching filter.
// An empty or all-blank scope clears the field (nil), because an empty list
// means "not declared", not "cover nothing".
func (s *Store) SetGoalCoverageScope(id string, scope *model.GoalCoverage) (model.Goal, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	clean, err := normalizeGoalCoverage(scope)
	if err != nil {
		return model.Goal{}, err
	}
	for i := range s.db.Goals {
		g := &s.db.Goals[i]
		if g.ID != id {
			continue
		}
		g.CoverageScope = clean
		if err := s.flush("goal"); err != nil {
			return model.Goal{}, err
		}
		return markGoalReceipt(detachGoal(*g), s.db.Facts), nil
	}
	return model.Goal{}, fmt.Errorf("goal %s not found", id)
}

// NormalizeGoalCoverage is the exported write-time normaliser for a declared
// acceptance surface. Callers that build a Goal row (the create path) use it
// before AddGoal so an invalid prefix cannot be stored even briefly.
func NormalizeGoalCoverage(scope *model.GoalCoverage) (*model.GoalCoverage, error) {
	return normalizeGoalCoverage(scope)
}

// normalizeGoalCoverage trims and de-duplicates every list, validates path
// prefixes, and folds an all-empty scope to nil (the stored "not declared"
// shape). Order is preserved: the first spelling wins, so a rewrite does not
// reshuffle a scope that the operator reads back.
func normalizeGoalCoverage(scope *model.GoalCoverage) (*model.GoalCoverage, error) {
	if scope == nil {
		return nil, nil
	}
	out := &model.GoalCoverage{
		Hosts:        cleanCoverageList(scope.Hosts),
		PathPrefixes: cleanCoverageList(scope.PathPrefixes),
		Conditions:   cleanCoverageList(scope.Conditions),
		Waivers:      cleanCoverageList(scope.Waivers),
	}
	for _, p := range out.PathPrefixes {
		if !strings.HasPrefix(p, "/") {
			return nil, fmt.Errorf("覆盖范围的 path_prefixes 必须以 / 开头（得到 %q）", p)
		}
	}
	if len(out.Hosts)+len(out.PathPrefixes)+len(out.Conditions)+len(out.Waivers) == 0 {
		return nil, nil
	}
	return out, nil
}

func cleanCoverageList(in []string) []string {
	if len(in) == 0 {
		return nil
	}
	seen := make(map[string]bool, len(in))
	out := make([]string, 0, len(in))
	for _, v := range in {
		v = strings.TrimSpace(v)
		if v == "" || seen[v] {
			continue
		}
		seen[v] = true
		out = append(out, v)
	}
	if len(out) == 0 {
		return nil
	}
	return out
}
