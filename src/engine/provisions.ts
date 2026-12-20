import { civicEvent, PUBLIC_CAP, publicFlow, type Group, type Provision } from './civic.ts'
import { type Resident, type World } from './types.ts'
import { distance, tile, VISION } from './rules.ts'
import { bondTo, experience } from './social.ts'
import { route } from './spatial.ts'

const goods=['water','food'] as const
const need=(p:Resident,item:Provision)=>item==='water'?p.thirst:p.hunger
const available=(g:Group,w:World)=>!w.env.blocked[tile(g)] && w.env.danger[tile(g)]<25
const trust=(a:Resident,b:Resident)=>bondTo(a,b.id)?.trust??0
function entitlement(w:World,g:Group,p:Resident,item:Provision){
  if(p.inventory[item])return false
  const last=w.civic.rations[p.id]
  if(g.rule==='equal' && last?.group===g.id && w.tick-last.tick<48 && need(p,item)<90)return false
  return need(p,item)>=(g.rule==='need'?42:30)
}

// The location belongs to the group. Only members close enough to see it
// can inspect remaining stocks. A normal walk can fail or be interrupted.
export function visitGoal(w:World,p:Resident) {
  if(!p.group||!w.civic.options.reserves)return
  const g=w.civic.groups[p.group-1]
  const d=distance(p,g)
  if(g.rule==='none'||d<=1||d>VISION||!available(g,w))return
  for(const k of goods)if(g.store[k] && entitlement(w,g,p,k))
    return {target:tile(g),value:55+need(p,k)*1.25,reason:g.name+' 창고에서 '+(k==='water'?'물':'식량')+'을 받으러 갑니다.'}
  if(p.age>=12 && d<=5 && p.thirst<54 && p.hunger<54 && p.mind.traits.reciprocity>45 &&
    goods.some(k=>p.inventory[k]>=3 && g.store[k]<PUBLIC_CAP))
    return {target:tile(g),value:32,reason:g.name+' 창고에 여분을 맡기러 갑니다.'}
}

function visit(w:World,g:Group,p:Resident) {
  if(g.rule==='none'||distance(p,g)>1 || !available(g,w) ||
    (tile(p)!==tile(g)&&route(w,p,tile(g))?.length!==1))return
  const c=w.civic
  const old=c.rations[p.id]
  if(old && w.tick-old.tick<4)return
  const chief=g.leader?w.residents[g.leader-1]:null
  const supervised=chief?.health && distance(g,chief)<=4 && trust(p,chief)>=0
  for(const k of goods) {
    if(!entitlement(w,g,p,k))continue
    if(!g.store[k]){
      if(need(p,k)>70 && (w.tick+p.id)%24===0)c.refusals[p.id]=(c.refusals[p.id]??0)+1
      continue
    }
    p.inventory[k]++
    g.store[k]--
    c.rations[p.id]={tick:w.tick,group:g.id,quantity:1}
    publicFlow(w,g,k,1,'withdraw',p.id,g.rule==='need'?'필요한 사람이 먼저 받습니다.':'차례에 맞춰 한 단위를 받습니다.')
    return
  }
  if(p.age<12||p.health<45||p.thirst>=60||p.hunger>=60)return
  for(const k of goods){
    const excess=p.inventory[k]-(need(p,k)<38?1:2)
    if(excess<1||g.store[k]>=PUBLIC_CAP)continue
    const score=p.mind.traits.reciprocity+excess*15-p.mind.traits.caution*.2+(supervised?12:0)
    if(score<58)continue
    p.inventory[k]--
    g.store[k]++
    c.contributions[p.id]=(c.contributions[p.id]??0)+1
    publicFlow(w,g,k,1,'deposit',p.id,supervised?'현장의 지도자와 함께 여분을 비축합니다.':'당장 필요한 물자를 남기고 기여합니다.')
    return
  }
}

// A leader can volunteer recent firsthand knowledge without waiting for a
// request. Reports still travel through the existing delayed trust filter.
function guide(w:World,g:Group,chief:Resident,people:Resident[]) {
  const seen=chief.mind.seenTick
  if(!w.social.options.information||chief.spring===null||seen===null||w.tick-seen>96)return
  const target=people.find(q=>q!==chief && q.thirst>36 && !q.inventory.water && distance(q,chief)<=4 &&
    (q.mind.seenTick===null||w.tick-q.mind.seenTick>192) && !q.mind.tip && trust(q,chief)>=0 &&
    !w.social.pending.some(s=>s.to===q.id && s.kind==='share'))
  if(!target)return
  w.social.pending.push({from:chief.id,to:target.id,kind:'share',tile:chief.spring,observed:seen,
    confidence:Math.min(100,75+Math.floor((g.power??0)/4)),due:w.tick+1})
  w.civic.directions++
}

