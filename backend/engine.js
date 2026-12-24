/**
 * Motor de Cacho Alalay (Bolivia). Lógica pura, sin red ni DOM.
 *
 * ESTE ARCHIVO EXISTE DOS VECES, idéntico: backend/engine.js y
 * frontend/lib/engine.js (cada carpeta se despliega por separado).
 * Edita el del backend y ejecuta `npm run sync-engine`; los tests fallan si difieren.
 */

const NUMBERS = ['balas', 'tontos', 'tricas', 'cuadras', 'quinas', 'senas']
const GAMES = ['escalera', 'full', 'poker']
const BOXES = [...NUMBERS, ...GAMES, 'grande']
// Puntos "de huevo"; de mano suman 5 más (la grande vale 50; al primer tiro es dormida).
const BASE = { escalera: 20, full: 30, poker: 40, grande: 50 }
const MANO_BONUS = 5
const MAX_PLAYERS = 6
const STRAIGHTS = ['12345', '23456']

const opposite = (v) => 7 - v

function boxPoints(dice, box, mano) {
  const n = NUMBERS.indexOf(box) + 1
  if (n > 0) return dice.filter((d) => d === n).length * n
  const counts = [0, 0, 0, 0, 0, 0, 0]
  for (const d of dice) counts[d]++
  const max = Math.max(...counts)
  let ok = false
  if (box === 'escalera') ok = STRAIGHTS.includes([...dice].sort().join(''))
  else if (box === 'full') ok = counts.includes(3) && counts.includes(2)
  else if (box === 'poker') ok = max >= 4
  else ok = max === 5
  if (!ok) return 0
  return BASE[box] + (mano && GAMES.includes(box) ? MANO_BONUS : 0)
}

const total = (card) => Object.values(card).reduce((s, c) => s + c.pts, 0)

function newPlayer({ id, name, isBot = false, level = 2 }) {
  return { id, name, isBot, ...(isBot ? { level } : {}), card: {}, score: 0, connected: true }
}

function newGame(players = [], options = {}) {
  return {
    v: 5,
    status: 'lobby',
    options: { dormida: true, alalay: true, pairs: false, ...options },
    players,
    turn: 0,
    round: 1,
    maxRounds: BOXES.length,
    ...freshTurn(),
    rollId: 0,
    sobre: null,
    noted: false,
    series: null,
    last: null,
    result: null,
  }
}

function freshTurn() {
  // rolled: qué dados salieron del vaso en el último tiro
  return { dice: [1, 2, 3, 4, 5], throws: 0, rolled: [true, true, true, true, true], flips: [] }
}

/**
 * Por parejas: compañeros contiguos en la lista (0-1, 2-3, 4-5) y una taquilla por
 * pareja, que se guarda igual en ambos jugadores. En individual cada uno es su equipo.
 */
const sizeOf = (game) => (game.options.pairs ? 2 : 1)
const PAIRS_ERROR = 'Por parejas se juega con 4 o 6 jugadores'
const validCount = (game, n) => (game.options.pairs ? n === 4 || n === 6 : n >= 2)

function start(game) {
  const size = sizeOf(game)
  const key = game.players.map((p) => p.id).join()
  const { series } = game
  return {
    ...game,
    // Campeonato por parejas: al mejor de tres. La revancha continúa la serie abierta.
    series: size === 1 ? null
      : series && series.key === key && series.champion === null ? series
        : { key, wins: Array(game.players.length / 2).fill(0), champion: null },
    sobre: null,
    noted: false,
    status: 'playing',
    players: game.players.map((p, i) => ({ ...p, team: Math.floor(i / size), card: {}, score: 0 })),
    turn: 0,
    round: 1,
    ...freshTurn(),
    last: null,
    result: null,
  }
}

const fail = (error) => ({ ok: false, error })

const allEqual = (dice) => dice.every((d) => d === dice[0])
/** El volteo es obligatorio tras el segundo tiro, salvo que ya haya salido la grande. */
const mustFlip = (g) => g.throws === 2 && g.flips.length === 0 && !allEqual(g.dice)
/** De mano: al primer tiro. Con el segundo ya es de huevo. */
const isMano = (g) => g.throws === 1
const canScore = (g) => g.status === 'playing' && g.throws > 0 && !mustFlip(g)

