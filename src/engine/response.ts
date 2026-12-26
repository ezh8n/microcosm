import { Resource, SIZE, Terrain, TICKS_PER_DAY, TICKS_PER_YEAR, type House, type Point, type Resident, type World } from './types.ts'
import { nameObservation, say, clarity } from './language.ts'
import { hazardLabels, type Danger, type Reaction, type RiskMemory } from './ecology.ts'
import { BEDS, VISION, distance, point, tile, walkable } from './rules.ts'
import { riskClarity,confirmSignal } from './continuity.ts'
import { createLog } from './history.ts'
import { record } from './life.ts'
import { experience, bondTo } from './social.ts'
import { probes } from './probes.ts'
import { route, type SpatialIndex } from './spatial.ts'

const names={...hazardLabels,bear:'곰'}
const reactions={warn:'위험 전달',flee:'대피',rescue:'구조',assist:'긴급 지원',shelter:'피난처 제공',
  repair:'복구',migrate:'이주',defend:'방어'}
const limit=(v:number)=>Math.min(100,Math.max(0,v))
const kin=(p:Resident,q:Resident)=>p.life.partner===q.id || p.life.children.includes(q.id) || q.life.children.includes(p.id)
const trust=(p:Resident,q:Resident)=>bondTo(p,q.id)?.trust??0
const integrity=(home:House)=>home.integrity??100
const confidence=(m:RiskMemory)=>m.from ? 65 : 100
const quiet=new WeakMap<World,number>()
const same=(a:RiskMemory,b:RiskMemory)=>a.kind===b.kind && (a.incident ? a.incident===b.incident : distance(a,b)<=4 && Math.abs(a.tick-b.tick)<TICKS_PER_DAY)

function remember(p:Resident,memory:RiskMemory) {
  const list=p.safety.scars
  const old=list.findIndex(a=>same(a,memory))
  if (old>=0) list.splice(old,1)
  list.push(memory)
  if (list.length>6) list.shift()
}

// The source point is the cell actually seen by this resident, not the unseen
// centre of an incident. Repeat sightings refresh the local fix without spam.
export function rememberRisk(w:World,p:Resident,kind:Danger,where:Point,severity:number,incident?:number) {
  if(w.continuity)confirmSignal(w,p,incident)
  nameObservation(w,p,'danger')
  const s=p.safety
  const m:RiskMemory={kind,tick:w.tick,x:where.x,y:where.y,event:0,from:null,severity:limit(Math.round(severity)),incident}
  const seen=s.scars.find(a=>same(a,m) && !a.from)
  s.fear=Math.max(s.fear,limit(Math.round(severity*(.55+p.mind.traits.caution*.005))))
  if (seen) {
    if (seen.severity<=m.severity || w.tick-seen.tick>12) Object.assign(seen,m,{event:seen.event})
    return seen
  }
  const text=names[kind]+' 위험을 발견했습니다. ('+m.x+', '+m.y+')'
  m.event=createLog(w,'response',where,[p.id],p.name+'의 위험 감지',text,'위치를 기억하고 주변을 살핍니다.')
  if (incident) w.events.at(-1)!.incident=incident
  experience(w,p,null,m.event,'danger',text,-Math.max(1,Math.round(m.severity/6)),0)
  remember(p,m)
  return m
}

export function stamp(w:World,p:Resident,reaction:Reaction,m:RiskMemory,reason:string,result:string,q?:Resident) {
  const actors=q?[p.id,q.id]:[p.id]
  const event=createLog(w,'response',p,actors,p.name+'의 '+reactions[reaction],reason,result)
  const entry=w.events.at(-1)!
  if (m.incident) entry.incident=m.incident
  if (m.event && m.event<event) entry.previous=m.event
  if(reaction==='flee'&&m.incident)probes.get(w)?.onRiskSignal?.(p,'flee',m.incident)
  const log=w.relief.events
  log.push({tick:w.tick,event,kind:reaction,actors,danger:m.kind,reason,x:p.x,y:p.y})
  if (log.length>180) log.shift()
  w.relief.counts[reaction]++
  if (reaction!=='warn' || w.tick-p.safety.at>3 || !p.safety.response) {
    Object.assign(p.safety,{at:w.tick,response:reaction,reason})
  }
  const helping=reaction!=='flee' && reaction!=='migrate'
  if (helping && q) p.safety.help++
  const kind=reaction==='warn'?'warning':reaction==='flee'?'danger':
    reaction==='assist'||reaction==='defend'?'rescue':reaction
  experience(w,p,q??null,event,kind,reason,helping?3:-3,q && helping?3:0)
  if (q) experience(w,q,p,event,kind,result,reaction==='warn'?-2:7,reaction==='warn'?2:11,reaction==='warn',confidence(m))
  return event
}

