// Sonidos con Web Audio: se decodifican una vez y suenan sin retardo.
const FILES = { dice: '/sounds/dice-roll.mp3', score: '/sounds/anotar.mp3', join: '/sounds/unirse.mp3', leave: '/sounds/salir.mp3', win: '/sounds/winner.mp3' }

let ctx: AudioContext | null = null
const buffers = new Map<string, Promise<AudioBuffer | null>>()
let muted: boolean | null = null

export function isMuted() {
  if (muted === null) { try { muted = localStorage.getItem('cacho:muted') === '1' } catch { muted = false } }
  return muted
}
export function setMuted(m: boolean) {
  muted = m
  try { localStorage.setItem('cacho:muted', m ? '1' : '0') } catch { /* modo privado */ }
}

function audio() {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function load(url: string) {
  let b = buffers.get(url)
  if (!b) {
    b = fetch(url).then((r) => r.arrayBuffer()).then((d) => audio().decodeAudioData(d)).catch(() => null)
    buffers.set(url, b)
  }
  return b
}

/** Los navegadores solo permiten audio tras el primer gesto: entonces se precarga. */
export function unlockAudio() {
  audio()
  load(FILES.dice)
  load(FILES.score)
}

async function playUrl(url: string, volume: number) {
  if (isMuted() || typeof AudioContext === 'undefined') return
  const asked = performance.now()
  const buffer = await load(url)
  if (!buffer || performance.now() - asked > 1500) return // llegó tarde: mejor callar
  const a = audio()
  const src = a.createBufferSource()
  const gain = a.createGain()
  gain.gain.value = volume
  src.buffer = buffer
  src.connect(gain).connect(a.destination)
  src.start()
}

export const play = (name: keyof typeof FILES) => playUrl(FILES[name], 0.7)
export const playEmoji = (name: string) => playUrl(`/sounds/emoji/${name}.mp3`, 0.6)

/** Aviso corto: turno propio o últimos segundos del contador. */
export function beep(freq = 660, seconds = 0.12) {
  if (isMuted() || !ctx) return
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.12, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + seconds)
}

/** Golpecito de dado dentro del cubilete. */
export function rattle() {
  if (isMuted() || typeof AudioContext === 'undefined') return
  const a = audio()
  const t = a.currentTime
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(260 + Math.random() * 420, t)
  osc.frequency.exponentialRampToValueAtTime(90, t + 0.05)
  gain.gain.setValueAtTime(0.16, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06)
  osc.connect(gain).connect(a.destination)
  osc.start(t)
  osc.stop(t + 0.07)
}

export const vibrate = (pattern: number | number[]) => { if (!isMuted() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern) }
