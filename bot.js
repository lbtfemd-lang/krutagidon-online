'use strict'
const crypto = require('node:crypto')
const E = require('./engine')

const DIFFICULTIES = ['easy', 'normal', 'hard']
const DIFF_LABELS = { easy: 'Простой', normal: 'Нормальный', hard: 'Сложный' }
const BOT_NAMES = [
  'Бот-Маг', 'Кот-Колдун', 'Некробот', 'Пшикобот', 'Спрутобот',
  'Меха-Вум', 'Тень-Бот', 'Бананобот', 'Жабобот', 'Черепобот',
  'Костоправ', 'Эфир-Бот', 'Ктулхобот', 'Бобробот', 'Огнебот'
]

const rand = n => crypto.randomInt(n)
const chance = p => crypto.randomInt(1000) < p * 1000

const REFLECT_CARDS = new Set([1601, 1629, 36429, 36431, 36433])
const STRONG_GANGS = { 1719: 10, 1700: 9, 1726: 8, 1710: 8, 1730: 7, 1735: 7, 1713: 6 }
const POWER_DOUBLE_CARDS = new Set([36169])
const PLAY_LATE_CARDS = new Set([36005, 1604, 36169, 36161])
const PLAY_FIRST_CARDS = new Set([1603, 36001, 36153, 36122, 36136, 36137, 36159, 36162, 36164, 36168])
const DRAW_FRIENDLY = new Set([36106, 36107, 36110, 36111, 36112, 36122, 36126, 36136, 36137, 36158, 36167, 36168, 1600, 1618, 1619, 1624, 1635])

function normalizeDiff(d) {
  return DIFFICULTIES.includes(d) ? d : 'normal'
}

function cardCost(id) {
  return E.cost[id] || 0
}

function cardVP(id) {
  return E.vp[id] || 0
}

function isLegend(id) {
  return (id >= 1611 && id <= 1640) || (id >= 36158 && id < 36170)
}

function cardKeepValue(id) {
  if (id === 36000) return -10 // Вялая палочка
  if (id === 36003) return 0   // Пшик
  if (id === 36001) return 2   // Знак
  if (id === 36006) return 3   // Палочка
  if (id === 1603) return 1    // Контракт
  if (id === 1600) return 5    // Чумовая вошь
  if (id === 36005) return 7   // Шальная магия
  if (id === 1604) return 8    // Разрывной знак
  let score = cardCost(id) * 2 + cardVP(id) * 1.5
  if (isLegend(id)) score += 6
  if (E.defs.includes(id)) score += 2
  if (DRAW_FRIENDLY.has(id)) score += 2.5
  return score
}

function cardBuyScore(v, p, id, diff) {
  const cost = v.prices?.[id] ?? cardCost(id)
  if (cost > p.power) return -999
  if (diff === 'easy') {
    let s = 10 + rand(20)
    if (isLegend(id)) s += 8
    return s
  }
  const lateGame = (v.tokens <= 6) || (v.legendCount <= 3) || (v.finalTurn === true)
  let s = cardVP(id) * (lateGame ? 6 : 3.2) + cardCost(id) * 1.7
  if (isLegend(id)) s += lateGame ? 26 : 16
  if (id === 1621) s += 15 // Легендарный замок
  if (id === 36005) s += lateGame ? 3 : 9 // Шальная магия
  if (id === 1600) s += 4.5
  if (id === p.fam && !p.bought) s += 5.5
  if (E.defs.includes(id)) s += diff === 'hard' ? 4 : 2.5
  if (DRAW_FRIENDLY.has(id)) s += diff === 'hard' ? 5 : 3
  if (id === 36153) s += 7 // Арена Крутагидона
  if (cost === 0) s -= 2
  if (diff === 'hard') {
    // Prefer efficient spend per power
    s += (cost > 0 ? cost * 0.6 : 0)
    if (lateGame && cardVP(id) === 0 && !isLegend(id)) s -= 6
    if (!lateGame && (id === 36126 || id === 36136 || id === 36158 || id === 36169)) s += 5
  } else {
    s += rand(4)
  }
  return s
}

