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
  botShake: 550, // agita el vaso a la vista de todos antes de soltar
  second: 1000, // unidad del contador de turno
  clockSlack: 700, // margen por la red: lo jugado en el último segundo cuenta
  restoreGrace: 3 * 60000, // idem tras restaurar la sala, para dar tiempo a que vuelvan todos
  turnGrace: 20000, // espera a un jugador desconectado antes de jugar por él
  lobbyGrace: 15000, // idem antes de sacarlo de la sala de espera
  emptyRoom: 2 * 3600000, // vida de una sala sin nadie conectado
  reaction: 1500,
}
const CLOCKS = [0, 30, 45, 60] // segundos por turno; 0 es sin límite
const LIVE_PER_SECOND = 60
const BACKUP_AGE = 7 * 24 * 3600000

const randomDie = () => crypto.randomInt(1, 7)
const cleanName = (n) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, 20) : '') || 'Jugador'
const hash = (text) => crypto.createHash('sha256').update(String(text)).digest('base64url')
const cleanToken = (t) => (typeof t === 'string' && t.length >= 16 && t.length <= 64 ? t : null)

function createGameServer({ origins = ['http://localhost:3000'], timing = {}, secret = crypto.randomBytes(32), durable = false } = {}) {
  const T = { ...DEFAULT_TIMING, ...timing }
  const app = express()
  const server = http.createServer(app)
  const io = new Server(server, { cors: { origin: origins, methods: ['GET', 'POST'], credentials: true } })

  // code -> { code, hostId, ownerId, game, seq, seats: Map(playerId -> {token (hash), socketId, left}), turnTimer, emptyTimer }
  const rooms = new Map()

  /**
   * Las salas viven en memoria. Cada navegador guarda el último estado junto con `backup`:
   * los asientos (solo el hash de cada token, que es secreto) y una firma del conjunto.
   * Si el servidor se reinicia, quien vuelve lo presenta y la sala se restaura; sin la
   * firma correcta no se acepta, así que nadie puede editar su copia.
   */
  const sign = ({ code, hostId, game }, { seats, seq, at }) =>
    crypto.createHmac('sha256', secret).update(JSON.stringify([code, hostId, game, seats, seq, at])).digest('base64url')

  /**
   * Contador del turno actual, o null si no corre (bot, sin límite, ausente). Se envía el
   * tiempo restante y no una hora: los relojes de los celulares no coinciden.
   */
  function clockOf(room) {
    const { game } = room
    if (game.status !== 'playing') {
      room.turnKey = null
      return null
    }
    const key = `${game.turn}:${game.round}`
    if (room.turnKey !== key) Object.assign(room, { turnKey: key, deadline: null, expired: false })
    const total = (game.options.clock || 0) * T.second
    const player = game.players[game.turn]
    const seat = room.seats.get(player.id)
    if (!total || player.isBot || !seat || seat.absent || seat.left || seat.autopilot) return null
    room.deadline ??= Date.now() + total
    return { total, left: Math.max(0, room.deadline - Date.now()), expired: room.expired }
  }

  function publicState(room) {
    const state = { v: PROTOCOL, code: room.code, hostId: room.hostId, game: room.game }
    const backup = { seats: [...room.seats].map(([id, s]) => [id, s.token, s.left]), seq: room.seq, at: Date.now() }
    return { ...state, clock: clockOf(room), backup: { ...backup, seal: sign(state, backup) } }
  }
  const broadcast = (room) => {
    room.seq++
    io.to(room.code).emit('room:state', publicState(room))
  }

  function validBackup(saved, code) {
    const b = saved && saved.backup
    if (!b || saved.code !== code || saved.game?.v !== E.newGame().v || typeof b.seal !== 'string') return false
    const expected = Buffer.from(sign(saved, b))
    const given = Buffer.from(b.seal)
    return expected.length === given.length && crypto.timingSafeEqual(expected, given) && Date.now() - b.at < BACKUP_AGE
  }

  /** Recrea la sala desde la copia de un jugador, o la actualiza si la suya es más nueva y aún no se jugó. */
  function restore(saved, code, owns) {
    const room = rooms.get(code)
    if (room && (!room.restored || !validBackup(saved, code) || saved.backup.seq <= room.restored)) return room
    if (!room && (!validBackup(saved, code) || !saved.backup.seats.some(([, token]) => owns(token)))) return
    const { game, hostId, backup } = saved
    const online = (id) => Boolean(room?.game.players.find((p) => p.id === id)?.connected)
    const next = room || { code, hostId, ownerId: hostId }
    const before = room?.seats
    next.game = { ...game, players: game.players.map((p) => ({ ...p, connected: p.isBot || online(p.id) })) }
    next.seats = new Map(backup.seats.map(([id, token, left]) => [id, (online(id) && before.get(id)) || { token, left, socketId: null, absent: true }]))
    next.seq = next.restored = backup.seq
    rooms.set(code, next)
    return next
  }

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
    room.seats.set(id, { token: hash(token), socketId: socket.id, left: false })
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
    if (active(players.find((p) => p.id === room.ownerId))) return void (room.hostId = room.ownerId)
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
    const clock = clockOf(room)
    if (!p.isBot && p.connected && !clock) return
    let delay = game.throws === 0 ? T.botStart : game.flips.length ? T.botFlip : T.botThink
    const seat = room.seats.get(p.id)
    if (seat && !seat.left && !seat.autopilot && !room.expired) {
      const grace = p.connected ? Infinity : seat.absent ? T.restoreGrace : T.turnGrace
      delay = Math.min(grace, clock ? clock.left + T.clockSlack : Infinity)
    }
    room.turnTimer = setTimeout(() => {
      if (p.isBot) return autoPlay(room)
      if (p.connected) room.expired = true
      else seat.autopilot = true
      autoPlay(room)
    }, delay)
  }

  function autoPlay(room) {
    const { game } = room
    const run = (step) => {
      try {
        step()
      } catch (err) {
        // Un fallo en una sala no debe tumbar a las demás.
        console.error('Jugada automática', room.code, err)
      }
    }
    run(() => {
      const action = E.botAction(game)
      const finish = () => run(() => {
        const r = E.apply(room.game, action, randomDie)
        if (r.ok) commit(room, r.game)
        else console.error('Jugada automática rechazada', room.code, r.error)
      })
      if (action.type !== 'roll') return finish()
      emitLive(room, { keep: game.throws ? action.keep : [], shaking: true })
      room.turnTimer = setTimeout(finish, T.botShake)
    })
  }

  /** Lo que hace el jugador en turno antes de confirmar: dados guardados y vaso en la mano. */
  function emitLive(room, { keep, shaking }, from = io) {
    const { game } = room
    room.live = {
      playerId: game.players[game.turn].id, rollId: game.rollId,
      keep: Array.from({ length: 5 }, (_, i) => Boolean(keep?.[i])), shaking: Boolean(shaking),
    }
    from.to(room.code).emit('player:live', room.live)
  }

  function commit(room, game) {
    room.restored = 0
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
    Object.assign(seat, { socketId: socket.id, left: false, autopilot: false, absent: false })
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
    if (room.game.status === 'playing' && room.game.players[room.game.turn].id === playerId) emitLive(room, { keep: [], shaking: false })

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
      const room = { code: makeCode(), hostId: null, ownerId: null, game: E.newGame([], { clock: 45 }), seq: 0, seats: new Map() }
      rooms.set(room.code, room)
      room.hostId = room.ownerId = addHuman(room, socket, cleanName(name), token)
      attach(room, socket, room.hostId)
      reply({ ok: true, playerId: room.hostId, ...publicState(room) })
    })

    on('room:join', ({ code, name, token, resume, saved }, reply) => {
      token = cleanToken(token)
      if (!token) return 'Actualiza la página para continuar'
      code = String(code || '').trim().toUpperCase()
      const mine = hash(token)
      const previous = hash(resume)
      const room = restore(saved, code, (t) => t === mine || t === previous)
      if (!room) return 'Sala no encontrada'

      // Mismo navegador (token) o vuelve tras cerrar la pestaña (resume, solo si está libre).
      const seats = [...room.seats]
      const online = (id) => room.game.players.find((p) => p.id === id)?.connected
      const found = seats.find(([, s]) => s.token === mine) || seats.find(([id, s]) => s.token === previous && !online(id))
      let id = found && found[0]
      if (socket.data.code && (socket.data.code !== room.code || socket.data.playerId !== id)) detach(socket, true)
      if (id) {
        room.seats.get(id).token = mine
      } else {
        if (room.game.status !== 'lobby') return 'La partida ya comenzó'
        if (room.game.players.length >= E.MAX_PLAYERS) return `Sala llena (máximo ${E.MAX_PLAYERS} jugadores)`
        id = addHuman(room, socket, cleanName(name), token)
        socket.to(room.code).emit('room:event', { type: 'joined', name: room.game.players.at(-1).name })
      }
      attach(room, socket, id)
      reply({ ok: true, playerId: id, ...publicState(room) })
      // Quien recarga vuelve a ver lo que está haciendo el jugador en turno.
      if (room.live) socket.emit('player:live', room.live)
      broadcast(room)
      schedule(room)
    })

    on('room:leave', (_, reply) => {
      detach(socket, true)
      reply({ ok: true })
    })

    on('room:options', ({ dormida, alalay, pairs, clock }, reply) => {
      const room = myRoom()
      const error = hostInLobby(room)
      if (error) return error
      const options = { ...room.game.options }
      if (typeof dormida === 'boolean') options.dormida = dormida
      if (typeof alalay === 'boolean') options.alalay = alalay
      if (typeof pairs === 'boolean') options.pairs = pairs
      if (CLOCKS.includes(clock)) options.clock = clock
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
      if (room.expired) return 'Se acabó tu tiempo'
      const r = E.apply(room.game, action, randomDie)
      if (!r.ok) return r.error
      commit(room, r.game)
      reply({ ok: true })
    })

    /** Sala donde este jugador tiene el turno, con un tope de mensajes por segundo. */
    const liveRoom = () => {
      const second = Math.floor(Date.now() / 1000)
      if (socket.data.liveSecond !== second) Object.assign(socket.data, { liveSecond: second, liveCount: 0 })
      const room = myRoom()
      if (++socket.data.liveCount > LIVE_PER_SECOND || room?.game.status !== 'playing' || room.expired) return
      return room.game.players[room.game.turn].id === socket.data.playerId ? room : undefined
    }

    on('player:live', (live) => {
      const room = liveRoom()
      if (room && live.rollId === room.game.rollId) emitLive(room, live, socket)
    })

    // Posición del vaso: si un mensaje se pierde o se atrasa, vale el siguiente.
    on('player:move', ({ x, y }) => {
      const room = Number.isFinite(x) && Number.isFinite(y) && liveRoom()
      const clamp = (v, m) => Math.round(Math.max(-m, Math.min(m, v)))
      if (room) socket.volatile.to(room.code).emit('player:move', { x: clamp(x, 90), y: clamp(y, 45) })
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
  app.get('/health', (req, res) => res.json({ ok: true, v: PROTOCOL, rooms: rooms.size, durable }))

  return { app, server, io, rooms }
}

module.exports = { createGameServer }

if (require.main === module) {
  const origins = (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map((s) => s.trim().replace(/\/$/, ''))
  const PORT = process.env.PORT || 5000
  // La clave debe ser la misma tras reiniciar para reconocer las copias de los jugadores.
  // En Render basta el identificador del servicio; ROOM_SECRET permite fijar una propia.
  const stable = process.env.ROOM_SECRET || process.env.RENDER_SERVICE_ID
  const secret = stable && crypto.createHash('sha256').update('cacho:' + stable).digest()
  if (!secret) console.warn('Sin ROOM_SECRET: las partidas no se podrán restaurar si el servidor se reinicia')
  createGameServer({ origins, ...(secret && { secret, durable: true }) }).server.listen(PORT, () => console.log('Server listening on', PORT))
}
