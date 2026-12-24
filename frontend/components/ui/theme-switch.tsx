'use client'

import { MoonStar, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'

export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <button className='icon-btn' aria-label='Cambiar entre tema claro y oscuro' onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
      <Sun size={20} className='hidden dark:block' />
      <MoonStar size={20} className='dark:hidden' />
    </button>
  )
}