/** keep[i] = true deja ese dado en la mesa. randomDie() devuelve 1..6. */
function roll(game, keep, randomDie) {
  if (game.status !== 'playing') return fail('La partida no está en curso')
  if (game.throws >= 2) return fail('Ya usaste tus dos tiros')
  const rolled = game.dice.map((_, i) => game.throws === 0 || !(Array.isArray(keep) && keep[i] === true))
  if (!rolled.includes(true)) return fail('Devuelve al menos un dado al vaso')
  const g = {
    ...game,
    dice: game.dice.map((d, i) => (rolled[i] ? randomDie() : d)),
    throws: game.throws + 1,
    rolled,
    flips: [],
    rollId: game.rollId + 1,
  }
  const dormida = g.options.dormida && g.throws === 1 && allEqual(g.dice)
  if (!dormida) return { ok: true, game: g }
  // Dormida: cinco iguales al primer tiro ganan la partida en el acto.
  return { ok: true, game: finish(g, [g.players[g.turn].team], 'dormida') }
}

/** Voltea un dado a su cara opuesta; volver a tocarlo lo deshace. */
function flip(game, i) {
  if (game.status !== 'playing') return fail('La partida no está en curso')
  if (game.throws !== 2) return fail('Los dados se voltean después del segundo tiro')
  if (!Number.isInteger(i) || i < 0 || i > 4) return fail('Dado inválido')
  const undo = game.flips.includes(i)
  if (!undo && game.flips.length >= 2) return fail('Solo puedes voltear dos dados')
  return {
    ok: true,
    game: {
      ...game,
      dice: game.dice.map((d, j) => (j === i ? opposite(d) : d)),
      flips: undo ? game.flips.filter((j) => j !== i) : [...game.flips, i],
    },
  }
}

function withScore(game, box, pts, mano) {
  const { team } = game.players[game.turn]
  return game.players.map((p) => {
    if (p.team !== team) return p
    const card = { ...p.card, [box]: { pts, mano } }
    return { ...p, card, score: total(card) }
  })
}

function finish(game, teams, reason) {
  let { series } = game
  if (series && teams.length === 1) {
    const wins = series.wins.map((w, t) => w + (t === teams[0] ? 1 : 0))
    series = { ...series, wins, champion: wins[teams[0]] === 2 ? teams[0] : null }
  }
  const winners = game.players.filter((p) => teams.includes(p.team)).map((p) => p.id)
  return { ...game, series, status: 'ended', result: { winners, reason } }
}

/**
 * Alalay: gana la partida quien tiene la grande y además
 * - panza de oro: escalera, full y póker de mano; o
 * - póker o más (cuatro dados) en las seis casillas de números.
 */
function alalay(card) {
  if (!card.grande || !card.grande.pts) return null
  if (GAMES.every((b) => card[b] && card[b].pts > 0 && card[b].mano)) return 'panza'
  if (NUMBERS.every((b, i) => card[b] && card[b].pts >= 4 * (i + 1))) return 'numeros'
  return null
}

const openBoxes = (game) => BOXES.filter((b) => !game.players[game.turn].card[b])
/** Tras el segundo tiro y los volteos, ninguna casilla libre suma puntos. */
const nothingFits = (g) => canScore(g) && g.throws === 2 && openBoxes(g).every((b) => !boxPoints(g.dice, b, false))
/** Primer intento de la pareja: aún falta el del compañero. */
const firstTry = (g) => Boolean(g.options.pairs) && g.turn % 2 === 0
/** Tachar: solo si nada sirve y, por parejas, solo si el turno terminaría sin anotar. */
const canErase = (g) => nothingFits(g) && !firstTry(g) && !g.sobre && !g.noted
/** Pasar sin anotar: el primero si nada le sirve; el segundo si la pareja ya anotó. */
const canPass = (g) => g.status === 'playing' && Boolean(g.options.pairs) && (firstTry(g) ? nothingFits(g) : g.noted && g.throws > 0)

/** Anota en una casilla; si ninguna sirve, la tacha con 0. */
function score(game, box) {
  if (game.status !== 'playing') return fail('La partida no está en curso')
  if (game.throws === 0) return fail('Primero lanza los dados')
  if (mustFlip(game)) return fail('Debes voltear un dado antes de anotar')
  if (!BOXES.includes(box)) return fail('Casilla inválida')
  const player = game.players[game.turn]
  if (player.card[box]) return fail('Casilla ya utilizada')

  const mano = isMano(game)
  const pts = boxPoints(game.dice, box, mano)
  if (!pts && !canErase(game)) return fail('Solo puedes tachar cuando ninguna casilla te sirve')
  const players = withScore(game, box, pts, mano && pts > 0)
  const last = { type: 'score', playerId: player.id, box, pts, mano: mano && pts > 0 }
  return { ok: true, game: afterScore({ ...game, players, last }) }
}

