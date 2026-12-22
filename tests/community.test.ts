import { expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { communityHistory, cooperation } from '../src/engine/community.ts'
import { rememberRisk, stamp } from '../src/engine/response.ts'
import { decode } from '../src/storage.ts'
import { arms, groups } from '../scripts/field.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import { isDeepStrictEqual } from 'node:util'

it('대피 인도와 반복 구조를 구분하고 사건 당시 감정만 보여 준다',()=>{
  const w=createWorld('함께 걷기',3)
  const [a,b,c]=w.residents
  const m=rememberRisk(w,a,'bear',a,75)
  stamp(w,a,'rescue',m,'위험','함께 이동',b)
  stamp(w,a,'rescue',m,'위험','한 번 더 이동',b)
  stamp(w,c,'flee',m,'대피','앞서간 사람을 따라갑니다.')
  w.relief.events.at(-1)!.leader=a.id
  const old=structuredClone(w)
  const record=communityHistory(w,a.id)
  expect(record).toMatchObject({followers:1,helped:1,directed:2,received:0})
  expect(record.linked).toHaveLength(3)
  expect(cooperation(w,record.linked[0])).toMatchObject({source:a.id,recipient:b.id,
    previous:m.event,trustChange:11,moodChange:7,effect:'함께 이동'})
  expect(cooperation(w,record.linked[2]).guide).toBe(a.id)
  expect(isDeepStrictEqual(old,w)).toBe(true)
  b.mind.memories=[]
  expect(cooperation(w,record.linked[0]).trustChange).toBeNull()
  w.relief.events.at(-1)!.leader=4
  expect(()=>decode({version:w.version,world:w,selected:1,favorites:[],savedAt:1})).toThrow(/자연환경/)
})

it('반려 관계 시점의 원본과 저장 복사본은 이후에도 같은 행동을 선택한다',()=>{
  const w=createWorld('해솔섬',30,arms.G)
  const {event}=advanceUntil(w,'bond')
  expect(event).not.toBeNull()
  const a=w.fauna.animals.find(p=>p.owner)!
  const input={world:w,version:w.version,selected:a.owner!,favorites:[],savedAt:1}
  const copy=decode(structuredClone(input)).world
  const residents=groups(w)
  expect(residents.owner.ids).toContain(a.owner)
  expect(residents.other.ids).not.toContain(a.owner)
  step(w,512)
  step(copy,512)
  expect(isDeepStrictEqual(copy,w)).toBe(true)
  copy.fauna.animals[a.id-1].owner=9999
  expect(()=>decode({...input,world:copy})).toThrow(/동물/)
})

it('자연 설정이 달라도 초기 주민과 지형, 기상과 재해 난수열은 일치한다',()=>{
  const baseline=createWorld('비교군',12,arms.B)
  for(const k of ['A','C','D','E','F','G','H','I','J'] as const){
    const w=createWorld('비교군',12,arms[k])
    expect(isDeepStrictEqual(w.residents,baseline.residents)).toBe(true)
    expect(isDeepStrictEqual(w.amount,baseline.amount)).toBe(true)
    expect(w.env.rng).toBe(baseline.env.rng)
    expect(w.social.climate).toBe(baseline.social.climate)
  }
})
