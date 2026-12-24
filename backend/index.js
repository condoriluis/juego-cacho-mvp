const express = require('express')
const http = require('http')
const crypto = require('crypto')
const { Server } = require('socket.io')
const E = require('./engine')

const PROTOCOL = 5
const REACTIONS = ['risa', 'pensando', 'sorpresa', 'tristeza', 'llanto', 'enojo', 'like', 'aplausos', 'bendicion', 'enojado', 'celebrar', 'dados']
const BOT_NAMES = ['Condorito', 'Doña Juana', 'Tata Lucho', 'La Imilla', 'El Chapaco', 'Camba Loco']

const DEFAULT_TIMING = {
  botStart: 900, // antes de su primer tiro
  botThink: 1500, // tras un tiro, para que se vean los dados
  botFlip: 900,
  turnGrace: 20000, // espera a un jugador desconectado antes de jugar por él
  lobbyGrace: 15000, // idem antes de sacarlo de la sala de espera
  emptyRoom: 2 * 3600000, // vida de una sala sin nadie conectado
  reaction: 1500,
}

const randomDie = () => crypto.randomInt(1, 7)
const cleanName = (n) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, 20) : '') || 'Jugador'
const cleanToken = (t) => (typeof t === 'string' && t.length >= 16 && t.length <= 64 ? t : null)