function estimateThreat(v, p, playerIdx) {
  const t = v.people[playerIdx]
  if (!t || t.i === p.i) return -999
  const legCount = (t.discardCount || 0) * 0.1 + (t.legends || 0) * 4 + (v.prize === t.i ? 5 : 0)
  return (25 - t.hp) * 0.55 + (t.crew?.length || 0) * 1.4 + legCount - t.deaths * 1.2
}

function chooseTarget(v, p, diff) {
  const enemies = v.people.filter(x => x.i !== p.i)
  if (!enemies.length) return p.i
  if (diff === 'easy') return enemies[rand(enemies.length)].i
  if (diff === 'normal') {
    const sorted = enemies.slice().sort((a, b) => estimateThreat(v, p, b.i) - estimateThreat(v, p, a.i))
    return sorted.length > 1 && chance(0.25) ? sorted[1].i : sorted[0].i
  }
  // hard: pick lowest HP killable enemy, otherwise highest threat/leader
  const killable = enemies.filter(x => x.hp <= 6).sort((a, b) => a.hp - b.hp)
  if (killable.length) return killable[0].i
  return enemies.slice().sort((a, b) => estimateThreat(v, p, b.i) - estimateThreat(v, p, a.i))[0].i
}

function shouldDefend(v, p, promptOrDefense, diff) {
  const dmg = Number(promptOrDefense?.damage ?? promptOrDefense?.meta?.damage ?? 0)
  const kind = promptOrDefense?.kind || promptOrDefense?.meta?.kind || ''
  if (diff === 'easy') {
    if (p.hp <= 4) return chance(0.65)
    return chance(0.30)
  }
  if (dmg >= p.hp) return true
  if (kind === 'weak' || kind === 'drop' || kind === 'random') {
    return diff === 'hard' ? p.hp <= 15 || chance(0.75) : chance(0.65)
  }
  if (diff === 'normal') {
    return dmg >= 3 || p.hp <= 9 || chance(0.35)
  }
  // hard: defend lethal, high damage, or when HP is getting low
  if (dmg >= 4) return true
  if (p.hp <= 10 && dmg >= 2) return true
  if (p.hp <= 6) return true
  return dmg >= 2 && chance(0.55)
}

function pickDefenseOption(v, p, options, prompt, diff) {
  if (options.length <= 1) return 0
  const skipIdx = options.findIndex(o => /не защищ|принять|пропустить|нет/i.test(o.label || ''))
  const defOptions = options.map((o, idx) => ({ o, idx })).filter(x => x.idx !== skipIdx)
  if (!defOptions.length) return 0

  const want = shouldDefend(v, p, prompt, diff)
  if (!want && skipIdx >= 0) return skipIdx
  if (diff === 'easy') {
    return defOptions[rand(defOptions.length)].idx
  }
  defOptions.sort((a, b) => {
    const score = ({ o }) => {
      const c = o.card
      let s = 0
      if (REFLECT_CARDS.has(c)) s += diff === 'hard' ? 14 : 9
      if (c === 1628 || c === 36136 || c === 36107) s += 8
      if (c === 36106) s += p.hp < 18 ? 10 : 6
      if (c === 1639) s += 7
      if (c === 36120) s += 5
      if (c === 35 || /секретик/i.test(o.label || '')) s += 6
      if (c === 1603) s -= 4 // contract risk
      // On hard, avoid burning high-cost cards if damage is small and HP is high
      if (diff === 'hard' && c && p.hp > 14 && (prompt?.meta?.damage || 0) <= 2) {
        s -= cardKeepValue(c) * 0.4
      }
      return s
    }
    return score(b) - score(a)
  })
  return defOptions[0].idx
}

