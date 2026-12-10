// The wall's theme registry. A theme is one full-screen picture with its own
// root; the shell (app.tsx) mounts the chosen one, rotates them on the T key and
// remembers the choice. Adding a theme is one entry here.
import type { ComponentType } from 'react'
import type { WallData } from './data/types.ts'
import { OpsTheme } from './themes/ops/OpsTheme.tsx'

export interface WallThemeProps {
  data: WallData
  /** Opens the shell's theme panel. */
  onPickTheme: () => void
}

export interface WallTheme {
  id: string
  /** Its name in the theme panel. */
  label: string
  /** One line under the name. */
  blurb: string
  Component: ComponentType<WallThemeProps>
}

export const WALL_THEMES: readonly WallTheme[] = [
  { id: 'ops', label: 'OPS 调度飞轮', blurb: '目标汇聚 · 账本环带 · 执行记录', Component: OpsTheme },
]

/** The first registered theme: what an unknown or unset choice falls back to. */
export const DEFAULT_THEME = WALL_THEMES[0]

export function themeByID(id: string | null | undefined): WallTheme | undefined {
  return WALL_THEMES.find((theme) => theme.id === id)
}

/** The theme after `id`, wrapping round the registry. */
export function nextTheme(id: string): WallTheme {
  const at = WALL_THEMES.findIndex((theme) => theme.id === id)
  return WALL_THEMES[(at + 1) % WALL_THEMES.length]
}

export const THEME_KEY = 'saker-wall-theme'

export function storedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_KEY)
  } catch {
    // A browser that refuses storage keeps the default for this visit.
    return null
  }
}

export function storeTheme(id: string): void {
  try {
    localStorage.setItem(THEME_KEY, id)
  } catch {
    // Same as above: the choice simply is not remembered.
  }
}
