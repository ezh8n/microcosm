import { nameObservation, say, clarity } from './language.ts'
import { MAX_BONDS, MAX_MEMORIES } from './mind.ts'
import { createLog } from './history.ts'
import { distance, point, tile, VISION } from './rules.ts'
import { Resource, TICKS_PER_DAY, type Bond, type Exchange, type Resident, type SocialKind, type World } from './types.ts'
import type { SpatialIndex } from './spatial.ts'
import { probes } from './probes.ts'

const TALK = 4
const REACH = 2
const MAX_AGE = TICKS_PER_DAY * 2
const clamp = (n: number) => Math.max(-100, Math.min(100,n))
export const bondTo = (p: Resident, other: number) => p.mind.bonds.find(b => b.other === other)

// Each witness stores their own interpretation. No global relationship matrix.
export function experience(w: World, p: Resident, other: Resident | null, event: number, kind: SocialKind,
  text: string, emotion: number, change: number, heard = false, confidence = 100) {
  const m = p.mind
  const mood = clamp(m.mood + emotion)
  const moodDelta = mood - m.mood
  m.mood = mood
  let trustDelta = 0
  let bond: Bond | undefined
  if (other) {
    m.firstContactTick ??= w.tick
    const index = m.bonds.findIndex(b => b.other === other.id)
    bond = index >= 0 ? m.bonds.splice(index,1)[0] :
      { other: other.id, trust: 0, debt: 0, lastTick: w.tick, event }
    const next = clamp(bond.trust + change)
    trustDelta = next - bond.trust
    Object.assign(bond, { trust: next, lastTick: w.tick, event })
    m.bonds.push(bond)
    if (m.bonds.length > MAX_BONDS) m.bonds.shift()
  }
  m.memories.push({ event, kind, tick: w.tick, x: p.x, y: p.y, other: other?.id ?? null,
    text, moodDelta, trustDelta, source: heard ? 'heard' : 'direct', confidence })
  if (m.memories.length > MAX_MEMORIES) m.memories.shift()
  return bond
}

// A source is known directly only after a local scan. Hearing a report never
// exposes the current stock, walkability, or path outside the listener's vision.
export function observe(w: World, p: Resident, source: number) {
  const m = p.mind
  const tip = m.tip
  if (tip && distance(p,point(tip.tile)) <= VISION) {
    const sender = w.residents[tip.from-1]
    const full = w.resource[tip.tile] === Resource.Water && w.amount[tip.tile] > 0
    const reason = `${sender.name}에게 들은 위치가 시야에 들어왔습니다.`
    const result = full ? '물을 확인해 제보자를 더 신뢰합니다.' : '쓸 수 있는 물이 없어 제보를 덜 신뢰합니다.'
    const id = createLog(w,'verify',p,[p.id,sender.id],p.name+'의 수원 확인',reason,result)
    w.events.at(-1)!.previous = tip.event
    experience(w,p,sender,id,'verify',reason+' '+result,full ? 9 : -6,full ? 12 : -3)
    if (full) w.social.counters.verified++
    m.tip = null
  }
  if (source < 0) return
  nameObservation(w,p,'water')
  p.spring = source
  m.seenTick = w.tick
  if (m.firstWaterTick === null) {
    m.firstWaterTick = w.tick
    const {x,y} = point(source)
    const text = `시야 안에서 물을 발견했습니다. (${x}, ${y})`
    const id = createLog(w,'discover',p,[p.id],p.name+'의 수원 발견',text,'위치를 기억해 두었습니다.')
    experience(w,p,null,id,'discover',text,5,0)
  }
}

function knowledge(p: Resident, now: number) {
  const { tip, seenTick } = p.mind
  if (p.spring !== null && seenTick !== null && now-seenTick <= MAX_AGE) {
    return { tile: p.spring, observed: seenTick, confidence: 100 }
  }
  if (tip && now-tip.observed <= MAX_AGE) return tip
}

function listen(p: Resident, from: number, confidence: number) {
  const trust = bondTo(p,from)?.trust ?? 0
  return confidence + trust * .35 + p.thirst * .12 >= 30 + p.mind.traits.caution * .23
}

// Larger utility for generosity, reciprocating help and urgent needs. A resident
// may decline despite having a unit when it would put their own survival at risk.
export function aidScore(donor: Resident, recipient: Resident, item: 'food' | 'water') {
  const need = item === 'food' ? 'hunger' : 'thirst'
  const link = bondTo(donor,recipient.id)
  const { traits, mood } = donor.mind
  const last = donor.inventory[item] === 1
  const exposure = last ? 45 + donor[need] * .72 - traits.risk * .18 : donor[need] * .22
  const returnFavor = link?.debt ? 28 : 0
  return recipient[need] * .62 + traits.reciprocity * .37 + mood * .12
    + (link?.trust ?? 0) * .43 + returnFavor - exposure - traits.caution * .2 - 19
}