function warn(w:World,p:Resident,m:RiskMemory,index:SpatialIndex) {
  if (!w.social.options.information || p.age<6) return
  const stale=w.tick-m.tick>=TICKS_PER_DAY
  if (stale && !p.life.children.length) return
  let best=0, receiver:Resident|undefined
  for (const q of index.neighbors(w,p,4)) {
    if (stale && !p.life.children.includes(q.id)) continue
    if (q.safety.scars.some(other=>same(other,m))) continue
    const score=(kin(p,q)?65:0)+trust(p,q)+p.mind.traits.reciprocity*.5-distance(p,q)*4+10
    if (score>best) { best=score;receiver=q }
  }
  if (receiver) w.relief.pending.push({from:p.id,to:receiver.id,due:w.tick+1,memory:{...m}})
}

export function responseStep(w:World,index:SpatialIndex) {
  if (!w.env.incidents.some(i=>i.ended===null)) quiet.set(w,w.tick)
  const inbox=w.relief.pending
  let kept=0
  for (const note of inbox) {
    if (note.due>w.tick) { inbox[kept++]=note; continue }
    const p=w.residents[note.from-1], q=w.residents[note.to-1], m=note.memory
    const team=p.group && p.group===q.group && w.civic.dispatches.some(a=>a.due===w.tick && a.from===p.id && a.to===q.id && a.group===p.group)
    const reach=team && w.civic.groups[p.group!-1].leader===p.id?7:4
    if (!w.social.options.information || !p.health || !q.health || distance(p,q)>reach ||
        q.safety.scars.some(a=>same(m,a)) || trust(q,p)<-25) continue
    const lesson=w.tick-m.tick>=TICKS_PER_DAY
    if (lesson && !p.life.children.includes(q.id)) continue
    if (!lesson && m.incident && probes.get(w)?.muteWarnings) continue
    const reason=lesson?'자녀에게 예전의 위험 지역을 알려 줍니다.':names[m.kind]+' 위험을 보고 가까운 사람을 부릅니다.'
    const result=q.name+'에게 '+names[m.kind]+' 위험 지역 ('+m.x+', '+m.y+')을 알려 주었습니다.'
    if(!lesson&&m.incident)probes.get(w)?.onRiskSignal?.(q,'warn',m.incident)
    const event=stamp(w,p,'warn',m,reason,result,q)
    if(team)w.civic.escorts++
    const spoken=clarity(w,p,q,'danger')
    const severity=Math.round(m.severity*.8*(w.continuity&&!lesson?riskClarity(w,p,q,m,spoken):spoken))
    if(!lesson)say(w,p,q,'danger','warning',m.tick)
    remember(q,{...m,event,from:p.id,severity})
    if (!lesson) q.safety.fear=Math.max(q.safety.fear,severity)
    if (lesson) record(w,q,'learn',event,[q.id,p.id],result,reason)
  }
  inbox.length=kept
  // Direct memories can be transmitted to a child born after the disaster.
  if (w.tick%24===0 && w.social.options.information) {
    for (let i=Math.floor(w.tick/24)%8;i<w.residents.length;i+=8) {
      const p=w.residents[i]
      if (!p.health || !p.life.children.length || p.safety.scars.some(m=>w.tick-m.tick<=TICKS_PER_DAY)) continue
      const m=p.safety.scars.findLast(a=>w.tick-a.tick>=TICKS_PER_DAY && w.tick-a.tick<20*TICKS_PER_YEAR)
      if (m && p.life.children.some(id=>{
        const c=w.residents[id-1]
        return c.health && distance(p,c)<=4 && !c.safety.scars.some(a=>same(a,m))
      })) warn(w,p,m,index)
    }
  }
}

