import { it, expect } from 'vitest'
import { createWorld,step } from '../src/engine/index.ts'
import { Terrain, type Resident, type World } from '../src/engine/types.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { politicsStep,leaveOnDeath,pact } from '../src/engine/politics.ts'

function town(n=4) {
  const w=createWorld('새들',n,{wildlife:false,disasters:false,politics:true})
  w.terrain.fill(Terrain.Plain)
  w.houses=[]
  for(const p of w.residents){
    p.x=100
    p.y=100
    p.age=30
    p.home=null
    p.thirst=p.hunger=p.fatigue=0
    Object.assign(p.mind.traits,{reciprocity:80,risk:60,caution:30})
  }
  return w
}
function trust(p:Resident,q:Resident,score=25){
  for(const [a,b] of [[p,q],[q,p]]){
    a.mind.bonds=a.mind.bonds.filter(bond=>bond.other!==b.id)
    a.mind.bonds.push({other:b.id,trust:score,lastTick:0,event:1,debt:0})
  }
}
function meet(w:World,tick:number){
  w.tick=tick
  politicsStep(w,indexFor(w))
}
function joined(n=4) {
  const w=town(n)
  const [p,...qs]=w.residents
  for(const q of qs) trust(p,q)
  for(let j=0;j<n-1;j++) meet(w,1+24*j)
  return w
}
function neighbors(){
  const w=town()
  const [p,q,r,s]=w.residents
  trust(p,q)
  trust(r,s)
  meet(w,1)
  meet(w,3)
  return w
}

it('만나지 않은 이웃과 신뢰가 없는 사람은 자동으로 조직되지 않는다',()=>{
  const w=town()
  const [p,q]=w.residents
  meet(w,1)
  trust(p,q,0)
  meet(w,25)
  expect(w.civic.groups).toHaveLength(0)
  trust(p,q)
  indexFor(w).remove(q)
  q.x+=5
  indexFor(w).add(q)
  meet(w,49)
  expect(w.civic.groups).toHaveLength(0)
})

it('한쪽의 신뢰로만 가입하지 않고 이미 소속된 사람도 다시 세지 않는다',()=>{
  const w=town(3)
  const [p,q,r]=w.residents
  trust(p,q)
  meet(w,1)
  trust(p,r)
  r.mind.bonds[0].trust=-30
  meet(w,25)
  expect(w.civic.counts.reject).toBe(1)
  expect(r.group).toBeNull()
  trust(p,r)
  meet(w,49)
  meet(w,73)
  expect(w.civic.groups[0].members).toEqual([p.id,q.id,r.id])
  expect(w.civic.counts.join).toBe(1)
})

it('정치를 끄면 친한 이웃도 조직을 만들지 않고, 켜도 환경과 보행 난수열을 소모하지 않는다',()=>{
  const w=town(2)
  const [p,q]=w.residents
  trust(p,q)
  const rng=()=>[w.rng,w.env.rng,...w.residents.map(p=>p.mind.rng)]
  const before=rng()
  w.civic.options.politics=false
  meet(w,1)
  expect(w.civic.groups).toHaveLength(0)
  w.civic.options.politics=true
  meet(w,25)
  expect(w.civic.groups).toHaveLength(1)
  expect(rng()).toEqual(before)
})

it('만남이 누적된 단골 거래 상대는 개인 신뢰 기록이 사라져도 소속을 제안할 수 있다',()=>{
  const w=town(2)
  const [p,q]=w.residents
  p.account.regulars=[{id:q.id,count:1,tick:0}]
  q.account.regulars=[{id:p.id,count:1,tick:0}]
  meet(w,1)
  expect(w.civic.groups).toHaveLength(0)
  p.account.regulars[0].count=q.account.regulars[0].count=2
  meet(w,25)
  expect(w.civic.groups[0].members).toEqual([p.id,q.id])
})

it('후보 득표가 같으면 실제 기여를 비교하며, 관리자 없이도 규칙을 표결한다',()=>{
  const w=town(2)
  const [p,q]=w.residents
  trust(p,q)
  w.civic.contributions[q.id]=4
  meet(w,1)
  const g=w.civic.groups[0]
  expect(g.leader).toBe(q.id)
  expect(g.power).toBe(50)
  const elect=w.civic.events.find(e=>e.kind==='elect')!
  expect(elect.votes?.map(b=>b.choice)).toEqual([q.id,p.id])
  expect(g.rule).toBe('none')
  const v=town(2)
  v.civic.options.leaders=false
  trust(v.residents[0],v.residents[1])
  v.residents[0].safety.injury=10
  meet(v,1)
  const council=v.civic.groups[0]
  expect(council.leader).toBeNull()
  expect(council.rule).toBe('need')
  const vote=v.civic.events.at(-1)!
  expect(vote.votes?.every(b=>b.reason && b.choice===1)).toBe(true)
  v.residents[0].safety.injury=0
  meet(v,council.expires)
  expect(council.rule).toBe('none')
  expect(v.civic.counts.expire).toBe(1)
})

