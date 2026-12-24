'use client'

import React from 'react'
import { Bot, Copy, Crown, LogOut, Play, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { MAX_PLAYERS, type Game } from '@/lib/engine'
import { LEVEL_LABEL } from '@/lib/labels'

type Props = { code: string; game: Game; hostId: string; meId: string; online: boolean; send: (event: string, payload?: object) => void; onExit: () => void }

export function Lobby({ code, game, hostId, meId, online, send, onExit }: Props) {
  const host = hostId === meId
  const { players, options } = game
  const enough = players.filter((p) => p.connected).length >= 2

  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(done) } catch { toast.error('No se pudo copiar. Código: ' + code) }
  }
  const share = async () => {
    const url = `${location.origin}/room/${code}`
    if (navigator.share) await navigator.share({ title: 'Cacho', text: `Juguemos cacho. Sala ${code}`, url }).catch(() => {})
    else copy(url, 'Enlace copiado')
  }

  return (
    <main>
      <div className='aguayo' />
      <div className='mx-auto grid max-w-md gap-4 p-4'>
        <header className='flex items-center justify-between'>
          <h1 className='text-xl font-extrabold'>Sala de espera</h1>
          <button className='icon-btn' aria-label='Salir de la sala' onClick={onExit}><LogOut size={20} /></button>
        </header>

        <section className='panel p-5 text-center'>
          <p className='text-ink-2 text-sm'>Código de la sala</p>
          <p className='my-1 font-mono text-4xl font-extrabold tracking-[.18em]'>{code}</p>
          <div className='mt-3 grid grid-cols-2 gap-2'>
            <button className='btn' onClick={() => copy(code, 'Código copiado')}><Copy size={18} /> Copiar</button>
            <button className='btn' onClick={share}><Share2 size={18} /> Invitar</button>
          </div>
        </section>

        <section className='panel p-4'>
          <h2 className='mb-2 font-bold'>Jugadores ({players.length} de {MAX_PLAYERS})</h2>
          <ul className='divide-y'>
            {players.map((p) => (
              <li key={p.id} className='flex min-h-12 items-center justify-between gap-2'>
                <span className={`flex min-w-0 items-center gap-2 ${p.connected ? '' : 'opacity-50'}`}>
                  {p.isBot ? <Bot size={18} /> : p.id === hostId ? <Crown size={18} className='text-amber-600' /> : <span className='w-[18px]' />}
                  <span className='truncate font-semibold'>{p.name}</span>
                  <span className='text-ink-2 text-sm'>{p.id === meId ? 'Tú' : p.isBot ? LEVEL_LABEL[p.level!] : p.connected ? '' : 'Sin conexión'}</span>
                </span>
                {host && p.isBot && <button className='icon-btn' aria-label={`Quitar a ${p.name}`} onClick={() => send('bot:remove', { id: p.id })}><X size={18} /></button>}
              </li>
            ))}
          </ul>
          {host && players.length < MAX_PLAYERS && (
            <>
              <p className='text-ink-2 mt-3 mb-1.5 text-sm'>Agregar un bot</p>
              <div className='grid grid-cols-3 gap-2'>
                {[1, 2, 3].map((level) => <button key={level} className='btn !px-2' onClick={() => send('bot:add', { level })}>{LEVEL_LABEL[level]}</button>)}
              </div>
            </>
          )}
        </section>

        <section className='panel p-4'>
          <h2 className='font-bold'>Reglas de la mesa</h2>
          <RuleOptions options={options} disabled={!host} onChange={(o) => send('room:options', o)} />
        </section>

        {host ? (
          <button className='btn btn-primary !min-h-14 text-lg' disabled={!enough || !online} onClick={() => send('game:start')}>
            <Play size={20} /> {enough ? 'Empezar partida' : 'Falta al menos un jugador'}
          </button>
        ) : <p className='text-ink-2 text-center'>Esperando a que el anfitrión empiece la partida…</p>}
        {!online && <p className='text-accent text-center font-semibold'>Reconectando…</p>}
      </div>
    </main>
  )
}

export function RuleOptions({ options, disabled, onChange }: { options: Game['options']; disabled?: boolean; onChange: (o: Partial<Game['options']>) => void }) {
  const row = (key: keyof Game['options'], name: string, text: string) => (
    <label className='flex min-h-12 items-center gap-3 py-1.5'>
      <input type='checkbox' className='size-5 flex-none accent-[var(--accent)]' checked={options[key]} disabled={disabled} onChange={(e) => onChange({ [key]: e.target.checked })} />
      <span className='leading-tight'><b className='font-semibold'>{name}</b><span className='text-ink-2 block text-sm'>{text}</span></span>
    </label>
  )
  return (
    <div>
      {row('dormida', 'Dormida', 'Cinco iguales al primer tiro ganan la partida')}
      {row('alalay', 'Alalay', 'La grande con toda la panza de mano, o con póker en todos los números, gana')}
    </div>
  )
}
