package coverage_test

import (
	"reflect"
	"testing"
	"time"

	"github.com/kksty/saker/internal/coverage"
	"github.com/kksty/saker/internal/model"
	"github.com/kksty/saker/internal/store"
)

func endpoint(value string) *model.FactScope {
	return &model.FactScope{Kind: model.ScopeEndpoint, Value: value}
}

func ptrTime(t time.Time) *time.Time { return &t }

func conditions(auth, principal string) *model.EvidenceConditions {
	return &model.EvidenceConditions{Auth: auth, Principal: principal}
}

// cellWithCondition returns the single cell for cond, failing when absent.
func cellWithCondition(t *testing.T, cov coverage.Coverage, cond string) coverage.Cell {
	t.Helper()
	for _, c := range cov.Cells {
		if c.Condition == cond {
			return c
		}
	}
	t.Fatalf("no cell with condition %q in %+v", cond, cov.Cells)
	return coverage.Cell{}
}

// TestBuildThreeRoutesOneTested reproduces the basic "3 routes, 1 tested"
// surface: one endpoint has a result plus evidence, two only have a recorded
// scope and no result. If an untested fact silently disappeared, Untested
// would be 0 and the two blind spots would be invisible to the board.
func TestBuildThreeRoutesOneTested(t *testing.T) {
	seen := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-anon", Conditions: conditions(model.AuthAnonymous, "")},
		},
		Facts: []model.Fact{
			{
				ID:          "f-tested",
				EntityRef:   "host:10.0.0.5",
				AppliesTo:   endpoint("/web/a"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-anon"},
				ObservedAt:  ptrTime(seen),
				CreatedAt:   seen.Add(-time.Hour),
			},
			{
				ID:        "f-scope-b",
				EntityRef: "host:10.0.0.5",
				AppliesTo: endpoint("/web/b"),
				CreatedAt: seen.Add(-2 * time.Hour),
			},
			{
				ID:        "f-scope-c",
				EntityRef: "host:10.0.0.5",
				AppliesTo: endpoint("/web/c"),
				CreatedAt: seen.Add(-3 * time.Hour),
			},
		},
	}

	cov := coverage.Build(db)

	if cov.Tested != 1 || cov.Untested != 2 {
		t.Fatalf("Tested/Untested = %d/%d, want 1/2", cov.Tested, cov.Untested)
	}
	if len(cov.Cells) != 3 {
		t.Fatalf("len(Cells) = %d, want 3", len(cov.Cells))
	}
	if len(cov.BlindSpots) != 2 {
		t.Fatalf("len(BlindSpots) = %d, want 2", len(cov.BlindSpots))
	}
	if cov.BlindSpots[0].Selector != "/web/b" || cov.BlindSpots[1].Selector != "/web/c" {
		t.Fatalf("BlindSpots order = %q, %q, want /web/b, /web/c",
			cov.BlindSpots[0].Selector, cov.BlindSpots[1].Selector)
	}

	tested := cellWithCondition(t, cov, "auth=anonymous")
	if !tested.Tested || tested.Result != "denied" || tested.Fact != "f-tested" {
		t.Fatalf("anonymous cell = %+v, want tested denied from f-tested", tested)
	}
	if !tested.LastSeen.Equal(seen) {
		t.Fatalf("LastSeen = %v, want observed_at %v", tested.LastSeen, seen)
	}
	if got := tested.Key; got != "10.0.0.5|endpoint|/web/a|auth=anonymous" {
		t.Fatalf("Key = %q, want stable host/kind/selector/condition key", got)
	}

	for _, c := range cov.BlindSpots {
		if c.Tested {
			t.Fatalf("blind spot %+v is Tested", c)
		}
		if c.Result != "" {
			t.Fatalf("unexpected result on blind spot %+v", c)
		}
		if c.ConditionKnown {
			t.Fatalf("blind spot %+v invented a known condition", c)
		}
	}

	if len(cov.Hosts) != 1 {
		t.Fatalf("len(Hosts) = %d, want 1", len(cov.Hosts))
	}
	if got := cov.Hosts[0]; got.Host != "10.0.0.5" || got.Tested != 1 || got.Untested != 2 || got.Selectors != 3 {
		t.Fatalf("host summary = %+v, want 10.0.0.5 1/2/3", got)
	}
}

