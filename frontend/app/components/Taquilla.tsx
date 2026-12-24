'use client'

import React, { memo, useEffect, useState } from 'react'
import { boxPoints, canErase, canScore, isMano, type Box, type Game } from '@/lib/engine'
import { BOX_LABEL, GRID } from '@/lib/labels'
import type { Side } from '@/lib/sides'
import { cn } from '@/lib/utils'
import { Pip } from './Die'

const NUMBER_OF: Partial<Record<Box, number>> = { balas: 1, tontos: 2, tricas: 3, cuadras: 4, quinas: 5, senas: 6 }

// Lo que vale cada casilla vacía, como en la hoja de cacho.
const WORTH: Partial<Record<Box, string>> = { escalera: '20 · mano 25', full: '30 · mano 35', poker: '40 · mano 45', grande: '50 puntos' }

type Props = { player: Side; game: Game; /** El jugador puede anotar ahora mismo. */ active: boolean; onScore: (box: Box) => void }

/** Taquilla: el # del tres en raya con las grandes debajo. */
export function Taquilla({ player, game, active, onScore }: Props) {
  const [armed, setArmed] = useState<Box | null>(null)
  const open = active && canScore(game)
  const sobre = game.players[game.turn].team === player.team ? game.sobre : null
  const erase = open && canErase(game)
  const mano = isMano(game)
  const points = (box: Box) => boxPoints(game.dice, box, mano)
  const free = [...GRID, 'grande' as const].filter((b) => !player.card[b])
  const best = open ? Math.max(...free.map(points)) : 0

  // Tachar exige confirmar; cualquier cambio en la jugada lo cancela.
  useEffect(() => setArmed(null), [game.rollId, game.turn, game.flips, open])

  const cell = (box: Box, className: string) => {
    const mark = player.card[box]
    const pts = open && !mark ? points(box) : 0
    const press = () => (pts > 0 || armed === box ? onScore(box) : setArmed(box))
    const n = NUMBER_OF[box]
    const name = <span className='cell-name'>{n && <Pip value={n} />}{BOX_LABEL[box]}</span>
    const saved = sobre?.box === box ? sobre : null
    const fresh = game.last?.type === 'score' && game.last.box === box && player.members.some((p) => p.id === game.last!.playerId)
    return (
      <div key={box} className={cn('cell', className, saved && 'saved')}>
        {saved && <span className='saved-tag'>Sobre {saved.pts}</span>}
        {mark ? (
          <div className={cn('cell-in', fresh && 'fresh')}>
            {name}
            <span className='cell-val' aria-label={mark.pts ? undefined : 'Tachada'}>{mark.pts || <span className='opacity-50'>✕</span>}</span>
            <span className='cell-sub'>{mark.mano && !n ? '✋ de mano' : ''}</span>
          </div>
        ) : open && (pts > 0 || erase) ? (
          <button className={cn('cell-in open', armed === box ? 'arm' : pts > 0 && (pts === best ? 'best' : 'good'))} onClick={press}
            aria-label={pts > 0 ? `Anotar ${pts} en ${BOX_LABEL[box]}` : `Tachar ${BOX_LABEL[box]}`}>
            {name}
            <span className='cell-val'>{armed === box ? '✕' : pts}</span>
            {armed === box && <span className='cell-sub'>¿Tachar?</span>}
          </button>
        ) : (
          <div className='cell-in'>{name}<span className='cell-sub mt-1.5'>{WORTH[box] ?? `máx. ${n! * 5}`}</span></div>
        )}
      </div>
    )
  }

  return (
    <div>
      <div className='taquilla'>
        {GRID.map((box, i) => cell(box, cn(i % 3 === 1 && 'mid', i < 3 && 'row1', i > 5 && 'row3')))}
      </div>
      <div className={cn('below', !game.options.dormida && 'solo')}>
        {cell('grande', '')}
        {game.options.dormida && (
          <>
            <svg viewBox='0 0 40 60' className='slash' aria-hidden><path d='M36 4 L4 56' /></svg>
            <div className='cell'>
              <div className={cn('cell-in', game.result?.reason === 'dormida' && game.result.winners.includes(player.id) && 'best')}>
                <span className='cell-name'>Dormida</span>
                <span className='cell-sub mt-1.5'>Gana la partida</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** Resumen de la taquilla de un rival. */
export const MiniTaquilla = memo(function MiniTaquilla({ player }: { player: Pick<Side, 'card'> }) {
  return (
    <span className='mini' aria-hidden>
      {[...GRID, 'grande' as const].map((box, i) => {
        const m = player.card[box]
        return <span key={box} className={cn(i % 3 === 1 && i < 9 && 'mid', i < 6 && 'top', box === 'grande' && 'col-span-3')}>{m ? m.pts || '✕' : ''}</span>
      })}
    </span>
  )
})
