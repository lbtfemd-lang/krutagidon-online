'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const E = require('./engine')
const Bot = require('./bot')
const { check } = E

const local = process.argv.includes('--local')
const lan = process.argv.includes('--lan')
const pub = process.argv.includes('--public')
const base = path.resolve(process.env.KRUT_DATA || path.join(__dirname, 'data'))
const localIps = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
  (list || []).filter(x => x.family === 'IPv4' && !x.internal).map(x => ({ name, address: x.address }))
)
const radminIp = localIps.find(x => /^Radmin VPN$/i.test(x.name))?.address
const customPortArg = process.argv.indexOf('--port')
const port = customPortArg >= 0 ? Number(process.argv[customPortArg + 1]) : (Number(process.env.PORT) || (local ? 18746 : 18745))
const bindHost = pub ? (process.env.HOST || '0.0.0.0') : lan ? '0.0.0.0' : local ? '127.0.0.1' : radminIp
if (!bindHost) throw Error('Radmin VPN не подключён. Для домашней сети Wi-Fi запусти с флагом --lan.')
const primaryAddr = local ? '127.0.0.1' : (radminIp || localIps[0]?.address || '127.0.0.1')
const origin = process.env.PUBLIC_ORIGIN || ('http://' + primaryAddr + ':' + port)
const allowedHosts = new Set([
  '127.0.0.1:' + port,
  'localhost:' + port,
  ...localIps.map(x => x.address + ':' + port)
])
function isAllowedRequest(req) {
  if (pub) return true
  if (lan) return allowedHosts.has(req.headers.host)
  return req.headers.host === (local ? '127.0.0.1' : radminIp) + ':' + port
}
function isAllowedOrigin(req) {
  const org = req.headers.origin
  if (!org) return false
  if (pub) {
    try { return new URL(org).host === req.headers.host } catch { return false }
  }
  if (lan) {
    try { return allowedHosts.has(new URL(org).host) } catch { return false }
  }
  return org === origin
}
function requestOrigin(req) {
  const host = req.headers.host
  if (pub && host) return (req.headers['x-forwarded-proto'] || 'http') + '://' + host
  if (lan && allowedHosts.has(host)) return 'http://' + host
  return origin
}

fs.mkdirSync(base, { recursive: true })
const profilesFile = path.join(base, local ? 'local-profiles.json' : 'profiles.json')
const roomsFile = path.join(base, local ? 'local-rooms.json' : 'rooms.json')
const key = () => crypto.randomBytes(24).toString('hex')
const shortId = () => crypto.randomBytes(4).toString('hex')

const emptyStats = () => ({
  games: 0,
  wins: 0,
  baseGames: 0,
  dlcGames: 0,
  totalPoints: 0,
  bestPoints: null,
  legends: 0,
  deaths: 0,
  botGames: { easy: 0, normal: 0, hard: 0 },
  botWins: { easy: 0, normal: 0, hard: 0 }
})

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')) } catch { return fallback }
}

function writeJsonAtomic(filePath, data) {
  fs.writeFileSync(filePath + '.tmp', JSON.stringify(data))
  fs.renameSync(filePath + '.tmp', filePath)
}

let profiles = loadJson(profilesFile, {})
let roomStore = loadJson(roomsFile, { rooms: [] })
if (!Array.isArray(roomStore.rooms)) roomStore.rooms = []
const rooms = new Map()
for (const r of roomStore.rooms) {
  if (!r?.id || !Array.isArray(r.users)) continue
  r.options ??= { dlc: false, first: 1, tokens: 20, baseTokens: 0, legendCount: 0, excluded: [] }
  r.paused ??= false
  r.ignored ??= []
  r.rev ??= 0
  r.statsRecorded ??= false
  r.updatedAt ??= Date.now()
  rooms.set(r.id, r)
}

const seen = new Map() // profileId -> timestamp
const nextBotAt = new Map() // roomId -> timestamp

function saveProfiles() {
  writeJsonAtomic(profilesFile, profiles)
}

