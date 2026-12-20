import { TICKS_PER_DAY as DAY,type Resident,type World } from './types.ts'
import { distance,tile } from './rules.ts'
import { type SpatialIndex,route } from './spatial.ts'
import { PUBLIC_CAP,type Group,type Ballot,civicEvent,transfer } from './civic.ts'
import { bondTo } from './social.ts'

const CAP=24
const who=(w:World,id:number)=>w.residents[id-1]
const group=(w:World,id:number)=>w.civic.groups[id-1]
const trust=(p:Resident,q:Resident)=>bondTo(p,q.id)?.trust??0
const regular=(p:Resident,q:Resident)=>p.account.regulars.find(t=>t.id===q.id)?.count??0
const sameHome=(p:Resident,q:Resident)=>p.home!==null && p.home===q.home
const affinity=(p:Resident,q:Resident)=>trust(p,q)+Math.min(12,4*regular(p,q))+(sameHome(p,q)?5:0)
const known=(p:Resident,q:Resident)=>!!bondTo(p,q.id)||regular(p,q)>0
const able=(p:Resident)=>p.health>20 && p.age>=12
const crisis=(p:Resident)=>!!p.safety.displaced || p.safety.injury>5 || p.safety.fear>50 ||
  p.hunger>45 && !p.inventory.food || p.thirst>45 && !p.inventory.water
const approval=(v:Ballot[])=>v.length>=2 && v.filter(b=>b.choice>0).length>v.length/2
const heard=(w:World,g:Group)=>g.members.map(id=>who(w,id)).filter(p=>able(p)&&distance(g,p)<=6)
const items=['food','water'] as const
const policy=(p:Resident)=>p.mind.traits.reciprocity+Math.round(p.mind.traits.risk*.3)-
  Math.round(p.mind.traits.caution*.35)+(crisis(p)?22:0)>=47?'need':'equal'
const ruleName={need:'필요 우선',equal:'균등 분배'}

// Each invitation needs evidence on both sides. A common roof alone never
// counts as a meeting. Only a bounded set of remembered contacts is scanned.
function willingness(p:Resident,q:Resident) {
  if (!known(p,q) || trust(p,q)<0 || trust(p,q)===0 && regular(p,q)<2 || !able(p)) return -Infinity
  return affinity(p,q)+p.mind.traits.reciprocity*.08-p.mind.traits.caution*.04+(crisis(p)?2:0)
}
function found(w:World,anchor:Resident,members:number[],parents:number[]=[]){
  const home=anchor.home?w.houses[anchor.home-1]:null
  const at=home && distance(anchor,home)<=3 && (home.integrity??100)>25?home:anchor
  const id=w.civic.groups.length+1
  const names=['샘','솔','돌','강','별','들','숲','노을']
  const g:Group={id,name:names[(at.x+at.y)%names.length]+'마을 '+id,x:at.x,y:at.y,
    born:w.tick,ended:null,parents,members,leader:null,term:0,store:{food:0,water:0},
    rule:'none',expires:0,relations:[],last:null}
  w.civic.groups.push(g)
  for(const id of members) who(w,id).group=g.id
  return g
}

function retire(w:World,g:Group,reason:string){
  if(!g.leader) return
  const id=g.leader
  g.former=id
  g.leader=null
  g.power=0
  g.term=0
  civicEvent(w,g,'resign',[id],reason,'다음 회의에서 구성원이 후임을 선출할 수 있습니다.')
}
function close(w:World,g:Group){
  for(const rel of g.relations){
    const other=group(w,rel.other)
    other.relations=other.relations.filter(r=>r.other!==g.id)
  }
  g.relations=[]
  g.ended=w.tick
  if(g.leader) g.former=g.leader
  g.leader=null
  g.power=0
  g.term=0
  g.rule='none'
  g.expires=0
  g.members=[]
  g.factions=[]
}
function remove(w:World,g:Group,p:Resident,death=false) {
  if(g.leader===p.id) retire(w,g,death?'관리자가 사망했습니다.':'관리자가 탈퇴했습니다.')
  g.members=g.members.filter(id=>id!==p.id)
  p.group=null
  if(g.factions) for(const f of g.factions) f.members=f.members.filter(id=>id!==p.id)
  civicEvent(w,g,'leave',[p.id],death?'구성원이 사망했습니다.':'구성원에 대한 신뢰가 낮아졌습니다.',
    p.name+'의 소속이 끝났습니다. 창고 재고는 공동체에 남습니다.')
  if(!g.members.length){
    close(w,g)
    civicEvent(w,g,'dissolve',[p.id],'마지막 구성원이 떠났습니다.',
      '창고에 남은 식량 '+g.store.food+'개와 물 '+g.store.water+'개는 현장에 남았습니다.')
  }
}
export function leaveOnDeath(w:World,p:Resident){
  if(p.group) remove(w,group(w,p.group),p,true)
}