it('표가 동수면 규칙을 부결하고 서로 다른 의견을 남긴다',()=>{
  const w=town(2)
  const [p,q]=w.residents
  trust(p,q)
  p.safety.injury=12
  q.mind.traits.reciprocity=0
  w.civic.options.leaders=false
  meet(w,1)
  const g=w.civic.groups[0]
  expect(g.factions).toHaveLength(2)
  expect(g.rule).toBe('none')
  expect(w.civic.events.at(-1)?.votes?.map(b=>b.choice)).toEqual([1,-1])
})

it('관리자가 사망하면 소속에서 제외하고 남은 이웃의 투표로 후임을 정한다',()=>{
  const w=joined()
  const [p,q,r]=w.residents
  const g=w.civic.groups[0]
  expect(g.leader).toBe(p.id)
  trust(q,r,40)
  p.health=0
  leaveOnDeath(w,p)
  expect(g.leader).toBeNull()
  expect(p.group).toBeNull()
  meet(w,97)
  expect(g.leader).toBe(q.id)
  expect(w.civic.counts.succeed).toBe(1)
  expect(w.civic.events.find(e=>e.kind==='succeed')?.actors).toEqual([q.id,p.id])
})

it('지친 관리자가 사임하면 이전 선거를 연결하고 다른 후보를 다시 고른다',()=>{
  const w=joined(3)
  const [p,q,r]=w.residents
  const g=w.civic.groups[0]
  expect(g.leader).toBe(p.id)
  p.fatigue=100
  trust(q,r)
  meet(w,49)
  const vacant=w.civic.events.find(e=>e.kind==='resign')!
  const filled=w.civic.events.find(e=>e.kind==='succeed')!
  expect(vacant.reason).toContain('피로')
  expect(filled.previous).toBe(vacant.event)
  expect(g.leader).toBe(q.id)
  expect(g.members).toContain(p.id)
})

it('탈퇴와 해산 때 재고는 현장에 남고 다른 집단의 자산이 되지 않는다',()=>{
  const w=joined(2)
  const [p,q]=w.residents
  const g=w.civic.groups[0]
  g.store.water=7
  trust(p,q,-30)
  meet(w,49)
  expect(w.civic.counts.leave).toBe(2)
  expect(g.members).toHaveLength(0)
  expect(g.ended).toBe(49)
  expect(g.store.water).toBe(7)
})

it('불신과 신뢰하는 동조자가 함께 있을 때 분리하여 공동 자산을 정수로 나눈다',()=>{
  const w=joined()
  const [p,q,r,s]=w.residents
  const g=w.civic.groups[0]
  g.store.water=7
  g.store.food=5
  trust(p,q,-16)
  trust(q,r,30)
  trust(q,s,0)
  meet(w,97)
  const child=w.civic.groups[1]
  expect(w.civic.counts.split).toBe(1)
  expect(child.parents).toEqual([g.id])
  expect(child.store).toEqual({food:2,water:3})
  expect(g.store).toEqual({food:3,water:4})
  expect(w.civic.ledger).toHaveLength(2)
  expect(new Set([...child.members,...g.members]).size).toBe(4)
  for(const a of w.residents) expect(w.civic.groups[a.group!-1].members).toContain(a.id)
})

it('단골 거래로 협정을 맺고 양쪽의 찬성과 재고 여유가 있어야 통합한다',()=>{
  const w=neighbors()
  const [p,,q]=w.residents
  const [a,b]=w.civic.groups
  a.store.food=45
  b.store.food=6
  p.account.regulars=[{id:q.id,count:4,tick:4}]
  q.account.regulars=[{id:p.id,count:4,tick:4}]
  trust(p,q)
  meet(w,49)
  expect(pact(w,p,q)).toBe('trade')
  meet(w,145)
  expect(w.civic.counts.merge).toBe(0)
  a.store.food=42
  meet(w,193)
  expect(w.civic.counts.merge).toBe(1)
  const g=w.civic.groups[2]
  expect(g.parents).toEqual([1,2])
  expect(a.store.food+b.store.food).toBe(0)
  expect(g.store.food).toBe(48)
  expect(g.members).toHaveLength(4)
  expect([a,b].every(v=>v.ended===193 && !v.members.length)).toBe(true)
})

it('반복 거절로 생긴 불신은 가까운 경쟁 집단과의 갈등으로 이어지며 기한이 지나면 풀린다',()=>{
  const w=neighbors()
  const [p,,q]=w.residents
  trust(p,q,-15)
  p.mind.memories.push({other:q.id,kind:'refuse',event:1,tick:4,x:p.x,y:p.y,text:'지원 거절',
    source:'direct',confidence:100,moodDelta:-2,trustDelta:-6})
  meet(w,49)
  expect(pact(w,q,p)).toBe('conflict')
  expect(w.civic.counts.conflict).toBe(1)
  p.mind.memories=[]
  meet(w,w.tick+4*96)
  expect(pact(w,p,q)).toBeUndefined()
  expect(w.civic.groups.every(g=>g.relations.length===0)).toBe(true)
})

it('저장 시점에서 재개해도 집단, 표결, 재고와 주민 행동이 같다',()=>{
  const w=createWorld('해솔섬',30)
  step(w,320)
  const copy=structuredClone(w)
  step(w,96)
  step(copy,96)
  expect(w.civic).toEqual(copy.civic)
  expect(w.residents.map(p=>[p.group,p.action,p.x,p.y,p.inventory])).toEqual(copy.residents.map(p=>[p.group,p.action,p.x,p.y,p.inventory]))
})
