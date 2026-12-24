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