export function unsafe(w:World,p:Resident,i:number) {
  if (i<0 || i>=SIZE*SIZE || w.env.blocked[i] || w.env.danger[i]>=25) return true
  const scars=p.safety.scars
  if (!scars.length) return false
  const pos=point(i)
  for (const m of scars) {
    const age=(w.tick-m.tick)/TICKS_PER_YEAR
    const fear=m.severity+p.mind.traits.caution*.25-p.mind.traits.risk*.2
    if (age<(m.kind==='bear'?1:12) && distance(m,pos)<=3 && fear>42+age*4) return true
  }
  return false
}

function cancel(p:Resident,index:SpatialIndex) {
  if (p.plan) index.reservations[p.plan.target]--
  p.plan=null
}

function walk(w:World,p:Resident,index:SpatialIndex,i:number,reason:string) {
  cancel(p,index)
  index.remove(p)
  p.x=i%SIZE
  p.y=Math.floor(i/SIZE)
  index.add(p)
  p.action='move'
  p.until=w.tick+(w.terrain[i]===Terrain.Mountain?3:2)
  p.reason=reason
  w.totals.steps++
}

function notice(w:World,p:Resident,here:number) {
  // Nearest ring and four sight lines, staggered by observer. Physical
  // exposure is checked every tick even during sleep or a long action.
  let seen=here
  const d=w.env.danger
  if (!d[here] && (w.tick+p.id)%4===0) {
    for (const r of [1,4,8]) {
      for (const off of [-r,r,-r*SIZE,r*SIZE]) {
        const i=here+off
        if (d[i]>d[seen] && distance(p,point(i))===r) seen=i
      }
    }
  }
  if (!d[seen]) return
  const source=w.env.source[seen]
  const incident=w.env.incidents.findLast(a=>a.id===source)
  if (incident) return rememberRisk(w,p,incident.kind,point(seen),d[seen],source)
}

function exposure(w:World,p:Resident,m:RiskMemory,intensity:number,indoors:boolean) {
  const s=p.safety
  const stress=intensity/100*(indoors && m.kind!=='quake' ? .45:1)
  p.fatigue=limit(p.fatigue+stress*1.5)
  let harm=0
  if (m.kind==='cold') {
    s.cold=limit(s.cold+(indoors?-5:stress*5))
    p.hunger=limit(p.hunger+stress*.65)
    if (s.cold>45) harm=stress*1.8
  } else if (m.kind==='drought') p.thirst=limit(p.thirst+stress*.9)
  else {
    harm=stress*({fire:3.5,quake:3,flood:2,typhoon:1.4,bear:0}[m.kind])
    if (!s.injury && harm>0) w.relief.injuries++
    s.injury=limit(s.injury+harm)
  }
  if (harm) {
    p.health=Math.max(0,p.health-harm)
    if (!p.health) s.fatal=m.kind
  }
}