function deliverAid(w: World, donor: Resident, r: Resident, item: 'water' | 'food') {
  const need = item === 'water' ? 'thirst' : 'hunger'
  if (donor.age < 12 || distance(donor,r) > REACH || donor.inventory[item] < 1 || r.inventory[item] || r[need] < 35) return
  const label = item === 'water' ? '물' : '열매'
  const object = item === 'water' ? '물을' : '열매를'
  const cause = `${r.name}의 ${item === 'water' ? '갈증' : '허기'} 수치는 ${Math.round(r[need])}입니다. 남은 ${label} 수량이 0이라 도움을 청했습니다.`
  const counters = w.social.counters
  if (aidScore(donor,r,item) <= 0 || (probes.get(w)?.keepLast && donor.inventory[item] === 1) ||
      probes.get(w)?.refuse?.(donor,r,item)) {
    const id = createLog(w,'refuse',donor,[donor.id,r.id],donor.name+'의 지원 거절',cause,
      '자기 몫을 남기는 편이 낫다고 판단했습니다.')
    experience(w,r,donor,id,'refuse',`${donor.name}에게 ${object} 부탁했지만 거절당했습니다.`,-7,-6)
    experience(w,donor,r,id,'refuse',`자기 몫을 지키려고 ${r.name}의 요청을 거절했습니다.`,-2,0)
    counters.refused++
    return
  }
  const repay = !!bondTo(donor,r.id)?.debt
  const kind = repay ? 'repay' : 'aid'
  const title = repay ? '보답' : '나눔'
  probes.get(w)?.onAid?.(donor,r,item)
  donor.inventory[item]--
  r.inventory[item]++
  counters[item]++
  if (repay) counters.repaid++
  const id = createLog(w,kind,donor,[donor.id,r.id],`${donor.name}의 ${label} ${title}`,
    cause + (repay ? ' 예전에 받은 도움을 기억했습니다.' : ''), `${r.name}에게 ${label} 1단위를 건넸습니다.`)
  if (repay) {
    const past = donor.mind.memories.findLast(m => m.kind === 'aid' && m.other === r.id && m.received)
    if (past) w.events.at(-1)!.previous = past.event
  }
  const giving = experience(w,donor,r,id,kind,`${r.name}에게 ${object} ${repay ? '건네 보답했습니다.' : '나눠 주었습니다.'}`,6,3)!
  const receiving = experience(w,r,donor,id,kind,`${donor.name}에게 ${object} ${repay ? '돌려받았습니다.' : '지원받았습니다.'}`,14,repay ? 21 : 15)!
  r.mind.memories.at(-1)!.received = item
  if (repay) giving.debt--
  else receiving.debt = Math.min(100,receiving.debt+1)
}

function deliver(w: World, message: Exchange) {
  const a = w.residents[message.from-1], b = w.residents[message.to-1]
  if (!a.health || !b.health) return
  if (message.kind === 'request') {
    if (w.social.options.aid) deliverAid(w,a,b,message.item)
    return
  }
  if (!w.social.options.information || distance(a,b)>TALK || w.tick-message.observed>MAX_AGE ||
      knowledge(b,w.tick) || !listen(b,a.id,message.confidence)) return
  const { x,y } = point(message.tile)
  const confidence=Math.round(message.confidence*clarity(w,a,b,'water'))
  say(w,a,b,'water','spring')
  const result = `${b.name}에게 (${x}, ${y}) 위치를 알려 주었습니다. 확신도 ${confidence}%`
  const id = createLog(w,'share',a,[a.id,b.id],a.name+'의 수원 제보',
    b.name+'에게 최근에 확인한 수원 정보가 없습니다.',result)
  b.mind.tip = { from: a.id, tile: message.tile, confidence, observed: message.observed, event: id }
  b.mind.firstTipTick ??= w.tick
  experience(w,a,b,id,'share',result,3,1)
  experience(w,b,a,id,'share',`${a.name}에게 (${x}, ${y})에 물이 있다는 말을 들었습니다.`,5,2,true,confidence)
  w.social.counters.shared++
}

function request(w: World, p: Resident, peers: Resident[], item: 'food' | 'water') {
  const need = item === 'water' ? 'thirst' : 'hunger'
  if (p.inventory[item] || p[need] < 35) return false
  let source: Resident | undefined, best = -Infinity
  for (const q of peers) {
    if (q.age<12 || distance(p,q)>REACH || !q.inventory[item]) continue
    const trust = bondTo(p,q.id)?.trust ?? 0
    const score = 12*q.inventory[item] + trust - distance(p,q)*4
    if (score>best && (trust > -20 || p[need] > 85)) {
      best = score
      source = q
    }
  }
  if (!source) return false
  w.social.counters.requested++
  w.social.pending.push({ kind:'request', from:source.id, to:p.id, item, due:w.tick+1 })
  return true
}

