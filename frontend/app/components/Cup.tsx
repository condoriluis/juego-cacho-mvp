'use client'

import React, { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { rattle, unlockAudio, vibrate } from '@/lib/sound'

type Props = {
  enabled: boolean
  /** Tiro enviado, esperando los dados. */
  waiting: boolean
  rollId: number
  onShake: (shaking: boolean) => void
  onThrow: () => void
}

/** Cubilete de cuero: se mantiene presionado (o se arrastra) para agitar y se suelta para lanzar. */
export function Cup({ enabled, waiting, rollId, onShake, onThrow }: Props) {
  const [held, setHeld] = useState(false)
  const [pour, setPour] = useState(false)
  const drag = useRef<HTMLSpanElement>(null)
  const stop = useRef<(() => void) | null>(null)
  const lastRoll = useRef(rollId)
  const shaking = held || waiting

  useEffect(() => {
    if (!shaking) return
    rattle()
    const t = setInterval(rattle, 75)
    return () => clearInterval(t)
  }, [shaking])

  useEffect(() => {
    if (lastRoll.current === rollId) return
    lastRoll.current = rollId
    setPour(true)
    const t = setTimeout(() => setPour(false), 500)
    return () => clearTimeout(t)
  }, [rollId])

  useEffect(() => () => stop.current?.(), [])

  const down = (e: React.PointerEvent) => {
    if (!enabled || e.button !== 0 || stop.current) return
    unlockAudio()
    vibrate(15)
    const x0 = e.clientX
    const y0 = e.clientY
    const id = e.pointerId
    setHeld(true)
    onShake(true)
    const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v))
    const move = (ev: PointerEvent) => {
      if (ev.pointerId === id && drag.current) drag.current.style.transform = `translate(${clamp(ev.clientX - x0, 90)}px, ${clamp(ev.clientY - y0, 45)}px)`
    }
    const cleanup = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', cancel)
      if (drag.current) drag.current.style.transform = ''
      stop.current = null
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      cleanup()
      setHeld(false)
      onShake(false)
      onThrow()
    }
    const cancel = () => { cleanup(); setHeld(false); onShake(false) }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', cancel)
    stop.current = cleanup
  }

  return (
    <button type='button' disabled={!enabled && !waiting} aria-label='Lanzar los dados'
      className={cn('cup', enabled && !shaking && !pour && 'ready', shaking && 'shaking', pour && 'pour')}
      onPointerDown={down} onContextMenu={(e) => e.preventDefault()}
      // Teclado y lectores de pantalla (el puntero ya lanzó al soltar)
      onClick={(e) => { if (e.detail === 0 && enabled) { unlockAudio(); onThrow() } }}>
      <span ref={drag} className='cup-drag block'>
        <svg viewBox='0 0 122 128' aria-hidden>
          <defs>
            <linearGradient id='leather' x1='0' x2='1'>
              <stop offset='0' stopColor='#5b2d12' /><stop offset='.35' stopColor='#a8622e' /><stop offset='.62' stopColor='#8a4b22' /><stop offset='1' stopColor='#44200c' />
            </linearGradient>
            <clipPath id='cup-body'><path d='M12 20 L26 112 Q61 128 96 112 L110 20 Q61 40 12 20Z' /></clipPath>
          </defs>
          <ellipse cx='61' cy='20' rx='50' ry='13' fill='#2a1307' />
          <path d='M12 20 L26 112 Q61 128 96 112 L110 20 Q61 40 12 20Z' fill='url(#leather)' />
          <g clipPath='url(#cup-body)'>
            {['#c8102e', '#f6b40e', '#1f8a4c', '#f6b40e', '#c2185b'].map((c, i) => (
              <path key={i} d={`M0 ${58 + i * 6} Q61 ${76 + i * 6} 122 ${58 + i * 6}`} fill='none' stroke={c} strokeWidth='6' />
            ))}
            <path d='M0 47 Q61 66 122 47 M0 94 Q61 113 122 94' fill='none' stroke='#f0d3a4' strokeWidth='1.6' strokeDasharray='5 4' />
          </g>
          <ellipse cx='61' cy='20' rx='50' ry='13' fill='none' stroke='#c98749' strokeWidth='4' />
        </svg>
      </span>
    </button>
  )
}