function afterScore(g) {

  const won = g.options.alalay && alalay(g.players[g.turn].card)
  if (won) return finish(g, [g.players[g.turn].team], won)
  return nextTurn({ ...g, noted: true, sobre: null })
}

/** Pasa al compañero o al siguiente equipo con casillas libres; si no queda ninguno, termina. */
function nextTurn(g) {
  const size = sizeOf(g)
  const hasOpen = (team) => BOXES.some((b) => !g.players[team * size].card[b])
  const { team } = g.players[g.turn]
  if (firstTry(g) && hasOpen(team)) return { ...g, turn: g.turn + 1, ...freshTurn() }
  const teams = g.players.length / size
  for (let k = 1; k <= teams; k++) {
    const next = (team + k) % teams
    if (hasOpen(next)) {
      return { ...g, turn: next * size, round: g.round + (team + k >= teams ? 1 : 0), sobre: null, noted: false, ...freshTurn() }
    }
  }
  const best = Math.max(...g.players.map((p) => p.score))
  return finish(g, [...new Set(g.players.filter((p) => p.score === best).map((p) => p.team))], 'puntos')
}

/** Deja la jugada "sobre": queda reservada mientras juega el compañero. */
function sobre(game, box) {
  if (!canScore(game) || !firstTry(game)) return fail('Solo el primero de la pareja puede dejar una jugada sobre')
  const player = game.players[game.turn]
  if (!BOXES.includes(box) || player.card[box]) return fail('Casilla no disponible')
  const mano = isMano(game)
  const pts = boxPoints(game.dice, box, mano)
  if (!pts) return fail('Esa casilla no suma puntos')
  const saved = { box, pts, mano }
  return { ok: true, game: nextTurn({ ...game, sobre: saved, last: { type: 'sobre', playerId: player.id, ...saved } }) }
}

/** El segundo de la pareja anota la jugada que su compañero dejó "sobre". */
function useSobre(game) {
  if (game.status !== 'playing' || !game.sobre) return fail('No hay ninguna jugada sobre')
  if (game.throws === 0) return fail('Primero lanza los dados')
  const { box, pts, mano } = game.sobre
  const last = { type: 'score', playerId: game.players[game.turn].id, box, pts, mano }
  return { ok: true, game: afterScore({ ...game, players: withScore(game, box, pts, mano), last }) }
}

function pass(game) {
  if (!canPass(game)) return fail('Ahora no puedes pasar')
  return { ok: true, game: nextTurn({ ...game, last: { type: 'pass', playerId: game.players[game.turn].id } }) }
}

// ---------------------------------------------------------------- Bots

// Lo que suele rendir cada casilla: gastar una por debajo de eso es mal negocio.
const PAR = { balas: 2, tontos: 5, tricas: 8, cuadras: 11, quinas: 14, senas: 17, escalera: 16, full: 21, poker: 19, grande: 7 }

/** Todas las formas de voltear: ninguna (solo con la grande hecha), uno o dos dados. */
const FLIP_SETS = (() => {
  const sets = [[]]
  for (let i = 0; i < 5; i++) sets.push([i])
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) sets.push([i, j])
  return sets
})()

// Puntos de cada mano posible, calculados una sola vez: el bot evalúa miles.
const pointsCache = new Map()
function pointsFor(dice, mano) {
  let key = mano ? 1 : 0
  for (const d of dice) key += 2 * 8 ** (d - 1)
  let row = pointsCache.get(key)
  if (!row) pointsCache.set(key, (row = BOXES.map((box) => boxPoints(dice, box, mano))))
  return row
}

/** Tiradas distintas de n dados (sin importar el orden) con su probabilidad. */
const ROLLS = [0, 1, 2, 3, 4, 5].map((n) => {
  const out = new Map()
  for (let o = 0; o < 6 ** n; o++) {
    const d = []
    for (let k = 0, r = o; k < n; k++, r = Math.floor(r / 6)) d.push((r % 6) + 1)
    const key = d.sort().join('')
    const e = out.get(key) || { d, p: 0 }
    e.p += 1 / 6 ** n
    out.set(key, e)
  }
  return [...out.values()]
})

function bestBox(dice, card, mano, smart) {
  let best = null
  const row = pointsFor(dice, mano)
  for (let b = 0; b < BOXES.length; b++) {
    const box = BOXES[b]
    if (card[box]) continue
    const pts = row[b]
    const value = smart ? pts - PAR[box] : pts
    // No se tacha si algo suma. A igualdad se sacrifica la casilla menos valiosa.
    if (best && best.pts > 0 && !pts) continue
    if (!best || (pts > 0 && !best.pts) || value > best.value || (value === best.value && PAR[box] < PAR[best.box])) best = { box, pts, value }
  }
  return best
}

