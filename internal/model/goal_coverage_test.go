package model

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"
)

// Goal coverage is an input to the work (the surface the operator declared)
// plus an optional material/blind-spot census; none of it is a verdict. The
// fields are JSON round-trip state and every one of them is optional: a goal
// written before coverage existed must marshal without the new keys so an old
// reader sees exactly the old row.
func TestGoalCoverageScopeAndBlindSpotsJSONRoundTrip(t *testing.T) {
	at := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	goal := Goal{
		ID:        "g_cover",
		Statement: "覆盖 /admin 的匿名与登录面",
		CoverageScope: &GoalCoverage{
			Hosts:        []string{"host:10.0.0.5"},
			PathPrefixes: []string{"/admin"},
			Conditions:   []string{"auth=anonymous", "auth=token"},
			Waivers:      []string{"cell:admin-read"},
		},
		Coverage: &CoverageReceipt{
			At:         at,
			TotalKnown: true,
			Total:      2,
			Covered:    1,
			Untested:   1,
			Full:       []ReceiptItem{{Key: "cell:admin-read", Fact: "f_1", Reason: "原件校验通过"}},
			BlindSpots: []ReceiptItem{{Key: "cell:admin-write", Title: "写接口未测", Reason: "本轮只读"}},
		},
	}

	raw, err := json.Marshal(goal)
	if err != nil {
		t.Fatal(err)
	}
	var back Goal
	if err := json.Unmarshal(raw, &back); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(goal.CoverageScope, back.CoverageScope) {
		t.Fatalf("coverage scope did not round-trip: %+v", back.CoverageScope)
	}
	if back.Coverage == nil {
		t.Fatalf("receipt did not round-trip: %s", raw)
	}
	if back.Coverage.Covered != 1 || back.Coverage.Untested != 1 || !back.Coverage.At.Equal(at) {
		t.Fatalf("receipt counters/time did not round-trip: %+v", back.Coverage)
	}
	if !reflect.DeepEqual(goal.Coverage.BlindSpots, back.Coverage.BlindSpots) {
		t.Fatalf("blind spots did not round-trip: %+v", back.Coverage.BlindSpots)
	}
	if back.Coverage.BlindSpots[0].Key != "cell:admin-write" {
		t.Fatalf("receipt item key did not round-trip: %+v", back.Coverage.BlindSpots[0])
	}

	// A goal with no coverage declared must not gain empty keys on the wire.
	empty, err := json.Marshal(Goal{ID: "g_old", Statement: "旧目标"})
	if err != nil {
		t.Fatal(err)
	}
	for _, absent := range []string{"coverage_scope", "coverage_receipt", "hosts", "waivers"} {
		if strings.Contains(string(empty), absent) {
			t.Fatalf("empty goal marshalled %q: %s", absent, empty)
		}
	}
	// The receipt's new counters/lists follow the same rule.
	receipt, err := json.Marshal(CoverageReceipt{At: at})
	if err != nil {
		t.Fatal(err)
	}
	for _, absent := range []string{"covered", "untested", "blind_spots"} {
		if strings.Contains(string(receipt), absent) {
			t.Fatalf("empty receipt marshalled %q: %s", absent, receipt)
		}
	}
}

// The form is a label, not a rewrite: an empty value is the legacy row and
// reads as observation, while an unknown value is rejected at write time rather
// than silently becoming an observation.
func TestClaimFormOrDefaultAndNormalize(t *testing.T) {
	if got := (Fact{}).ClaimFormOrDefault(); got != ClaimFormObservation {
		t.Fatalf("empty form reads as %q, want observation", got)
	}
	if got := (Fact{ClaimForm: ClaimFormHypothesis}).ClaimFormOrDefault(); got != ClaimFormHypothesis {
		t.Fatalf("recorded form = %q", got)
	}
	for _, tc := range []struct{ in, want string }{
		{"", ""},
		{" Observation ", ClaimFormObservation},
		{"GENERALIZATION", ClaimFormGeneralization},
		{"hypothesis", ClaimFormHypothesis},
	} {
		got, reason := NormalizeClaimForm(tc.in)
		if reason != "" || got != tc.want {
			t.Fatalf("NormalizeClaimForm(%q) = %q, %q; want %q", tc.in, got, reason, tc.want)
		}
	}
	if got, reason := NormalizeClaimForm("guess"); reason == "" || got != "" {
		t.Fatalf("unknown form was accepted: %q, %q", got, reason)
	}
}
