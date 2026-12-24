'use client'

import React, { useEffect, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useOnlineGame } from '@/hooks/useOnlineGame'
import { clearSeat, getName, saveName } from '@/lib/session'
import { ask } from '@/lib/socket'
import { GameTable } from '../../components/GameTable'
import { Lobby } from '../../components/Lobby'

export default function RoomPage() {
  const code = String(useParams().code).toUpperCase()
  const urlName = useSearchParams().get('name')
  const router = useRouter()
  const [name, setName] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const { room, playerId, online, error, reactions, live, link, act, send } = useOnlineGame(code, name ?? '')

  useEffect(() => setName(urlName || getName()), [urlName])

  const exit = () => { ask('room:leave'); clearSeat(); router.push('/') }

  if (error) {
    return (
      <Notice title='No se pudo entrar a la sala'>
        <p className='text-ink-2'>{error}</p>
        <button className='btn btn-primary w-full' onClick={() => router.push('/')}>Volver al inicio</button>
      </Notice>
    )
  }
  if (name === '') {
    return (
      <Notice title={`Sala ${code}`}>
        <form className='grid gap-3 text-left' onSubmit={(e) => { e.preventDefault(); const n = draft.trim(); if (n) { saveName(n); setName(n) } }}>
          <label className='text-sm font-semibold' htmlFor='name'>Tu nombre</label>
          <input id='name' className='field' value={draft} maxLength={20} autoFocus autoComplete='nickname' onChange={(e) => setDraft(e.target.value)} />
          <button className='btn btn-primary' disabled={!draft.trim()}>Entrar a la sala</button>
        </form>
      </Notice>
    )
  }
  if (!room) {
    return (
      <Notice title='Conectando…'>
        <p className='text-ink-2'>Si el servidor estaba dormido puede tardar unos segundos.</p>
        <button className='btn w-full' onClick={() => router.push('/')}>Cancelar</button>
      </Notice>
    )
  }
  if (room.game.status === 'lobby') {
    return <Lobby code={code} game={room.game} hostId={room.hostId} meId={playerId} online={online} send={send} onExit={exit} />
  }
  return (
    <GameTable game={room.game} meId={playerId} title={`Sala ${code}`} online={online} act={act} reactions={reactions} live={live} link={link} clock={room.clock}
      onReact={(r) => send('player:reaction', { name: r })} onExit={exit}
      onRematch={room.hostId === playerId ? () => send('game:start') : undefined}
      onLobby={room.hostId === playerId ? () => send('room:lobby') : undefined} />
  )
}

function Notice({ title, children }: React.PropsWithChildren<{ title: string }>) {
  return (
    <main>
      <div className='aguayo' />
      <div className='grid min-h-[80dvh] place-items-center p-4'>
        <div className='panel w-full max-w-sm space-y-4 p-6 text-center'>
          <h1 className='text-xl font-extrabold'>{title}</h1>
          {children}
        </div>
      </div>
    </main>
  )
}
