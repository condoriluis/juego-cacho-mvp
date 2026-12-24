'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, LogOut, Volume2, VolumeX } from 'lucide-react'
import { boxPoints, BOXES, canErase, canPass, canScore, firstTry, mustFlip, type Action, type Box, type Game } from '@/lib/engine'
import { BOX_LABEL } from '@/lib/labels'
import { beep, isMuted, play, setMuted, vibrate } from '@/lib/sound'
import { getKeep, saveKeep } from '@/lib/session'
import { sidesOf } from '@/lib/sides'
import { cn } from '@/lib/utils'
import { EMOJIS, EmojiPicker } from '@/components/ui/emoji-picker'
import { ThemeSwitch } from '@/components/ui/theme-switch'
import type { Clock, Live, LiveLink, Reaction } from '@/hooks/useOnlineGame'
import { ClockBar, ClockNumber } from './Clock'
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
  live?: Live | null
  link?: LiveLink
  clock?: Clock | null
  onReact?: (name: string) => void
  onExit: () => void
  onRematch?: () => void
  onLobby?: () => void
}

export function GameTable({ game, meId, title, online = true, act, reactions = [], live, link, clock, onReact, onExit, onRematch, onLobby }: Props) {
  const current = game.players[game.turn]
  const playing = game.status === 'playing'
  const isMine = playing && !current.isBot && (meId === null || current.id === meId)
  const myTurn = isMine && !clock?.expired

  const sides = sidesOf(game)
  const { pairs } = game.options
  const mate = pairs ? game.players[game.turn ^ 1] : null

  const rollKey = [title, game.rollId, game.turn, ...game.dice].join()
  const [reserve, setReserve] = useState(false)
  const [keep, setKeep] = useState<boolean[]>(() => (myTurn && game.throws === 1 && getKeep(rollKey)) || NONE)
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
    if (last?.type === 'score' && JSON.stringify(last) !== JSON.stringify(seenLast.current)) play('score')
    seenLast.current = last
  }, [game])

  const seenTurn = useRef(`${game.turn}:${game.status}`)
  useEffect(() => {
    const turn = `${game.turn}:${game.status}`
    if (seenTurn.current === turn) return // al recargar se conservan los dados guardados
    seenTurn.current = turn
    setKeep(NONE); setViewId(null); setReserve(false)
  }, [game.turn, game.status])
  useEffect(() => { if (myTurn && game.throws === 1) saveKeep(rollKey, keep) }, [myTurn, game.throws, rollKey, keep])

  useEffect(() => {
    if (game.status !== 'ended') return setShowResult(false)
    const t = setTimeout(() => { setShowResult(true); play('win') }, game.result?.reason === 'dormida' ? 1700 : 650)
    return () => clearTimeout(t)
  }, [game.status, game.result?.reason])

  // Quien juega transmite sus dados guardados y el vaso; los demás lo ven al instante.
  const agitating = shaking || waiting
  useEffect(() => {
    if (link && myTurn && online) link.send({ rollId: game.rollId, keep, shaking: agitating })
  }, [link, myTurn, online, game.rollId, keep, agitating])
  const seen = !myTurn && playing && live?.playerId === current.id && live.rollId === game.rollId ? live : null
  const shownKeep = seen ? seen.keep : keep
  const remote = Boolean(seen?.shaking)

  // Aviso de turno propio en partidas en línea.
  useEffect(() => { if (link && myTurn) { beep(); vibrate([40, 60, 40]) } }, [link, myTurn])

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

  const score = (box: Box) => { vibrate(20); act({ type: reserve && firstTry(game) ? 'sobre' : 'score', box }) }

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
    const card = strip.current?.children[pairs ? game.turn >> 1 : game.turn] as HTMLElement | undefined
    if (card) strip.current!.scrollTo({ left: card.offsetLeft - 60, behavior: 'smooth' })
  }, [game.turn, pairs])

  const inCup = (i: number) => (playing && game.throws === 0) || ((agitating || remote) && !shownKeep[i])
  const flipsLeft = 2 - game.flips.length
  const dieUsable = (i: number) => myTurn && !busy && !waiting && (game.throws === 1 || (game.throws === 2 && (flipsLeft > 0 || game.flips.includes(i))))
  // Se conserva el id del último tiro en que salió cada dado para que solo esos giren.
  const throwIds = useRef<number[]>([0, 0, 0, 0, 0].map(() => game.rollId))
  if (throwIds.current.every((id) => id !== game.rollId)) throwIds.current = throwIds.current.map((id, i) => (game.rolled[i] ? game.rollId : id))

  const kept = shownKeep.filter(Boolean).length
  const scorable = BOXES.some((b) => !current.card[b] && boxPoints(game.dice, b, false) > 0)
  let guide: string
  if (!playing) guide = 'Partida terminada'
  else if (!myTurn) {
    if (clock?.expired) guide = isMine ? 'Se acabó tu tiempo: juega el automático' : `Se acabó el tiempo de ${current.name}`
    else if (remote) guide = `${current.name} agita el vaso`
    else if (!current.connected) guide = `${current.name} no tiene conexión, esperando…`
    else if (busy) guide = `${current.name} lanzó`
    else if (kept) guide = `${current.name} guarda ${kept} ${kept === 1 ? 'dado' : 'dados'}`
    else guide = game.throws === 0 ? `Turno de ${current.name}` : `${current.name} piensa su jugada`
  }
  else if (waiting || shaking) guide = 'Agitando…'
  else if (busy) guide = '…'
  else if (game.throws === 0) guide = meId === null ? `${current.name}, agita y suelta el vaso` : 'Tu turno: agita y suelta el vaso'
  else if (canPass(game) && firstTry(game)) guide = flipsLeft ? 'Voltea otro dado o pasa' : `Nada sirve: le toca a ${mate!.name}`
  else if (game.throws === 1) guide = !scorable ? (kept === 5 ? 'Devuelve al menos un dado al vaso' : 'Guarda dados y lanza el resto') : kept === 5 ? 'Anota de mano en la taquilla' : kept ? `Lanza los otros ${5 - kept} o anota de mano` : 'Anota de mano o guarda dados'
  else if (mustFlip(game)) guide = 'Toca un dado para voltearlo'
  else if (game.flips.length === 0) guide = '¡Grande! Anótala'
  else if (canErase(game)) guide = flipsLeft ? 'Voltea otro dado o tacha una casilla' : 'Nada sirve: tacha una casilla'
  else guide = flipsLeft ? 'Anota, o voltea otro dado' : 'Elige una casilla'

  const last = game.last
  const lastName = last && game.players.find((p) => p.id === last.playerId)?.name
  let news = ''
  if (last && lastName) {
    if (last.type === 'pass') news = `${lastName} pasó sin anotar`
    else if (last.type === 'sobre') news = `${lastName} dejó sobre ${last.pts} en ${BOX_LABEL[last.box]}`
    else news = last.pts ? `${lastName} anotó ${last.pts} en ${BOX_LABEL[last.box]}` : `${lastName} tachó ${BOX_LABEL[last.box]}`
  }
  const sideOf = (id: string) => sides.find((s) => s.members.some((p) => p.id === id))
  const mine = sideOf(meId ?? current.id) ?? sides[0]
  const shown = (viewId && sideOf(viewId)) || mine
  const boardActive = myTurn && !busy && !waiting && !shaking && shown.team === current.team

  const status = game.throws === 0 ? news : playing ? `${pairs ? `Intento ${firstTry(game) ? 1 : 2} de 2 · ` : ''}Tiro ${game.throws} de 2` : ''
  const running = playing && clock && !clock.expired ? clock : null

  const detail = (side: (typeof sides)[number]) => {
    if (pairs) return `Partidos: ${game.series!.wins[side.team]}`
    const p = side.members[0]
    return p.id === meId ? 'Tú' : p.isBot ? 'Bot' : p.connected ? 'Jugador' : 'Sin conexión'
  }

  return (
    <main>
      <div className='aguayo' />
      <header className='mx-auto flex max-w-[1120px] items-center justify-between px-2 min-[900px]:px-5'>
        <div className='min-w-0 pl-1'>
          <p className='truncate font-extrabold'>{title}</p>
          <p className='text-ink-2 -mt-0.5 text-sm'>{pairs ? `Partido ${game.series!.wins.reduce((a, b) => a + b, playing ? 1 : 0)} · Ronda ${game.round}` : `Ronda ${Math.min(game.round, game.maxRounds)} de ${game.maxRounds}`}{online ? '' : ' · Reconectando…'}</p>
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
          {sides.map((side) => (
            <button key={side.id} className={cn('pcard', pairs && 'pair', playing && side.team === current.team && 'on', shown.team === side.team && 'seen')}
              aria-label={`Ver la taquilla de ${side.name}, ${side.score} puntos`} onClick={() => setViewId(side.id)}>
              <span className='min-w-0'>
                {side.members.map((p) => (
                  <span key={p.id} className={cn('block truncate text-sm font-semibold', !p.connected && 'opacity-50', pairs && 'leading-tight', pairs && playing && p.id === current.id && 'text-accent font-extrabold')}>
                    {p.name}{pairs && p.id === meId ? ' (tú)' : ''}
                  </span>
                ))}
                <span className='block text-2xl leading-none font-extrabold tabular-nums'>{side.score}</span>
                <span className='text-ink-2 block text-[11px]'>{detail(side)}</span>
              </span>
              <MiniTaquilla player={side} />
            </button>
          ))}
        </div>

        <section className={cn('felt', playing && !myTurn && 'watching')} aria-label='Mesa'>
          {running && <ClockBar clock={running} alert={myTurn} />}
          <div className='w-full text-center'>
            <p className={cn('truncate font-bold min-[900px]:text-xl', myTurn && 'text-[#ffe39a]')} aria-live='polite'>{guide}</p>
            <p className='min-h-5 text-sm opacity-80'>
              {running && <ClockNumber clock={running} />}{running && status ? ' · ' : ''}{status}
            </p>
          </div>

          <div className='dice-row'>
            {game.dice.map((v, i) => {
              const flipped = game.flips.includes(i)
              return (
                <Die key={i} index={i} value={v} throwId={throwIds.current[i]} inCup={inCup(i)} kept={shownKeep[i]} flipped={flipped}
                  disabled={!dieUsable(i)} onPress={pressDie}
                  tag={shownKeep[i] ? 'Guardado' : flipped ? 'Volteado' : undefined}
                  label={`Dado ${i + 1}: ${v}. ${game.throws === 2 ? 'Voltear' : 'Guardar'}`} />
              )
            })}
          </div>

          {!playing && !showResult && (
            <button className='btn absolute top-1/2 left-1/2 z-10 -translate-x-1/2' onClick={() => setShowResult(true)}>Ver resultado</button>
          )}

          <Cup enabled={canThrow} waiting={waiting} rollId={game.rollId} onShake={setShaking} onThrow={throwDice}
            remote={remote} link={link} locked={playing && !myTurn ? (isMine ? 'Tiempo agotado' : 'Espera tu turno') : undefined} />

          <div className='pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-1'>
            {reactions.map((r) => (
              <span key={r.id} className='bubble rounded-full bg-black/45 py-1 pr-3 pl-2 text-sm'><span className='text-xl'>{EMOJIS[r.name]}</span> {r.playerName}</span>
            ))}
          </div>
          {onReact && <EmojiPicker onSelect={onReact} />}
        </section>

        <section className='panel p-2.5' aria-label={`Taquilla de ${shown.name}`}>
          <div className='mb-1 flex min-h-8 items-center justify-between px-1.5'>
            <h2 className='truncate font-bold'>{shown !== mine || meId === null ? `Taquilla de ${shown.name}` : pairs ? 'Taquilla de tu pareja' : 'Tu taquilla'}</h2>
            {shown !== mine
              ? <button className='text-accent text-sm font-bold underline underline-offset-4' onClick={() => setViewId(null)}>Volver</button>
              : <span className='text-lg font-extrabold tabular-nums'>{shown.score}</span>}
          </div>
          {pairs && boardActive && (
            <PairActions game={game} mate={mate!.name} reserve={reserve} onReserve={setReserve} act={act} />
          )}
          <Taquilla player={shown} game={game} active={boardActive} onScore={score} />
        </section>
      </div>

      {rules && <RulesDialog onClose={() => setRules(false)} />}
      {showResult && game.result && <ResultDialog game={game} onRematch={onRematch} onLobby={onLobby} onExit={onExit} onClose={() => setShowResult(false)} />}
    </main>
  )
}

