// The operator's acceptance manifest for one goal (saved with the goal
// definition via POST /api/goals / POST /api/goals/{id}/update).
//
// Like goal-coverage.ts this module is deliberately mechanical: trim, drop
// blank rows, compare. It never guesses a key format and never rewrites what
// the operator typed — a malformed member key is surfaced through
// manifestKeyHint next to the field, not silently repaired.
import type { CoverageManifest } from './types.ts'

/** none = 不声明清单（mode=any/all 是后端认识的两种清单）。 */
export type ManifestModeChoice = 'none' | 'any' | 'all'

export interface ManifestMemberDraft {
  key: string
  label: string
  condition: string
}

export interface ManifestExclusionDraft {
  key: string
  reason: string
}

export interface ManifestDraft {
  mode: ManifestModeChoice
  source: string
  members: ManifestMemberDraft[]
  excluded: ManifestExclusionDraft[]
}

export const EMPTY_MANIFEST_DRAFT: ManifestDraft = {
  mode: 'none',
  source: '',
  members: [],
  excluded: [],
}

/** The saved manifest reloaded into the editable draft; no manifest → 'none'. */
export function manifestDraftFrom(manifest?: CoverageManifest | null): ManifestDraft {
  if (!manifest) return { ...EMPTY_MANIFEST_DRAFT, members: [], excluded: [] }
  return {
    mode: manifest.mode,
    source: manifest.source ?? '',
    members: (manifest.members ?? []).map((m) => ({
      key: m.key ?? '',
      label: m.label ?? '',
      condition: m.condition ?? '',
    })),
    excluded: (manifest.excluded ?? []).map((e) => ({ key: e.key ?? '', reason: e.reason ?? '' })),
  }
}

/** The draft → the manifest object for the request body. 'none' → null
 *  (explicit clear); blank-key rows are dropped; values are trimmed; the
 *  server-owned revision never travels from the client. mode=any carries no
 *  member rows (the server refuses any+members); the typed rows stay in the
 *  draft so switching back to "逐项清单" does not lose them. */
export function manifestFromDraft(draft: ManifestDraft): CoverageManifest | null {
  if (draft.mode === 'none') return null
  if (draft.mode === 'any') return { mode: 'any', source: draft.source.trim() }
  return {
    mode: 'all',
    source: draft.source.trim(),
    // Empty label/condition are omitted, mirroring the server's omitempty
    // shape instead of carrying empty strings on the wire.
    members: draft.members
      .map((m) => ({
        key: m.key.trim(),
        ...(m.label.trim() !== '' ? { label: m.label.trim() } : {}),
        ...(m.condition.trim() !== '' ? { condition: m.condition.trim() } : {}),
      }))
      .filter((m) => m.key !== ''),
    excluded: draft.excluded
      .map((e) => ({ key: e.key.trim(), reason: e.reason.trim() }))
      .filter((e) => e.key !== '' || e.reason !== ''),
  }
}

/** Compare two drafts as manifests: normalized, members sorted by key, so a
 *  pure reordering is the same list. */
function sameManifest(a: ManifestDraft, b: ManifestDraft): boolean {
  const normalize = (draft: ManifestDraft) => {
    const m = manifestFromDraft(draft)
    if (!m) return null
    return JSON.stringify({
      mode: m.mode,
      source: m.source,
      members: [...(m.members ?? [])].sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0)),
      excluded: [...(m.excluded ?? [])].sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0)),
    })
  }
  const left = normalize(a)
  const right = normalize(b)
  return left !== null && right !== null && left === right
}

/**
 * The three-state patch for the update request. undefined = omit the field
 * (nothing changed, including a pure member reorder, or both sides are
 * 'none'); null = explicit clear (baseline has a list, draft became 'none');
 * an object = replace.
 */
export function manifestPatch(baseline: ManifestDraft, draft: ManifestDraft): CoverageManifest | null | undefined {
  if (baseline.mode === 'none' && draft.mode === 'none') return undefined
  if (sameManifest(baseline, draft)) return undefined
  return manifestFromDraft(draft)
}

/**
 * A key hint for one member row: host|selector_kind|selector with exactly
 * three non-empty segments, kind one of endpoint|prefix|host, and a leading
 * "/" on endpoint/prefix selectors. It only reports what is wrong — the value
 * is never rewritten.
 */
export function manifestKeyHint(key: string): string | undefined {
  const trimmed = key.trim()
  if (trimmed === '') {
    return '必填：host|endpoint|/path、host|prefix|/path 或 host|host|host-id 形式的 Key'
  }
  const parts = trimmed.split('|')
  if (parts.length !== 3 || parts.some((p) => p.trim() === '')) {
    return 'Key 必须是 host|selector_kind|selector 三段非空，例如 10.0.0.5|endpoint|/api/x'
  }
  const kind = parts[1].trim().toLowerCase()
  if (kind !== 'endpoint' && kind !== 'prefix' && kind !== 'host') {
    return 'Key 第 2 段只能是 endpoint、prefix 或 host'
  }
  if (kind !== 'host' && !parts[2].trim().startsWith('/')) {
    return 'Key 第 3 段在 endpoint/prefix 下必须以 / 开头，例如 /api/x'
  }
  return undefined
}
