import { Moon, Sun } from 'lucide-react'
import { Button } from './button'
import { cn } from '@cyber/theme'

export interface ThemeToggleProps {
  isDark: boolean
  onToggle: () => void
  className?: string
  size?: 'default' | 'sm'
  toLightLabel?: string
  toDarkLabel?: string
}

export function ThemeToggle({
  isDark,
  onToggle,
  className,
  size = 'default',
  toLightLabel = 'Switch to light theme',
  toDarkLabel = 'Switch to dark theme',
}: ThemeToggleProps) {
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'
  const btnSize = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9'
  const label = isDark ? toLightLabel : toDarkLabel

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={onToggle}
      className={cn(btnSize, 'shrink-0 text-muted-foreground', className)}
    >
      {isDark ? <Sun aria-hidden="true" className={iconSize} /> : <Moon aria-hidden="true" className={iconSize} />}
    </Button>
  )
}
