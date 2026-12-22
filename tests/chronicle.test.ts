import { isDeepStrictEqual } from 'node:util'
import { expect,it } from 'vitest'
import { createWorld,step } from '../src/engine/index.ts'
import { calendar } from '../src/engine/clock.ts'
import { MAX_YEARS,yearAt } from '../src/engine/chronicle.ts'
import { TICKS_PER_YEAR as YEAR,type World } from '../src/engine/types.ts'
import { decode } from '../src/storage.ts'
import { chronicleIndex,descendants,searchChronicle } from '../src/ui/chronicle-query.ts'

const load=(world:World)=>decode({version:9,world,selected:1,favorites:[],savedAt:1}).world

it('봄 첫날 자정에 연감을 마치고 최근 기록 밖의 첫해와 인물·집단·낱말·재해를 검색한다',()=>{
  const w=createWorld('해솔섬')
  step(w,YEAR-33)
  expect(w.chronicle!.past).toHaveLength(0)
  expect(calendar(w.tick).year).toBe(1)
  const copy=load(structuredClone(w))
  const before=w.residents.filter(p=>p.health)
  const births=w.residents.length-w.founders
  const deaths=w.residents.length-before.length
  const incidents=w.env.next-1
  const young=before.filter(p=>p.age<18).length
  const trades=w.economy.totals.trades
  step(w,33)
  step(copy,1)
  const row=copy.chronicle!.past[0]
  expect(row).toMatchObject({start:0,alive:before.length,births,deaths,young,incidents,trades})
  expect(calendar(copy.tick).year).toBe(2)
  expect(copy.chronicle!.current.start).toBe(copy.tick)
  step(copy,32)
  expect(isDeepStrictEqual(w,load(copy))).toBe(true)
  expect(w.events[0].id).toBeGreaterThan(1)
  const {events,stories}=chronicleIndex(w)
  expect(events.get(1)?.text).toContain('도착')
  expect(stories.filter(e=>e.id).length).toBe(events.size)
  const newborn=w.residents[w.founders]
  const ancestor=newborn.life.parents[0]!
  const family=descendants(w,ancestor)
  expect(family.has(newborn.id)).toBe(true)
  const records=searchChronicle(stories,{section:'family',year:1,actors:family})
  expect(records.some(e=>e.id===newborn.life.records[0].event)).toBe(true)
  expect(searchChronicle(stories,{section:'words',text:w.culture.words[0].form})).not.toHaveLength(0)
  expect(searchChronicle(stories,{section:'group',text:w.civic.groups[0].name})).not.toHaveLength(0)
  expect(searchChronicle(stories,{section:'danger',text:'발생'})).not.toHaveLength(0)
  expect(searchChronicle(stories,{text:'없는 검색어'})).toHaveLength(0)
  expect(isDeepStrictEqual(w,copy)).toBe(true)
})

it('연감이 없는 기존 v9를 읽을 때 과거 사건을 만들지 않고 첫 관측에서 이어 간다',()=>{
  const w=createWorld('옛 저장본')
  step(w,200)
  const old=structuredClone(w)
  delete old.chronicle
  const slot=load(old)
  expect(slot.chronicle).toBeUndefined()
  step(w,200)
  step(slot,200)
  const {chronicle,...live}=w
  const {chronicle:missing,...restored}=load(slot)
  expect(chronicle!.current.start).toBe(0)
  expect(missing!.current.start).toBeGreaterThan(200)
  expect(missing!.past).toEqual([])
  expect(isDeepStrictEqual(restored,live)).toBe(true)
})

it('손상된 연도·누계·사건·위치·외래 참조를 거부한다',()=>{
  const w=createWorld('연감',1,{disasters:false,wildlife:false})
  step(w,YEAR)
  const mutate:((v:NonNullable<World['chronicle']>)=>void)[]=[
    a=>{a.current.start=1},
    a=>{a.past[0].thirst=2000},
    a=>{a.current.incidents++},
    a=>{a.past[0].samples[0].x=-1},
    a=>{a.past[0].samples[0].actors=[300]},
    a=>{a.past[0].samples[0].group=2},
    a=>{a.past[0].samples[0].incident=1},
    a=>{a.past[0].samples[0].word=2},
    a=>{a.past[0].samples.push(a.past[0].samples[0])},
    a=>{a.past[0].samples[0].previous=1},
  ]
  for(const change of mutate){
    const copy=structuredClone(w)
    change(copy.chronicle!)
    expect(()=>load(copy)).toThrow()
  }
})

it('사망 뒤 빈 섬에서 300년을 진행하고 재개한 뒤 최대 보관 범위를 지킨다',()=>{
  const w=createWorld('기록의 끝',1,{legacy:true})
  Object.assign(w.residents[0],{thirst:100,health:1})
  step(w,300*YEAR)
  expect(w.chronicle!.past).toHaveLength(300)
  expect(w.chronicle!.past[0]).toMatchObject({alive:0,deaths:1,thirst:1})
  expect(w.chronicle!.past.slice(1).every(y=>y.alive===0&&y.deaths===0&&y.births===0)).toBe(true)
  const resumed=load(structuredClone(w))
  step(w,(MAX_YEARS-299)*YEAR)
  step(resumed,(MAX_YEARS-299)*YEAR)
  expect(w.chronicle!.past).toHaveLength(MAX_YEARS)
  expect(yearAt(w.chronicle!.past[0].start)).toBe(2)
  expect(isDeepStrictEqual(load(w),load(resumed))).toBe(true)
})