function saveRooms() {
  roomStore = { rooms: [...rooms.values()] }
  writeJsonAtomic(roomsFile, roomStore)
}

function report() {
  if (!process.argv.includes('--launcher')) return
  const humanCount = [...rooms.values()].reduce((s, r) => s + r.users.filter(u => !u.isBot).length, 0)
  console.log('HUB ' + origin + '/ ' + rooms.size + ' ' + humanCount)
}

// Archive committed public events only. A pending action is replayed internally.
function archive(room, prevGame) {
  const g = room.game
  if (!g || g === prevGame || !Number.isSafeInteger(g.startedAt)) return
  const same = prevGame?.startedAt === g.startedAt
  const prev = same ? (prevGame.logSeq || 0) : 0
  if (same && (g.logSeq || 0) === prev && prevGame.phase === g.phase) return
  const dir = path.join(base, 'logs')
  const dest = path.join(dir, (local ? 'test-' : 'game-') + room.id + '-' + g.startedAt + '.jsonl')
  const first = !fs.existsSync(dest)
  const rows = first ? [{ at: g.startedAt, roomId: room.id, title: room.title, dlc: g.dlc, tokens: g.initialTokens, players: g.people.map(t => t.name) }] : []
  const at = Date.now()
  for (const entry of g.log.slice().reverse()) {
    if (first || entry.seq > prev) rows.push({ at, ...entry })
  }
  if (g.phase === 'end' && prevGame?.phase !== 'end') {
    rows.push({ at, results: g.results.map(({ name, points }) => ({ name, points })) })
  }
  if (!rows.length) return
  fs.mkdirSync(dir, { recursive: true })
  fs.appendFileSync(dest, rows.map(r => JSON.stringify(r) + '\n').join(''))
}

function normalizeStats(st) {
  const s = { ...emptyStats(), ...(st || {}) }
  s.botGames = { easy: 0, normal: 0, hard: 0, ...(st?.botGames || {}) }
  s.botWins = { easy: 0, normal: 0, hard: 0, ...(st?.botWins || {}) }
  return s
}

function recordStats(room) {
  const g = room.game
  if (!g || g.phase !== 'end' || room.statsRecorded || !Array.isArray(g.results) || !g.results.length) return
  room.statsRecorded = true
  const bots = room.users.filter(u => u.isBot)
  const primaryDiff = bots.length
    ? (bots.some(b => b.difficulty === 'hard') ? 'hard' : bots.some(b => b.difficulty === 'normal') ? 'normal' : 'easy')
    : null
  const topPoints = g.results[0].points
  let changed = false
  for (let i = 0; i < room.users.length; i++) {
    const u = room.users[i]
    if (u.isBot || !u.id || !profiles[u.id]) continue
    const res = g.results.find(r => r.name === u.name) || g.results[i]
    if (!res) continue
    const prof = profiles[u.id]
    const st = normalizeStats(prof.stats)
    const won = res.points === topPoints && g.results[0].name === res.name
    st.games++
    if (won) st.wins++
    if (g.dlc) st.dlcGames++
    else st.baseGames++
    st.totalPoints += res.points
    st.bestPoints = st.bestPoints == null ? res.points : Math.max(st.bestPoints, res.points)
    st.legends += res.legends || 0
    st.deaths += res.deaths || 0
    if (primaryDiff) {
      st.botGames[primaryDiff]++
      if (won) st.botWins[primaryDiff]++
    }
    prof.stats = st
    prof.updatedAt = Date.now()
    changed = true
  }
  if (changed) saveProfiles()
}

function commitRoom(room, prevGame) {
  room.updatedAt = Date.now()
  if (room.game?.phase === 'end') recordStats(room)
  rooms.set(room.id, room)
  saveRooms()
  try { archive(room, prevGame) } catch (e) { console.error('Не удалось записать журнал', e.code) }
  report()
}

function sanitizeName(raw) {
  return String(raw || '').trim().slice(0, 16)
}

function sanitizeAvatar(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(8, Math.max(0, n | 0)) : 0
}

