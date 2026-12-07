package store

import (
	"testing"

	"github.com/kksty/saker/internal/model"
)

// A coverage scope is recorded as written after trimming blanks and exact
// duplicates; an all-empty scope clears the field instead of storing a filter
// that matches nothing (empty means "not declared"). A path prefix that is not
// an address prefix is refused rather than silently kept as prose that will
// never match a selector.
func TestSetGoalCoverageScopeNormalizesAndClears(t *testing.T) {
	s := open(t)
	g, err := s.AddGoal(model.Goal{Statement: "goal"})
	if err != nil {
		t.Fatal(err)
	}
	saved, err := s.SetGoalCoverageScope(g.ID, &model.GoalCoverage{
		Hosts:        []string{" 10.0.0.5 ", "", "10.0.0.5"},
		PathPrefixes: []string{"/web/", " /web/ ", ""},
		Conditions:   []string{"auth=anonymous", "auth=anonymous"},
		Waivers:      []string{" cell:b ", "cell:b"},
	})
	if err != nil {
		t.Fatal(err)
	}
	want := &model.GoalCoverage{
		Hosts:        []string{"10.0.0.5"},
		PathPrefixes: []string{"/web/"},
		Conditions:   []string{"auth=anonymous"},
		Waivers:      []string{"cell:b"},
	}
	if saved.CoverageScope == nil {
		t.Fatalf("scope not saved: %+v", saved)
	}
	if got := saved.CoverageScope; len(got.Hosts) != 1 || got.Hosts[0] != want.Hosts[0] ||
		len(got.PathPrefixes) != 1 || got.PathPrefixes[0] != want.PathPrefixes[0] ||
		len(got.Conditions) != 1 || got.Conditions[0] != want.Conditions[0] ||
		len(got.Waivers) != 1 || got.Waivers[0] != want.Waivers[0] {
		t.Fatalf("scope = %+v, want %+v", got, want)
	}
	// The saved scope survives the read path too.
	if read := s.Goals()[0]; read.CoverageScope == nil || read.CoverageScope.Waivers[0] != "cell:b" {
		t.Fatalf("stored scope not readable: %+v", read.CoverageScope)
	}

	// Prose in a prefix field is refused and leaves the saved scope untouched.
	if _, err := s.SetGoalCoverageScope(g.ID, &model.GoalCoverage{PathPrefixes: []string{"web 模块"}}); err == nil {
		t.Fatal("a non-address path prefix was accepted")
	}
	if read := s.Goals()[0].CoverageScope; read == nil || read.PathPrefixes[0] != "/web/" {
		t.Fatalf("failed write changed the stored scope: %+v", read)
	}

	// An empty scope is the same as not declaring one.
	if _, err := s.SetGoalCoverageScope(g.ID, &model.GoalCoverage{Hosts: []string{" ", ""}}); err != nil {
		t.Fatal(err)
	}
	if read := s.Goals()[0].CoverageScope; read != nil {
		t.Fatalf("empty scope was stored instead of cleared: %+v", read)
	}
	if _, err := s.SetGoalCoverageScope(g.ID, nil); err != nil {
		t.Fatal(err)
	}
	if read := s.Goals()[0].CoverageScope; read != nil {
		t.Fatalf("nil scope did not clear: %+v", read)
	}
	if _, err := s.SetGoalCoverageScope("g_missing", &model.GoalCoverage{Hosts: []string{"h"}}); err == nil {
		t.Fatal("unknown goal accepted a scope")
	}
}
