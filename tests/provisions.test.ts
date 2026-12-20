import { expect,it } from 'vitest'
import { createWorld } from '../src/engine/index.ts'
import { type Group, PUBLIC_CAP } from '../src/engine/civic.ts'
import { damageStores, provisionStep, visitGoal } from '../src/engine/provisions.ts'
import { rememberRisk, responseStep } from '../src/engine/response.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { socialStep } from '../src/engine/social.ts'
import { Resource } from '../src/engine/types.ts'
import { tile } from '../src/engine/rules.ts'

function fixture(){
  const w=createWorld('분배 실험',2,{wildlife:false})
  const [p,q]=w.residents
  const g:Group={id:1,name:'샘',x:p.x,y:p.y,born:1,ended:null,parents:[],members:[1,2],
    leader:1,term:300,power:80,store:{food:0,water:0},rule:'need',expires:400,relations:[],last:null}
  w.civic.groups.push(g)
  w.tick=4
  for(const a of [p,q]){
    Object.assign(a,{group:1,age:25,thirst:10,hunger:10,fatigue:0,x:p.x,y:p.y})
    Object.assign(a.inventory,{food:0,water:0})
    a.mind.traits.reciprocity=90
    a.mind.seenTick=null
    a.spring=null
  }
  return {p,q,g,w,c:w.civic}
}

it('창고가 문을 연 경우만 기여하고 실제 인출과 재해 손실만큼 잔량이 바뀐다',()=>{
  const {p,q,g,w,c}=fixture()
  p.inventory.water=3
  g.rule='none'
  provisionStep(w)
  expect(c.ledger).toHaveLength(0)
  g.rule='need'
  for(const tick of [8,12,16]){w.tick=tick;provisionStep(w)}
  expect([g.store.water,p.inventory.water,c.deposited.water,c.contributions[1]]).toEqual([2,1,2,2])
  q.thirst=50
  q.x=p.x+3
  expect(visitGoal(w,q)?.target).toBe(tile(g))
  w.env.blocked[tile(g)]=1
  expect(visitGoal(w,q)).toBeUndefined()
  q.x=p.x
  provisionStep(w)
  expect(q.inventory.water).toBe(0)
  w.env.blocked[tile(g)]=0
  provisionStep(w)
  expect([c.withdrawn.water,q.inventory.water,g.store.water]).toEqual([1,1,1])
  damageStores(w,new Map([[tile(g),100]]))
  expect([c.lost.water,g.store.water]).toEqual([1,0])
  expect(c.ledger.map(f=>f.kind)).toEqual(['deposit','deposit','withdraw','loss'])
})

it('균등 분배는 48틱 안의 재수령을 제한하며 위급한 갈증에는 예외를 둔다',()=>{
  const {p,q,g,w,c}=fixture()
  g.store.water=c.deposited.water=PUBLIC_CAP
  p.inventory.water=3
  g.rule='equal'
  q.thirst=35
  provisionStep(w)
  expect(p.inventory.water).toBe(3)
  expect(q.inventory.water).toBe(1)
  q.inventory.water=0
  w.tick=20
  provisionStep(w)
  expect(q.inventory.water).toBe(0)
  q.thirst=91
  w.tick=28
  provisionStep(w)
  expect(q.inventory.water).toBe(1)
  expect(c.withdrawn.water).toBe(2)
})

it('지도자의 최근 직접 관찰만 전달하며 수신 전까지 지식을 바꾸지 않는다',()=>{
  const {p,q,w,c}=fixture()
  c.options.reserves=false
  p.spring=w.resource.indexOf(Resource.Water)
  p.mind.seenTick=10
  q.thirst=50
  w.tick=108
  provisionStep(w)
  expect(c.directions).toBe(0)
  p.mind.seenTick=107
  provisionStep(w)
  expect(q.mind.tip).toBeNull()
  expect(c.directions).toBe(1)
  expect(w.social.pending[0]).toMatchObject({observed:107,from:p.id,to:q.id,due:109})
  w.tick++
  socialStep(w,indexFor(w))
  expect(q.mind.tip).toMatchObject({from:p.id,observed:107,tile:p.spring})
})

it('재해 물자는 제공자에게서 차감하고 발송한 경보는 거리 제한을 다시 검사한다',()=>{
  for(const enabled of [true,false])for(const drift of [0,9]){
    const {p,q,w,c}=fixture()
    c.options.reserves=false
    c.options.collective=enabled
    w.tick=12
    w.env.next=2
    rememberRisk(w,p,'flood',p,80,1)
    p.inventory.water=2
    q.thirst=70
    q.safety.fear=20
    provisionStep(w)
    expect(p.inventory.water+q.inventory.water).toBe(2)
    expect([p.fatigue,q.inventory.water,c.supplied.water,c.alerts]).toEqual(enabled?[3,1,1,1]:[0,0,0,0])
    expect(q.safety.scars).toHaveLength(0)
    q.x=p.x+(drift||6)
    w.tick++
    responseStep(w,indexFor(w))
    provisionStep(w)
    expect(c.escorts).toBe(enabled&&!drift?1:0)
    expect(q.safety.scars).toHaveLength(c.escorts)
    expect(c.dispatches).toHaveLength(0)
  }
})
