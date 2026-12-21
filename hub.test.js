'use strict'
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const E = require('./engine')
const Bot = require('./bot')

// 1. Test Bot AI across all 3 difficulties in both Base and DLC modes
for (const diff of Bot.DIFFICULTIES) {
  for (const dlc of [false, true]) {
    for (const n of [2, 3, 5]) {
      const users = Array.from({ length: n }, (_, i) => ({ name: 'B' + i, avatar: i }))
      const g = E.create(users, { dlc, first: 0, tokens: dlc ? 15 : 8 })
      for (let step = 0; step < 8000 && g.phase !== 'end'; step++) {
        let seat = -1
        if (g.phase === 'pick') seat = g.people.findIndex(p => !p.fam)
        else if (g.pending?.open) seat = g.pending.open[0].to
        else seat = g.pending?.prompt.to ?? g.queue[0]?.to ?? g.turn
        assert(seat >= 0 && seat < n, `Valid seat for ${diff}/${dlc}/${n}`)
        const cmd = Bot.chooseAction(g, seat, diff)
        assert(cmd && cmd.action, `Bot returned action for ${diff}/${dlc}/${n} phase=${g.phase}`)
        try {
          E.command(g, seat, cmd)
        } catch (err) {
          const fb = Bot.fallbackAction(g, seat)
          assert(fb, `Fallback exists after ${err.message}`)
          E.command(g, seat, fb)
        }
      }
      assert.equal(g.phase, 'end', `Game finished for diff=${diff} dlc=${dlc} n=${n}`)
      assert.equal(g.results.length, n)
      assert(g.results.every(r => Number.isFinite(r.points)))
    }
  }
}
console.log('Bot AI simulation passed: 18 games across easy/normal/hard (base & DLC, 2/3/5 players)')

// 2. Test multi-room Hub HTTP server end-to-end (register, profile, multi-room, bots, no spectator, finish & stats)
async function testServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krut-hub-test-'))
  const port = 18799
  const origin = 'http://127.0.0.1:' + port
  const proc = spawn(process.execPath, ['server.js', '--local', '--port', String(port)], {
    cwd: __dirname,
    env: { ...process.env, KRUT_DATA: tmpDir },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let errOut = ''
  proc.stderr.on('data', d => { errOut += d.toString() })

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server start timeout')), 5000)
    proc.stdout.on('data', d => {
      if (d.toString().includes(origin)) { clearTimeout(timer); resolve() }
    })
    proc.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited ' + code + ': ' + errOut)) })
  })

  async function post(body) {
    const r = await fetch(origin + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body)
    })
    return { status: r.status, data: await r.json() }
  }

  try {
    // Register two human users
    const r1 = await post({ action: 'register' })
    const r2 = await post({ action: 'register' })
    assert.equal(r1.status, 200)
    assert(r1.data.key && r2.data.key && r1.data.key !== r2.data.key)
    const k1 = r1.data.key, k2 = r2.data.key

    // Needs profile initially
    const h0 = await post({ action: 'hub', key: k1 })
    assert.equal(h0.data.needsProfile, true)

    // Save profiles
    const p1 = await post({ action: 'setProfile', key: k1, name: 'Алиса', avatar: 1 })
    const p2 = await post({ action: 'setProfile', key: k2, name: 'Боб', avatar: 2 })
    assert.equal(p1.data.profile.name, 'Алиса')
    assert.equal(p2.data.profile.name, 'Боб')

    // Check /cards endpoint works
    const cardsRes = await fetch(origin + '/cards')
    const cardsData = await cardsRes.json()
    assert.equal(Object.keys(cardsData.files).length, 195)

    // Create lobby #1 (human + bot)
    const c1 = await post({
      action: 'createRoom',
      key: k1,
      title: 'Тестовый стол',
      options: { dlc: false, first: 1 },
      bots: [{ difficulty: 'hard' }]
    })
    assert.equal(c1.status, 200)
    const room1 = c1.data.roomId
    assert.equal(c1.data.users.length, 2)
    assert.equal(c1.data.users[1].isBot, true)
    assert.equal(c1.data.users[1].difficulty, 'hard')

    // Add another bot & change difficulty
    const ab = await post({ action: 'addBot', key: k1, roomId: room1, rev: c1.data.rev, difficulty: 'easy' })
    assert.equal(ab.data.users.length, 3)
    const sb = await post({ action: 'setBot', key: k1, roomId: room1, rev: ab.data.rev, index: 2, difficulty: 'normal' })
    assert.equal(sb.data.users[2].difficulty, 'normal')

    // Bob sees room #1 in Hub and can join it
    const hb = await post({ action: 'hub', key: k2 })
    assert.equal(hb.data.rooms.length, 1)
    assert.equal(hb.data.rooms[0].canJoin, true)

    // Start quick bot game for Bob in a SEPARATE room #2 (verifies multi-room hosting!)
    const c2 = await post({
      action: 'createRoom',
      key: k2,
      title: 'Соло Боб',
      options: { dlc: false, first: 1 },
      bots: [{ difficulty: 'easy' }],
      quickStart: true
    })
    assert.equal(c2.status, 200)
    assert.equal(c2.data.game.phase, 'pick')
    const room2 = c2.data.roomId
    assert.notEqual(room1, room2)

    // Verify NO spectator access: Alice cannot read Bob's ongoing room #2
    const spec = await post({ action: 'roomState', key: k1, roomId: room2 })
    assert.equal(spec.status, 400)
    assert(spec.data.error.includes('не участник'))

    // Alice's hub shows Bob's room with canJoin === false
    const ha = await post({ action: 'hub', key: k1 })
    const r2Summary = ha.data.rooms.find(r => r.id === room2)
    assert.equal(r2Summary.status, 'play')
    assert.equal(r2Summary.canJoin, false)

    // Verify Bob finishes his game via 'finish' and stats are recorded!
    let st2 = c2.data
    // Pick familiar for Bob
    const bobOffer = st2.game.people[0].offers[0]
    const pickRes = await post({ action: 'pick', key: k2, roomId: room2, rev: st2.rev, id: bobOffer, trait: st2.game.people[0].traits[0] })
    assert.equal(pickRes.status, 200)
    // Wait briefly for bot to pick familiar and enter 'play'
    for (let i = 0; i < 20; i++) {
      await new Promise(res => setTimeout(res, 150))
      st2 = (await post({ action: 'roomState', key: k2, roomId: room2 })).data
      if (st2.game.phase === 'play') break
    }
    assert.equal(st2.game.phase, 'play', 'Bot finished pick phase automatically')

    const finRes = await post({ action: 'finish', key: k2, roomId: room2, rev: st2.rev })
    assert.equal(finRes.status, 200)
    assert.equal(finRes.data.game.phase, 'end')

    const hbAfter = await post({ action: 'hub', key: k2 })
    assert.equal(hbAfter.data.profile.stats.games, 1)
    assert.equal(hbAfter.data.profile.stats.baseGames, 1)
    assert.equal(hbAfter.data.profile.stats.botGames.easy, 1)
    assert(hbAfter.data.profile.stats.bestPoints != null)

    // Close Alice's lobby
    const cl = await post({ action: 'closeRoom', key: k1, roomId: room1, rev: sb.data.rev })
    assert.equal(cl.data.left, true)

    console.log('Multi-room hub HTTP tests passed (profiles, rooms, bots, no-spectator, stats)')
  } finally {
    proc.kill()
    await new Promise(res => proc.once('exit', res))
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

testServer().catch(e => { console.error(e); process.exit(1) })
