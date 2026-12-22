import { say, nameObservation } from './language.ts'
import { practiceSuccess } from './practices.ts'
import { pact } from './politics.ts'
import { DAYS_PER_SEASON, TICKS_PER_DAY, type Flow, type FlowKind, type Item, type Offer, type Resident, type World } from './types.ts'
import { CAPACITY, distance, ITEMS, tile } from './rules.ts'
import { createLog } from './history.ts'
import { probes } from './probes.ts'
import { household, MARKET_WINDOW, MAX_LEDGER, MAX_REGULARS, MAX_VISITS, PANTRY_CAP, specialty } from './wealth.ts'
import type { SpatialIndex } from './spatial.ts'

const labels = {food:'열매',water:'물',wood:'목재',stone:'돌'}
const titles = {deposit:'비축',withdraw:'비축분 사용',redistribute:'비축분 나눔',trade:'물물교환',decline:'교환 거절',inherit:'상속'}
const person = (w:World,id:number) => w.residents[id-1]
export const winter = (tick:number)=>Math.floor((tick+TICKS_PER_DAY/3)/(DAYS_PER_SEASON*TICKS_PER_DAY))%4===3

function log(w:World,kind:FlowKind,from:Resident,to:Resident,item:Item,quantity:number,
  reason:string,received:Item|null=null) {
  const e=w.economy, amount=labels[item]+' '+quantity+'단위'
  const main = kind==='trade' || kind==='inherit' || kind==='redistribute' ||
    (kind==='deposit' && from.account.deposited===quantity) ||
    (kind==='withdraw' && from.account.withdrawn===quantity)
  const result = received ? amount+'와 '+labels[received]+' 1단위를 맞바꿨습니다.'
    : from===to ? amount+'를 '+(kind==='deposit'?'보관했습니다.':'꺼냈습니다.')
    : to.name+'에게 '+amount+'를 넘겼습니다.'
  const actors = from===to ? [from.id] : [from.id,to.id]
  const event = main ? createLog(w,kind,from,actors,
    (from===to ? from.name : from.name+' · '+to.name)+'의 '+titles[kind],reason,result) : null
  const entry:Flow={tick:w.tick,event,kind,x:from.x,y:from.y,from:from.id,to:to.id,item,quantity,received,reason}
  from.account.last=to.account.last=entry
  e.ledger.push(entry)
  if (e.ledger.length>MAX_LEDGER) e.ledger.shift()
}

// Each resident owns a separate share at their own home. A visit is required
// even if the resident knows how much is stored there.
export function visitPantry(w:World,p:Resident,index:SpatialIndex) {
  if (!p.health || !w.social.options.stockpile || !p.home || tile(w.houses[p.home-1])!==tile(p)) return false
  const {inventory:s,account:a}=p
  const cold=winter(w.tick), totals=w.economy.totals
  if (!cold && s.food>=3 && a.pantry<PANTRY_CAP && p.hunger<60) {
    const n=Math.min(s.food-2,PANTRY_CAP-a.pantry)
    s.food-=n
    a.pantry+=n
    totals.deposited+=n
    a.deposited+=n
    log(w,'deposit',p,p,'food',n,'열매 두 개를 휴대하고 여분을 겨울에 대비해 보관했습니다.')
    practiceSuccess(w,p,'store')
    return true
  }
  if (probes.get(w)?.lockPantry || s.food>1 || (!cold && (s.food || p.hunger<65))) return false
  const owner=a.pantry ? p : (p.hunger>=65 && !s.food && w.social.options.aid ?
    index.neighbors(w,p,0).find(q=>q.home===p.home && q.account.pantry>=2 && q.hunger<60 &&
      q.mind.traits.reciprocity+(q.mind.bonds.find(b=>b.other===p.id)?.trust??0)>=45) : undefined)
  if (!owner) return false
  const n=owner===p ? Math.min(2,owner.account.pantry) : 1
  owner.account.pantry-=n
  owner.account.withdrawn+=n
  s.food+=n
  totals.withdrawn+=n
  if (p!==owner) totals.redistributed++
  log(w,p===owner?'withdraw':'redistribute',owner,p,'food',n,
    p!==owner ? '같은 집에서 만난 이웃의 허기가 커 비축한 열매를 나눴습니다.' :
    cold ? '겨울에 휴대하는 열매가 줄어 집에 둔 식량을 꺼냈습니다.' : '배가 고파 집에 남겨 둔 식량을 꺼냈습니다.')
  return true
}