function createGameServer({ origins = ['http://localhost:3000'], timing = {} } = {}) {
  const T = { ...DEFAULT_TIMING, ...timing }
  const app = express()
  const server = http.createServer(app)
  const io = new Server(server, { cors: { origin: origins, methods: ['GET', 'POST'], credentials: true } })

  // code -> { code, hostId, game, seats: Map(playerId -> {token, socketId, left}), turnTimer, emptyTimer }
  const rooms = new Map()

  // El token identifica al jugador y es secreto: nunca sale en el estado público.
  const publicState = (room) => ({ v: PROTOCOL, code: room.code, hostId: room.hostId, game: room.game })
  const broadcast = (room) => io.to(room.code).emit('room:state', publicState(room))

  const patchPlayer = (room, id, patch) => {
    room.game = { ...room.game, players: room.game.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) }
  }

  function makeCode() {
    let code
    do code = crypto.randomBytes(3).toString('hex').toUpperCase()
    while (rooms.has(code))
    return code
  }

  function uniqueName(room, name) {
    const taken = new Set(room.game.players.map((p) => p.name))
    if (!taken.has(name)) return name
    let n = 2
    while (taken.has(`${name} ${n}`)) n++
    return `${name} ${n}`
  }

  function addHuman(room, socket, name, token) {
    const id = crypto.randomBytes(6).toString('hex')
    room.seats.set(id, { token, socketId: socket.id, left: false })
    room.game = { ...room.game, players: [...room.game.players, E.newPlayer({ id, name: uniqueName(room, name) })] }
    return id
  }

  function removePlayer(room, id) {
    room.seats.delete(id)
    room.game = { ...room.game, players: room.game.players.filter((p) => p.id !== id) }
    ensureHost(room)
  }

  function ensureHost(room) {
    const active = (p) => p && !p.isBot && p.connected
    const { players } = room.game
    if (active(players.find((p) => p.id === room.hostId))) return
    const next = players.find(active)
    if (next) room.hostId = next.id
  }

  function destroy(room) {
    clearTimeout(room.turnTimer)
    clearTimeout(room.emptyTimer)
    rooms.delete(room.code)
  }

  /** Programa la jugada automática (bot o jugador ausente). Un solo temporizador por sala. */
  function schedule(room) {
    clearTimeout(room.turnTimer)
    const { game } = room
    if (game.status !== 'playing') return
    const p = game.players[game.turn]
    if (!p.isBot && p.connected) return
    let delay = game.throws === 0 ? T.botStart : game.flips.length ? T.botFlip : T.botThink
    const seat = room.seats.get(p.id)
    if (seat && !seat.left && !seat.autopilot) delay = T.turnGrace
    room.turnTimer = setTimeout(() => {
      if (seat) seat.autopilot = true
      const r = E.apply(room.game, E.botAction(room.game), randomDie)
      if (r.ok) commit(room, r.game)
    }, delay)
  }

  function commit(room, game) {
    room.game = game
    broadcast(room)
    schedule(room)
  }

  function checkEmpty(room) {
    clearTimeout(room.emptyTimer)
    if (room.game.players.some((p) => !p.isBot && p.connected)) return
    if ([...room.seats.values()].every((s) => s.left)) return destroy(room)
    room.emptyTimer = setTimeout(() => destroy(room), T.emptyRoom)
  }

  function attach(room, socket, id) {
    const seat = room.seats.get(id)
    clearTimeout(seat.lobbyTimer)
    Object.assign(seat, { socketId: socket.id, left: false, autopilot: false })
    socket.data = { code: room.code, playerId: id }
    socket.join(room.code)
    patchPlayer(room, id, { connected: true })
    ensureHost(room)
    clearTimeout(room.emptyTimer)
  }

  /** El jugador deja la sala (left) o se le cortó la conexión. */
  function detach(socket, left) {
    const { code, playerId } = socket.data
    socket.data = {}
    if (code) socket.leave(code)
    const room = rooms.get(code)
    const seat = room && room.seats.get(playerId)
    if (!seat || seat.socketId !== socket.id) return // ya entró desde otra conexión
    const name = room.game.players.find((p) => p.id === playerId)?.name
    seat.left = left
    patchPlayer(room, playerId, { connected: false })

    if (room.game.status === 'lobby') {
      const remove = () => {
        if (!rooms.has(code) || room.game.status !== 'lobby') return
        removePlayer(room, playerId)
        checkEmpty(room)
        broadcast(room)
      }
      if (left) remove()
      else seat.lobbyTimer = setTimeout(remove, T.lobbyGrace)
    } else ensureHost(room)

    io.to(code).emit('room:event', { type: left ? 'left' : 'offline', name })
    checkEmpty(room)
    broadcast(room)
    schedule(room)
  }

  io.on('connection', (socket) => {
    socket.data = {}

    /** Registra un evento que valida la entrada y siempre responde al ack. */
    const on = (event, handler) =>
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') [payload, cb] = [{}, payload]
        const reply = typeof cb === 'function' ? cb : () => {}
        try {
          const error = handler(payload && typeof payload === 'object' ? payload : {}, reply)
          if (typeof error === 'string') reply({ ok: false, error })
        } catch (err) {
          console.error(event, err)
          reply({ ok: false, error: 'Error interno del servidor' })
        }
      })

    const myRoom = () => rooms.get(socket.data.code)
    const hostInLobby = (room) => {
      if (!room) return 'No estás en una sala'
      if (room.hostId !== socket.data.playerId) return 'Solo el anfitrión puede hacer eso'
      if (room.game.status === 'playing') return 'La partida ya comenzó'
    }

    on('room:create', ({ name, token }, reply) => {
      token = cleanToken(token)
      if (!token) return 'Actualiza la página para continuar'
      if (socket.data.code) detach(socket, true)
      const room = { code: makeCode(), hostId: null, game: E.newGame(), seats: new Map() }
      rooms.set(room.code, room)
      room.hostId = addHuman(room, socket, cleanName(name), token)
      attach(room, socket, room.hostId)
      reply({ ok: true, playerId: room.hostId, ...publicState(room) })
    })

    on('room:join', ({ code, name, token, resume }, reply) => {
      token = cleanToken(token)
      if (!token) return 'Actualiza la página para continuar'
      const room = rooms.get(String(code || '').trim().toUpperCase())
      if (!room) return 'Sala no encontrada'

      // Mismo navegador (token) o vuelve tras cerrar la pestaña (resume, solo si está libre).
      const seats = [...room.seats]
      const online = (id) => room.game.players.find((p) => p.id === id)?.connected
      const found = seats.find(([, s]) => s.token === token) || seats.find(([id, s]) => s.token === resume && !online(id))
      let id = found && found[0]
      if (socket.data.code && (socket.data.code !== room.code || socket.data.playerId !== id)) detach(socket, true)
      if (id) {
        room.seats.get(id).token = token
      } else {
        if (room.game.status !== 'lobby') return 'La partida ya comenzó'
        if (room.game.players.length >= E.MAX_PLAYERS) return `Sala llena (máximo ${E.MAX_PLAYERS} jugadores)`
        id = addHuman(room, socket, cleanName(name), token)
        socket.to(room.code).emit('room:event', { type: 'joined', name: room.game.players.at(-1).name })
      }
      attach(room, socket, id)
      reply({ ok: true, playerId: id, ...publicState(room) })
      broadcast(room)
      schedule(room)
    })

    on('room:leave', (_, reply) => {
      detach(socket, true)
      reply({ ok: true })
    })

    on('room:options', ({ dormida, alalay, pairs }, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      const options = { ...room.game.options }
      if (typeof dormida === 'boolean') options.dormida = dormida
      if (typeof alalay === 'boolean') options.alalay = alalay
      if (typeof pairs === 'boolean') options.pairs = pairs
      room.game = { ...room.game, options }
      broadcast(room)
      reply({ ok: true })
    })

    on('bot:add', ({ level }, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      if (room.game.players.length >= E.MAX_PLAYERS) return `Sala llena (máximo ${E.MAX_PLAYERS} jugadores)`
      const taken = room.game.players.map((p) => p.name)
      const name = BOT_NAMES.find((n) => !taken.includes(n)) || uniqueName(room, 'Bot')
      const bot = E.newPlayer({
        id: 'bot-' + crypto.randomBytes(4).toString('hex'),
        name,
        isBot: true,
        level: [1, 2, 3].includes(level) ? level : 2,
      })
      room.game = { ...room.game, players: [...room.game.players, bot] }
      broadcast(room)
      io.to(room.code).emit('room:event', { type: 'joined', name })
      reply({ ok: true })
    })

    on('bot:remove', ({ id }, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      if (!room.game.players.some((p) => p.id === id && p.isBot)) return 'Bot no encontrado'
      removePlayer(room, id)
      broadcast(room)
      reply({ ok: true })
    })

    // El orden de la lista define los turnos y, por parejas, quién juega con quién.
    on('room:up', ({ id }, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      const players = [...room.game.players]
      const i = players.findIndex((p) => p.id === id)
      if (i < 1) return 'No se puede subir'
      ;[players[i - 1], players[i]] = [players[i], players[i - 1]]
      room.game = { ...room.game, players }
      broadcast(room)
      reply({ ok: true })
    })

    // Vuelve a la sala de espera para cambiar jugadores o modalidad.
    on('room:lobby', (_, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      for (const p of room.game.players) if (!p.connected) removePlayer(room, p.id)
      room.game = { ...room.game, status: 'lobby', result: null, last: null }
      broadcast(room)
      reply({ ok: true })
    })

    // También sirve de revancha cuando la partida terminó.
    on('game:start', (_, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      const present = room.game.players.filter((p) => p.connected)
      if (!E.validCount(room.game, present.length)) return room.game.options.pairs ? E.PAIRS_ERROR : 'Se necesitan al menos 2 jugadores'
      for (const p of room.game.players) if (!p.connected) removePlayer(room, p.id)
      commit(room, E.start(room.game))
      reply({ ok: true })
    })

    on('game:action', (action, reply) => {
      const room = myRoom()
      if (!room) return 'No estás en una sala'
      const { game } = room
      if (game.status !== 'playing') return 'La partida no está en curso'
      if (game.players[game.turn].id !== socket.data.playerId) return 'No es tu turno'
      const r = E.apply(game, action, randomDie)
      if (!r.ok) return r.error
      commit(room, r.game)
      reply({ ok: true })
    })

    on('player:reaction', ({ name }, reply) => {
      const room = myRoom()
      const player = room && room.game.players.find((p) => p.id === socket.data.playerId)
      if (!player || !REACTIONS.includes(name)) return 'Reacción inválida'
      const now = Date.now()
      if (now - (socket.data.lastReaction || 0) < T.reaction) return 'Espera un momento antes de enviar otro emoji'
      socket.data.lastReaction = now
      io.to(room.code).emit('player:reaction', {
        id: crypto.randomBytes(4).toString('hex'), name, playerId: player.id, playerName: player.name,
      })
      reply({ ok: true })
    })

    socket.on('disconnect', () => detach(socket, false))
  })

  app.get('/', (req, res) => res.send('Cacho socket server running'))
  app.get('/health', (req, res) => res.json({ ok: true, v: PROTOCOL, rooms: rooms.size }))

  return { app, server, io, rooms }
}

module.exports = { createGameServer }

if (require.main === module) {
  const origins = (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map((s) => s.trim().replace(/\/$/, ''))
  const PORT = process.env.PORT || 5000
  createGameServer({ origins }).server.listen(PORT, () => console.log('Server listening on', PORT))
}
