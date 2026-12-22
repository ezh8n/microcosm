import { expect,it } from 'vitest'
import { type Practice } from '../src/engine/culture.ts'
import { decide } from '../src/engine/decide.ts'
import { visitPantry } from '../src/engine/economy.ts'
import { createWorld,step } from '../src/engine/index.ts'
import { practiceBonus,practiceStep,practiceSuccess } from '../src/engine/practices.ts'
import { tile } from '../src/engine/rules.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { Resource,TICKS_PER_DAY as DAY,Terrain } from '../src/engine/types.ts'

function workshop(){
  const w=createWorld('전승',3,{wildlife:false,disasters:false})
  const [p,q,r]=w.residents
  w.tick=1
  for(const a of [p,q,r])Object.assign(a,{x:124,y:130,age:24,fatigue:2,hunger:20,thirst:20})
  r.x+=5
  w.terrain.fill(Terrain.Plain)
  w.amount.fill(0)
  w.resource.fill(Resource.None)
  const [master,student,distant]=w.culture.speakers.map(s=>s.practices)
  const known:Practice={skill:'water',level:74,from:null,last:1,learned:1,uses:13}
  return {w,p,q,r,master,student,distant,known}
}

it('발견은 성공을 반복한 사람에게만 일어나며 시드 재생과 기존 난수·재고·숙련을 보존한다',()=>{
  const {w,p,master}=workshop()
  const before=structuredClone(p)
  const copy=structuredClone(w)
  const run=(a:typeof w)=>{
    for(let i=1;i<=20;i++){
      a.tick=i*4
      practiceSuccess(a,a.residents[0],'food')
    }
  }
  run(w)
  run(copy)
  expect(w.culture).toEqual(copy.culture)
  expect(w.rng).toBe(copy.rng)
  expect(w.residents[0]).toEqual(before)
  expect(w.culture.counts).toMatchObject({discover:1,imitate:0})
  expect(master[0]).toMatchObject({skill:'food',uses:20,from:null})
  expect(master[0].learned).toBeGreaterThan(4)
  expect(w.culture.events[0].actors).toEqual([p.id])
})

it('같은 기술을 본 아이도 스스로 성공한 후에 배운다. 둘이 다시 함께 쓰면 관습이 된다',()=>{
  const {w,p,q,r,master,student,distant,known}=workshop()
  master.push(known)
  q.life.parents=[p.id,r.id]
  q.age=9
  const index=indexFor(w)
  practiceStep(w,index)
  expect(student).toEqual([]) // discovered on this tick
  for(const tick of [16,32,48]){
    w.tick=tick
    practiceSuccess(w,p,'water')
    practiceStep(w,index)
  }
  expect(student[0]).toMatchObject({level:59,uses:0,learned:null,mentor:p.id,seen:3})
  expect(distant).toEqual([])
  w.tick++
  practiceSuccess(w,q,'water')
  practiceStep(w,index)
  expect(student[0]).toMatchObject({from:p.id,uses:1,learned:49})
  expect(w.culture.counts).toMatchObject({imitate:1,custom:0})
  expect(w.culture.events.at(-1)).toMatchObject({kind:'imitate',actors:[q.id,p.id],practice:'water'})
  w.tick++
  practiceSuccess(w,p,'water')
  practiceStep(w,index)
  expect(known.level).toBe(100)
  expect(w.culture.counts.custom).toBe(1)
  expect(w.culture.events.at(-1)).toMatchObject({kind:'custom',actors:[p.id,q.id]})
})

it('가족 교육을 끄거나 멀리 있거나 상대를 불신하거나 쉬고 있으면 모방하지 않는다',()=>{
  const {w,p,q,r,known,master,student,distant}=workshop()
  master.push(known)
  q.life.parents=[p.id,r.id]
  q.age=9
  const index=indexFor(w)
  for(const condition of ['teaching','negative','rest']){
    w.tick+=14
    w.culture.options.teaching=condition!=='teaching'
    q.mind.bonds=condition==='negative'?[{other:p.id,debt:0,trust:-1,lastTick:1,event:1}]:[]
    if(condition==='rest')q.action='rest'
    practiceSuccess(w,p,'water')
    practiceStep(w,index)
  }
  expect(student).toEqual([])
  expect(distant).toEqual([])
})

it('오래 쓰지 않으면 기술 효과와 전수 능력이 사라지고 연습 기록도 지워진다',()=>{
  const {w,p,known,master,student}=workshop()
  master.push(known)
  const index=indexFor(w)
  w.tick=30*DAY
  practiceStep(w,index)
  expect(known.level).toBe(74)
  for(let day=31;day<=32;day++){
    w.tick=day*DAY
    practiceStep(w,index)
  }
  expect(known).toMatchObject({level:54,learned:null,from:null})
  w.tick=33*DAY
  practiceStep(w,index)
  w.tick++
  practiceSuccess(w,p,'water')
  practiceStep(w,index)
  expect(student).toEqual([])
  for(let day=34;day<=75;day++){
    w.tick=day*DAY
    practiceStep(w,index)
  }
  expect(w.culture.counts.forget).toBe(1)
  expect(master).toEqual([])
})

it('기술을 익히면 준비 행동의 선택이 달라지며 응급 음수와 고갈 상태를 임의로 바꾸지 않는다',()=>{
  const {w,p,master,known}=workshop()
  const spring=tile(p)+3,grove=tile(p)+1
  w.resource[spring]=Resource.Water
  w.resource[grove]=Resource.Food
  w.amount[spring]=w.amount[grove]=3
  p.inventory.food=p.inventory.water=1
  p.age=10
  w.tick=2
  const index=indexFor(w)
  expect(decide(w,p,index).target).toBe(grove)
  master.push(known)
  const next=decide(w,p,index)
  expect(next.target).toBe(spring)
  expect(next.reason).toContain('물통 미리 채우기')
  p.thirst=90
  expect(practiceBonus(w,p,'gather',spring)).toBeUndefined()
  expect(decide(w,p,index).goal).toBe('drink')
  p.thirst=10
  w.amount[spring]=0
  expect(decide(w,p,index).target).toBe(grove)
  expect(w.totals.gathered.water).toBe(0)
})

it('실제 채집과 집에서의 입고에만 경험이 쌓인다',()=>{
  const {w,p,master}=workshop()
  const h=w.houses[0]
  Object.assign(p,{x:h.x,y:h.y,home:h.id})
  const i=tile(p)
  w.resource[i]=Resource.Food
  w.amount[i]=3
  p.plan={goal:'gather',target:i,route:[]}
  p.inventory.food=1
  step(w)
  expect(p.inventory.food).toBe(3)
  expect(master).toMatchObject([{skill:'food',uses:1}])
  expect(visitPantry(w,p,indexFor(w))).toBe(true)
  expect(visitPantry(w,p,indexFor(w))).toBe(false)
  expect(master[1]).toMatchObject({skill:'store',uses:1})
  expect(p.inventory.food+p.account.pantry).toBe(3)
})

it('모방을 끈 경우에는 반복해도 기록과 가산점이 없다',()=>{
  const {w,p,master}=workshop()
  w.culture.options.imitation=false
  const before=structuredClone(w.culture)
  for(let i=0;i<24;i++){
    w.tick++
    practiceSuccess(w,p,'store')
    practiceStep(w,indexFor(w))
  }
  expect(master).toEqual([])
  expect(practiceBonus(w,p,'store',tile(p))).toBeUndefined()
  expect(w.culture).toEqual(before)
})