function pickGenericOption(v, p, decision, diff) {
  const opts = decision.options || []
  if (opts.length <= 1) return 0
  if (diff === 'easy') return rand(opts.length)

  const title = (decision.title || '').toLowerCase()
  const isDefense = decision.meta?.kind === 'defense' || /защит|атак|урон от|отмен/i.test(title)
  if (isDefense && opts.some(o => /не защищ|принять|пропустить/i.test(o.label || '') || E.defs.includes(o.card) || o.card === 36126 || o.card === 35 || o.card === 1603)) {
    return pickDefenseOption(v, p, opts, decision, diff)
  }

  const isNegative = /сброс|уничтож|отдай|пожертв|потеря|лиши|убери/i.test(title)
  const isTargetPick = opts.every(o => !o.card && /♥/.test(o.label || ''))
  const isBenefitForSelf = /вылеч|получи|возьм|на руку|добер|мощ|сверху|повтор|призвать|бесплат/i.test(title)

  const scored = opts.map((o, idx) => {
    const lbl = (o.label || '').toLowerCase()
    let s = 0
    if (/пропустить|нет$/.test(lbl) && !isNegative) s -= 3
    if (/на руку|бесплат|да$/.test(lbl) && isBenefitForSelf) s += 8
    if (/уничтож.*вялую|только в обеих|в обеих стопках/.test(lbl)) s += 7
    if (isNegative && o.card != null) {
      // Lower keep value is better to lose
      s += 20 - cardKeepValue(o.card)
      if (/использован/.test(lbl)) s += 6
      if (/готов/.test(lbl)) s -= 2
    } else if (o.card != null) {
      if (title.includes('наверх') || title.includes('сверху') || title.includes('получи') || title.includes('выбер') || title.includes('копир') || title.includes('верн')) {
        s += cardKeepValue(o.card)
      } else {
        s += cardKeepValue(o.card) * 0.5
      }
    }
    if (isTargetPick) {
      const m = o.label?.match(/^(.+?) · (\d+) ♥/)
      if (m) {
        const targetPlayer = v.people.find(x => x.name === m[1])
        if (targetPlayer) {
          if (targetPlayer.i === p.i) {
            s += /сво|себ|леч|дар|получ|возьм/.test(title) ? 15 : -15
          } else {
            s += estimateThreat(v, p, targetPlayer.i)
            if (diff === 'hard' && Number(m[2]) <= 6) s += 6
          }
        }
      }
    }
    if (/секретик/.test(lbl)) s += 1
    if (diff === 'normal') s += rand(3) * 0.5
    return { idx, s }
  })
  scored.sort((a, b) => b.s - a.s)
  return scored[0].idx
}

function choosePlayIndex(v, p, diff) {
  if (!p.hand || !p.hand.length) return -1
  if (diff === 'easy') {
    const cIdx = p.hand.indexOf(1603)
    return cIdx >= 0 ? cIdx : 0
  }
  const scored = p.hand.map((c, idx) => {
    let s = 50
    if (c === 1603) s = 120 // play contract first so it doesn't block
    else if (PLAY_FIRST_CARDS.has(c)) s = 95
    else if (DRAW_FRIENDLY.has(c)) s = 80
    else if (POWER_DOUBLE_CARDS.has(c)) s = 12 // save power doubler for last!
    else if (c === 1604) s = p.thisTurn?.length ? 30 : 5 // save burst sign until cards played
    else if (c === 36005) s = 25 // wild magic late
    else if (PLAY_LATE_CARDS.has(c)) s = 20
    else if (c === 36000 || c === 36003) s = 60
    else s = 50 + (E.cost[c] || 0) * 0.5
    if (diff === 'hard' && c === 36169 && p.hand.some(x => x !== 36169 && !PLAY_LATE_CARDS.has(x) && x !== 1604)) {
      s = -10
    }
    return { idx, s }
  })
  scored.sort((a, b) => b.s - a.s)
  return scored[0].idx
}

function chooseDiscardIndex(p, diff) {
  if (!p.hand || !p.hand.length) return 0
  if (diff === 'easy') return rand(p.hand.length)
  let best = 0, bestVal = Infinity
  for (let i = 0; i < p.hand.length; i++) {
    const val = cardKeepValue(p.hand[i])
    if (val < bestVal) { bestVal = val; best = i }
  }
  return best
}

