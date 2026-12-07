// The operator's declared acceptance surface for one goal
// (PUT /api/goals/{id}/coverage, request body GoalCoverage).
//
// The four text areas are one list each: the operator types free text, this
// module turns it into the recorded arrays. Parsing is deliberately mechanical —
// split, trim, drop blanks, drop exact duplicates — and never guesses a host
// pattern, a URL path or an authorisation condition out of prose. An empty result
// is still sent as `[]` on every field: the server treats an all-empty scope as
// "not declared" and clears the stored one.
import type { GoalCoverage } from './types.ts'

/** The draft text of the four lists, one text area per field. */
export interface GoalCoverageDraft {
  hosts: string
  path_prefixes: string
  conditions: string
  waivers: string
}

export const EMPTY_GOAL_COVERAGE_DRAFT: GoalCoverageDraft = {
  hosts: '',
  path_prefixes: '',
  conditions: '',
  waivers: '',
}

/**
 * One text area → one recorded list. Entries are separated by newlines and/or
 * commas; every entry is trimmed, blanks are dropped, and an exact duplicate
 * keeps its first position. Order is preserved so a rewrite does not reshuffle
 * what the operator reads back.
 */
export function parseGoalCoverageItems(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of text.split(/[\n,]/)) {
    const value = part.trim()
    if (!value || seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out
}

/**
 * The PUT body built from the draft. All four keys are always present, including
 * empty arrays: the clears-the-scope case must not be sent as an omitted field.
 */
export function goalCoverageFromDraft(draft: GoalCoverageDraft): Required<GoalCoverage> {
  return {
    hosts: parseGoalCoverageItems(draft.hosts),
    path_prefixes: parseGoalCoverageItems(draft.path_prefixes),
    conditions: parseGoalCoverageItems(draft.conditions),
    waivers: parseGoalCoverageItems(draft.waivers),
  }
}

/** The stored scope reloaded into the four text areas (one entry per line). */
export function goalCoverageDraft(scope?: GoalCoverage): GoalCoverageDraft {
  return {
    hosts: (scope?.hosts ?? []).join('\n'),
    path_prefixes: (scope?.path_prefixes ?? []).join('\n'),
    conditions: (scope?.conditions ?? []).join('\n'),
    waivers: (scope?.waivers ?? []).join('\n'),
  }
}

/**
 * A path prefix is an address prefix, not a title: the server refuses anything
 * that does not start with "/". The dialog shows this hint next to the field so
 * the operator can fix the spelling before the save, but it does not rewrite the
 * value (silently prefixing would change what was declared).
 */
export function goalCoveragePrefixHint(prefixes: readonly string[]): string | undefined {
  const bad = prefixes.find((prefix) => !prefix.startsWith('/'))
  if (bad === undefined) return undefined
  return `「${bad}」必须以 / 开头（例如 /web 或 /api/）；服务端会拒绝这条前缀。`
}

/** The server's reason is what the operator needs; only a silence gets a fallback. */
export function goalCoverageSaveError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message || '保存覆盖范围失败：服务端没有返回原因'
}
