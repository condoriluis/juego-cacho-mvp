import './globals.css'
import React from 'react'
import type { Metadata, Viewport } from 'next'
import { RootProvider } from '@/providers'

export const metadata: Metadata = {
  title: 'Cacho Alalay | El juego de dados boliviano',
  description: 'Juega cacho boliviano en línea con amigos, contra bots o en el mismo celular, con cubilete, volteo de dados y taquilla.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#5a3119',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-dvh">
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  )
}