function chooseGang(v, diff) {
  const gangs = v.gangs || []
  if (!gangs.length) return null
  if (diff === 'easy') return gangs[rand(gangs.length)]
  const ranked = gangs.slice().sort((a, b) => (STRONG_GANGS[b] || 5) - (STRONG_GANGS[a] || 5))
  if (diff === 'normal' && ranked.length > 1 && chance(0.35)) return ranked[1]
  return ranked[0]
}

function chooseSummon(p, diff) {
  if (!p.hide || !p.hide.length) return null
  if (p.gang === 1719 && p.hide.includes(1723)) return 1723
  if (diff === 'easy') return p.hide[rand(p.hide.length)]
  return p.hide.slice().sort((a, b) => (E.gangAttacks.includes(b) ? 10 : 5) - (E.gangAttacks.includes(a) ? 10 : 5))[0]
}

/**
 * Compute the next valid command for bot seat `seat` using only its public view `E.view(g, seat)`.
 * Returns an action object suitable for `E.command(g, seat, action)` or null if not bot's turn.
 */
function chooseAction(g, seat, difficulty = 'normal') {
  const diff = normalizeDiff(difficulty)
  if (!g || g.phase === 'end') return null
  const v = E.view(g, seat)
  const p = v.people[seat]
  if (!p) return null

  if (v.phase === 'pick') {
    if (p.fam) return null
    const offers = p.offers || []
    if (!offers.length) return null
    let famId = offers[0]
    if (diff === 'easy') famId = offers[rand(offers.length)]
    else famId = offers.slice().sort((a, b) => cardBuyScore(v, { ...p, power: 99 }, b, diff) - cardBuyScore(v, { ...p, power: 99 }, a, diff))[0]
    const traits = p.traits || []
    const trait = traits.length ? traits[diff === 'easy' ? rand(traits.length) : 0] : undefined
    return trait != null ? { action: 'pick', id: famId, trait } : { action: 'pick', id: famId }
  }

  // Pending prompt (including sealed simultaneous answers)
  if (v.decision) {
    if (v.decision.to !== seat) return null
    const idx = pickGenericOption(v, p, v.decision, diff)
    return { action: 'answer', index: idx }
  }

  // Defense queue (if not surfaced as decision)
  if (v.defense) {
    if (v.defense.to !== seat) return null
    const defs = (p.hand || []).filter(c => E.defs.includes(c) || c === 36126)
    if (!defs.length || !shouldDefend(v, p, v.defense, diff)) return { action: 'defend' }
    if (diff === 'easy') return { action: 'defend', id: defs[rand(defs.length)] }
    defs.sort((a, b) => (REFLECT_CARDS.has(b) ? 10 : 5) - (REFLECT_CARDS.has(a) ? 10 : 5))
    return { action: 'defend', id: defs[0] }
  }

  if (v.turn !== seat) return null

  if (v.choice) {
    return { action: 'discard', index: chooseDiscardIndex(p, diff) }
  }

  if (v.dlc && v.drafting && !p.gang) {
    const id = chooseGang(v, diff)
    return id ? { action: 'gang', id } : null
  }

  // Secret tokens that match market cards
  if (p.usableSecrets?.length && !p.hand.includes(1603)) {
    if (diff !== 'easy' || chance(0.5)) {
      return { action: 'secret', id: p.usableSecrets[0] }
    }
  }

  // Hand cards (cap actions per turn against infinite loops)
  if (p.hand.length && (p.actions || 0) < 40) {
    const idx = choosePlayIndex(v, p, diff)
    if (idx >= 0) {
      const cardId = p.hand[idx]
      const target = cardId === 36005 && chance(0.35) ? undefined : chooseTarget(v, p, diff)
      return target != null ? { action: 'play', index: idx, target } : { action: 'play', index: idx }
    }
  }

  // Gang abilities & passive activations
  const bear = p.crew.findIndex((c, k) => c === 1723 && !p.used.includes(k))
  if (bear !== -1 && (diff !== 'easy' || chance(0.6))) return { action: 'bear', index: bear }

  if (p.field.includes(1638) && !p.activated) return { action: 'activate' }

  const sacIdx = p.crew.indexOf(1732)
  if (sacIdx !== -1 && v.tokens > 0 && (diff === 'hard' ? p.hp > 6 : diff === 'normal' ? p.hp > 9 : chance(0.3))) {
    return { action: 'sacrifice', index: sacIdx }
  }

  // Summon gang member when available
  if (p.gang && v.summonInfo?.ready && (diff !== 'easy' || chance(0.55))) {
    const id = chooseSummon(p, diff)
    if (id) return { action: 'summon', id }
  }

  // Gang strikes
  const strikeIdx = p.crew.findIndex((c, k) =>
    E.gangAttacks.includes(c) &&
    (c !== 1717 || p.thisTurn.some(x => E.defs.includes(x))) &&
    (c !== 1733 || p.crew.length > 1) &&
    !p.used.includes(k)
  )
  if (strikeIdx !== -1 && (diff !== 'easy' || chance(0.65))) {
    return { action: 'strike', index: strikeIdx, target: chooseTarget(v, p, diff) }
  }

  // Buying phase
  const buyables = [
    v.legend,
    ...v.market,
    !p.bought && p.fam ? p.fam : null,
    p.lice ? 1600 : null,
    v.magic ? 36005 : null
  ].filter(Boolean)
  const affordable = [...new Set(buyables)].filter(c => (v.prices?.[c] ?? cardCost(c)) <= p.power)
  if (affordable.length) {
    affordable.sort((a, b) => cardBuyScore(v, p, b, diff) - cardBuyScore(v, p, a, diff))
    const chosen = affordable[0]
    if (diff !== 'easy' || chance(0.85)) {
      return { action: 'buy', id: chosen }
    }
  }

  return { action: 'end' }
}

