'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { Clock } from '@/hooks/useOnlineGame'
import { beep, vibrate } from '@/lib/sound'
import { cn } from '@/lib/utils'

const HURRY = 10

/** Tiempo restante. Vive aparte para que la mesa no se vuelva a dibujar con cada segundo. */
function useLeft(clock: Clock) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    setNow(performance.now())
    const t = setInterval(() => setNow(performance.now()), 250)
    return () => clearInterval(t)
  }, [clock.deadline])
  return Math.min(clock.total, Math.max(0, clock.deadline - now))
}

export function ClockBar({ clock, alert }: { clock: Clock; /** Avisa con sonido en los últimos segundos. */ alert: boolean }) {
  const left = useLeft(clock)
  const seconds = Math.ceil(left / 1000)
  const last = useRef(seconds)
  useEffect(() => {
    if (last.current === seconds) return
    last.current = seconds
    if (alert && seconds <= 5 && seconds > 0) { beep(880, 0.08); vibrate(25) }
  }, [seconds, alert])
  return <div className={cn('clock-bar', seconds <= HURRY && 'hurry')} aria-hidden><i style={{ transform: `scaleX(${left / clock.total})` }} /></div>
}

export function ClockNumber({ clock }: { clock: Clock }) {
  const seconds = Math.ceil(useLeft(clock) / 1000)
  return <span className={cn('clock-num', seconds <= HURRY && 'hurry')} role='timer' aria-label={`Quedan ${seconds} segundos`}>{seconds} s</span>
}