export function pact(w:World,p:Resident,q:Resident){
  if(!p.group || !q.group || p.group===q.group) return
  return group(w,p.group).relations.find(r=>r.other===q.group && r.until>w.tick)?.status
}

function invite(w:World,p:Resident,index:SpatialIndex) {
  const g=p.group?group(w,p.group):null
  if(g && (g.members.length>=CAP || distance(g,p)>6)) return
  if(!p.mind.bonds.length && !p.account.regulars.length) return
  let candidate:Resident|undefined,best=5
  for(const q of index.neighbors(w,p,3)){
    if(q.group || !able(q) || distance(q,p)>3 || (g && distance(q,g)>6)) continue
    const score=willingness(p,q)-.4*distance(p,q)
    if(score>best){best=score;candidate=q}
  }
  const q=candidate
  if(!q || !route(w,p,tile(q))) return
  const reason=p.name+'의 가입 제안 · 신뢰 '+trust(p,q)+', 거래 '+regular(p,q)+'회'+(sameHome(p,q)?', 같은 집':'')
  if(willingness(q,p)<4){
    // A failed founding overture creates no fictitious group to log against.
    if(g) civicEvent(w,g,'reject',[p.id,q.id],reason,q.name+'이 신뢰와 교류가 부족해 가입을 거절했습니다.')
    return
  }
  if(g){
    q.group=g.id
    g.members.push(q.id)
    civicEvent(w,g,'join',[p.id,q.id],reason,q.name+'이 가입해 '+g.members.length+'명이 되었습니다.')
  } else {
    const fresh=found(w,p,[p.id,q.id])
    civicEvent(w,fresh,'found',[p.id,q.id],reason,q.name+'이 제안을 받아들여 '+fresh.name+'을 결성했습니다.')
  }
}

function election(w:World,g:Group,present:Resident[]) {
  if(!w.civic.options.leaders) return
  const current=g.leader?who(w,g.leader):null
  if(current){
    const against=present.filter(v=>trust(v,current)<-8).length
    if(!able(current) || current.fatigue>=95 || against>present.length/2){
      retire(w,g,against>present.length/2?'주변 구성원의 절반 이상이 불신합니다.':'건강과 피로 문제로 관리자가 물러납니다.')
    } else if(w.tick<g.term) return
  }
  if(present.length<2) return
  const support=new Map<number,number>()
  const votes:Ballot[]=[]
  for(const p of present){
    let choice=0,best=0,reason='믿고 맡길 후보가 없어 기권했습니다.'
    for(const q of present){
      if(q.id===p.id || !known(p,q) || trust(p,q)<0 || q.fatigue>=95 || distance(p,q)>6) continue
      const given=w.civic.contributions[q.id]??0
      const guide=w.relief.events.some(e=>e.leader===q.id && e.actors[0]===p.id)
      const value=affinity(p,q)+Math.min(10,given*2)+Math.min(6,q.safety.help)+(guide?8:0)
      if(value<=best) continue
      best=value
      choice=q.id
      reason='신뢰 '+trust(p,q)+', 공동 기여 '+given+'개, 이웃 도움 '+q.safety.help+'회'+(guide?', 대피를 안내함':'')
    }
    votes.push({voter:p.id,choice,reason})
    if(choice) support.set(choice,(support.get(choice)??0)+1)
  }
  const winner=present.filter(p=>support.has(p.id)).sort((a,b)=>
    support.get(b.id)!-support.get(a.id)! ||
    (w.civic.contributions[b.id]??0)-(w.civic.contributions[a.id]??0) ||
    b.safety.help-a.safety.help || a.id-b.id)[0]
  if(!winner || support.get(winner.id)!*3<present.length){
    if(g.leader) retire(w,g,'임기가 끝났지만 새 임기가 지지를 얻지 못했습니다.')
    return
  }
  const old=g.leader??g.former
  const succession=!!old && old!==winner.id
  if(succession) g.former=old
  g.leader=winner.id
  g.power=Math.round(100*support.get(winner.id)!/present.length)
  g.term=w.tick+5*DAY
  civicEvent(w,g,succession?'succeed':'elect',succession?[winner.id,old]:[winner.id],
    '이웃 신뢰와 실제 기여를 비교했습니다. 최다 득표에 참석자 ⅓ 이상의 지지가 필요합니다.',
    winner.name+'을 뽑았습니다. '+present.length+'명 중 '+support.get(winner.id)+'명 지지, 임기 5일.',null,votes)
}

