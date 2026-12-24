'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, LogOut, Volume2, VolumeX } from 'lucide-react'
import { boxPoints, BOXES, canErase, mustFlip, type Action, type Box, type Game } from '@/lib/engine'
import { BOX_LABEL } from '@/lib/labels'
import { isMuted, play, setMuted, vibrate } from '@/lib/sound'
import { cn } from '@/lib/utils'
import { EMOJIS, EmojiPicker } from '@/components/ui/emoji-picker'
import { ThemeSwitch } from '@/components/ui/theme-switch'
import type { Reaction } from '@/hooks/useOnlineGame'
import { Cup } from './Cup'
import { Die } from './Die'
import { ResultDialog, RulesDialog } from './Dialogs'
import { MiniTaquilla, Taquilla } from './Taquilla'

const NONE = [false, false, false, false, false]
const SETTLE_MS = 720

type Props = {
  game: Game
  /** Jugador de este dispositivo. null: varios comparten la pantalla. */
  meId: string | null
  title: string
  online?: boolean
  act: (a: Action) => void | Promise<void>
  reactions?: Reaction[]
  onReact?: (name: string) => void
  onExit: () => void
  onRematch?: () => void
}

export function GameTable({ game, meId, title, online = true, act, reactions = [], onReact, onExit, onRematch }: Props) {
  const current = game.players[game.turn]
  const playing = game.status === 'playing'
  const myTurn = playing && !current.isBot && (meId === null || current.id === meId)

  const [keep, setKeep] = useState<boolean[]>(NONE)
  const [shaking, setShaking] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [settled, setSettled] = useState(game.rollId)
  const [viewId, setViewId] = useState<string | null>(null)
  const [rules, setRules] = useState(false)
  const [muted, mute] = useState(false)
  const [showResult, setShowResult] = useState(false)
  const busy = settled !== game.rollId

  useEffect(() => mute(isMuted()), [])

  // Cada tiro: suenan los dados y, cuando se detienen, se puede jugar.
  const seenRoll = useRef(game.rollId)
  useEffect(() => {
    if (seenRoll.current === game.rollId) return
    seenRoll.current = game.rollId
    setKeep(NONE)
    play('dice')
    vibrate([20, 40, 20])
    const t = setTimeout(() => setSettled(game.rollId), SETTLE_MS)
    return () => { clearTimeout(t); setSettled(game.rollId) }
  }, [game.rollId])

  const seenLast = useRef(game.last)
  useEffect(() => {
    const { last } = game
    if (last && (last.playerId !== seenLast.current?.playerId || last.box !== seenLast.current?.box)) play('score')
    seenLast.current = last
  }, [game])

  useEffect(() => { setKeep(NONE); setViewId(null) }, [game.turn, game.status])

  useEffect(() => {
    if (game.status !== 'ended') return setShowResult(false)
    const t = setTimeout(() => { setShowResult(true); play('win') }, game.result?.reason === 'dormida' ? 1700 : 650)
    return () => clearTimeout(t)
  }, [game.status, game.result?.reason])

  const canThrow = myTurn && online && !busy && !waiting && game.throws < 2 && !(game.throws === 1 && keep.every(Boolean))

  const throwDice = useCallback(async () => {
    if (!canThrow) return
    setWaiting(true)
    await act({ type: 'roll', keep: game.throws === 0 ? NONE : keep })
    setWaiting(false)
  }, [canThrow, act, keep, game.throws])

  const pressDie = useCallback((i: number) => {
    if (!myTurn || busy || waiting) return
    vibrate(8)
    if (game.throws === 1) setKeep((k) => k.map((v, j) => (j === i ? !v : v)))
    else if (game.throws === 2) act({ type: 'flip', i })
  }, [myTurn, busy, waiting, game.throws, act])

  const score = (box: Box) => { vibrate(20); act({ type: 'score', box }) }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('button, input, dialog')) return
      if (e.key === ' ') { e.preventDefault(); throwDice() }
      if (/^[1-5]$/.test(e.key)) pressDie(Number(e.key) - 1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [throwDice, pressDie])

  // En pantallas chicas la tira se desplaza: el jugador en turno siempre a la vista.
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const card = strip.current?.children[game.turn] as HTMLElement | undefined
    if (card) strip.current!.scrollTo({ left: card.offsetLeft - 60, behavior: 'smooth' })
  }, [game.turn])

  const inCup = (i: number) => (playing && game.throws === 0) || ((shaking || waiting) && !keep[i])
  const flipsLeft = 2 - game.flips.length
  const dieUsable = (i: number) => myTurn && !busy && !waiting && (game.throws === 1 || (game.throws === 2 && (flipsLeft > 0 || game.flips.includes(i))))
  // Se conserva el id del último tiro en que salió cada dado para que solo esos giren.
  const throwIds = useRef<number[]>([0, 0, 0, 0, 0].map(() => game.rollId))
  if (throwIds.current.every((id) => id !== game.rollId)) throwIds.current = throwIds.current.map((id, i) => (game.rolled[i] ? game.rollId : id))

  const kept = keep.filter(Boolean).length
  const scorable = BOXES.some((b) => !current.card[b] && boxPoints(game.dice, b, false) > 0)
  let guide: string
  if (!playing) guide = 'Partida terminada'
  else if (!myTurn) guide = !current.connected ? `${current.name} no tiene conexión, esperando…` : `Juega ${current.name}`
  else if (waiting || shaking) guide = 'Agitando…'
  else if (busy) guide = '…'
  else if (game.throws === 0) guide = meId === null ? `${current.name}, agita y suelta el vaso` : 'Tu turno: agita y suelta el vaso'
  else if (game.throws === 1) guide = !scorable ? (kept === 5 ? 'Devuelve al menos un dado al vaso' : 'Guarda dados y lanza el resto') : kept === 5 ? 'Anota de mano en la taquilla' : kept ? `Lanza los otros ${5 - kept} o anota de mano` : 'Anota de mano o guarda dados'
  else if (mustFlip(game)) guide = 'Toca un dado para voltearlo'
  else if (game.flips.length === 0) guide = '¡Grande! Anótala'
  else if (canErase(game)) guide = flipsLeft ? 'Voltea otro dado o tacha una casilla' : 'Nada sirve: tacha una casilla'
  else guide = flipsLeft ? 'Anota, o voltea otro dado' : 'Elige una casilla'

  const last = game.last
  const lastName = last && game.players.find((p) => p.id === last.playerId)?.name
  const shown = game.players.find((p) => p.id === (viewId ?? meId ?? current.id)) ?? current
  const boardActive = myTurn && !busy && !waiting && !shaking && shown.id === current.id

  return (
    <main>
      <div className='aguayo' />
      <header className='mx-auto flex max-w-[1120px] items-center justify-between px-2 min-[900px]:px-5'>
        <div className='min-w-0 pl-1'>
          <p className='truncate font-extrabold'>{title}</p>
          <p className='text-ink-2 -mt-0.5 text-sm'>Ronda {Math.min(game.round, game.maxRounds)} de {game.maxRounds}{online ? '' : ' · Reconectando…'}</p>
        </div>
        <div className='flex'>
          <button className='icon-btn' aria-label='Ver las reglas' onClick={() => setRules(true)}><BookOpen size={20} /></button>
          <button className='icon-btn' aria-label={muted ? 'Activar sonido' : 'Silenciar'} onClick={() => { setMuted(!muted); mute(!muted) }}>
            {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <ThemeSwitch />
          <button className='icon-btn' aria-label='Salir de la partida' onClick={() => { if (!playing || confirm('¿Salir de la partida?')) onExit() }}><LogOut size={20} /></button>
        </div>
      </header>

      <div className='game'>
        <div className='players' ref={strip}>
          {game.players.map((p) => (
            <button key={p.id} className={cn('pcard', playing && p.id === current.id && 'on', shown.id === p.id && 'seen', !p.connected && 'opacity-60')}
              aria-label={`Ver la taquilla de ${p.name}, ${p.score} puntos`} onClick={() => setViewId(p.id)}>
              <span className='min-w-0'>
                <span className='block truncate text-sm font-semibold'>{p.name}</span>
                <span className='block text-2xl leading-none font-extrabold tabular-nums'>{p.score}</span>
                <span className='text-ink-2 block text-[11px]'>{p.id === meId ? 'Tú' : p.isBot ? 'Bot' : p.connected ? 'Jugador' : 'Sin conexión'}</span>
              </span>
              <MiniTaquilla player={p} />
            </button>
          ))}
        </div>

        <section className='felt' aria-label='Mesa'>
          <div className='w-full text-center'>
            <p className={cn('truncate font-bold min-[900px]:text-xl', myTurn && 'text-[#ffe39a]')} aria-live='polite'>{guide}</p>
            <p className='min-h-5 text-sm opacity-80'>
              {last && lastName && game.throws === 0
                ? last.pts ? `${lastName} anotó ${last.pts} en ${BOX_LABEL[last.box]}` : `${lastName} tachó ${BOX_LABEL[last.box]}`
                : playing && game.throws > 0 ? `Tiro ${game.throws} de 2` : ''}
            </p>
          </div>

          <div className='dice-row'>
            {game.dice.map((v, i) => {
              const flipped = game.flips.includes(i)
              return (
                <Die key={i} index={i} value={v} throwId={throwIds.current[i]} inCup={inCup(i)} kept={keep[i]} flipped={flipped}
                  disabled={!dieUsable(i)} onPress={pressDie}
                  tag={keep[i] ? 'Guardado' : flipped ? 'Volteado' : undefined}
                  label={`Dado ${i + 1}: ${v}. ${game.throws === 2 ? 'Voltear' : 'Guardar'}`} />
              )
            })}
          </div>

          <Cup enabled={canThrow} waiting={waiting} rollId={game.rollId} onShake={setShaking} onThrow={throwDice} />

          <div className='pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-1'>
            {reactions.map((r) => (
              <span key={r.id} className='bubble rounded-full bg-black/45 py-1 pr-3 pl-2 text-sm'><span className='text-xl'>{EMOJIS[r.name]}</span> {r.playerName}</span>
            ))}
          </div>
          {onReact && <EmojiPicker onSelect={onReact} />}
        </section>

        <section className='panel p-2.5' aria-label={`Taquilla de ${shown.name}`}>
          <div className='mb-1 flex min-h-8 items-center justify-between px-1.5'>
            <h2 className='truncate font-bold'>{shown.id === meId ? 'Tu taquilla' : `Taquilla de ${shown.name}`}</h2>
            {viewId && viewId !== (meId ?? current.id)
              ? <button className='text-accent text-sm font-bold underline underline-offset-4' onClick={() => setViewId(null)}>Volver</button>
              : <span className='text-lg font-extrabold tabular-nums'>{shown.score}</span>}
          </div>
          <Taquilla player={shown} game={game} active={boardActive} onScore={score} />
        </section>
      </div>

      {rules && <RulesDialog onClose={() => setRules(false)} />}
      {showResult && game.result && <ResultDialog game={game} onRematch={onRematch} onExit={onExit} onClose={() => setShowResult(false)} />}
    </main>
  )
}
