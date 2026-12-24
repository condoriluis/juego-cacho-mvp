'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BookOpen, Minus, Plus, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import * as E from '@/lib/engine'
import { LEVEL_LABEL } from '@/lib/labels'
import { getLastRoom, getLocalGame, getName, getToken, saveLocalGame, saveName } from '@/lib/session'
import { ask, getSocket, OUTDATED, PROTOCOL } from '@/lib/socket'
import { unlockAudio } from '@/lib/sound'
import { cn } from '@/lib/utils'
import { ThemeSwitch } from '@/components/ui/theme-switch'
import { RulesDialog } from './components/Dialogs'
import { PairsSwitch, RuleOptions } from './components/Lobby'

type Mode = 'bots' | 'local' | 'online'
const MODES: [Mode, string][] = [['bots', 'Contra bots'], ['local', 'Mismo celular'], ['online', 'En línea']]
const BOT_NAMES = ['Condorito', 'Doña Juana', 'Tata Lucho', 'La Imilla', 'El Chapaco']

export default function Home() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('bots')
  const [name, setName] = useState('')
  const [bots, setBots] = useState(1)
  const [level, setLevel] = useState(2)
  const [names, setNames] = useState(['', ''])
  const [options, setOptions] = useState({ dormida: true, alalay: true, pairs: false })
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState<{ local?: E.Game; room?: string }>({})
  const [rules, setRules] = useState(false)

  useEffect(() => {
    setName(getName())
    router.prefetch('/local')
    const local = getLocalGame()?.game
    setSaved({ local: local?.status === 'playing' ? local : undefined, room: getLastRoom() })
    // Adelanta la conexión y despierta al servidor. Si se llegó con "atrás" desde una sala,
    // se reconecta para quedar como ausente, sin perder el asiento.
    const s = getSocket()
    if (s.connected) s.disconnect().connect()
  }, [router])

  const needName = () => {
    if (name.trim()) { saveName(name.trim()); return true }
    toast.error('Escribe tu nombre')
    document.getElementById('name')?.focus()
    return false
  }

  const { pairs } = options
  // Por parejas: 4 o 6 en la mesa. Contra bots, tu compañero también es un bot.
  const setPairs = (on: boolean) => {
    setOptions((p) => ({ ...p, pairs: on }))
    if (on) setNames((p) => (p.length === 6 ? p : Array.from({ length: 4 }, (_, i) => p[i] ?? '')))
  }
  const rivals = pairs ? (bots > 3 ? 2 : 1) : bots

  const startLocal = () => {
    let players: E.Player[]
    if (mode === 'bots') {
      if (!needName()) return
      players = [E.newPlayer({ id: 'me', name: name.trim() }), ...BOT_NAMES.slice(0, pairs ? rivals * 2 + 1 : bots).map((n, i) => E.newPlayer({ id: 'bot' + i, name: n, isBot: true, level }))]
    } else {
      players = names.map((n, i) => E.newPlayer({ id: 'p' + i, name: n.trim() || `Jugador ${i + 1}` }))
    }
    unlockAudio()
    saveLocalGame({ game: E.start(E.newGame(players, options)) })
    router.push('/local')
  }

  const createRoom = async () => {
    if (!needName()) return
    unlockAudio()
    setCreating(true)
    const res = await ask('room:create', { name: name.trim(), hostName: name.trim(), token: getToken() }, 60000)
    setCreating(false)
    if (!res.ok) return void toast.error(res.error || 'No se pudo crear la sala')
    if (res.v !== PROTOCOL) return void toast.error(OUTDATED, { duration: 6000 })
    router.push('/room/' + res.code)
  }

  const joinRoom = (e: React.FormEvent) => {
    e.preventDefault()
    if (!needName()) return
    if (code.trim().length !== 6) return void toast.error('El código tiene 6 caracteres')
    unlockAudio()
    router.push('/room/' + code.trim())
  }

  return (
    <main>
      <div className='aguayo' />
      <div className='mx-auto max-w-md px-4 pb-8'>
        <div className='flex justify-end pt-1'>
          <button className='icon-btn' aria-label='Ver las reglas' onClick={() => setRules(true)}><BookOpen size={20} /></button>
          <ThemeSwitch />
        </div>
        <h1 className='text-center text-5xl font-black tracking-tight'>Cacho</h1>
        <p className='text-ink-2 mt-1 mb-6 text-center'>El juego de dados boliviano, con vaso y todo</p>

        {(saved.local || saved.room) && (
          <div className='mb-4 grid gap-2'>
            {saved.local && <button className='btn' onClick={() => router.push('/local')}><RotateCcw size={18} /> Continuar partida ({saved.local.options.pairs ? 'parejas, ' : ''}ronda {saved.local.round})</button>}
            {saved.room && <button className='btn' onClick={() => router.push('/room/' + saved.room)}><RotateCcw size={18} /> Volver a la sala {saved.room}</button>}
          </div>
        )}

        <div className='panel overflow-hidden'>
          <div className='grid grid-cols-3 border-b' role='tablist'>
            {MODES.map(([m, label]) => (
              <button key={m} role='tab' aria-selected={mode === m} onClick={() => setMode(m)}
                className={cn('min-h-12 text-sm font-bold', mode === m ? 'text-accent shadow-[inset_0_-3px_var(--accent)]' : 'text-ink-2')}>{label}</button>
            ))}
          </div>

          <div className='grid gap-4 p-5'>
            {mode !== 'local' && (
              <div>
                <label htmlFor='name' className='mb-1 block text-sm font-semibold'>Tu nombre</label>
                <input id='name' className='field' value={name} maxLength={20} autoComplete='nickname' placeholder='Ej.: Lucía' onChange={(e) => setName(e.target.value)} />
              </div>
            )}

            {mode === 'bots' && (
              <>
                <PairsSwitch pairs={pairs} onChange={setPairs} />
                {pairs
                  ? <Stepper label='Parejas rivales' value={rivals} min={1} max={2} onChange={(n) => setBots(n === 2 ? 5 : 3)} />
                  : <Stepper label='Rivales' value={bots} min={1} max={5} onChange={setBots} />}
                <div>
                  <p className='mb-1 text-sm font-semibold'>Dificultad</p>
                  <div className='grid grid-cols-3 gap-2'>
                    {[1, 2, 3].map((l) => <button key={l} aria-pressed={level === l} onClick={() => setLevel(l)} className={cn('btn !px-2', level === l && '!bg-ink !text-paper')}>{LEVEL_LABEL[l]}</button>)}
                  </div>
                </div>
              </>
            )}

            {mode === 'local' && (
              <>
                <PairsSwitch pairs={pairs} onChange={setPairs} />
                <Stepper label='Jugadores' value={names.length} min={pairs ? 4 : 2} max={E.MAX_PLAYERS} step={pairs ? 2 : 1} onChange={(n) => setNames((p) => Array.from({ length: n }, (_, i) => p[i] ?? ''))} />
                <div className='grid gap-2'>
                  {names.map((n, i) => (
                    <React.Fragment key={i}>
                    {pairs && i % 2 === 0 && <p className='text-accent text-xs font-bold'>Pareja {i / 2 + 1}</p>}
                    <input className='field' aria-label={`Nombre del jugador ${i + 1}`} placeholder={`Jugador ${i + 1}`} maxLength={20} value={n}
                      onChange={(e) => setNames((p) => p.map((v, j) => (j === i ? e.target.value : v)))} />
                    </React.Fragment>
                  ))}
                </div>
              </>
            )}

            {mode !== 'online' ? (
              <>
                <RuleOptions options={options} onChange={(o) => setOptions((p) => ({ ...p, ...o }))} />
                <button className='btn btn-primary !min-h-14 text-lg' onClick={startLocal}>Jugar</button>
              </>
            ) : (
              <>
                <button className='btn btn-primary !min-h-14 text-lg' disabled={creating} onClick={createRoom}>{creating ? 'Conectando…' : 'Crear sala'}</button>
                <form className='flex gap-2 border-t pt-4' onSubmit={joinRoom}>
                  <input className='field font-mono uppercase' aria-label='Código de sala' placeholder='Código' maxLength={6} autoCapitalize='characters' autoComplete='off' value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
                  <button className='btn flex-none'>Unirse</button>
                </form>
                <p className='text-ink-2 text-center text-sm'>Hasta {E.MAX_PLAYERS} jugadores por sala</p>
              </>
            )}
          </div>
        </div>
        <p className='text-ink-2 mt-6 text-center text-xs'>© {new Date().getFullYear()} Desarrollado por Luis Alberto</p>
      </div>
      {rules && <RulesDialog onClose={() => setRules(false)} />}
    </main>
  )
}

function Stepper({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <div className='flex items-center justify-between'>
      <span className='text-sm font-semibold'>{label}</span>
      <div className='flex items-center gap-2'>
        <button className='btn !px-3' aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - step)}><Minus size={18} /></button>
        <span className='w-8 text-center text-xl font-extrabold tabular-nums' aria-live='polite'>{value}</span>
        <button className='btn !px-3' aria-label={`Más ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + step)}><Plus size={18} /></button>
      </div>
    </div>
  )
}
