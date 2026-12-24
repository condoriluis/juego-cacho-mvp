'use client'

import React, { memo, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

// Dado real: caras opuestas suman 7, así voltear es girar el cubo media vuelta.
const FACE: Record<number, string> = {
  1: '', 6: 'rotateX(180deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)',
}
const TURN: Record<number, [number, number]> = { 1: [0, 0], 6: [180, 0], 2: [-90, 0], 5: [90, 0], 3: [0, -90], 4: [0, 90] }
const PIPS: Record<number, string[]> = {
  1: ['50 50'], 2: ['25 25', '75 75'], 3: ['25 25', '50 50', '75 75'], 4: ['25 25', '75 25', '25 75', '75 75'],
  5: ['25 25', '75 25', '50 50', '25 75', '75 75'], 6: ['25 22', '75 22', '25 50', '75 50', '25 78', '75 78'],
}

// Los puntos van como fondo: ningún nodo extra que animar.
const faces = [1, 2, 3, 4, 5, 6].map((v) => {
  const [color, r] = v === 1 ? ['#b3261e', 0.14] : ['#221711', 0.09]
  return (
    <span key={v} className='face' style={{
      transform: `${FACE[v]} translateZ(calc(var(--s) / 2))`,
      backgroundImage: PIPS[v].map((p) => {
        const [x, y] = p.split(' ')
        return `radial-gradient(circle at ${x}% ${y}%, ${color} calc(var(--s) * ${r}), transparent calc(var(--s) * ${r} + 1px))`
      }).join(','),
    }} />
  )
})

/** Ángulo equivalente a `target` más cercano a `from`, con vueltas extra. */
const toward = (from: number, target: number, spins = 0) => {
  const delta = ((((target - from) % 360) + 540) % 360) - 180
  return from + delta + spins * 360
}

/** Dibujo plano de un dado, para rotular la taquilla. */
export function Pip({ value }: { value: number }) {
  return (
    <svg viewBox='0 0 100 100' className='pip' aria-hidden>
      <rect x='3' y='3' width='94' height='94' rx='20' fill='#fffaf0' stroke='#b99b6a' strokeWidth='5' />
      {PIPS[value].map((p) => { const [x, y] = p.split(' '); return <circle key={p} cx={x} cy={y} r={value === 1 ? 14 : 10} fill={value === 1 ? '#b3261e' : '#221711'} /> })}
    </svg>
  )
}

type Props = {
  index: number; value: number
  /** Cambia en cada tiro en que este dado salió del vaso. */
  throwId: number
  inCup: boolean; kept: boolean; flipped: boolean; disabled: boolean
  tag?: string; label: string
  onPress: (i: number) => void
}

export const Die = memo(function Die({ index, value, throwId, inCup, kept, flipped, disabled, tag, label, onPress }: Props) {
  const [rot, setRot] = useState<{ x: number; y: number; spin: boolean }>(() => ({ x: TURN[value][0], y: TURN[value][1], spin: false }))
  const lastThrow = useRef(throwId)
  const thrower = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const thrown = lastThrow.current !== throwId
    lastThrow.current = throwId
    const [x, y] = TURN[value]
    const side = index % 2 ? 1 : -1
    setRot((r) => ({ x: toward(r.x, x, thrown ? 2 : 0), y: toward(r.y, y, thrown ? side : 0), spin: thrown }))
    if (!thrown || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    thrower.current?.animate(
      [
        { transform: `translate(${(2 - index) * 70}%, 190%) scale(.45)`, offset: 0 },
        { transform: 'translate(0, -22%) scale(1.08)', offset: 0.6 },
        { transform: 'translate(0, 6%) scale(.99)', offset: 0.82 },
        { transform: 'none', offset: 1 },
      ],
      { duration: 640, delay: index * 28, easing: 'ease-out', fill: 'backwards' },
    )
  }, [value, throwId, index])

  return (
    <button type='button' className={cn('die', inCup && 'in-cup', kept && 'kept', flipped && 'flipped')}
      disabled={disabled || inCup} aria-label={label} aria-pressed={kept || flipped} onClick={() => onPress(index)}>
      <span className='die-throw' ref={thrower}>
        <span className={cn('cube', rot.spin && 'spin')} style={{ transform: `translateZ(calc(var(--s) / -2)) rotateX(${rot.x}deg) rotateY(${rot.y}deg)` }}>
          {faces}
        </span>
      </span>
      {tag && <span className='die-tag'>{tag}</span>}
    </button>
  )
})