/** Decisiones de la pareja: dejar una jugada sobre, usar la reservada o pasar. */
function PairActions({ game, mate, reserve, onReserve, act }: { game: Game; mate: string; reserve: boolean; onReserve: (v: boolean) => void; act: (a: Action) => void }) {
  if (game.throws === 0) return null
  const { sobre } = game
  if (sobre) {
    return <button className='btn btn-primary mb-2 w-full' onClick={() => act({ type: 'use' })}>Anotar lo que dejó {mate}: {sobre.pts} en {BOX_LABEL[sobre.box]}</button>
  }
  if (canPass(game)) {
    return <button className='btn mb-2 w-full' onClick={() => act({ type: 'pass' })}>{firstTry(game) ? `Pasar a ${mate}` : 'Pasar, ya anotamos'}</button>
  }
  if (!firstTry(game) || !canScore(game)) return null
  return (
    <div className='bg-paper-2 mb-2 grid grid-cols-2 gap-1 rounded-xl p-1' role='group' aria-label='Qué hacer con la jugada'>
      {[false, true].map((v) => (
        <button key={String(v)} aria-pressed={reserve === v} onClick={() => onReserve(v)}
          className={cn('min-h-10 min-w-0 rounded-lg px-1 text-sm leading-tight font-bold break-words', reserve === v ? 'bg-paper shadow' : 'text-ink-2')}>{v ? `Dejar sobre a ${mate}` : 'Anotar ya'}</button>
      ))}
    </div>
  )
}