// TestUntestedConditionIsBlindSpot covers the "anonymous tested, token only
// observed" gap: the token condition appears in the evidence of a fact that has
// no result. The token cell must be Untested and in BlindSpots; treating the
// whole selector as tested would hide the credential gap.
func TestUntestedConditionIsBlindSpot(t *testing.T) {
	seen := time.Date(2026, 12, 7, 11, 0, 0, 0, time.UTC)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-anon", Conditions: conditions(model.AuthAnonymous, "")},
			{ID: "e-token", Conditions: conditions(model.AuthToken, "alice")},
		},
		Facts: []model.Fact{
			{
				ID:          "f-anon",
				EntityRef:   "host:api.example.test",
				AppliesTo:   endpoint("/api/users"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-anon"},
				CreatedAt:   seen,
			},
			{
				ID:          "f-token-observed",
				EntityRef:   "host:api.example.test",
				AppliesTo:   endpoint("/api/users"),
				EvidenceIDs: []string{"e-token"},
				CreatedAt:   seen.Add(time.Minute),
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 2 || cov.Tested != 1 || cov.Untested != 1 {
		t.Fatalf("cells/tested/untested = %d/%d/%d, want 2/1/1",
			len(cov.Cells), cov.Tested, cov.Untested)
	}
	anon := cellWithCondition(t, cov, "auth=anonymous")
	if !anon.Tested {
		t.Fatalf("anonymous cell not tested: %+v", anon)
	}
	token := cellWithCondition(t, cov, "auth=token principal=alice")
	if token.Tested {
		t.Fatalf("token cell tested without a token result: %+v", token)
	}
	if token.Fact != "f-token-observed" || token.ConditionKnown != true {
		t.Fatalf("token cell = %+v, want observed untested condition from f-token-observed", token)
	}
	if len(cov.BlindSpots) != 1 || cov.BlindSpots[0].Condition != token.Condition {
		t.Fatalf("BlindSpots = %+v, want only the token condition", cov.BlindSpots)
	}
}

// TestLegacyFactWithoutAppliesToIsNotEndpoint is the boundary for facts written
// before applies_to existed: no endpoint/prefix cell may be invented, and the
// recorded host identity must not be reinterpreted as a path selector. A host
// cell is allowed; that is the only selector kind such a fact may produce.
func TestLegacyFactWithoutAppliesToIsNotEndpoint(t *testing.T) {
	db := store.DB{
		Facts: []model.Fact{
			{
				ID:        "f-legacy",
				Kind:      "host",
				EntityRef: "host:10.0.0.9",
				Title:     "host discovered",
				CreatedAt: time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC),
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 1 {
		t.Fatalf("len(Cells) = %d, want one host cell: %+v", len(cov.Cells), cov.Cells)
	}
	c := cov.Cells[0]
	if c.SelectorKind != model.ScopeHost || c.Selector != "10.0.0.9" || c.Host != "10.0.0.9" {
		t.Fatalf("legacy cell = %+v, want host selector 10.0.0.9", c)
	}
	for _, got := range cov.Cells {
		if got.SelectorKind == model.ScopeEndpoint || got.SelectorKind == model.ScopePrefix {
			t.Fatalf("legacy fact produced a %s cell: %+v", got.SelectorKind, got)
		}
	}
	if c.Tested || cov.Tested != 0 || cov.Untested != 1 {
		t.Fatalf("legacy host cell counted as tested: %+v", cov)
	}
}

// TestWithdrawnFactExcluded makes sure withdrawal is audit material, not
// coverage: the withdrawn route would otherwise keep a tested cell alive after
// its author retracted the claim.
func TestWithdrawnFactExcluded(t *testing.T) {
	seen := time.Date(2026, 12, 7, 13, 0, 0, 0, time.UTC)
	retracted := seen.Add(time.Hour)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-gone", Conditions: conditions(model.AuthAnonymous, "")},
			{ID: "e-live", Conditions: conditions(model.AuthAnonymous, "")},
		},
		Facts: []model.Fact{
			{
				ID:          "f-withdrawn",
				EntityRef:   "host:10.0.0.1",
				AppliesTo:   endpoint("/gone"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-gone"},
				RetractedAt: &retracted,
				CreatedAt:   seen,
			},
			{
				ID:          "f-live",
				EntityRef:   "host:10.0.0.1",
				AppliesTo:   endpoint("/live"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-live"},
				CreatedAt:   seen.Add(time.Minute),
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 1 || cov.Cells[0].Selector != "/live" {
		t.Fatalf("Cells = %+v, want only /live", cov.Cells)
	}
	if cov.Tested != 1 || cov.Untested != 0 {
		t.Fatalf("Tested/Untested = %d/%d, want 1/0", cov.Tested, cov.Untested)
	}
	for _, c := range cov.Cells {
		if c.Fact == "f-withdrawn" {
			t.Fatalf("withdrawn fact supports cell %+v", c)
		}
	}
}

// TestSameCellFactsMergeOnce reproduces duplicate counting: two facts on the
// same host x selector x condition are one cell, their evidence is the sorted
// union, and the newest tested fact supplies Fact/Result/LastSeen. A per-fact
// count would report Tested=2 for one tested route.
func TestSameCellFactsMergeOnce(t *testing.T) {
	t1 := time.Date(2026, 12, 7, 14, 0, 0, 0, time.UTC)
	t2 := t1.Add(time.Hour)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-1", Conditions: conditions(model.AuthAnonymous, "")},
			{ID: "e-2", Conditions: conditions(model.AuthAnonymous, "")},
		},
		Facts: []model.Fact{
			{
				ID:          "f-1",
				EntityRef:   "host:10.0.0.2",
				AppliesTo:   endpoint("/same"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-1"},
				ObservedAt:  ptrTime(t1),
			},
			{
				ID:          "f-2",
				EntityRef:   "host:10.0.0.2",
				AppliesTo:   endpoint("/same"),
				Tags:        []string{"result:blocked"},
				EvidenceIDs: []string{"e-2", "e-1"},
				ObservedAt:  ptrTime(t2),
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 1 || cov.Tested != 1 || cov.Untested != 0 {
		t.Fatalf("cells/tested/untested = %d/%d/%d, want 1/1/0: %+v",
			len(cov.Cells), cov.Tested, cov.Untested, cov.Cells)
	}
	c := cov.Cells[0]
	if c.Fact != "f-2" || c.Result != "blocked" || !c.LastSeen.Equal(t2) {
		t.Fatalf("merged cell = %+v, want newest tested fact f-2 / blocked", c)
	}
	if want := []string{"e-1", "e-2"}; !reflect.DeepEqual(c.EvidenceIDs, want) {
		t.Fatalf("EvidenceIDs = %v, want sorted union %v", c.EvidenceIDs, want)
	}
}

// TestTestedFactWinsOverNewerUntestedFact pins the merge precedence: an older
// fact that actually has a result and evidence must not be replaced by a newer
// observation of the same cell that has no result (which would turn a tested
// cell into a blind spot). Evidence still unions from both.
func TestTestedFactWinsOverNewerUntestedFact(t *testing.T) {
	older := time.Date(2026, 12, 7, 15, 0, 0, 0, time.UTC)
	newer := older.Add(time.Hour)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-old", Conditions: conditions(model.AuthAnonymous, "")},
			{ID: "e-new", Conditions: conditions(model.AuthAnonymous, "")},
		},
		Facts: []model.Fact{
			{
				ID:          "f-tested",
				EntityRef:   "host:10.0.0.3",
				AppliesTo:   endpoint("/keep"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-old"},
				ObservedAt:  ptrTime(older),
			},
			{
				ID:          "f-newer",
				EntityRef:   "host:10.0.0.3",
				AppliesTo:   endpoint("/keep"),
				EvidenceIDs: []string{"e-new"},
				ObservedAt:  ptrTime(newer),
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 1 {
		t.Fatalf("len(Cells) = %d, want 1", len(cov.Cells))
	}
	c := cov.Cells[0]
	if !c.Tested || c.Fact != "f-tested" || c.Result != "denied" || !c.LastSeen.Equal(older) {
		t.Fatalf("cell = %+v, want tested older fact f-tested", c)
	}
	if want := []string{"e-new", "e-old"}; !reflect.DeepEqual(c.EvidenceIDs, want) {
		t.Fatalf("EvidenceIDs = %v, want sorted union %v", c.EvidenceIDs, want)
	}
}

// TestBlindSpotsSortedAcrossHosts pins the stable order board/frontier relies
// on: host, then selector, then condition, including the unknown condition.
func TestBlindSpotsSortedAcrossHosts(t *testing.T) {
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-token", Conditions: conditions(model.AuthToken, "")},
		},
		Facts: []model.Fact{
			{ID: "f-b2", EntityRef: "host:b", AppliesTo: endpoint("/z"), CreatedAt: time.Unix(3, 0)},
			{ID: "f-b1", EntityRef: "host:b", AppliesTo: endpoint("/a"), CreatedAt: time.Unix(2, 0)},
			{
				ID:          "f-a1-token",
				EntityRef:   "host:a",
				AppliesTo:   endpoint("/m"),
				EvidenceIDs: []string{"e-token"},
				CreatedAt:   time.Unix(1, 0),
			},
			{ID: "f-a1-unknown", EntityRef: "host:a", AppliesTo: endpoint("/m"), CreatedAt: time.Unix(1, 0)},
		},
	}

	cov := coverage.Build(db)

	type wantCell struct{ host, selector, condition string }
	want := []wantCell{
		{"a", "/m", ""},
		{"a", "/m", "auth=token"},
		{"b", "/a", ""},
		{"b", "/z", ""},
	}
	if len(cov.BlindSpots) != len(want) {
		t.Fatalf("len(BlindSpots) = %d, want %d: %+v", len(cov.BlindSpots), len(want), cov.BlindSpots)
	}
	for i, w := range want {
		got := cov.BlindSpots[i]
		if got.Host != w.host || got.Selector != w.selector || got.Condition != w.condition {
			t.Fatalf("BlindSpots[%d] = %s/%s/%q, want %s/%s/%q",
				i, got.Host, got.Selector, got.Condition, w.host, w.selector, w.condition)
		}
	}
	if cov.BlindSpots[0].ConditionKnown {
		t.Fatalf("unknown condition cell marked known: %+v", cov.BlindSpots[0])
	}
}

// TestSameFactMultipleConditionsEachCell pins rule 3: distinct evidence
// conditions on one fact are separate cells, not one merged condition. Dropping
// the second label would make the token path disappear from the cell set.
func TestSameFactMultipleConditionsEachCell(t *testing.T) {
	seen := time.Date(2026, 12, 7, 16, 0, 0, 0, time.UTC)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-anon", Conditions: conditions(model.AuthAnonymous, "")},
			{ID: "e-role", Conditions: conditions(model.AuthRole, "admin")},
		},
		Facts: []model.Fact{
			{
				ID:          "f-both",
				EntityRef:   "host:10.0.0.4",
				AppliesTo:   endpoint("/multi"),
				Tags:        []string{model.ResultDenied},
				EvidenceIDs: []string{"e-anon", "e-role"},
				CreatedAt:   seen,
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 2 || cov.Tested != 2 || cov.Untested != 0 {
		t.Fatalf("cells/tested/untested = %d/%d/%d, want 2/2/0: %+v",
			len(cov.Cells), cov.Tested, cov.Untested, cov.Cells)
	}
	for _, cond := range []string{"auth=anonymous", "auth=role principal=admin"} {
		c := cellWithCondition(t, cov, cond)
		if !c.Tested || c.Fact != "f-both" || c.Result != "denied" {
			t.Fatalf("condition %q cell = %+v, want tested denied from f-both", cond, c)
		}
		if want := []string{"e-anon", "e-role"}; !reflect.DeepEqual(c.EvidenceIDs, want) {
			t.Fatalf("condition %q EvidenceIDs = %v, want %v", cond, c.EvidenceIDs, want)
		}
	}
}

// TestResultWithoutEvidenceIsUntested pins rule 4: a result tag alone is not a
// tested cell. Without at least one evidence row, the result cannot be checked
// and the cell stays a blind spot instead of inflating Tested.
func TestResultWithoutEvidenceIsUntested(t *testing.T) {
	db := store.DB{
		Facts: []model.Fact{
			{
				ID:        "f-result-only",
				EntityRef: "host:10.0.0.6",
				AppliesTo: endpoint("/no-proof"),
				Tags:      []string{model.ResultDenied},
				CreatedAt: time.Date(2026, 12, 7, 17, 0, 0, 0, time.UTC),
			},
		},
	}

	cov := coverage.Build(db)

	if len(cov.Cells) != 1 || cov.Tested != 0 || cov.Untested != 1 || len(cov.BlindSpots) != 1 {
		t.Fatalf("cells/tested/untested/blind = %d/%d/%d/%d, want 1/0/1/1",
			len(cov.Cells), cov.Tested, cov.Untested, len(cov.BlindSpots))
	}
	c := cov.Cells[0]
	if c.Tested || c.Result != "denied" || c.ConditionKnown {
		t.Fatalf("cell = %+v, want untested with recorded result but no condition/evidence", c)
	}
}

// A generalization is only a test when its evidence enumerates more than one
// condition. "This route is inaccessible" from one anonymous 403 is exactly
// the distortion the article names: it must stay a blind spot (and be rendered
// 泛化（未枚举）), not become a covered cell. A hypothesis never counts.
func TestGeneralizationCountsOnlyWhenEnumerated(t *testing.T) {
	seen := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	db := store.DB{
		Evidence: []model.Evidence{
			{ID: "e-anon", Conditions: conditions(model.AuthAnonymous, "")},
			{ID: "e-token", Conditions: conditions(model.AuthToken, "user:1")},
		},
		Facts: []model.Fact{
			{
				ID: "f-one", EntityRef: "host:10.0.0.5", AppliesTo: endpoint("/one"),
				ClaimForm: model.ClaimFormGeneralization, Tags: []string{model.ResultDenied},
				EvidenceIDs: []string{"e-anon"}, CreatedAt: seen,
			},
			{
				ID: "f-two", EntityRef: "host:10.0.0.5", AppliesTo: endpoint("/two"),
				ClaimForm: model.ClaimFormGeneralization, Tags: []string{model.ResultDenied},
				EvidenceIDs: []string{"e-anon", "e-token"}, CreatedAt: seen,
			},
			{
				ID: "f-hyp", EntityRef: "host:10.0.0.5", AppliesTo: endpoint("/hyp"),
				ClaimForm: model.ClaimFormHypothesis, Tags: []string{model.ResultDenied},
				EvidenceIDs: []string{"e-anon"}, CreatedAt: seen,
			},
		},
	}
	cov := coverage.Build(db)
	bySelector := map[string]coverage.Cell{}
	for _, c := range cov.Cells {
		bySelector[c.Selector+"|"+c.Condition] = c
	}
	if c := bySelector["/one|auth=anonymous"]; c.Tested {
		t.Fatalf("one-condition generalization counted as tested: %+v", c)
	}
	if c := bySelector["/two|auth=anonymous"]; !c.Tested {
		t.Fatalf("enumerated generalization lost its anonymous cell: %+v", c)
	}
	if c := bySelector["/two|auth=token principal=user:1"]; !c.Tested {
		t.Fatalf("enumerated generalization lost its token cell: %+v", c)
	}
	if c := bySelector["/hyp|auth=anonymous"]; c.Tested {
		t.Fatalf("hypothesis counted as tested: %+v", c)
	}
	if cov.Tested != 2 || cov.Untested != 2 {
		t.Fatalf("Tested/Untested = %d/%d, want 2/2", cov.Tested, cov.Untested)
	}
}