function evacuate(w:World,p:Resident,index:SpatialIndex,m:RiskMemory,here:number) {
  const dangers=w.env.danger
  const s=p.safety
  const bear=m.kind==='bear'
  const neighbors=index.neighbors(w,p,2)
  const guide=neighbors.find(q=>q.safety.goal!==null && w.tick-q.safety.at<8 &&
    (kin(p,q) || trust(p,q)>=5 || p.home && q.home===p.home ||
      (w.civic.options.collective && p.group && p.group===q.group && trust(p,q)>=0)))
  const rally=guide && point(guide.safety.goal!)
  let next=here,best=-Infinity
  // Each candidate is one physical step. A diagonal cannot cut a river bend.
  for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
    if (!dx && !dy) continue
    const i=here+dx+dy*SIZE
    if (!walkable(w.terrain[i]) || w.env.blocked[i] || distance(p,point(i))!==1) continue
    if (dx && dy && (!walkable(w.terrain[here+dx]) || !walkable(w.terrain[here+dy*SIZE]) ||
        w.env.blocked[here+dx] || w.env.blocked[here+dy*SIZE])) continue
    const q=point(i)
    const score=distance(m,q)*(bear?6:2)-dangers[i]*2-index.count(i)*.3-(rally?distance(q,rally)*3:0)
    if (score>best) {best=score;next=i}
  }
  if (next===here || dangers[next]>dangers[here]+12) return false
  const reason=guide?guide.name+'의 대피 경로를 따라갑니다.':names[m.kind]+' 위험을 피해 노출이 적은 쪽으로 이동합니다.'
  let rescued:Resident|undefined, desire=0
  if (p.age>=12 && p.health>=25) {
    for (const q of neighbors) {
      if (!q.health || distance(p,q)>1 || (q.age>=12 && q.health>60 && q.safety.injury<10) ||
          (q.safety.response==='rescue' && w.tick-q.safety.at<5)) continue
      if (bear ? distance(q,m)>=distance(point(tile(q)===here?next:here),m) :
        !dangers[tile(q)] || dangers[next]>=dangers[tile(q)]) continue
      if (tile(q)!==here && route(w,q,here)?.length!==1) continue
      const willing=(kin(p,q)?100:0)+trust(p,q)+p.mind.traits.reciprocity*.65+
        p.mind.traits.risk*.4-p.mind.traits.caution*.25-p.fatigue*.15-25
      if (willing>desire) {desire=willing;rescued=q}
    }
  }
  const first=s.response!=='flee' || w.tick-s.at>8
  if (rescued) {
    const q=rescued, child=q.age<12
    const target=tile(q)===here?next:here
    if (dangers[target]<=dangers[tile(q)]) {
      const why=child?'어린아이와 가까이 있어 손을 잡고 대피합니다.':'다친 이웃이 보여 함께 대피합니다.'
      const result=q.name+'이 '+p.name+'의 도움을 받아 함께 이동했습니다.'
      const id=stamp(w,p,'rescue',m,why,result,q)
      if (child && kin(p,q)) record(w,q,'care',id,[p.id,q.id],result,why)
      walk(w,q,index,target,p.name+'의 도움으로 위험 지역을 벗어납니다.')
      Object.assign(q.safety,{at:w.tick,response:'rescue',goal:next,reason:result})
      p.fatigue=limit(p.fatigue+5)
    } else rescued=undefined
  }
  if (!rescued && first) {
    stamp(w,p,'flee',m,reason,'한 걸음 물러나 위험을 다시 살핍니다.')
    if (guide) {
      w.relief.groupMoves++
      w.relief.events.at(-1)!.leader=guide.id
    }
  }
  s.goal=next
  s.at=w.tick
  s.response=rescued?'rescue':'flee'
  if (!rescued) s.reason=reason
  walk(w,p,index,next,s.reason)
  return true
}

function leave(w:World,p:Resident,h:House,index:SpatialIndex,m:RiskMemory) {
  cancel(p,index)
  if (h.owner===p.id) h.owner=null
  index.occupants.set(h.id,Math.max(0,(index.occupants.get(h.id)??1)-1))
  w.env.pantryLost+=p.account.pantry
  const incident=w.env.incidents.findLast(i=>i.id===m.incident)
  if (incident) incident.pantry+=p.account.pantry
  p.account.pantry=0
  p.home=null
  p.safety.displaced=h.id
  const why=integrity(h)<=25?'집이 크게 파손돼 살 수 없습니다.':'반복될 위험과 수리 비용을 걱정해 집을 떠납니다.'
  const id=stamp(w,p,'flee',m,why,'새 보금자리를 찾습니다.')
  record(w,p,'home',id,[p.id],h.id+'번 집을 떠났습니다.',why)
}

function aid(w:World,p:Resident,index:SpatialIndex,m:RiskMemory) {
  if (!w.social.options.aid || p.age<12 || p.health<40) return false
  for (const q of index.neighbors(w,p,1)) {
    if (q.safety.injury<2 && !q.safety.displaced && q.safety.cold<10) continue
    if ((kin(p,q)?50:0)+p.mind.traits.reciprocity+trust(p,q)<48) continue
    const item=q.thirst>q.hunger?'water':'food'
    if (Math.max(q.thirst,q.hunger)<30 || q.inventory[item] || p.inventory[item]<2) continue
    q.inventory[item]++
    p.inventory[item]--
    if (item==='water') probes.get(w)?.onWaterTransfer?.(q,p,'relief')
    p.reason=q.name+'의 피난에 필요한 '+(item==='food'?'열매':'물')+' 한 개를 나눴습니다.'
    stamp(w,p,'assist',m,'재해를 겪은 이웃이 필요한 물품을 갖고 있지 않습니다.',p.reason,q)
    cancel(p,index)
    p.action='rest'
    p.until=w.tick+2
    return true
  }
  return false
}

