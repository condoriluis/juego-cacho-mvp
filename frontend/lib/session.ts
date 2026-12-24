// Identidad del jugador. El token vive en sessionStorage para que dos pestañas
// sean dos jugadores; la copia en localStorage permite volver a la sala tras cerrarla.
const read = (s: Storage, k: string) => { try { return s.getItem(k) } catch { return null } }
const write = (s: Storage, k: string, v: string) => { try { s.setItem(k, v) } catch { /* modo privado */ } }

let memoryToken = ''
export function getToken() {
  const saved = read(sessionStorage, 'cacho:token') || memoryToken
  if (saved) return saved
  memoryToken = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  write(sessionStorage, 'cacho:token', memoryToken)
  return memoryToken
}

/** Última sala en la que se estuvo jugando. */
export const getLastRoom = () => (read(localStorage, 'cacho:seat') || '').split(':')[0]
export const getSeat = (code: string) => {
  const [c, token] = (read(localStorage, 'cacho:seat') || '').split(':')
  return c === code ? token : undefined
}
export const clearSeat = () => { write(localStorage, 'cacho:seat', ''); write(localStorage, 'cacho:sala', '') }

/** Dados marcados para guardar en el tiro actual: se recuperan si se recarga la página. */
export const saveKeep = (roll: string, keep: boolean[]) => write(sessionStorage, 'cacho:guardados', JSON.stringify({ roll, keep }))
export function getKeep(roll: string): boolean[] | null {
  try {
    const s = JSON.parse(read(sessionStorage, 'cacho:guardados') || 'null')
    return s?.roll === roll && s.keep.length === 5 ? s.keep.map(Boolean) : null
  } catch { return null }
}

/** Copia firmada de la partida en línea: con ella la sala vuelve si el servidor se reinicia. */
export const saveRoom = (state: object) => write(localStorage, 'cacho:sala', JSON.stringify(state))
export function getRoomCopy(code: string): object | undefined {
  try {
    const s = JSON.parse(read(localStorage, 'cacho:sala') || 'null')
    return s?.code === code ? s : undefined
  } catch { return undefined }
}
export const saveSeat = (code: string) => write(localStorage, 'cacho:seat', `${code}:${getToken()}`)

export const getName = () => read(localStorage, 'cacho:name') || ''
export const saveName = (name: string) => write(localStorage, 'cacho:name', name)

export type LocalSave = { game: import('./engine').Game }
export function getLocalGame(): LocalSave | null {
  try { return JSON.parse(read(localStorage, 'cacho:partida5') || 'null') } catch { return null }
}
export const saveLocalGame = (s: LocalSave) => write(localStorage, 'cacho:partida5', JSON.stringify(s))
