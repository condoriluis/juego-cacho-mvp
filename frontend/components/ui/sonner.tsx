'use client'

import { useTheme } from 'next-themes'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

export function Toaster(props: ToasterProps) {
  const { theme = 'system' } = useTheme()
  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      style={{ '--normal-bg': 'var(--paper)', '--normal-text': 'var(--ink)', '--normal-border': 'var(--line)' } as React.CSSProperties}
      {...props}
    />
  )
}