/**
 * Fallback action guaranteed to advance the game if a heuristic ever throws.
 */
function fallbackAction(g, seat) {
  const v = E.view(g, seat)
  const p = v.people[seat]
  if (!p) return null
  if (v.phase === 'pick') return p.fam ? null : { action: 'pick', id: p.offers[0], ...(p.traits?.length ? { trait: p.traits[0] } : {}) }
  if (v.decision?.to === seat) return { action: 'answer', index: 0 }
  if (v.defense?.to === seat) return { action: 'defend' }
  if (v.turn !== seat) return null
  if (v.choice) return { action: 'discard', index: 0 }
  if (v.dlc && v.drafting && !p.gang) return { action: 'gang', id: v.gangs[0] }
  if (p.hand.includes(1603)) return { action: 'play', index: p.hand.indexOf(1603) }
  return { action: 'end' }
}

function nextBotSeat(g) {
  if (!g || g.phase === 'end') return -1
  if (g.phase === 'pick') return g.people.findIndex(p => !p.fam)
  return -1
}

function delayFor(g, seat, difficulty) {
  const diff = normalizeDiff(difficulty)
  const base = diff === 'easy' ? 850 : diff === 'normal' ? 720 : 620
  if (g.phase === 'pick') return 280
  if (g.pending || g.queue?.length) return Math.round(base * 0.72)
  return base
}

function pickBotName(existingNames, preferredIdx = 0) {
  const used = new Set(existingNames.map(n => n.toLowerCase()))
  for (let k = 0; k < BOT_NAMES.length; k++) {
    const candidate = BOT_NAMES[(preferredIdx + k) % BOT_NAMES.length]
    if (!used.has(candidate.toLowerCase())) return candidate
  }
  let n = 1
  while (used.has(('бот ' + n).toLowerCase())) n++
  return 'Бот ' + n
}

module.exports = {
  DIFFICULTIES,
  DIFF_LABELS,
  BOT_NAMES,
  normalizeDiff,
  chooseAction,
  fallbackAction,
  nextBotSeat,
  delayFor,
  pickBotName
}
