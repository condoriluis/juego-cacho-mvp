const test = require('node:test')
const assert = require('node:assert/strict')
const { io } = require('socket.io-client')
const { createGameServer } = require('../index')

const fast = { botStart: 1, botThink: 1, botFlip: 1, turnGrace: 60, lobbyGrace: 60, emptyRoom: 80, reaction: 200 }
const tok = (c) => c.repeat(20)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function setup(t) {
  const srv = createGameServer({ timing: fast })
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
