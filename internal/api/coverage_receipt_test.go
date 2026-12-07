package api

// A goal stamp must say what it rests on. The receipt is a material census, not
// a coverage percentage: the acceptance scope is prose, so the honest total is
// "unknown" until someone enumerates it. This test pins the three buckets the
// reader needs — verified originals, partial material, operator exclusions —
// and the persistence rule (the receipt travels with the stamp, and reopening
// clears it because the decision no longer stands).

import (
	"path/filepath"
	"strings"
	"testing"

	"github.com/kksty/saker/internal/model"
	"github.com/kksty/saker/internal/store"
)

func receiptFixture(t *testing.T) (*Server, *store.Store, model.Goal, model.Fact, model.Evidence, model.Fact, model.Fact, model.Fact) {
	t.Helper()
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, "ledger.json"))
	if err != nil {
		t.Fatal(err)
	}
	g, err := st.AddGoal(model.Goal{Statement: "覆盖全部已授权业务模块"})
	if err != nil {
		t.Fatal(err)
	}
	e, err := st.AddEvidence(model.Evidence{
		ID: "e_full", IntentID: "in_1", Name: "admin-200.html", URI: "in_1/raw/admin-200.html",
		Digest: strings.Repeat("a", 64),
	})
	if err != nil {
		t.Fatal(err)
	}
	full, err := st.AddFact(model.Fact{
		ID: "f_full", IntentID: "in_1", Kind: "vuln", Title: "普通用户读取 /admin",
		EvidenceIDs: []string{e.ID},
	})
	if err != nil {
		t.Fatal(err)
	}
	refOnly, err := st.AddFact(model.Fact{
		IntentID: "in_1", Kind: "vuln", Title: "线上页面只留了 URL",
		Refs: []model.Ref{{Scheme: model.RefURL, Locator: "https://target/x"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	pending, err := st.AddFact(model.Fact{
		IntentID: "in_1", Kind: "vuln", Title: "声明了原件但未结算",
		PendingEvidence: []string{"raw/pending.txt"},
	})
	if err != nil {
		t.Fatal(err)
	}
	note, err := st.AddFact(model.Fact{
		IntentID: "in_1", Kind: "note", Title: "空列表",
		EvidenceIDs: []string{e.ID},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.AppendOperatorScope(dir, store.OperatorScopeEntry{
		V: store.OperatorScopeVersion, Kind: store.OperatorScopeKindStop,
		Actor: "operator", Summary: "测试窗口内排除这台资产",
		EntityRefs: []string{"host:10.0.0.9"},
	}); err != nil {
		t.Fatal(err)
	}
	return &Server{Store: st, DataDir: dir}, st, g, full, e, refOnly, pending, note
}

func TestCoverageReceiptListsMaterialWithoutInventingARatio(t *testing.T) {
	s, _, goal, full, _, refOnly, pending, note := receiptFixture(t)
	r := s.coverageReceipt(goal.ID, []string{full.ID})
	if r == nil {
		t.Fatal("no receipt")
	}
	if r.TotalKnown || r.Total != 0 {
		t.Fatalf("prose scope must stay total-unknown: %+v", r)
	}
	if r.Covered != 0 || r.Untested != 0 || len(r.BlindSpots) != 0 {
		t.Fatalf("no declared coverage scope must not invent surface counters: %+v", r)
	}
	if len(r.Full) != 1 || r.Full[0].Fact != full.ID {
		t.Fatalf("full bucket = %+v, want the cited fact", r.Full)
	}
	partial := map[string]string{}
	for _, it := range r.Partial {
		partial[it.Fact] = it.Reason
	}
	if !strings.Contains(partial[refOnly.ID], "只有引用") {
		t.Fatalf("ref-only fact = %q", partial[refOnly.ID])
	}
	if !strings.Contains(partial[pending.ID], "尚未入账") {
		t.Fatalf("pending fact = %q", partial[pending.ID])
	}
	if !strings.Contains(partial[note.ID], "线索") {
		t.Fatalf("note with evidence = %q", partial[note.ID])
	}
	if len(r.Excluded) != 1 || r.Excluded[0].Entities[0] != "host:10.0.0.9" {
		t.Fatalf("excluded = %+v, want the operator stop", r.Excluded)
	}
	if r.GoalRevision == 0 {
		t.Fatalf("receipt must name the goal revision it was computed against: %+v", r)
	}
}

func TestCoverageReceiptTravelsWithTheStampAndClearsOnReopen(t *testing.T) {
	s, st, goal, full, evidence, _, _, _ := receiptFixture(t)
	receipt := s.coverageReceipt(goal.ID, []string{full.ID})
	stamped, err := st.PinGoalByRun(goal.ID, evidence.ID, "证据足以证明", []string{full.ID}, "", receipt)
	if err != nil {
		t.Fatal(err)
	}
	if stamped.Coverage == nil || len(stamped.Coverage.Full) != 1 {
		t.Fatalf("stamp lost its receipt: %+v", stamped.Coverage)
	}
	if _, err := st.ReopenGoal(goal.ID); err != nil {
		t.Fatal(err)
	}
	for _, g := range st.Goals() {
		if g.ID != goal.ID {
			continue
		}
		if g.Coverage != nil {
			t.Fatalf("reopened goal kept a receipt for a decision that no longer stands: %+v", g.Coverage)
		}
		return
	}
	t.Fatal("goal missing")
}

// A goal that declared its coverage scope turns the surface section on: the
// receipt counts the cells discovered inside the range (1 tested, 2 untested)
// and names the untested ones as blind spots. A second observation of the
// tested endpoint is the same cell, not a fourth denominator slot; cells on
// another host, under another prefix, or with another auth condition are
// outside the declared range and never enter the count.
func TestCoverageReceiptCountsDeclaredSurfaceWithoutDuplicates(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, "ledger.json"))
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{Store: st, DataDir: dir}
	goal, err := st.AddGoal(model.Goal{Statement: "覆盖 /web 的匿名面"})
	if err != nil {
		t.Fatal(err)
	}
	anon, err := st.AddEvidence(model.Evidence{
		URI: "in_1/anon.html", Conditions: &model.EvidenceConditions{Auth: model.AuthAnonymous},
	})
	if err != nil {
		t.Fatal(err)
	}
	token, err := st.AddEvidence(model.Evidence{
		URI: "in_1/token.html", Conditions: &model.EvidenceConditions{Auth: model.AuthToken},
	})
	if err != nil {
		t.Fatal(err)
	}
	addFact := func(f model.Fact) model.Fact {
		t.Helper()
		f.IntentID = "in_1"
		out, err := st.AddFact(f)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	// One tested endpoint inside the scope, cited by the stamp.
	tested := addFact(model.Fact{
		Kind: "vuln", Title: "/web/a 拒绝匿名访问", EntityRef: "host:10.0.0.5",
		AppliesTo:   &model.FactScope{Kind: model.ScopeEndpoint, Value: "/web/a"},
		Tags:        []string{model.ResultDenied},
		EvidenceIDs: []string{anon.ID},
	})
	// The same cell observed again: coverage.Build merges it, so the receipt
	// must not count four cells.
	addFact(model.Fact{
		Kind: "vuln", Title: "/web/a 再次确认", EntityRef: "host:10.0.0.5",
		AppliesTo:   &model.FactScope{Kind: model.ScopeEndpoint, Value: "/web/a"},
		Tags:        []string{model.ResultDenied},
		EvidenceIDs: []string{anon.ID},
	})
	for _, path := range []string{"/web/b", "/web/c"} {
		addFact(model.Fact{
			Kind: "note", Title: path + " 只发现未测", EntityRef: "host:10.0.0.5",
			AppliesTo:   &model.FactScope{Kind: model.ScopeEndpoint, Value: path},
			EvidenceIDs: []string{anon.ID},
		})
	}
	// Outside the declared range: another host, another prefix, another auth.
	addFact(model.Fact{
		Kind: "note", Title: "/web/x 在别的主机", EntityRef: "host:10.0.0.6",
		AppliesTo:   &model.FactScope{Kind: model.ScopeEndpoint, Value: "/web/x"},
		EvidenceIDs: []string{anon.ID},
	})
	addFact(model.Fact{
		Kind: "note", Title: "/admin/x 不在前缀内", EntityRef: "host:10.0.0.5",
		AppliesTo:   &model.FactScope{Kind: model.ScopeEndpoint, Value: "/admin/x"},
		EvidenceIDs: []string{anon.ID},
	})
	addFact(model.Fact{
		Kind: "note", Title: "/web/y 是 token 面", EntityRef: "host:10.0.0.5",
		AppliesTo:   &model.FactScope{Kind: model.ScopeEndpoint, Value: "/web/y"},
		EvidenceIDs: []string{token.ID},
	})

	// The host may be spelled with the ledger's entity prefix or as the bare
	// host; the filter compares the recorded identity, not the spelling.
	if _, err := st.SetGoalCoverageScope(goal.ID, &model.GoalCoverage{
		Hosts:        []string{"host:10.0.0.5"},
		PathPrefixes: []string{"/web"},
		Conditions:   []string{"anonymous"},
	}); err != nil {
		t.Fatal(err)
	}

	r := s.coverageReceipt(goal.ID, []string{tested.ID})
	if !r.TotalKnown || r.Covered != 1 || r.Untested != 2 || r.Total != 3 {
		t.Fatalf("declared-scope counters = known:%v covered:%d untested:%d total:%d, want true/1/2/3",
			r.TotalKnown, r.Covered, r.Untested, r.Total)
	}
	if len(r.BlindSpots) != 2 {
		t.Fatalf("blind spots = %+v, want the two untested cells", r.BlindSpots)
	}
	if !strings.Contains(r.Note, "不是整站全部端点") {
		t.Fatalf("receipt note does not bound the denominator: %q", r.Note)
	}
	// The material census is still written beside the surface counters.
	if len(r.Full) != 1 || r.Full[0].Fact != tested.ID {
		t.Fatalf("full material bucket = %+v, want the cited fact", r.Full)
	}
	keys := map[string]bool{}
	titles := ""
	for _, bs := range r.BlindSpots {
		if bs.Key == "" || bs.Reason != "未测" || !strings.Contains(bs.Title, "/web/") {
			t.Fatalf("blind spot = %+v, want a keyed untested cell row", bs)
		}
		if keys[bs.Key] {
			t.Fatalf("duplicate blind-spot key %q", bs.Key)
		}
		keys[bs.Key] = true
		titles += bs.Title + "\n"
	}
	for _, want := range []string{"/web/b", "/web/c"} {
		if !strings.Contains(titles, want) {
			t.Fatalf("blind spots missing %s:\n%s", want, titles)
		}
	}
}

// A declared range with no derivable cell is not "0/0 covered". If the ledger
// has not discovered an endpoint in that range yet, the receipt must say the
// total is unknown; otherwise an empty projection would pass as complete and
// the stop line would have nothing to judge.
func TestCoverageReceiptDeclaredRangeWithoutSurfaceIsUnknown(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, "ledger.json"))
	if err != nil {
		t.Fatal(err)
	}
	g, err := st.AddGoal(model.Goal{Statement: "覆盖一个还没有 surface 的范围"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.SetGoalCoverageScope(g.ID, &model.GoalCoverage{
		Hosts: []string{"host:10.9.9.9"}, PathPrefixes: []string{"/"},
	}); err != nil {
		t.Fatal(err)
	}
	r := (&Server{Store: st, DataDir: dir}).coverageReceipt(g.ID, nil)
	if r.TotalKnown || r.Covered != 0 || r.Untested != 0 || len(r.BlindSpots) != 0 {
		t.Fatalf("empty declared range = %+v, want total-unknown and no cells", r)
	}
	if !strings.Contains(r.Note, "总量未知") {
		t.Fatalf("empty range note = %q", r.Note)
	}
}
