const test = require('node:test')
const assert = require('node:assert/strict')
const { io } = require('socket.io-client')
const { createGameServer } = require('../index')

const fast = { botStart: 1, botThink: 1, botFlip: 1, botShake: 1, turnGrace: 60, lobbyGrace: 60, emptyRoom: 80, reaction: 200 }
const tok = (c) => c.repeat(20)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function setup(t, options) {
  const srv = createGameServer({ timing: fast, ...options })
  await new Promise((r) => srv.server.listen(0, r))
  const url = 'http://localhost:' + srv.server.address().port
  const clients = []
  t.after(() => { clients.forEach((c) => c.close()); srv.io.close() })
  const client = () => {
    const s = io(url, { transports: ['websocket'], forceNew: true, reconnection: false })
    clients.push(s)
    s.on('room:state', (st) => { s.state = st })
    s.ask = (ev, p) => s.timeout(2000).emitWithAck(ev, p)
    s.until = async (fn) => { for (let i = 0; i < 400; i++) { if (s.state && fn(s.state)) return s.state; await sleep(5) } assert.fail('timeout') }
    return s
  }
  return { srv, client }
}

test('dos humanos: turnos, permisos y secretos', async (t) => {
  const { client } = await setup(t)
  const a = client(), b = client()
  const c = await a.ask('room:create', { name: ' Ana ', token: tok('a') })
  assert.equal(c.ok, true)
  assert.equal(c.v, 5)
  const j = await b.ask('room:join', { code: c.code.toLowerCase(), name: 'Ana', token: tok('b') })
  assert.equal(j.ok, true)
  assert.deepEqual(j.game.players.map((p) => p.name), ['Ana', 'Ana 2'])
  assert.ok(!JSON.stringify(j).includes(tok('a')))
  assert.equal((await b.ask('game:start', {})).ok, false)
  assert.equal((await a.ask('room:options', { dormida: false })).ok, true)
  assert.equal((await a.ask('game:start', {})).ok, true)
  assert.equal((await b.ask('game:action', { type: 'roll', keep: [] })).error, 'No es tu turno')
  assert.equal((await a.ask('game:action', { type: 'roll', keep: [] })).ok, true)
  const { NUMBERS } = require('../engine')
  const box = NUMBERS[(await a.until((s) => s.game.throws === 1)).game.dice[0] - 1]
  assert.equal((await a.ask('game:action', { type: 'score', box })).ok, true)
  const st = await b.until((s) => s.game.turn === 1)
  assert.ok(st.game.players[0].card[box])
  assert.equal((await b.ask('player:reaction', { name: 'risa' })).ok, true)
  assert.equal((await b.ask('player:reaction', { name: 'risa' })).ok, false)
  assert.equal((await b.ask('player:reaction', { name: '../x' })).ok, false)
})

test('entradas basura no tumban el servidor', async (t) => {
  const { client } = await setup(t)
  const a = client()
  for (const ev of ['room:create', 'room:join', 'game:action', 'bot:add', 'bot:remove', 'game:start', 'player:reaction', 'room:options'])
    for (const p of [null, 5, 'x', [], { token: {} }]) assert.equal((await a.ask(ev, p)).ok, false, ev)
  a.emit('game:action'); a.emit('room:join')
  assert.equal((await a.ask('room:create', { name: {}, token: tok('a') })).ok, true)
})