// Restore homes in steps, one physical log per work shift. Gather and travel
// use the ordinary plans so a rescue never moves goods from a distant forest.
function rebuild(w:World,p:Resident,index:SpatialIndex,m:RiskMemory) {
  if (p.age<12 || p.health<45 || p.fatigue>72 || p.thirst>62 || p.hunger>62 || p.plan) return false
  const h=index.nearby(p).find(h=>integrity(h)<100 && !w.env.danger[tile(h)] && !w.env.blocked[tile(h)] &&
    (h.id===p.home || h.id===p.safety.displaced || (w.social.options.aid && p.mind.traits.reciprocity>60 && distance(p,h)<=3)))
  if (!h) return false
  const target=p.inventory.wood ? tile(h):index.nearest(w,p,Resource.Wood)
  if (target<0 || w.env.danger[target]) return false
  if (target!==tile(p) || !p.inventory.wood) {
    const path=route(w,p,target)
    if (!path) return false
    p.plan={goal:p.inventory.wood?'explore':'gather',target,route:path}
    p.reason=p.inventory.wood?'파손된 집을 수리하러 갑니다.':'복구에 쓸 목재를 모읍니다.'
    index.reservations[target]++
    return false
  }
  const co=index.neighbors(w,p,1).find(q=>q.home===h.id || q.safety.displaced===h.id)
  p.inventory.wood--
  w.totals.consumed.wood++
  h.integrity=limit(integrity(h)+25)
  p.reason=h.id+'번 집의 파손된 부분을 목재 한 개로 고칩니다.'
  stamp(w,p,'repair',m,p.reason,'집의 내구도가 '+Math.round(h.integrity)+'까지 회복됐습니다.',co)
  p.action='build'
  p.until=w.tick+6
  return true
}

function shelter(w:World,p:Resident,index:SpatialIndex,m:RiskMemory) {
  if (!p.home || p.age<12 || !w.social.options.aid) return
  const h=w.houses[p.home-1]
  if (integrity(h)<=25 || distance(p,h)>1 || w.env.danger[tile(h)]>10 || w.env.blocked[tile(h)] ||
      (index.occupants.get(h.id)??0)>=BEDS) return
  for (const q of index.neighbors(w,p,1)) {
    if (q.home || distance(q,h)>1 || (!q.safety.displaced && q.safety.cold<10 && q.safety.fear<30)) continue
    if (p.mind.traits.reciprocity+trust(p,q)+(kin(p,q)?65:0)<50 || unsafe(w,q,tile(h))) continue
    if (tile(q)!==tile(h) && route(w,q,tile(h))?.length!==1) continue
    if (tile(q)!==tile(h)) walk(w,q,index,tile(h),p.name+'의 피난처에 들어갑니다.')
    else cancel(q,index)
    q.home=h.id
    index.occupants.set(h.id,(index.occupants.get(h.id)??0)+1)
    const why='피난 중인 이웃에게 오두막의 남는 자리를 내주었습니다.'
    const id=stamp(w,p,'shelter',m,why,q.name+'이 '+p.name+'의 초대로 집에 들어왔습니다.',q)
    record(w,q,'home',id,[p.id,q.id],h.id+'번 집에서 피난을 받아주었습니다.',why)
    break
  }
}