function askDirections(w: World, p: Resident, peers: Resident[]) {
  if (knowledge(p,w.tick)) return false
  let best = -Infinity, candidate: Exchange | undefined
  for (const q of peers) {
    const info = knowledge(q,w.tick)
    if (!info || (bondTo(q,p.id)?.trust ?? 0) < -24) continue
    const confidence = info.confidence - 9
    if (confidence <= 0 || !listen(p,q.id,confidence)) continue
    const score = confidence + (bondTo(p,q.id)?.trust ?? 0)*.4 - distance(p,q)
    if (score > best) {
      best = score
      candidate = { kind:'share', from:q.id, to:p.id, due:w.tick+1, tile:info.tile, observed:info.observed, confidence }
    }
  }
  if (!candidate) return false
  w.social.pending.push(candidate)
  return true
}

function encounter(w: World, p: Resident, index: SpatialIndex) {
  const m = p.mind
  if (m.tip && w.tick-m.tip.observed>MAX_AGE) m.tip = null
  if (p.spring===null || m.tip || m.seenTick===null || w.tick-m.seenTick>=48) {
    observe(w,p,index.nearest(w,p,Resource.Water))
  }
  const { aid, information } = w.social.options
  const needsHelp = aid && ((!p.inventory.water && p.thirst>=35) || (!p.inventory.food && p.hunger>=35))
  const lost = information && !knowledge(p,w.tick)
  const greet = w.tick - (m.bonds.at(-1)?.lastTick ?? -48) >= 48
  if (!needsHelp && !lost && !greet) return
  const peers = index.neighbors(w,p,lost ? TALK : needsHelp ? REACH : 1)
  if (!peers.length) return
  if (needsHelp) {
    const urgent = !p.inventory.food && p.hunger > p.thirst ? 'food' : 'water'
    if (request(w,p,peers,urgent) || request(w,p,peers,urgent==='food'?'water':'food')) return
  }
  if (lost && askDirections(w,p,peers)) return
  if (!greet) return
  const q = peers.find(q=>distance(p,q)<=1 && w.tick-(q.mind.bonds.at(-1)?.lastTick ?? -48)>=48)
  if (!q) return
  const home = p.home && p.home === q.home
  const text = home ? '이웃과 같은 오두막에 살며 안부를 나누었습니다.' : '가까이서 만나 인사를 나누었습니다.'
  const id = createLog(w,'meet',p,[p.id,q.id],`${p.name}·${q.name}의 만남`,text,'서로를 조금 더 믿게 됐습니다.')
  for (const [a,b] of [[p,q],[q,p]]) {
    experience(w,a,b,id,'meet',b.name+' · '+text,3,home ? 5 : 2)
  }
  w.social.counters.met++
}

export function compete(w: World, p: Resident, target: number, index: SpatialIndex, house = false) {
  if (w.social.options.legacy || distance(p,point(target))>TALK) return
  const q = index.neighbors(w,p,TALK).find(q=>tile(q)===target && (house ? q.home : q.action==='gather'))
  if (!q) return
  probes.get(w)?.onCompete?.(p,target,house)
  const reason = house ? '먼저 입주한 사람들로 집이 찼습니다.' : '다른 주민이 마지막 자원을 먼저 가져갔습니다.'
  const id = createLog(w,'compete',p,[p.id,q.id],p.name+'의 경쟁',reason,'다른 목표를 찾게 됐습니다.')
  experience(w,p,q,id,'compete',q.name+' · '+reason,-9,-8)
  experience(w,q,p,id,'compete',`${p.name}보다 먼저 자리를 잡았습니다.`,-1,-1)
  w.social.counters.contested++
}

export function socialStep(w: World, index: SpatialIndex) {
  // All contacts at time t finish no earlier than t+1. Recheck both participants
  // after movement and consumption. A unit changes hands only at delivery.
  const queue = w.social.pending
  let kept = 0
  for (const entry of queue) {
    if (entry.due <= w.tick) deliver(w,entry)
    else queue[kept++] = entry
  }
  queue.length = kept
  for (let i = (w.tick-1)%8; i < w.residents.length; i+=8) {
    const p = w.residents[i]
    if (!p.health) continue
    const stressed = p.thirst>=80 || p.hunger>=80 || p.fatigue>=90
    p.mind.mood = clamp(p.mind.mood + (stressed ? -4 : -Math.sign(p.mind.mood)))
    encounter(w,p,index)
  }
}