// Family settlement is an accounting transfer on death. Unclaimed or
// excess units remain in the estate, never on the map or a second heir.
export function inherit(w:World,p:Resident) {
  if (p.health || !w.social.options.inheritance) return
  const ids=[...p.life.children,p.life.partner,...p.life.parents]
  const heirs=ids.filter((id):id is number=>id!==null).map(id=>person(w,id)).filter(r=>r.health)
  if (!heirs.length) return
  for (const item of ITEMS) {
    const available=p.inventory[item]+(item==='food'?p.account.pantry:0)
    if (!available) continue
    const received=new Map<Resident,number>()
    for (let j=0;j<available;j++) {
      let placed=false
      for (let k=0;k<heirs.length;k++) {
        const r=heirs[(k+j)%heirs.length]
        if (r.inventory[item]<CAPACITY[item]) r.inventory[item]++
        else if (item==='food' && w.social.options.stockpile && r.home && r.account.pantry<PANTRY_CAP) r.account.pantry++
        else continue
        if (p.inventory[item]) p.inventory[item]--
        else p.account.pantry--
        r.account.inherited++
        if (item==='water') probes.get(w)?.onWaterTransfer?.(r,p,'inherit')
        w.economy.totals.inherited++
        received.set(r,(received.get(r)??0)+1)
        placed=true
        break
      }
      if (!placed) break
    }
    for (const [r,n] of received) log(w,'inherit',p,r,item,n,'사망한 가족의 물품을 남은 소지 공간에 맞춰 나눴습니다.')
  }
}

const RANGE=2
function relationship(p:Resident,other:number) {
  const trust=p.mind.bonds.find(b=>b.other===other)?.trust??0
  const reputation=p.account.regulars.find(b=>b.id===other)?.count??0
  return trust*.12+Math.min(reputation,6)*1.5
}

function surplus(p:Resident,k:Item) {
  const n=p.inventory[k]
  if (k==='food' || k==='water') return n>1
  return n>0 && p.plan?.goal!=='build' && (p.home!==null || n>=2)
}

function benefit(p:Resident,item:Item) {
  const n=p.inventory[item]
  if (item==='food' || item==='water') {
    const need=item==='food'?p.hunger:p.thirst
    return !n ? 60+need : n===1 ? 25+need*.3 : 6
  }
  return !p.home && n<CAPACITY[item] ? (n ? 21 : 34) : 0
}

function value(p:Resident,give:Item,want:Item,peer:number) {
  const cost=give==='food' || give==='water' ?
    (p.inventory[give]===2 ? 17+(give==='food'?p.hunger:p.thirst)*.36 : 7)
    : p.home===null ? 24 : 2
  return benefit(p,want)-cost+relationship(p,peer)-p.mind.traits.caution*.09
}

// Requests use only the proposer's state and the goods offered locally. Both
// valuations and both capacity limits are checked again at the time of exchange.
function propose(w:World,p:Resident,index:SpatialIndex,outgoing:Map<number,number>) {
  if (!p.health || p.age<12) return
  const inv=p.inventory
  if (inv.food>1 && inv.water>1 && p.home) return
  const offers=ITEMS.filter(k=>surplus(p,k))
  if (!offers.length) return
  const wants=ITEMS.filter(k=>inv[k]<CAPACITY[k] && benefit(p,k)>=21)
  if (!wants.length) return
  const peers=index.neighbors(w,p,RANGE)
  let best=0, offer:Offer|undefined
  for (const q of peers) {
    if (q.age<12 || outgoing.get(q.id)===p.id || p.account.regulars.some(r=>r.id===q.id && w.tick-r.tick<24)) continue
    const pactStatus=pact(w,p,q)
    const preference=pactStatus==='trade'?7:pactStatus==='conflict'?-24:0
    for (const want of wants) {
      if (!surplus(q,want)) continue
      for (const give of offers) {
        if (want===give || q.inventory[give]>=CAPACITY[give] || q.inventory[give]>1) continue
        const score=value(p,give,want,q.id)+preference-distance(p,q)*2-12*q.inventory[give]
        if (score>best) {
          best=score
          offer={from:p.id,to:q.id,give,want,due:w.tick+1}
        }
      }
    }
  }
  if (offer) {
    outgoing.set(p.id,offer.to)
    w.economy.totals.offered++
    w.economy.pending.push(offer)
  }
}

