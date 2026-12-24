const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const E = require('../engine')

const seq = (...v) => () => v.shift()
const rnd = () => 1 + Math.floor(Math.random() * 6)
const game = (n = 2, options) =>
  E.start(E.newGame(Array.from({ length: n }, (_, i) => E.newPlayer({ id: 'p' + i, name: 'P' + i })), options))
const ok = (r) => (assert.equal(r.ok, true, r.error), r.game)

test('la copia del frontend es idéntica', () => {
  const other = path.join(__dirname, '../../frontend/lib/engine.js')
  assert.equal(fs.readFileSync(other, 'utf8'), fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'))
})

test('puntos por casilla', () => {
  const p = E.boxPoints
  assert.equal(p([6, 6, 6, 1, 2], 'senas', true), 18)
  assert.equal(p([5, 5, 1, 1, 2], 'quinas', false), 10)
  for (const s of [[1, 2, 3, 4, 5], [6, 5, 4, 3, 2]]) {
    assert.equal(p(s, 'escalera', true), 25)
    assert.equal(p(s, 'escalera', false), 20)
  }
  assert.equal(p([3, 4, 5, 6, 1], 'escalera', true), 0)
  assert.equal(p([2, 2, 3, 3, 3], 'full', true), 35)
  assert.equal(p([2, 2, 3, 3, 3], 'full', false), 30)
  assert.equal(p([4, 4, 4, 4, 1], 'poker', true), 45)
  assert.equal(p([4, 4, 4, 4, 1], 'poker', false), 40)
  assert.equal(p([4, 4, 4, 4, 4], 'grande', false), 50)
})

test('tras el segundo tiro hay que voltear uno, y máximo dos', () => {
  let g = ok(E.roll(game(), [], seq(6, 6, 1, 1, 3)))
  assert.equal(E.flip(g, 0).ok, false)
  g = ok(E.roll(g, [true, true, false, false, false], seq(1, 1, 4)))
  assert.equal(E.score(g, 'senas').ok, false)
  g = ok(E.flip(g, 2))
  g = ok(E.flip(g, 3))
  assert.deepEqual(g.dice, [6, 6, 6, 6, 4])
  assert.equal(E.flip(g, 4).ok, false)
  assert.equal(E.roll(g, [], rnd).ok, false)
  assert.equal(ok(E.flip(g, 3)).dice[3], 1)
  g = ok(E.score(g, 'poker'))
  assert.deepEqual(g.players[0].card.poker, { pts: 40, mano: false })
  assert.equal(g.turn, 1)
})

test('relanzar los cinco ya es de huevo: hay que voltear y no es dormida', () => {
  let g = ok(E.roll(ok(E.roll(game(), [], seq(1, 1, 3, 4, 6))), [], seq(5, 2, 3, 3, 3)))
  assert.equal(E.score(g, 'full').ok, false)
  g = ok(E.flip(g, 0))
  assert.equal(ok(E.score(g, 'full')).players[0].card.full.pts, 30)
})

test('grande al segundo tiro: se anota sin voltear', () => {
  const g = ok(E.roll(ok(E.roll(game(), [], seq(1, 1, 3, 4, 6))), [], () => 4))
  assert.equal(g.status, 'playing')
  assert.deepEqual(ok(E.score(g, 'grande')).players[0].card.grande, { pts: 50, mano: false })
})

test('no se puede guardar los cinco ni repetir casilla ni anotar sin lanzar', () => {
  let g = game(1)
  assert.equal(E.score(g, 'balas').ok, false)
  g = ok(E.roll(g, [], seq(1, 1, 3, 4, 6)))
  assert.equal(E.roll(g, [true, true, true, true, true], rnd).ok, false)
  assert.equal(E.score(g, 'toString').ok, false)
  g = ok(E.score(g, 'balas'))
  g = ok(E.roll(g, [], seq(1, 1, 3, 4, 6)))
  assert.equal(E.score(g, 'balas').ok, false)
})

test('dormida gana en el acto, y se puede desactivar', () => {
  let g = ok(E.roll(game(), [], () => 5))
  assert.equal(g.status, 'ended')
  assert.deepEqual(g.result, { winners: ['p0'], reason: 'dormida' })
  g = ok(E.roll(game(2, { dormida: false }), [], () => 5))
  assert.equal(g.status, 'playing')
  assert.equal(ok(E.score(g, 'grande')).players[0].score, 50)
})

test('grande de huevo no es dormida', () => {
  let g = ok(E.roll(game(), [], seq(5, 5, 5, 5, 2)))
  g = ok(E.roll(g, [true, true, true, true, false], seq(2)))
  g = ok(E.flip(g, 4))
  assert.equal(g.status, 'playing')
  assert.equal(ok(E.score(g, 'grande')).players[0].score, 50)
})

test('panza de oro gana la partida', () => {
  const g = game()
  const mano = { pts: 1, mano: true }
  g.players[0].card = { escalera: mano, full: mano, grande: { pts: 50, mano: false } }
  const r = ok(E.score(ok(E.roll(g, [], seq(2, 2, 2, 2, 1))), 'poker'))
  assert.equal(r.result.reason, 'panza')
})

test('alalay de números: póker o más en las seis y la grande', () => {
  const g = game()
  g.players[0].card = { grande: { pts: 50, mano: false } }
  E.NUMBERS.slice(0, 5).forEach((b, i) => { g.players[0].card[b] = { pts: 4 * (i + 1), mano: false } })
  const g1 = ok(E.roll(g, [], seq(6, 6, 6, 6, 1)))
  assert.equal(ok(E.score(g1, 'senas')).result.reason, 'numeros')
  const g2 = ok(E.roll(g, [], seq(6, 6, 6, 2, 1)))
  assert.equal(ok(E.score(g2, 'senas')).status, 'playing')
})

test('solo se tacha si ninguna casilla sirve y ya se usaron los dos tiros', () => {
  const g = game()
  for (const b of E.BOXES) if (b !== 'grande' && b !== 'balas') g.players[0].card[b] = { pts: 1, mano: false }
  const g1 = ok(E.roll(g, [], seq(2, 2, 3, 3, 4)))
  assert.equal(E.score(g1, 'grande').ok, false) // falta el segundo tiro
  const g2 = ok(E.roll(g1, [true, true, true, true, false], seq(6)))
  assert.equal(E.score(ok(E.flip(g2, 4)), 'grande').ok, false) // la bala sirve
  const g3 = ok(E.flip(g2, 0))
  assert.equal(E.canErase(g3), true)
  assert.deepEqual(ok(E.score(g3, 'grande')).players[0].card.grande, { pts: 0, mano: false })
})

test('empate: ganan ambos', () => {
  const g = game(2, { alalay: false })
  const full = Object.fromEntries(E.BOXES.map((b) => [b, { pts: 1, mano: false }]))
  g.players[1].card = full
  g.players[1].score = 10
  const { balas, ...rest } = full
  g.players[0].card = rest
  const r = ok(E.score(ok(E.roll(g, [], seq(1, 2, 2, 4, 6))), 'balas'))
  assert.deepEqual(r.result, { winners: ['p0', 'p1'], reason: 'puntos' })
})

const pairs = (options) => game(4, { pairs: true, ...options })
const T1 = (g, ...d) => ok(E.roll(g, [], seq(...d)))

test('parejas: anota el primero y el segundo puede anotar o pasar', () => {
  let g = ok(E.score(T1(pairs(), 5, 5, 5, 1, 2), 'quinas'))
  assert.equal(g.turn, 1)
  assert.deepEqual(g.players[0].card, g.players[1].card)
  assert.equal(g.players[1].score, 15)
  assert.deepEqual(g.players[2].card, {})
  assert.equal(E.apply(g, { type: 'pass' }).ok, false) // antes debe lanzar
  g = T1(g, 1, 1, 2, 3, 3)
  assert.equal(ok(E.apply(g, { type: 'pass' })).turn, 2)
  const both = ok(E.score(g, 'balas'))
  assert.equal(both.turn, 2)
  assert.equal(both.players[0].score, 17)
  assert.equal(both.noted, false)
})

test('parejas: jugada sobre, y el segundo elige entre esa o la suya', () => {
  const s = ok(E.apply(T1(pairs(), 5, 5, 1, 2, 2), { type: 'sobre', box: 'quinas' }))
  assert.equal(s.turn, 1)
  assert.deepEqual(s.players[0].card, {})
  assert.equal(E.apply(s, { type: 'use' }).ok, false)
  const g = T1(s, 1, 2, 3, 4, 5)
  assert.equal(E.apply(g, { type: 'pass' }).ok, false) // la pareja está obligada a anotar
  assert.equal(E.apply(g, { type: 'sobre', box: 'balas' }).ok, false)
  assert.deepEqual(ok(E.apply(g, { type: 'use' })).players[0].card, { quinas: { pts: 10, mano: true } })
  const own = ok(E.score(g, 'escalera'))
  assert.deepEqual(Object.keys(own.players[0].card), ['escalera'])
  assert.equal(own.sobre, null)
  assert.equal(own.turn, 2)
})

test('parejas: el primero no tacha, pasa; y se salta a la pareja con la taquilla llena', () => {
  const g = pairs({ dormida: false })
  const rest = Object.fromEntries(E.BOXES.filter((b) => b !== 'balas').map((b) => [b, { pts: 1, mano: false }]))
  for (const i of [0, 1]) Object.assign(g.players[i], { card: rest, score: 9 })
  let z = ok(E.flip(ok(E.roll(T1(g, 2, 2, 3, 3, 4), [true, true, true, true, false], seq(4))), 0))
  assert.equal(E.score(z, 'balas').ok, false)
  z = ok(E.apply(z, { type: 'pass' }))
  assert.equal(z.turn, 1)
  z = ok(E.score(T1(z, 1, 1, 2, 3, 3), 'balas'))
  assert.equal(z.turn, 2)
  z = ok(E.score(T1(z, 1, 1, 2, 3, 3), 'balas'))
  z = ok(E.apply(T1(z, 1, 1, 2, 3, 3), { type: 'pass' }))
  assert.equal(z.turn, 2) // la pareja 1 ya terminó
})

test('parejas: serie al mejor de tres', () => {
  let g = pairs()
  const sleep = () => { g = ok(E.roll(g, [], () => 3)) }
  sleep()
  assert.deepEqual(g.result.winners, ['p0', 'p1'])
  assert.deepEqual(g.series.wins, [1, 0])
  g = E.start(g)
  assert.deepEqual(g.series.wins, [1, 0])
  sleep()
  assert.equal(g.series.champion, 0)
  assert.deepEqual(E.start(g).series.wins, [0, 0])
})

test('parejas: bots de todos los niveles terminan la partida', () => {
  for (const level of [1, 2, 3]) for (const n of [4, 6]) for (let k = 0; k < 4; k++) {
    let g = E.start(E.newGame(Array.from({ length: n }, (_, i) => E.newPlayer({ id: 'b' + i, name: 'b', isBot: true, level })), { pairs: true, dormida: false, alalay: false }))
    for (let s = 0; g.status === 'playing'; s++) { assert.ok(s < 1000); g = ok(E.apply(g, E.botAction(g), rnd)) }
    assert.ok(g.players.every((p) => Object.keys(p.card).length === 10) && g.round <= 10)
  }
})

test('bots: siempre terminan con jugadas válidas y el nivel se nota', () => {
  const avg = [1, 2, 3].map((level) => {
    let sum = 0
    const N = 40
    for (let k = 0; k < N; k++) {
      let g = E.start(E.newGame([E.newPlayer({ id: 'b', name: 'b', isBot: true, level })], { dormida: false, alalay: false }))
      let steps = 0
      while (g.status === 'playing') {
        g = ok(E.apply(g, E.botAction(g), rnd))
        assert.ok(++steps < 100)
      }
      assert.equal(Object.keys(g.players[0].card).length, 10)
      sum += g.players[0].score
    }
    return Math.round(sum / N)
  })
  console.log('promedio por nivel', avg)
  assert.ok(avg[0] < avg[1] && avg[0] < avg[2], avg.join())
})

test('bot fácil: cinco iguales sin la grande libre no lo traban', () => {
  for (const box of ['tricas', 'balas']) {
    const g = game(1, { dormida: false })
    Object.assign(g.players[0], { isBot: true, level: 1 })
    for (const b of E.BOXES) if (b !== box) g.players[0].card[b] = { pts: 1, mano: false }
    const t = T1(g, 3, 3, 3, 3, 3)
    ok(E.apply(t, E.botAction(t), rnd))
  }
})
