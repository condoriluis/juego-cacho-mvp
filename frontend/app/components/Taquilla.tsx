'use client'

import React, { memo, useEffect, useState } from 'react'
import { boxPoints, canScore, isMano, type Box, type Game, type Player } from '@/lib/engine'
import { BELOW, BOX_LABEL, GRID } from '@/lib/labels'
import { cn } from '@/lib/utils'

const NUMBER_OF: Partial<Record<Box, number>> = { balas: 1, tontos: 2, trenes: 3, cuadras: 4, quinas: 5, senas: 6 }

type Props = { player: Player; game: Game; /** El jugador puede anotar ahora mismo. */ active: boolean; onScore: (box: Box) => void }

/** Taquilla: el # del tres en raya con las grandes debajo. */
export function Taquilla({ player, game, active, onScore }: Props) {
  const [armed, setArmed] = useState<Box | null>(null)
  const open = active && canScore(game)
  const mano = isMano(game)
  const points = (box: Box) => boxPoints(game.dice, box, mano)
  const free = [...GRID, ...BELOW].filter((b) => !player.card[b])
  const best = open ? Math.max(...free.map(points)) : 0

  // Tachar exige confirmar; cualquier cambio en la jugada lo cancela.
  useEffect(() => setArmed(null), [game.rollId, game.turn, game.flips, open])

  const cell = (box: Box, className: string) => {
    const mark = player.card[box]
    const pts = open && !mark ? points(box) : 0
    const press = () => (pts > 0 || armed === box ? onScore(box) : setArmed(box))
    const n = NUMBER_OF[box]
    const name = <span className='cell-name'>{BOX_LABEL[box]}{n ? ` · ${n}` : ''}</span>
    const fresh = game.last?.playerId === player.id && game.last.box === box
    return (
      <div key={box} className={cn('cell', className)}>
        {mark ? (
          <div className={cn('cell-in', fresh && 'fresh')}>
            {name}
            <span className='cell-val' aria-label={mark.pts ? undefined : 'Tachada'}>{mark.pts || <span className='opacity-50'>✕</span>}</span>
            <span className='cell-sub'>{mark.mano && !n ? '✋ de mano' : ''}</span>
          </div>
        ) : open ? (
          <button className={cn('cell-in open', armed === box ? 'arm' : pts > 0 && (pts === best ? 'best' : 'good'))} onClick={press}
            aria-label={pts > 0 ? `Anotar ${pts} en ${BOX_LABEL[box]}` : `Tachar ${BOX_LABEL[box]}`}>
            {name}
            <span className='cell-val'>{armed === box ? '✕' : pts}</span>
            {armed === box && <span className='cell-sub'>¿Tachar?</span>}
          </button>
        ) : (
          <div className='cell-in'>{name}<span className='cell-val opacity-0'>0</span></div>
        )}
      </div>
    )
  }

  return (
    <div>
      <div className='taquilla'>
        {GRID.map((box, i) => cell(box, cn(i % 3 === 1 && 'mid', i < 3 && 'row1', i > 5 && 'row3')))}
      </div>
      <div className='mt-2 grid grid-cols-2 gap-2'>
        {BELOW.map((box) => cell(box, 'rounded-xl !min-h-[60px] !border-2 border-dashed'))}
      </div>
    </div>
  )
}

/** Resumen de la taquilla de un rival. */
export const MiniTaquilla = memo(function MiniTaquilla({ player }: { player: Player }) {
  return (
    <span className='mini' aria-hidden>
      {[...GRID, ...BELOW].map((box, i) => {
        const m = player.card[box]
        return <span key={box} className={cn(i % 3 === 1 && i < 9 && 'mid', i < 6 && 'top')}>{m ? m.pts || '✕' : ''}</span>
      })}
    </span>
  )
})