function bestFinish(dice, card, smart) {
  let best = null
  for (const flips of FLIP_SETS) {
    if (!flips.length && !allEqual(dice)) continue
    const d = dice.map((v, i) => (flips.includes(i) ? opposite(v) : v))
    const b = bestBox(d, card, false, smart)
    if (!best || b.value > best.value) best = { ...b, flips }
  }
  return best
}

/** Valor esperado de cada forma de guardar dados, por enumeración exacta. */
function bestKeep(dice, card, smart) {
  const memo = new Map()
  const finishValue = (d) => {
    const key = [...d].sort().join('')
    if (!memo.has(key)) memo.set(key, bestFinish(d, card, smart).value)
    return memo.get(key)
  }
  const seen = new Set()
  let best = null
  for (let mask = 0; mask < 31; mask++) {
    const kept = dice.filter((_, i) => mask & (1 << i))
    const key = [...kept].sort().join('')
    if (seen.has(key)) continue
    seen.add(key)
    const n = 5 - kept.length
    let value = 0
    for (const { d, p } of ROLLS[n]) value += p * finishValue([...kept, ...d])
    if (!best || value > best.value) best = { value, keep: dice.map((_, i) => Boolean(mask & (1 << i))) }
  }
  return best
}

/** Con la mano ya decidida: anotar o, por parejas, dejar sobre, usar lo reservado o pasar. */
function settle(game, { box, pts }) {
  const gain = pts - PAR[box]
  const { sobre: saved } = game
  if (firstTry(game)) {
    if (!pts) return { type: 'pass' }
    return { type: gain >= 0 ? 'score' : 'sobre', box }
  }
  if (saved) return pts && gain > saved.pts - PAR[saved.box] ? { type: 'score', box } : { type: 'use' }
  if (game.noted) return pts && gain >= 0 ? { type: 'score', box } : { type: 'pass' }
  return { type: 'score', box }
}

/** Siguiente acción de un bot. */
function botAction(game) {
  const { card, level = 2 } = game.players[game.turn]
  const smart = level >= 3
  if (game.throws === 0) return { type: 'roll', keep: [] }
  if (game.throws === 1) {
    const now = bestBox(game.dice, card, true, smart)
    if (level === 1) {
      // Principiante: guarda el número que más se repite y prueba suerte.
      if (now.pts >= 25) return settle(game, now)
      if (allEqual(game.dice)) return now.pts ? settle(game, now) : { type: 'roll', keep: [] }
      const count = (v) => game.dice.filter((d) => d === v).length
      const top = [...game.dice].sort((a, b) => count(b) - count(a) || b - a)[0]
      return { type: 'roll', keep: game.dice.map((d) => d === top) }
    }
    const again = bestKeep(game.dice, card, smart)
    return now.pts > 0 && now.value >= again.value ? settle(game, now) : { type: 'roll', keep: again.keep }
  }
  if (game.flips.length) {
    // Tras el primer volteo: ¿compensa voltear otro?
    const now = bestBox(game.dice, card, false, smart)
    if (game.flips.length === 1 && level > 1) {
      let best = null
      for (let i = 0; i < 5; i++) {
        if (game.flips.includes(i)) continue
        const b = bestBox(game.dice.map((v, j) => (j === i ? opposite(v) : v)), card, false, smart)
        if (!best || b.value > best.value) best = { ...b, i }
      }
      if (best.value > now.value) return { type: 'flip', i: best.i }
    }
    return settle(game, now)
  }
  const plan = bestFinish(game.dice, card, smart)
  return plan.flips.length ? { type: 'flip', i: plan.flips[0] } : settle(game, plan)
}

function apply(game, action, randomDie) {
  if (!action) return fail('Acción inválida')
  if (action.type === 'roll') return roll(game, action.keep, randomDie)
  if (action.type === 'flip') return flip(game, action.i)
  if (action.type === 'score') return score(game, action.box)
  if (action.type === 'sobre') return sobre(game, action.box)
  if (action.type === 'use') return useSobre(game)
  if (action.type === 'pass') return pass(game)
  return fail('Acción inválida')
}

module.exports = {
  NUMBERS, GAMES, BOXES, MAX_PLAYERS,
  opposite, boxPoints, newPlayer, newGame, start,
  roll, flip, score, apply, mustFlip, isMano, canScore, canErase, canPass, firstTry, validCount, PAIRS_ERROR, botAction,
}
