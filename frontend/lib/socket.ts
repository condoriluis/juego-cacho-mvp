import { io, type Socket } from 'socket.io-client'

export const PROTOCOL = 4
export const OUTDATED = 'El servidor de partidas en línea todavía no está actualizado. Mientras tanto puedes jugar contra bots o en este mismo celular.'

let socket: Socket | null = null

/** Conexión única para toda la app: pasar del inicio a la sala no reconecta. */
export function getSocket() {
  socket ??= io(process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:5000', {
    transports: ['websocket', 'polling'],
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
    timeout: 20000,
  })
  return socket
}

export type Ack = { ok: boolean; error?: string; [k: string]: any }

export async function ask(event: string, payload: object = {}, timeout = 8000): Promise<Ack> {
  try {
    return await getSocket().timeout(timeout).emitWithAck(event, payload)
  } catch {
    return { ok: false, error: 'El servidor no responde. Revisa tu conexión.' }
  }
}
