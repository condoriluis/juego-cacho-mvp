'use client'

import React, { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useLocalGame } from '@/hooks/useLocalGame'
import { GameTable } from '../components/GameTable'

export default function LocalPage() {
  const router = useRouter()
  const { game, act, restart } = useLocalGame()

  useEffect(() => { if (game === null) router.replace('/') }, [game, router])
  if (!game) return null

  const humans = game.players.filter((p) => !p.isBot)
  return (
    <GameTable game={game} meId={humans.length === 1 ? humans[0].id : null} title={humans.length === 1 ? 'Contra bots' : 'En este celular'}
      act={act} onExit={() => router.push('/')} onRematch={restart} />
  )
}