function remember(w:World,p:Resident,id:number) {
  const list=p.account.regulars
  const at=list.findIndex(r=>r.id===id)
  const count=at<0 ? 0 : list.splice(at,1)[0].count
  list.push({id,count:count+1,tick:w.tick})
  if (list.length>MAX_REGULARS) list.shift()
  p.account.trades++
  return count>0
}

function exchange(w:World,o:Offer) {
  const {give,want}=o, a=person(w,o.from), b=person(w,o.to)
  const {totals,visits}=w.economy
  if (!w.social.options.barter || !a.health || !b.health || a.age<12 || b.age<12 || distance(a,b)>RANGE ||
      !surplus(a,give) || !surplus(b,want) || a.inventory[want]>=CAPACITY[want] || b.inventory[give]>=CAPACITY[give]) {
    totals.expired++
    return
  }
  const reluctance=pact(w,a,b)==='conflict'?24:0
  if (a.account.regulars.some(r=>r.id===b.id && w.tick-r.tick<24) || value(a,give,want,b.id)<=reluctance || value(b,want,give,a.id)<=reluctance || benefit(b,give)<21 || benefit(a,want)<21) {
    totals.declined++
    log(w,'decline',a,b,give,1,'각자의 필요와 신뢰를 따져 보니 서로에게 이로운 조건이 아니었습니다.',want)
    return
  }
  a.inventory[give]--
  b.inventory[give]++
  b.inventory[want]--
  a.inventory[want]++
  if (give==='water') probes.get(w)?.onWaterTransfer?.(b,a,'trade')
  if (want==='water') probes.get(w)?.onWaterTransfer?.(a,b,'trade')
  const repeatA=remember(w,a,b.id),repeatB=remember(w,b,a.id)
  totals.trades++
  if (repeatA || repeatB) totals.repeated++
  const ha=household(a), hb=household(b)
  if (ha!==hb) {
    visits.push({tick:w.tick,x:a.x,y:a.y,from:a.id,to:b.id,a:ha,b:hb})
    if (visits.length>MAX_VISITS) visits.shift()
  }
  probes.get(w)?.onTrade?.(give,want)
  const need = a.name+'에게 '+labels[want]+' '+a.inventory[want]+'개, '+b.name+'에게 '+labels[give]+' '+b.inventory[give]+'개가 남았습니다.'
  if(w.culture.options.language){
    nameObservation(w,a,give)
    nameObservation(w,b,want)
    say(w,a,b,give,'trade')
    say(w,b,a,want,'trade')
  }
  log(w,'trade',a,b,give,1,(repeatA||repeatB?'다시 만난 거래 상대와 ':'')+'서로 필요한 물품을 교환했습니다. '+need,want)
}

export function economyStep(w:World,index:SpatialIndex) {
  const {pending,visits}=w.economy
  while (visits.length && w.tick-visits[0].tick>=MARKET_WINDOW) visits.shift()
  let kept=0
  for (const o of pending) {
    if (o.due<=w.tick) exchange(w,o)
    else pending[kept++]=o
  }
  pending.length=kept
  if (!w.social.options.barter) return
  const outgoing=new Map<number,number>()
  for (let i=(w.tick-1)%8;i<w.residents.length;i+=8) propose(w,w.residents[i],index,outgoing)
}

// Work experience changes duration, not the resource yield.
export function harvestDelay(p:Resident,item:Item,level:number) {
  return 4-(level>0 ? 1:0)-(level>=2 && specialty(p)===item?1:0)-(level>=3 && specialty(p)===item?1:0)
}
