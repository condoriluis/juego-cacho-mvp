'use client'

import * as React from 'react'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { useDisableInspect } from '@/hooks/useDisableInspect'

export function RootProvider({ children }: React.PropsWithChildren) {
  useDisableInspect()
  return (
    <ThemeProvider attribute='class' defaultTheme='system' enableSystem disableTransitionOnChange>
      {children}
      <Toaster position='top-center' duration={2200} />
    </ThemeProvider>
  )
}