function consider(w:World,g:Group,present:Resident[]){
  if(g.rule!=='none'||present.length<2) return
  const author=present.find(p=>crisis(p) || p.mind.memories.some(m=>
    ['aid','repay','refuse','rescue','danger'].includes(m.kind)) || (w.civic.refusals[p.id]??0)>0)
  if(!author) return
  const choice=policy(author)
  const votes=present.map(p=>{
    const agrees=policy(p)===choice
    const delegate=!agrees && g.leader===author.id && trust(p,author)>=15
    return {voter:p.id,choice:agrees||delegate?1:-1,reason:delegate?'직접 신뢰하는 관리자의 제안에 찬성했습니다.':
      ruleName[policy(p)]+'을 선호합니다. 호혜성 '+p.mind.traits.reciprocity+', 경계심 '+p.mind.traits.caution+(crisis(p)?', 위험 또는 결핍 경험':'')}
  })
  const accepted=approval(votes)
  if(accepted){
    g.rule=choice
    g.expires=w.tick+4*DAY
  }
  civicEvent(w,g,'vote',[author.id],author.name+'이 어려움이나 도움을 겪어 '+ruleName[choice]+' 규칙을 제안했습니다.',
    '참석자 과반 찬성 필요 · '+votes.filter(b=>b.choice>0).length+'/'+votes.length+'명 찬성. '+
      (accepted?'4일간 시행합니다.':'제안을 부결했습니다.'),null,votes)
}

function fracture(w:World,g:Group,present:Resident[]) {
  if(g.members.length<4 || present.length<4 || w.tick-g.born<DAY) return
  const actors=present.filter(p=>g.members.some(id=>id!==p.id && trust(p,who(w,id))<=-12) ||
    ((w.civic.refusals[p.id]??0)>=2 && g.rule!=='none' && policy(p)!==g.rule))
  for(const p of actors){
    const allies=present.filter(q=>q!==p && policy(p)===policy(q) && affinity(p,q)>=8 && affinity(q,p)>=6 &&
      trust(q,p)>=0 && trust(p,q)>=0 && distance(q,p)<=3)
    if(!allies.length || allies.length+1>g.members.length/2) continue
    const separate=[p,...allies]
    const approval=separate.map(q=>({
      voter:q.id,choice:1,reason:q===p?'불신이나 반복된 분배 거부로 분리를 제안했습니다.':
        '제안자를 신뢰하고 '+ruleName[policy(p)]+'을 지지합니다.',
    }))
    const ids=separate.map(q=>q.id)
    const before=g.members.length
    const child=found(w,p,ids,[g.id])
    g.members=g.members.filter(id=>!ids.includes(id))
    if(g.leader && ids.includes(g.leader)) retire(w,g,'기존 관리자가 새 집단을 따라 떠났습니다.')
    if(g.factions) for(const f of g.factions) f.members=f.members.filter(id=>!ids.includes(id))
    for(const item of items) transfer(w,g,child,item,Math.floor(g.store[item]*ids.length/before))
    const e=civicEvent(w,g,'split',ids,'불신 또는 거부 경험이 있는 구성원이 가까운 동조자와 이탈했습니다.',
      child.name+'에 식량 '+child.store.food+'개, 물 '+child.store.water+'개를 인원 비례로 나눴습니다.',child.id,approval)
    child.last=e.event
    return
  }
}