function sanitizeOptions(m, userCount, fallbackOptions) {
  const limit = (v, min, max, fallback) => {
    if (v == null) return fallback
    check(Number.isInteger(v) && v >= min && v <= max, 'Проверь настройки партии')
    return v
  }
  const src = m || fallbackOptions || {}
  const excluded = src.excluded ?? []
  check(
    Array.isArray(excluded) && excluded.length < 29 && excluded.every(c => Number.isInteger(c) && c >= 1611 && c <= 1640 && c !== 1621),
    'Оставь Замок и хотя бы ещё одну легенду'
  )
  return {
    dlc: src.dlc === true,
    castleReveal: (src.castleReveal ?? fallbackOptions?.castleReveal) !== false,
    first: limit(src.first, 0, Math.max(1, userCount), 1),
    tokens: limit(src.tokens, 1, 30, 20),
    baseTokens: limit(src.baseTokens, 0, 20, 0),
    legendCount: limit(src.legendCount, 0, 12, 0),
    excluded: [...new Set(excluded)]
  }
}

function uniqueRoomName(baseName, users) {
  const taken = new Set(users.map(u => u.name.toLowerCase()))
  let name = sanitizeName(baseName) || 'Колдун'
  if (!taken.has(name.toLowerCase())) return name
  for (let n = 2; n <= 99; n++) {
    const suffix = ' ' + n
    const candidate = name.slice(0, 16 - suffix.length) + suffix
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  return 'Игрок ' + crypto.randomInt(100, 999)
}

function freeAvatar(preferred, users) {
  const used = new Set(users.map(u => u.avatar))
  const av = sanitizeAvatar(preferred)
  if (!used.has(av)) return av
  return [0, 1, 2, 3, 4, 5, 6, 7, 8].find(x => !used.has(x)) ?? av
}

function offlineOf(room) {
  const ign = new Set(room.ignored || [])
  const now = Date.now()
  return room.users.flatMap((u, i) => {
    if (u.isBot || ign.has(i)) return []
    return now - (seen.get(u.id) || 0) > 25000 ? [i] : []
  })
}

function isOnline(profileId) {
  return Date.now() - (seen.get(profileId) || 0) <= 25000
}

function roomStatus(room) {
  if (!room.game) return 'lobby'
  return room.game.phase === 'end' ? 'end' : 'play'
}

function findUserRoom(userId, preferredRoomId) {
  if (preferredRoomId && rooms.has(preferredRoomId)) {
    const r = rooms.get(preferredRoomId)
    if (r.users.some(u => !u.isBot && u.id === userId)) return r
  }
  const list = [...rooms.values()].filter(r => r.users.some(u => !u.isBot && u.id === userId))
  if (!list.length) return null
  list.sort((a, b) => {
    const rank = r => (roomStatus(r) === 'play' ? 3 : roomStatus(r) === 'lobby' ? 2 : 1)
    return rank(b) - rank(a) || (b.updatedAt || 0) - (a.updatedAt || 0)
  })
  return list[0]
}

function roomSummary(room, viewerId) {
  const status = roomStatus(room)
  const isMember = room.users.some(u => !u.isBot && u.id === viewerId)
  return {
    id: room.id,
    title: room.title,
    hostName: room.users[0]?.name || 'Хост',
    status,
    maxUsers: 5,
    dlc: !!room.options.dlc,
    tokens: room.game ? room.game.tokens : (room.options.dlc ? room.options.tokens || 20 : room.options.baseTokens || 0),
    round: room.game?.round || 0,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    isMember,
    isHost: !room.users[0]?.isBot && room.users[0]?.id === viewerId,
    canJoin: !isMember && status === 'lobby' && room.users.length < 5,
    users: room.users.map(u => ({
      name: u.name,
      avatar: u.avatar,
      isBot: !!u.isBot,
      difficulty: u.isBot ? u.difficulty : undefined,
      ready: !!u.ready
    }))
  }
}

function roomView(room, viewerId) {
  const who = room.users.findIndex(u => !u.isBot && u.id === viewerId)
  const host = who === 0
  return {
    roomId: room.id,
    title: room.title,
    host,
    who,
    local,
    dev: local,
    paused: !!room.paused,
    options: room.options,
    rev: room.rev,
    users: room.users.map(u => ({
      name: u.name,
      avatar: u.avatar,
      ready: !!u.ready,
      isBot: !!u.isBot,
      difficulty: u.isBot ? u.difficulty : undefined
    })),
    offline: offlineOf(room),
    ignored: [...(room.ignored || [])],
    invite: origin + '/',
    game: room.game ? E.view(room.game, who) : null
  }
}

function hubView(userId) {
  const prof = profiles[userId]
  const myRoom = findUserRoom(userId)
  const list = [...rooms.values()]
    .map(r => roomSummary(r, userId))
    .sort((a, b) => {
      const rank = r => (r.isMember ? 4 : r.canJoin ? 3 : r.status === 'play' ? 2 : 1)
      return rank(b) - rank(a) || (b.updatedAt || 0) - (a.updatedAt || 0)
    })
  const onlineCount = Object.keys(profiles).filter(id => isOnline(id)).length
  const botCount = [...rooms.values()].reduce((s, r) => s + r.users.filter(u => u.isBot).length, 0)
  return {
    hub: true,
    local,
    dev: local,
    origin,
    needsProfile: !prof,
    profile: prof ? { name: prof.name, avatar: prof.avatar, stats: normalizeStats(prof.stats), registered: true } : null,
    myRoomId: myRoom?.id || null,
    rooms: list,
    onlineCount: Math.max(onlineCount, prof ? 1 : 0),
    botCount
  }
}

function resetRoomToLobby(room) {
  room.game = null
  room.paused = false
  room.ignored = []
  room.statsRecorded = false
  room.users.forEach((u, i) => { u.ready = i === 0 || !!u.isBot })
  nextBotAt.delete(room.id)
}

function addBotToRoom(room, difficulty) {
  check(!room.game && room.users.length < 5, 'Нет свободных мест в лобби')
  const diff = Bot.normalizeDiff(difficulty)
  const name = Bot.pickBotName(room.users.map(u => u.name), room.users.length + crypto.randomInt(0, Bot.BOT_NAMES.length))
  const avatar = freeAvatar(crypto.randomInt(0, 9), room.users)
  room.users.push({ id: 'bot:' + key().slice(0, 12), name, avatar, ready: true, isBot: true, difficulty: diff })
}

function cleanupRooms() {
  const now = Date.now()
  let changed = false
  for (const [id, r] of rooms) {
    const humans = r.users.filter(u => !u.isBot)
    if (!humans.length) {
      rooms.delete(id); nextBotAt.delete(id); changed = true; continue
    }
    const status = roomStatus(r)
    const lastActive = Math.max(r.updatedAt || 0, ...humans.map(u => seen.get(u.id) || 0))
    if (status === 'end' && now - lastActive > 2 * 60 * 60 * 1000) {
      rooms.delete(id); nextBotAt.delete(id); changed = true; continue
    }
    if (status === 'lobby' && now - lastActive > 60 * 60 * 1000) {
      rooms.delete(id); nextBotAt.delete(id); changed = true
    }
  }
  if (changed) { saveRooms(); report() }
}

function removePlayerFromRoom(room, idx) {
  room.users.splice(idx, 1)
  if (room.options.first === idx + 1) room.options.first = 1
  else if (room.options.first > idx + 1) room.options.first--
  const firstHuman = room.users.findIndex(u => !u.isBot)
  if (firstHuman === -1) {
    rooms.delete(room.id)
    nextBotAt.delete(room.id)
    saveRooms()
    report()
    return true // deleted
  }
  if (firstHuman > 0) {
    const [h] = room.users.splice(firstHuman, 1)
    room.users.unshift(h)
    if (room.options.first === 0) room.options.first = 1
  }
  room.users.forEach((u, j) => { u.ready = j === 0 || !!u.isBot })
  room.rev++
  commitRoom(room, room.game)
  return false
}

function runIgnoredAuto(room) {
  const g = room.game
  if (room.paused || g?.phase !== 'play') return
  const ign = new Set(room.ignored || [])
  if (!ign.size) return
  for (let j = 0; j < 200 && g.phase === 'play'; j++) {
    const i = g.pending?.open?.find(x => ign.has(x.to))?.to
      ?? g.pending?.prompt.to
      ?? g.queue[0]?.to
      ?? g.turn
    if (!ign.has(i)) break
    const cmd = Bot.chooseAction(g, i, 'easy') || Bot.fallbackAction(g, i)
    if (!cmd) break
    try { E.command(g, i, cmd) } catch { E.command(g, i, Bot.fallbackAction(g, i)) }
  }
}

function stepBots() {
  const now = Date.now()
  for (const room of rooms.values()) {
    const g = room.game
    if (!g || room.paused || g.phase === 'end') continue
    if (!room.users.some(u => u.isBot)) continue
    if (offlineOf(room).length) continue
    const due = nextBotAt.get(room.id) || 0
    if (now < due) continue

    let seat = -1
    if (g.phase === 'pick') {
      seat = g.people.findIndex((p, idx) => room.users[idx]?.isBot && !p.fam)
    } else if (g.phase === 'play') {
      const openBot = g.pending?.open?.find(x => room.users[x.to]?.isBot)
      if (openBot) seat = openBot.to
      else {
        const candidate = g.pending?.prompt.to ?? g.queue[0]?.to ?? g.turn
        if (room.users[candidate]?.isBot) seat = candidate
      }
    }
    if (seat < 0) continue

    const botUser = room.users[seat]
    const prevGame = structuredClone(g)
    try {
      const cmd = Bot.chooseAction(g, seat, botUser.difficulty)
      if (!cmd) continue
      try {
        E.command(g, seat, cmd)
      } catch (e) {
        const fb = Bot.fallbackAction(g, seat)
        if (!fb) { console.error('Bot fallback missing', e.message); continue }
        E.command(g, seat, fb)
      }
      room.rev++
      nextBotAt.set(room.id, now + Bot.delayFor(g, seat, botUser.difficulty))
      commitRoom(room, prevGame)
    } catch (e) {
      console.error('Bot step error in room', room.id, e.message)
      nextBotAt.set(room.id, now + 1500)
    }
  }
}

function api(m) {
  if (m.action === 'register') {
    const token = key()
    seen.set(token, Date.now())
    return { key: token }
  }
  const userId = m.key
  check(typeof userId === 'string' && userId.length >= 16 && userId.length <= 128, 'Неверный ключ профиля')
  seen.set(userId, Date.now())

  if (m.action === 'hub') {
    return hubView(userId)
  }

  if (m.action === 'setProfile') {
    const name = sanitizeName(m.name)
    check(name.length >= 1, 'Введи имя игрока')
    const avatar = sanitizeAvatar(m.avatar)
    const now = Date.now()
    const existing = profiles[userId]
    profiles[userId] = {
      name,
      avatar,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      stats: normalizeStats(existing?.stats)
    }
    saveProfiles()
    // Sync lobby seat names/avatars immediately when free
    for (const r of rooms.values()) {
      if (r.game) continue
      const idx = r.users.findIndex(u => !u.isBot && u.id === userId)
      if (idx >= 0) {
        const others = r.users.filter((_, j) => j !== idx)
        r.users[idx].name = uniqueRoomName(name, others)
        r.users[idx].avatar = avatar
        r.rev++
        commitRoom(r, null)
      }
    }
    return hubView(userId)
  }

  // Ensure profile exists for room operations
  const prof = profiles[userId]
  check(prof, 'Сначала заполни профиль')

  if (m.action === 'createRoom') {
    const current = findUserRoom(userId)
    if (current) {
      check(roomStatus(current) !== 'play', 'У тебя уже идёт партия. Сначала вернись в неё или заверши.')
      const idx = current.users.findIndex(u => !u.isBot && u.id === userId)
      if (idx >= 0) removePlayerFromRoom(current, idx)
    }
    const id = shortId()
    const title = String(m.title || '').trim().slice(0, 32) || ('Стол ' + prof.name)
    const room = {
      id,
      title,
      hostId: userId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      options: sanitizeOptions(m.options, 5),
      users: [{ id: userId, name: prof.name, avatar: prof.avatar, ready: true, isBot: false }],
      game: null,
      paused: false,
      ignored: [],
      statsRecorded: false,
      rev: 0
    }
    const bots = Array.isArray(m.bots) ? m.bots.slice(0, 4) : []
    for (const b of bots) {
      if (room.users.length >= 5) break
      addBotToRoom(room, typeof b === 'string' ? b : b?.difficulty)
    }
    room.options.first = Math.min(room.options.first, room.users.length)
    if (m.quickStart) {
      check(room.users.length >= 2, 'Нужен хотя бы один соперник')
      room.game = E.create(room.users, room.options)
      nextBotAt.set(room.id, Date.now() + 450)
    }
    commitRoom(room, null)
    return roomView(room, userId)
  }

  if (m.action === 'joinRoom') {
    const room = rooms.get(m.roomId)
    check(room, 'Комната не найдена')
    const already = room.users.findIndex(u => !u.isBot && u.id === userId)
    if (already >= 0) return roomView(room, userId)
    const current = findUserRoom(userId)
    if (current && current.id !== room.id) {
      check(roomStatus(current) !== 'play', 'У тебя уже идёт другая партия.')
      const idx = current.users.findIndex(u => !u.isBot && u.id === userId)
      if (idx >= 0) removePlayerFromRoom(current, idx)
    }
    check(!room.game && room.users.length < 5, 'Партия уже идёт или нет мест')
    room.users.push({
      id: userId,
      name: uniqueRoomName(prof.name, room.users),
      avatar: freeAvatar(prof.avatar, room.users),
      ready: false,
      isBot: false
    })
    room.rev++
    commitRoom(room, null)
    return roomView(room, userId)
  }

  // Room-scoped actions
  const room = m.roomId ? rooms.get(m.roomId) : findUserRoom(userId)
  if (!room) {
    return { left: true, hub: hubView(userId) }
  }
  const who = room.users.findIndex(u => !u.isBot && u.id === userId)
  check(who >= 0, 'Ты не участник этой комнаты')
  const host = who === 0
  room.ignored = (room.ignored || []).filter(i => i !== who)

  if (m.action === 'state' || m.action === 'roomState') {
    return roomView(room, userId)
  }

  check(
    m.rev === room.rev ||
    (m.action === 'answer' && room.game?.pending?.open?.some(x => x.to === who) && room.game.pending.batch === m.batch) ||
    (m.action === 'ready' && !room.game && m.rules === JSON.stringify(room.options)) ||
    (m.action === 'pick' && room.game?.phase === 'pick'),
    'Стол обновился. Повтори действие.'
  )

  const prevGame = room.game
  const draft = structuredClone(room)

  if (m.action === 'leave') {
    if (!draft.game || draft.game.phase === 'end') {
      removePlayerFromRoom(room, who)
      return { left: true, hub: hubView(userId) }
    }
    check(false, 'Партия идёт. Попроси хоста поставить паузу или завершить игру.')
  } else if (m.action === 'closeRoom') {
    check(host || room.game?.phase === 'end', 'Только хост может закрыть комнату')
    rooms.delete(room.id)
    nextBotAt.delete(room.id)
    saveRooms()
    report()
    return { left: true, hub: hubView(userId) }
  } else if (m.action === 'reset' || m.action === 'rematch') {
    check(host)
    if (m.action === 'reset') {
      draft.users = draft.users.slice(0, 1)
      if (draft.options.first >= 2) draft.options.first = 1
    }
    resetRoomToLobby(draft)
  } else if (m.action === 'ready') {
    check(!host && !draft.game)
    draft.users[who].ready = !!m.ready
  } else if (m.action === 'addBot') {
    check(host && !draft.game, 'Ботов добавляет хост в лобби')
    addBotToRoom(draft, m.difficulty)
  } else if (m.action === 'setBot') {
    check(host && !draft.game && Number.isInteger(m.index) && draft.users[m.index]?.isBot, 'Неверный бот')
    draft.users[m.index].difficulty = Bot.normalizeDiff(m.difficulty)
  } else if (m.action === 'seats') {
    check(host && !draft.game && draft.users.length >= 3, 'Места меняет хост в лобби')
    const i = m.index
    check(Number.isInteger(i) && (i === 0 || (i >= 2 && i < draft.users.length)), 'Неверное место')
    const first = draft.options.first >= 2 ? draft.users[draft.options.first - 1] : null
    for (let j = i || draft.users.length - 1; j >= 2; j--) {
      const k = i ? j - 1 : crypto.randomInt(1, j + 1)
      ;[draft.users[j], draft.users[k]] = [draft.users[k], draft.users[j]]
      if (i) break
    }
    if (first) draft.options.first = draft.users.indexOf(first) + 1
    draft.users.forEach((u, j) => { u.ready = j === 0 || !!u.isBot })
  } else if (m.action === 'options') {
    check(host && !draft.game)
    draft.options = sanitizeOptions(m, draft.users.length, draft.options)
    draft.users.forEach((u, i) => { u.ready = i === 0 || !!u.isBot })
  } else if (m.action === 'profile') {
    check(!draft.game)
    const name = sanitizeName(m.name)
    check(name.length >= 1, 'Введи имя игрока')
    const avatar = sanitizeAvatar(m.avatar)
    profiles[userId].name = name
    profiles[userId].avatar = avatar
    profiles[userId].updatedAt = Date.now()
    saveProfiles()
    const others = draft.users.filter((_, j) => j !== who)
    draft.users[who].name = uniqueRoomName(name, others)
    draft.users[who].avatar = avatar
  } else if (m.action === 'start') {
    check(host && !draft.game)
    check(draft.users.length >= 2 && draft.users.every(u => u.ready || u.isBot) && !offlineOf(draft).length, 'Дождись готовности всех участников')
    draft.statsRecorded = false
    draft.game = E.create(draft.users, draft.options)
    nextBotAt.set(draft.id, Date.now() + 500)
  } else if (m.action === 'pause') {
    check(host && draft.game && draft.game.phase !== 'end')
    draft.paused = !draft.paused
  } else if (m.action === 'kick') {
    const i = m.index
    check(host && !draft.game && Number.isInteger(i) && i > 0 && draft.users[i])
    draft.users.splice(i, 1)
    if (draft.options.first === i + 1) draft.options.first = 1
    else if (draft.options.first > i + 1) draft.options.first--
    draft.users.forEach((u, j) => { u.ready = j === 0 || !!u.isBot })
  } else if (m.action === 'finish') {
    check(host && draft.game?.phase === 'play')
    E.command(draft.game, 0, { action: 'finish' })
  } else if (m.action === 'ignore') {
    check(host && offlineOf(draft).includes(m.index) && draft.game?.phase === 'play')
    draft.ignored = [...new Set([...(draft.ignored || []), m.index])]
  } else if (m.action === 'dev') {
    check(local, 'Режим разработчика доступен только с --local')
    check(host && draft.game?.phase === 'play', 'Доступно только хосту во время партии')
    E.runDev(draft.game, who, m)
  } else {
    check(draft.game && !draft.paused && !offlineOf(draft).length, 'Пауза. Ожидается подключение игроков')
    check(m.target == null || Number.isInteger(m.target), 'Недопустимая цель')
    if (m.action === 'signs') {
      const p = draft.game.people[who]
      let index = p.hand.indexOf(36001)
      check(index >= 0 && draft.game.phase === 'play' && !draft.game.pending && !draft.game.choice && !draft.game.queue.length)
      while (index >= 0 && !draft.game.pending && !draft.game.choice && !draft.game.queue.length) {
        E.command(draft.game, who, { action: 'play', index })
        index = p.hand.indexOf(36001)
      }
    } else {
      E.command(draft.game, who, m)
    }
  }

  runIgnoredAuto(draft)
  draft.rev++
  commitRoom(draft, prevGame)
  return roomView(draft, userId)
}

const cardsDb = require('./Карты/cards.json')
const assets = new Map([
  ['/', 'index.html'],
  ['/client.js', 'client.js'],
  ['/avatars.png', 'avatars.png'],
  ['/Карты/Рубашки/Общая.png', 'Карты/Рубашки/Общая.png'],
  ...cardsDb.map(x => ['/Карты/' + x.file, 'Карты/' + x.file])
])
for (let i = 0; i < 66; i++) if (i < 50 || i >= 58) assets.set('/tokens/' + i + '.png', 'tokens/' + i + '.png')

const server = http.createServer(async (req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cache-Control', 'no-store')
  try {
    check(isAllowedRequest(req), 'Неверный адрес')
    if (req.method === 'POST' && req.url === '/api') {
      check(isAllowedOrigin(req) && req.headers['content-type'] === 'application/json', 'Запрос отклонён')
      let chunks = [], n = 0
      for await (const chunk of req) { n += chunk.length; check(n < 16384); chunks.push(chunk) }
      const m = JSON.parse(Buffer.concat(chunks).toString())
      check(typeof m?.action === 'string')
      const out = api(m)
      if (out?.hub && out.origin) out.origin = requestOrigin(req) + '/'
      if (out?.invite) out.invite = requestOrigin(req) + '/'
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(out))
    } else if (req.url === '/cards') {
      const files = Object.fromEntries(cardsDb.map(x => [x.id, x.file]))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        files,
        copies: Object.fromEntries(cardsDb.map(x => [x.id, x.copies])),
        cost: E.cost,
        vp: E.vp,
        targets: E.targets,
        defs: E.defs,
        gangAttacks: E.gangAttacks,
        partial: [36151, 36414, 36416, 36417, 1619, 1620, 1625, 1628, 1629, 1639, 1721, 1739, 36005]
      }))
    } else {
      const reqPath = decodeURIComponent(req.url.split('?')[0])
      if (reqPath === '/favicon.ico') { res.writeHead(204); res.end(); return }
      const name = assets.get(reqPath)
      if (!name || req.method !== 'GET') { res.writeHead(404); res.end(); return }
      const mime = name.endsWith('.png') ? 'image/png'
        : name.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : 'text/html; charset=utf-8'
      res.setHeader('Content-Type', mime)
      if (name.endsWith('.png')) res.setHeader('Cache-Control', 'private, max-age=86400')
      fs.createReadStream(path.join(__dirname, name)).on('error', () => res.destroy()).pipe(res)
    }
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: e.message }))
  }
})

