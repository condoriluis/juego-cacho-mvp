import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import * as E from '@/lib/engine'
import { getLocalGame, saveLocalGame } from '@/lib/session'

function randomDie() {
  const b = new Uint8Array(1)
  do crypto.getRandomValues(b)
  while (b[0] >= 252) // descarta el resto para no sesgar el dado
  return (b[0] % 6) + 1
}

/** Partida en este dispositivo: sin servidor y sin latencia. */
export function useLocalGame() {
  const [game, setGame] = useState<E.Game | null | undefined>(undefined)

  useEffect(() => setGame(getLocalGame()?.game ?? null), [])
  useEffect(() => { if (game) saveLocalGame({ game }) }, [game])

  const act = useCallback((action: E.Action) => {
    if (!game) return
    const r = E.apply(game, action, randomDie)
    if (r.ok) setGame(r.game)
    else toast.warning(r.error)
  }, [game])

  useEffect(() => {
    if (!game || game.status !== 'playing' || !game.players[game.turn].isBot) return
    const delay = game.throws === 0 ? 700 : game.flips.length ? 800 : 1400
    const t = setTimeout(() => act(E.botAction(game)), delay)
    return () => clearTimeout(t)
  }, [game, act])

  const restart = useCallback(() => setGame((g) => g && E.start(g)), [])
  return { game, act, restart }
}
