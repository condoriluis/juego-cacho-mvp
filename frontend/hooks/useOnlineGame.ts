import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import * as E from '@/lib/engine'
import { ask, getSocket, OUTDATED, PROTOCOL } from '@/lib/socket'
import { clearSeat, getRoomCopy, getSeat, getToken, saveRoom, saveSeat } from '@/lib/session'
import { play, playEmoji } from '@/lib/sound'

export type Reaction = { id: string; name: string; playerId: string; playerName: string }
/** Lo que hace el jugador en turno antes de confirmar su jugada. */
export type Live = { playerId: string; rollId: number; keep: boolean[]; shaking: boolean }
export type Clock = { total: number; left: number; expired: boolean; /** Según performance.now() de este equipo. */ deadline: number }
type Move = (x: number, y: number) => void
/** Canal para ver en vivo al jugador en turno. La posición del vaso no pasa por React. */
export type LiveLink = {
  send: (live: Omit<Live, 'playerId'>) => void
  move: Move
  track: (cb: Move) => () => void
}
type RoomState = { v: number; code: string; hostId: string; game: E.Game; clock?: Clock | null; backup?: object }

const MOVE_MS = 33

export function useOnlineGame(code: string, name: string) {
  const [room, setRoom] = useState<RoomState | null>(null)
  const [playerId, setPlayerId] = useState('')
  const [online, setOnline] = useState(true)
  const [error, setError] = useState('')
  const [live, setLive] = useState<Live | null>(null)
  const [reactions, setReactions] = useState<Reaction[]>([])

  // Las jugadas propias se pintan al instante; mientras haya alguna sin confirmar
  // se guarda el último estado del servidor y se aplica al terminar.
  const server = useRef<RoomState | null>(null)
  const pending = useRef(0)

  useEffect(() => {
    if (!name) return
    const s = getSocket()
    let alive = true

    const receive = (st: RoomState) => {
      if (st.code !== code) return
      if (st.backup) saveRoom(st)
      if (st.clock) st = { ...st, clock: { ...st.clock, deadline: performance.now() + st.clock.left } }
      server.current = st
      if (pending.current === 0) setRoom(st)
    }
    const join = async () => {
      const res = await ask('room:join', { code, name, playerName: name, token: getToken(), resume: getSeat(code), saved: getRoomCopy(code) })
      if (!alive) return
      if (!res.ok) {
        if (!s.connected) return // se reintenta al reconectar
        if (getSeat(code)) clearSeat()
        return setError(res.error || 'No se pudo entrar a la sala')
      }
      if (res.v !== PROTOCOL) return setError(OUTDATED)
      saveSeat(code)
      setPlayerId(res.playerId)
      setOnline(true)
      pending.current = 0
      const { ok: _ok, playerId: _id, ...state } = res
      receive(state as unknown as RoomState)
    }
    const onEvent = (e: { type: string; name: string }) => {
      if (e.type === 'joined') { play('join'); toast(`${e.name} entró a la sala`) }
      if (e.type === 'left') { play('leave'); toast(`${e.name} salió de la sala`) }
      if (e.type === 'offline') toast(`${e.name} perdió la conexión`)
    }
    const onReaction = (r: Reaction) => {
      playEmoji(r.name)
      setReactions((prev) => [...prev.slice(-4), r])
      setTimeout(() => setReactions((prev) => prev.filter((x) => x.id !== r.id)), 3500)
    }
    const offline = () => setOnline(false)

    s.on('connect', join)
    s.on('disconnect', offline)
    s.on('connect_error', offline)
    s.on('room:state', receive)
    s.on('room:event', onEvent)
    s.on('player:reaction', onReaction)
    s.on('player:live', setLive)
    if (s.connected) join()
    return () => {
      alive = false
      s.off('connect', join)
      s.off('disconnect', offline)
      s.off('connect_error', offline)
      s.off('room:state', receive)
      s.off('room:event', onEvent)
      s.off('player:reaction', onReaction)
      s.off('player:live', setLive)
    }
  }, [code, name])

  const send = useCallback(async (event: string, payload: object = {}) => {
    const res = await ask(event, payload)
    if (!res.ok) toast.warning(res.error || 'No se pudo completar la acción')
    return res.ok
  }, [])

  const act = useCallback(async (action: E.Action) => {
    pending.current++
    if (action.type !== 'roll') {
      // Voltear y anotar son deterministas; los tiros los decide el servidor.
      setRoom((r) => {
        if (!r) return r
        const res = E.apply(r.game, action, () => 1)
        return res.ok ? { ...r, game: res.game } : r
      })
    }
    await send('game:action', action)
    pending.current = Math.max(0, pending.current - 1)
    if (pending.current === 0 && server.current) setRoom(server.current)
  }, [send])

  const link = useMemo<LiveLink>(() => {
    const s = getSocket()
    let last = 0
    return {
      send: (state) => { if (s.connected) s.emit('player:live', state) },
      move: (x, y) => {
        const now = performance.now()
        if (!s.connected || now - last < MOVE_MS) return
        last = now
        s.volatile.emit('player:move', { x, y })
      },
      track: (cb) => {
        const on = (m: { x: number; y: number }) => cb(m.x, m.y)
        s.on('player:move', on)
        return () => { s.off('player:move', on) }
      },
    }
  }, [])

  return { room, playerId, online, error, reactions, live, link, act, send }
}