export function respond(w:World,p:Resident,index:SpatialIndex) {
  if (!p.health || p.safety.fatal) return true
  const s=p.safety, here=tile(p)
  const calm=quiet.get(w)===w.tick
  if (calm && !s.scars.length && (!p.home || integrity(w.houses[p.home-1])>25)) return false
  const h=p.home ? w.houses[p.home-1] : null
  const visible=h && distance(h,p)<=VISION
  const indoors=h && tile(h)===here && integrity(h)>25
  const danger=w.env.danger[here]
  if (s.response && w.tick-s.at>10) {s.response=null;s.goal=null}
  if (s.fear && w.tick%4===0) s.fear--
  if (s.cold && !danger) s.cold=limit(s.cold-(indoors?5:1))
  if (s.injury && !danger && w.tick%4===0) s.injury=limit(s.injury-(p.action==='rest'?2:.5))
  let m=danger || (!calm && (w.tick+p.id)%4===0) ? notice(w,p,here):undefined
  if (danger && m) {
    if(m.incident)probes.get(w)?.onExposure?.(p,m.incident)
    exposure(w,p,m,danger,!!indoors)
    if (!p.health) return true
  }
  if (visible && integrity(h)<=25 && !m) {
    const prior=w.env.incidents.findLast(i=>distance(i,h)<=i.radius)
    if (prior) m=rememberRisk(w,p,prior.kind,h,60,prior.id)
  }
  m??=s.scars.at(-1)
  if (!m) return false
  if (s.displaced && h) {
    if (h.id!==s.displaced) {
      const result=s.displaced+'번 집에서 '+h.id+'번 집으로 이주했습니다.'
      const id=stamp(w,p,'migrate',m,'피해를 입은 집을 떠나 새 보금자리를 구했습니다.',result)
      record(w,p,'home',id,[p.id],result,s.reason)
    }
    s.displaced=null
  }
  if (visible && (integrity(h)<=25 || (integrity(h)<50 && !p.account.pantry && s.fear+p.mind.traits.caution>120))) {
    leave(w,p,h,index,m)
  }
  const recent=w.tick-m.tick<=TICKS_PER_DAY
  if (recent && (w.tick-p.id)%8===0) warn(w,p,m,index)
  const last=s.response && w.tick-s.at<=3
  if (w.tick<p.until && (!danger || last)) return false
  const retreat=danger+(s.fear+p.mind.traits.caution-p.mind.traits.risk)*.16+
    (m.kind==='bear'?m.severity*.24:0)
  const atRisk=recent && distance(p,m)<=3 && w.tick-m.tick<12
  if ((danger || atRisk) && m.kind!=='drought' && !(indoors && m.kind==='cold') &&
      retreat+(atRisk?18:0)>24 && (p.age>=2 || !p.life.parents.length) &&
      (danger>55 || !(p.hunger>88 && p.inventory.food || p.thirst>88 && p.inventory.water))) {
    if (evacuate(w,p,index,m,here)) return true
  }
  if (danger || w.tick<p.until) return false
  if (recent && (p.id+w.tick)%3===0) {
    shelter(w,p,index,m)
    if (aid(w,p,index,m)) return true
  }
  if (recent && m.kind==='bear' && !atRisk) joinForager(w,p,index,m)
  if (w.tick-m.tick<7*TICKS_PER_DAY && rebuild(w,p,index,m)) return true
  return false
}

// After a sighting a resident may join another's short gathering trip. The
// companion sees the destination locally, not the island's global food stock.
function joinForager(w:World,p:Resident,index:SpatialIndex,m:RiskMemory) {
  if (p.plan || p.age<12 || p.health<45 || p.fatigue>=70 || p.hunger>70 || p.thirst>70 ||
      (p.safety.response==='defend' && w.tick-p.safety.at<=8)) return
  for (const q of index.neighbors(w,p,2)) {
    if (!q.health || q.plan?.goal!=='gather' || q.plan.route.length<2) continue
    const i=q.plan.target, dest=point(i)
    if (distance(p,dest)>VISION || w.env.danger[i] || w.env.blocked[i] || w.env.pollution[i] ||
        distance(dest,m)<3 || index.reservations[i]>=2 || w.amount[i]<3) continue
    if (w.resource[i]===Resource.Food ? p.inventory.food>=3 :
      w.resource[i]===Resource.Water ? p.inventory.water>=3 : true) continue
    if ((kin(p,q)?55:0)+trust(p,q)+p.mind.traits.reciprocity*.6+p.safety.fear*.4<42) continue
    const path=route(w,p,i)
    if (w.resource[i]===Resource.Water) probes.get(w)?.onWater?.(p,path?.length?'path':'noPath',i)
    if (!path?.length) continue
    p.plan={goal:'gather',route:path,target:i}
    index.reservations[i]++
    p.reason='곰을 본 곳에서 떨어져 '+q.name+'와 함께 채집하러 갑니다.'
    stamp(w,p,'defend',m,p.reason,'주변을 함께 살피며 같은 채집지로 갑니다.',q)
    w.fauna.counts.escorted++
    return
  }
}