test('partida contra bot llega al final y hay revancha', async (t) => {
  const { client } = await setup(t)
  const a = client()
  const { playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  await a.ask('room:options', { dormida: false, alalay: false })
  await a.ask('bot:add', { level: 1 })
  await a.ask('game:start', {})
  const { botAction } = require('../engine')
  for (;;) {
    const st = await a.until((s) => s.game.status === 'ended' || s.game.players[s.game.turn].id === playerId)
    if (st.game.status === 'ended') break
    const r = await a.ask('game:action', botAction(st.game))
    assert.equal(r.ok, true, r.error)
  }
  const end = await a.until((s) => s.game.status === 'ended')
  assert.equal(end.game.result.reason, 'puntos')
  assert.equal(Object.keys(end.game.players[1].card).length, 10)
  assert.equal((await a.ask('game:start', {})).ok, true)
  await a.until((s) => s.game.status === 'playing' && s.game.players[0].score === 0)
})

test('reconexión conserva asiento y anfitrión; al ausente le juega el piloto', async (t) => {
  const { client, srv } = await setup(t)
  const a = client(), b = client()
  const { code, playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  await b.ask('room:join', { code, name: 'Beto', token: tok('b') })
  await a.ask('room:options', { dormida: false, alalay: false })
  await a.ask('game:start', {})
  a.close()
  await b.until((s) => s.game.turn === 1) // jugó el piloto por Ana
  const a2 = client()
  const back = await a2.ask('room:join', { code, token: tok('z'), resume: tok('a') })
  assert.equal(back.playerId, playerId)
  // Con Ana conectada nadie puede reclamar su asiento con el token viejo.
  assert.equal((await client().ask('room:join', { code, token: tok('y'), resume: tok('z') })).ok, false)
  a2.close(); b.close()
  await sleep(250)
  assert.equal(srv.rooms.size, 0)
})

test('en la sala de espera se tolera una recarga y se traspasa el anfitrión', async (t) => {
  const { client } = await setup(t)
  const a = client(), b = client()
  const { code, playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  const j = await b.ask('room:join', { code, name: 'Beto', token: tok('b') })
  a.close()
  const a2 = client()
  assert.equal((await a2.ask('room:join', { code, name: 'Ana', token: tok('a') })).playerId, playerId)
  await a2.ask('room:leave', {})
  const st = await b.until((s) => s.game.players.length === 1)
  assert.equal(st.hostId, j.playerId)
})

test('parejas en línea: orden, cantidad y vuelta a la sala de espera', async (t) => {
  const { client } = await setup(t)
  const a = client(), b = client()
  const { code, playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  const j = await b.ask('room:join', { code, name: 'Beto', token: tok('b') })
  await a.ask('room:options', { pairs: true })
  assert.match((await a.ask('game:start', {})).error, /4 o 6/)
  await a.ask('bot:add', { level: 1 }); await a.ask('bot:add', { level: 1 })
  assert.equal((await b.ask('room:up', { id: j.playerId })).ok, false)
  assert.equal((await a.ask('room:up', { id: j.playerId })).ok, true)
  assert.equal((await a.ask('game:start', {})).ok, true)
  const st = await a.until((s) => s.game.status === 'playing')
  assert.deepEqual(st.game.players.slice(0, 2).map((p) => [p.id, p.team]), [[j.playerId, 0], [playerId, 0]])
  assert.equal((await a.ask('room:lobby', {})).ok, false)
  const { botAction } = require('../engine')
  const drive = async (c, id) => {
    for (;;) {
      const s = await c.until((x) => x.game.status === 'ended' || x.game.players[x.game.turn].id === id)
      if (s.game.status === 'ended') return
      const r = await c.ask('game:action', botAction(s.game))
      assert.equal(r.ok, true, r.error)
    }
  }
  await Promise.all([drive(a, playerId), drive(b, j.playerId)])
  assert.equal((await a.ask('room:lobby', {})).ok, true)
  await b.until((s) => s.game.status === 'lobby')
})

test('reinicio del servidor: la partida vuelve desde la copia de un jugador', async (t) => {
  const secret = 'clave-fija'
  const one = await setup(t, { secret })
  const a = one.client(), b = one.client()
  const { code, playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  const j = await b.ask('room:join', { code, name: 'Beto', token: tok('b') })
  await a.ask('room:options', { dormida: false })
  await a.ask('game:start', {})
  await a.ask('game:action', { type: 'roll', keep: [] })
  const older = a.state
  const box = require('../engine').NUMBERS[a.state.game.dice[0] - 1]
  await a.ask('game:action', { type: 'score', box })
  const newer = await b.until((s) => s.game.turn === 1)
  assert.ok(!JSON.stringify(newer).includes(tok('a')))
  a.close(); b.close()

  const two = await setup(t, { secret, timing: { ...fast, turnGrace: 1, restoreGrace: 5000 } })
  const join = (c, token, saved, extra) => c.ask('room:join', { code, name: 'x', token, saved, ...extra })
  // Copias alteradas, de otra clave o en manos de un extraño: no sirven.
  const forged = structuredClone(newer); forged.game.players[0].score = 999
  assert.equal((await join(two.client(), tok('a'), forged)).ok, false)
  assert.equal((await join(two.client(), tok('x'), newer)).ok, false)
  for (const junk of [null, 5, {}, { code, backup: {} }, { code, game: newer.game, backup: { seal: 'x' } }]) assert.equal((await join(two.client(), tok('a'), junk)).ok, false)
  assert.equal((await join((await setup(t, { secret: 'otra' })).client(), tok('a'), newer)).ok, false)
  assert.equal(two.srv.rooms.size, 0)

  // Ana vuelve con una copia atrasada; Beto trae la más nueva y esa manda.
  const a2 = two.client(), b2 = two.client()
  assert.equal((await join(a2, tok('a'), older)).playerId, playerId)
  const back = await join(b2, tok('b'), newer)
  assert.equal(back.playerId, j.playerId)
  assert.equal(back.game.turn, 1)
  assert.ok(back.game.players[0].card[box])
  assert.ok(back.game.players.every((p) => p.connected))
  assert.equal(back.hostId, playerId)
  assert.equal((await b2.ask('game:action', { type: 'roll', keep: [] })).ok, true)
  // Con la partida ya en marcha, una copia no la hace retroceder ni avanzar.
  const again = await join(a2, tok('a'), newer)
  assert.equal(again.game.throws, 1)
})

test('tras restaurar se espera a los ausentes y el anfitrión original recupera su lugar', async (t) => {
  const secret = 's'
  const one = await setup(t, { secret })
  const a = one.client(), b = one.client()
  const { code, playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  await b.ask('room:join', { code, name: 'Beto', token: tok('b') })
  await a.ask('game:start', {})
  const saved = await b.until((s) => s.game.status === 'playing')
  a.close(); b.close()
  const two = await setup(t, { secret, timing: { ...fast, turnGrace: 1, restoreGrace: 5000 } })
  const b2 = two.client(), a2 = two.client()
  await b2.ask('room:join', { code, token: tok('n'), resume: tok('b'), saved })
  await sleep(80)
  assert.equal(b2.state.game.throws, 0) // nadie jugó por Ana
  assert.equal((await a2.ask('room:join', { code, token: tok('a') })).hostId, playerId)
})

async function duel(t, timing, options = {}) {
  const { client, srv } = await setup(t, { timing: { ...fast, ...timing } })
  const a = client(), b = client(), seen = []
  const { code, playerId } = await a.ask('room:create', { name: 'Ana', token: tok('a') })
  const j = await b.ask('room:join', { code, name: 'Beto', token: tok('b') })
  await a.ask('room:options', { dormida: false, ...options })
  for (const [who, s] of [['a', a], ['b', b]]) for (const ev of ['player:live', 'player:move']) s.on(ev, (m) => seen.push([who, ev, m]))
  await a.ask('game:start', {})
  return { a, b, seen, code, srv, aId: playerId, bId: j.playerId }
}

test('en vivo: el rival ve el vaso y los dados guardados; fuera de turno no se transmite', async (t) => {
  const { a, b, seen, aId } = await duel(t, {})
  const { rollId } = a.state.game
  b.emit('player:live', { rollId, keep: [], shaking: true })
  b.emit('player:move', { x: 1, y: 1 })
  a.emit('player:live', { rollId: rollId + 9, keep: [], shaking: true })
  a.emit('player:move', { x: 'NaN', y: null })
  a.emit('player:live', { rollId, keep: [1, 0, 'x'], shaking: true })
  await sleep(20)
  a.emit('player:move', { x: 500, y: -500 })
  await sleep(60)
  assert.deepEqual(seen, [
    ['b', 'player:live', { playerId: aId, rollId, keep: [true, false, true, false, false], shaking: true }],
    ['b', 'player:move', { x: 90, y: -45 }],
  ])
  const again = await b.ask('room:join', { code: b.state.code, name: 'Beto', token: tok('b') })
  assert.equal(again.ok, true)
  await sleep(20)
  assert.deepEqual(seen[2][2].keep, [true, false, true, false, false]) // al volver a entrar
  for (let i = 0; i < 300; i++) a.emit('player:move', { x: i % 9, y: 0 })
  await sleep(60)
  assert.ok(seen.length < 130, 'tope de mensajes: ' + seen.length)
})

test('contador: al agotarse juega el automático y el turno pasa', async (t) => {
  const { a, b, seen, bId } = await duel(t, { second: 5, clockSlack: 20, botThink: 60 }, { clock: 30 })
  assert.equal(a.state.clock.total, 150)
  const { left } = a.state.clock
  await sleep(40)
  assert.equal((await a.ask('game:action', { type: 'roll', keep: [] })).ok, true)
  assert.ok(a.state.clock.left < left - 25) // el tiro no reinicia el tiempo
  await a.until((s) => s.clock?.expired)
  assert.equal((await a.ask('game:action', { type: 'roll', keep: [] })).error, 'Se acabó tu tiempo')
  const st = await b.until((s) => s.game.players[s.game.turn].id === bId)
  assert.equal(Object.keys(st.game.players[0].card).length, 1)
  assert.equal(st.clock.expired, false)
  assert.ok(st.clock.left > 130)
  assert.ok(seen.some(([, ev, m]) => ev === 'player:live' && m.shaking))
})

test('contador: sin límite no corre, y no se aceptan valores raros', async (t) => {
  const { a } = await duel(t, { second: 1, clockSlack: 1 }, { clock: 0 })
  assert.equal(a.state.clock, null)
  await sleep(80)
  assert.equal(a.state.game.throws, 0)
  const c = await setup(t)
  const h = c.client()
  await h.ask('room:create', { name: 'x', token: tok('h') })
  await h.ask('room:options', { clock: 1 })
  assert.equal(h.state.game.options.clock, 45)
})