function mobilize(w:World,g:Group,people:Resident[]) {
  const c=w.civic
  // A danger message can only spread from a member who observed it or heard
  // about it. A distant officeholder cannot issue orders to the whole island.
  for(const p of people) {
    const m=p.safety.scars.at(-1)
    if(!m || m.kind==='bear' || w.tick-m.tick>96 || p.age<12 || p.health<30)continue
    const organized=p.id===g.leader
    const range=organized?7:4
    const targets=people.filter(q=>p!==q && distance(p,q)<=range && trust(q,p)>-10 &&
      !q.safety.scars.some(s=>m.incident?s.incident===m.incident:s.kind===m.kind && s.tick>=m.tick) &&
      !w.relief.pending.some(r=>r.to===q.id && r.memory.incident===m.incident))
    if(w.social.options.information && targets.length){
      const peers=targets.slice(0,organized?4:2)
      const action=civicEvent(w,g,'rally',[p.id,...peers.map(q=>q.id)],
        p.name+'이 가까운 구성원에게 위험을 알렸습니다.',organized?'지도자가 대피를 안내합니다.':'이웃끼리 피난 방향을 확인합니다.')
      for(const q of peers){
        c.dispatches.push({from:p.id,to:q.id,due:w.tick+1,group:g.id,event:action.event})
        w.relief.pending.push({from:p.id,to:q.id,due:w.tick+1,memory:{...m}})
      }
      c.alerts+=peers.length
    }
    if(!w.social.options.aid || p.fatigue>82)continue
    const limit=organized?3:2
    const recipients=people.filter(q=>q!==p && distance(q,p)<=limit && trust(p,q)>=-10 &&
      (q.safety.displaced!==null||q.safety.fear>12||q.safety.injury>0||!!w.env.danger[tile(q)]))
    if(g.rule==='need')recipients.sort((a,b)=>Math.max(b.thirst,b.hunger)-Math.max(a.thirst,a.hunger))
    for(const q of recipients){
      const item=goods.find(k=>!q.inventory[k] && need(q,k)>30 && p.inventory[k]>=2 && need(p,k)<60)
      if(!item || (tile(p)!==tile(q) && (route(w,p,tile(q))?.length??99)>limit))continue
      p.inventory[item]--
      q.inventory[item]++
      p.fatigue=Math.min(100,p.fatigue+3)
      c.supplied[item]++
      const result=p.name+'이 '+q.name+'에게 '+(item==='water'?'물을':'식량을')+' 전달했습니다.'
      const e=civicEvent(w,g,'supply',[p.id,q.id],'대피 중인 구성원에게 필요한 물자가 없습니다.',result)
      experience(w,p,q,e.event,'rescue',result,4,2)
      experience(w,q,p,e.event,'rescue',result,8,10)
      p.safety.help++
      break
    }
  }
}

export function provisionStep(w:World){
  const c=w.civic
  if(c.dispatches.length)c.dispatches=c.dispatches.filter(v=>v.due>w.tick)
  if(w.tick%4 || !c.groups.length)return
  for(const g of c.groups) {
    if(g.ended!==null)continue
    const members=g.members.map(id=>w.residents[id-1]).filter(p=>p.health)
    if(c.options.reserves){
      for(const p of members)visit(w,g,p)
    }
    if(w.tick%12)continue
    if(c.options.leaders && g.leader)guide(w,g,w.residents[g.leader-1],members)
    if(c.options.collective && w.env.next>1) mobilize(w,g,members)
  }
}

export function damageStores(w:World,damage:Map<number,number>){
  if(!w.civic.options.reserves)return
  for(const g of w.civic.groups){
    const strength=damage.get(tile(g))
    if(!strength)continue
    for(const item of goods){
      const amount=Math.round(g.store[item]*strength/100)
      if(!amount)continue
      g.store[item]-=amount
      publicFlow(w,g,item,amount,'loss',null,'재해로 창고의 물자가 손실됐습니다.')
    }
  }
}
