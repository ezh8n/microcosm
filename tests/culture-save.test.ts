import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { cultureLog } from '../src/engine/culture.ts'
import type { World } from '../src/engine/types.ts'
import { decode, type Save } from '../src/storage.ts'

// Archived M5 f29b0c3, default island at the first rally after tick 1,000.
// Restore typed arrays and the holes that JSON serialized as null.
function previous(){
  const bytes=readFileSync(new URL('./fixtures/m5-v8.json.gz',import.meta.url))
  return JSON.parse(gunzipSync(bytes).toString(),(k,v)=>{
    if(!Array.isArray(v))return v
    if(['rations','refusals','contributions'].includes(k))
      v.forEach((value,index)=>{if(value===null)delete v[index]})
    if(k==='source')return Uint32Array.from(v)
    return ['amount','terrain','resource','danger','scar','blocked','pollution'].includes(k)?Uint8Array.from(v):v
  })
}

const slot=(world:World):Save=>({version:world.version,world,selected:1,favorites:[],savedAt:10})

it('v8은 언어를 소급하지 않고 전송 중인 경보를 한 번만 처리해 M5의 다음 하루를 재현한다',()=>{
  const original=previous()
  const input=structuredClone(original)
  const save=decode(input)
  const w=save.world
  expect(save.version).toBe(9)
  expect(save.selected).toBe(1)
  expect(save.favorites).toEqual([2,5])
  expect(w.tick).toBe(1596)
  expect(w.civic.options.politics).toBe(true)
  expect(w.civic.groups).toHaveLength(11)
  expect(w.civic.dispatches).toHaveLength(1)
  expect(w.culture.options).toEqual({language:false,variation:false,teaching:false,imitation:false})
  expect(w.culture.speakers).toHaveLength(31)
  const direct=createWorld('해솔섬',30,{language:false})
  step(direct,w.tick+96)
  step(w)
  expect(w.civic.dispatches).toHaveLength(0)
  expect(w.civic.escorts).toBe(4)
  step(w,95)
  expect(w.civic.escorts).toBe(7)
  expect(w.civic.counts).toMatchObject({vote:43,succeed:9})
  expect(w.civic.withdrawn).toEqual({food:5,water:9})
  expect(w.culture.words).toHaveLength(0)
  // JSON omits optional fields with an explicit undefined value.
  // No pre-M7 archive is retroactively invented on load.
  expect(w.chronicle!.current.start).toBeGreaterThan(1596)
  const normalized=({chronicle,...v}:World)=>JSON.parse(JSON.stringify(v))
  expect(isDeepStrictEqual(normalized(w),normalized(direct))).toBe(true)
  expect(isDeepStrictEqual(input,original)).toBe(true)
  expect(isDeepStrictEqual(decode(structuredClone(save)),save)).toBe(true)
})

it('v9 전송 중인 대화와 개인 어휘를 복원하고 같은 경로로 진행한다',()=>{
  const w=createWorld('해솔섬')
  while(!w.culture.pending.length && w.tick<576)step(w)
  expect(w.culture.pending.length).toBeGreaterThan(0)
  const copy=decode(structuredClone(slot(w))).world
  const {sent}=w.culture
  step(w,192)
  step(copy)
  expect(copy.culture.expired+copy.culture.heard).toBe(sent)
  step(copy,191)
  expect(w.culture.heard).toBeGreaterThan(0)
  expect(isDeepStrictEqual(w,decode(slot(copy)).world)).toBe(true)
})

function example(){
  const w=createWorld('수원과 어휘',2)
  const [a,b]=w.residents
  const [first,second]=w.culture.speakers
  const c=w.culture
  c.words.push({id:1,form:'노라',concept:'food',creator:1,kind:'coin',tick:0,x:a.x,y:a.y,parent:null,group:null},
    {id:2,form:'노루',concept:'food',creator:2,kind:'mutate',tick:0,x:b.x,y:b.y,parent:1,group:null},
    {id:3,form:'노루',concept:'wood',creator:2,kind:'shift',tick:0,x:b.x,y:b.y,parent:2,group:null})
  cultureLog(w,'coin',a,null,1,'열매를 보았습니다.','노라라고 부릅니다.')
  cultureLog(w,'mutate',b,a,2,'소리가 바뀌었습니다.','노루라고 부릅니다.')
  cultureLog(w,'shift',b,null,3,'뜻이 바뀌었습니다.','목재를 노루라고 부릅니다.')
  first.lexicon.push({word:1,concept:'food',confidence:60,first:0,last:0,uses:2,from:null,verified:true})
  second.practices.push({skill:'food',level:60,uses:5,learned:0,last:0,from:1,mentor:1,observed:0,seen:2})
  c.pending.push({from:1,to:2,word:1,due:1,context:'contact'})
  first.spoken=c.sent=1
  return w
}

it('손상된 낱말 계보, 개인별 뜻, 모방 기록과 전달 대기열을 거부한다',()=>{
  const original=example()
  expect(decode(slot(original)).world).toBe(original)
  const corrupt:((w:World)=>void)[]=[
    w=>{w.culture.options.language=false},
    w=>{w.culture.seed=-1},
    w=>{w.culture.speakers.pop()},
    w=>{w.culture.counts.coin++},
    w=>{w.culture.words[0].parent=3},
    w=>{w.culture.words[1].parent=2},
    w=>{w.culture.words[1].creator=99},
    w=>{w.culture.words[1].form='노라'},
    w=>{w.culture.words[2].concept='food'},
    w=>{w.culture.words[2].group=999},
    w=>{w.culture.speakers[0].lexicon[0].concept='stone'},
    w=>{w.culture.speakers[0].lexicon[0].confidence=110},
    w=>{const a=w.culture.speakers[0].lexicon;a.push({...a[0]})},
    w=>{w.culture.speakers[1].practices[0].learned=null},
    w=>{w.culture.speakers[1].practices[0].mentor=2},
    w=>{delete w.culture.speakers[1].practices[0].observed},
    w=>{w.culture.events[0].word=88},
    w=>{w.culture.events[0].word=2},
    w=>{w.events.at(-1)!.word=88},
    w=>{w.culture.pending[0].due=3},
    w=>{w.culture.pending[0].to=1},
    w=>{w.culture.pending[0].word=99},
    w=>{w.culture.pending[0].context='warning';w.culture.pending[0].observed=w.tick+1},
    w=>{w.culture.sent++},
    w=>{w.culture.speakers[0].spoken++},
    w=>{w.culture.heard=-1},
  ]
  for(const mutate of corrupt){
    const w=structuredClone(original)
    mutate(w)
    expect(()=>decode(slot(w)),mutate.toString()).toThrow(/언어/)
  }
})