function relationship(w:World,p:Resident,q:Resident,g:Group,b:Group) {
  const until=w.tick+4*DAY
  const active=pact(w,p,q)
  const blame=trust(p,q)<=-12 && p.mind.memories.some(m=>m.other===q.id && (m.kind==='refuse'||m.kind==='compete'))
  const reciprocal=regular(p,q)>=2 && trust(p,q)>=0 && trust(q,p)>=0
  const capacity=items.every(k=>g.store[k]+b.store[k]<=PUBLIC_CAP)
  if(active==='trade' && reciprocal && regular(p,q)>=3 && Math.min(affinity(p,q),affinity(q,p))>=15 &&
     capacity && distance(g,b)<=5 && g.members.length+b.members.length<=CAP &&
     w.tick-Math.max(g.born,b.born)>DAY && route(w,g,tile(b))){
    const approve=(team:Group,agent:Resident)=>heard(w,team).map(u=>{
      const yes=u===agent || affinity(u,agent)>0 && u.mind.traits.reciprocity>=u.mind.traits.caution*.45
      return {voter:u.id,choice:yes?1:-1,reason:yes?'단골 거래나 신뢰 관계가 있어 통합을 지지합니다.':'신뢰가 충분하지 않아 독립을 선호합니다.'}
    })
    const aVotes=approve(g,p), bVotes=approve(b,q)
    if(approval(aVotes) && approval(bVotes)){
      const next=found(w,p,[...g.members,...b.members],[g.id,b.id])
      for(const parent of [g,b]) for(const k of items) transfer(w,parent,next,k,parent.store[k])
      close(w,g)
      close(w,b)
      const e=civicEvent(w,g,'merge',[p.id,q.id],'교역 협정 이후 단골 거래가 쌓여 양쪽 회의가 각각 과반 찬성했습니다.',
        g.name+'과 '+b.name+'이 '+next.name+'으로 통합됐습니다.',b.id,[...aVotes,...bVotes])
      next.last=b.last=e.event
      return
    }
  }
  if(!blame && !reciprocal) return
  const status=blame?'conflict':'trade'
  if(active===status) return
  for(const [first,second] of [[g,b],[b,g]]){
    first.relations=first.relations.filter(r=>r.other!==second.id)
    first.relations.push({other:second.id,status,until})
  }
  const e=civicEvent(w,g,blame?'conflict':'treaty',[p.id,q.id],
    blame?'거절이나 자원 경쟁으로 이웃 집단 구성원에 대한 신뢰가 '+trust(p,q)+'까지 떨어졌습니다.':
      '같은 상대와 '+regular(p,q)+'번 거래해 서로를 믿게 됐습니다.',
    b.name+'과 4일간 '+(blame?'갈등을 겪어 교환을 꺼립니다.':'교역 협정을 맺었습니다.'),b.id)
  b.last=e.event
}

function council(w:World,g:Group) {
  const here=heard(w,g)
  if(here.length<2) return
  g.factions=(['need','equal'] as const).map(k=>({
    name:ruleName[k],members:here.filter(p=>policy(p)===k).map(p=>p.id)
  })).filter(f=>f.members.length)
  fracture(w,g,here)
  const present=here.filter(p=>p.group===g.id)
  for(const p of present) {
    const peers=present.filter(q=>q!==p && known(p,q))
    if(peers.length && peers.every(q=>trust(p,q)<-14)) remove(w,g,p)
  }
  if(g.ended!==null) return
  const attendees=present.filter(p=>p.group===g.id)
  election(w,g,attendees)
  consider(w,g,attendees)
  for(const p of attendees){
    const contacts=new Set([...p.account.regulars.map(b=>b.id),...p.mind.bonds.map(b=>b.other)])
    for(const id of contacts){
      const q=who(w,id)
      if(!q.group || q.group===g.id || !able(q) || distance(p,q)>3) continue
      const other=group(w,q.group)
      if(distance(other,q)>6 || !route(w,p,tile(q))) continue
      relationship(w,p,q,g,other)
      if(g.ended!==null) return
    }
  }
}

export function politicsStep(w:World,index:SpatialIndex){
  if(!w.civic.options.politics) return
  for(let i=(w.tick-1)%24;i<w.residents.length;i+=24){
    const p=w.residents[i]
    if(p && able(p)) invite(w,p,index)
  }
  // Meetings check eligibility, they never require a proposal or leader.
  for(const g of w.civic.groups){
    if(g.ended!==null) continue
    if(g.rule!=='none' && w.tick>=g.expires){
      g.rule='none'
      g.expires=0
      civicEvent(w,g,'expire',[],'규칙의 유효 기간이 지났습니다.','새 제안에 과반이 찬성하면 다시 도입할 수 있습니다.')
    }
    if(g.relations.some(r=>r.until<=w.tick)) g.relations=g.relations.filter(r=>r.until>w.tick)
    if((w.tick-g.born)%48) continue
    council(w,g)
  }
}