setInterval(stepBots, 250)
setInterval(cleanupRooms, 60000)

server.listen(port, bindHost, () => {
  saveRooms()
  console.log('Крутагидон • ' + (pub ? 'Публичный хостинг (--public)' : lan ? 'LAN + Radmin VPN (--lan)' : local ? 'Локальный сервер (тест)' : 'Локальный хостинг (Radmin VPN)'))
  if (lan) {
    console.log('Доступные адреса для ПК и телефонов:')
    console.log('  ПК (локально): http://127.0.0.1:' + port + '/')
    for (const ip of localIps) console.log('  ' + ip.name + ': http://' + ip.address + ':' + port + '/')
  } else {
    console.log('Единый адрес для всех игроков: ' + origin + '/')
  }
  console.log('Активных комнат: ' + rooms.size + ' · Профилей: ' + Object.keys(profiles).length)
  console.log('Остановка сервера — Ctrl+C')
  report()
  if (process.argv.includes('--open')) {
    const openUrl = lan ? 'http://127.0.0.1:' + port + '/' : origin + '/'
    const proc = require('node:child_process').spawn('explorer.exe', [openUrl], { windowsHide: true, stdio: 'ignore' })
    proc.on('error', () => console.log('Открой ссылку вручную: ' + openUrl))
    proc.unref()
  }
})

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? 'Сервер уже запущен или порт занят. Вернись в первое окно.' : e.message)
  process.exitCode = 1
})
