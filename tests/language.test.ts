import { expect,it } from 'vitest'
import { advanceUntil } from '../src/engine/advance.ts'
import { createWorld,step } from '../src/engine/index.ts'
import { clarity,languageStep,nameObservation,say } from '../src/engine/language.ts'
import { indexFor } from '../src/engine/spatial.ts'

function village(tick=7,variation=false){
  const w=createWorld('바닷말',3,{variation,wildlife:false,disasters:false})
  w.tick=tick
  const [p,q,r]=w.residents
  for(const a of [p,q,r])Object.assign(a,{x:100,y:130,age:23,hunger:20,thirst:20})
  r.x+=9
  const c=w.culture,[speaker,listener,distant]=c.speakers
  const advance=()=>{w.tick++;languageStep(w,indexFor(w))}
  return {w,c,p,q,r,speaker,listener,distant,advance}
}

it('생성 직후에는 대화를 시작하지 않는다',()=>{
  const {w,c}=village(0)
  languageStep(w,indexFor(w))
  expect(c.sent).toBe(0)
})

it('직접 본 대상만 이름을 짓고 같은 시드와 조건에서 난수·소지품 변화 없이 재현한다',()=>{
  const {w,c,p,q,r,speaker,listener,distant}=village()
  const before=structuredClone(w)
  nameObservation(w,p,'water')
  nameObservation(w,p,'water')
  expect(c.counts.coin).toBe(1)
  expect(c.words[0]).toMatchObject({concept:'water',creator:p.id,tick:w.tick,x:p.x,y:p.y,parent:null,kind:'coin'})
  expect(c.words[0].form).toMatch(/^[가-힣]{2}$/)
  expect(speaker.lexicon).toMatchObject([{word:1,confidence:68,verified:true,from:null}])
  expect(say(w,q,r,'water','contact')).toBe(false)
  expect(say(w,p,r,'water','contact')).toBe(false)
  expect(listener.lexicon).toEqual([])
  expect(distant.lexicon).toEqual([])
  expect(w.residents).toEqual(before.residents)
  expect(w.rng).toBe(before.rng)
  nameObservation(before,before.residents[0],'water')
  expect(c).toEqual(before.culture)
})

it('이웃 대화는 한 틱 뒤에 도착하고 직접 확인 전까지는 위치나 확정한 뜻을 주지 않는다',()=>{
  const {w,c,p,q,listener,distant,advance}=village(1)
  nameObservation(w,p,'water')
  p.spring=1234
  q.spring=null
  languageStep(w,indexFor(w))
  expect(c.pending).toMatchObject([{from:p.id,to:q.id,word:1,due:2,context:'contact'}])
  expect(c.heard).toBe(0)
  expect(listener.lexicon).toEqual([])
  expect(clarity(w,p,q,'water')).toBe(.8)
  advance()
  expect(c.heard).toBe(1)
  expect(listener.lexicon).toMatchObject([{word:1,from:p.id,first:2,verified:false}])
  expect(q.spring).toBeNull()
  expect(q.mind.tip).toBeNull()
  expect(distant.lexicon).toEqual([])
  const known=listener.lexicon[0],initial=known.confidence
  expect(clarity(w,p,q,'water')).toBeCloseTo(.8+.002*initial)
  w.tick++
  nameObservation(w,q,'water')
  nameObservation(w,q,'water')
  expect(known).toMatchObject({verified:true,confidence:initial+7})
  for(let i=0;i<20;i++){w.tick++;nameObservation(w,q,'water')}
  expect(known.confidence).toBe(100)
  expect(c.counts.confirm).toBe(1)
  expect(c.counts.coin).toBe(1)
})

it.each(['거리','사망'])('발화 뒤 %s 조건이 달라지면 전파되지 않는다',condition=>{
  const {w,c,p,q,listener,advance}=village()
  nameObservation(w,p,'food')
  expect(say(w,p,q,'food','contact')).toBe(true)
  if(condition==='거리')q.x+=5
  else q.health=0
  advance()
  expect(c).toMatchObject({heard:0,expired:1,pending:[]})
  expect(listener.lexicon).toEqual([])
  expect(say(w,p,q,'food','contact')).toBe(false)
})

it('다른 집단과 교역 중 들은 말은 물건과 연결해 차용한다',()=>{
  const {w,c,p,q,listener,advance}=village()
  p.group=1
  q.group=2
  nameObservation(w,p,'stone')
  say(w,p,q,'stone','trade')
  advance()
  expect(c).toMatchObject({trade:1,cross:1,counts:{borrow:1}})
  expect(c.events.at(-1)).toMatchObject({kind:'borrow',actors:[q.id,p.id],word:1,context:'trade'})
  expect(listener.lexicon).toMatchObject([{word:1,concept:'stone',from:p.id,verified:true}])
})

it('경보는 일반 대화보다 멀리 닿고 중복 없이 최초 관측 이후의 지연을 센다',()=>{
  const {w,c,p,q,advance}=village()
  q.x+=7
  nameObservation(w,p,'danger')
  expect(say(w,p,q,'danger','contact')).toBe(false)
  expect(say(w,p,q,'danger','warning',3)).toBe(true)
  expect(say(w,p,q,'danger','warning',3)).toBe(false)
  advance()
  expect(c).toMatchObject({warnings:1,warningDelay:5,heard:1,sent:1})
})

it.each([true,false])('자녀와 가까이 있을 때 교육 설정(%s)에 따라 전승과 일상 대화를 구분한다',teaching=>{
  const {w,c,p,q,r,listener,advance}=village(1)
  c.options.teaching=teaching
  q.age=8
  q.life.parents=[p.id,r.id]
  nameObservation(w,p,'home')
  languageStep(w,indexFor(w))
  expect(c.pending[0].context).toBe(teaching?'family':'contact')
  advance()
  expect(c.counts.teach).toBe(teaching?1:0)
  expect(c.family).toBe(teaching?1:0)
  expect(listener.lexicon[0]).toMatchObject({concept:'home',from:p.id})
})

it.each([[20,'mutate'],[108,'shift']] as const)('시드 바닷말의 %i틱에 일어난 %s의 어원과 변이 설정을 검증한다',(tick,kind)=>{
  for(const variation of [true,false]){
    const {w,c,p,q,listener,advance}=village(tick,variation)
    nameObservation(w,p,'water')
    nameObservation(w,q,'food')
    const original=structuredClone(c.words[0])
    say(w,p,q,'water','contact')
    advance()
    expect(c.words[0]).toEqual(original)
    if(!variation){
      expect(c.words).toHaveLength(2)
      expect(listener.lexicon.find(s=>s.concept==='water')?.word).toBe(original.id)
      expect(c.counts).toMatchObject({mutate:0,shift:0})
      continue
    }
    const child=c.words[2]
    expect(child).toMatchObject({kind,parent:original.id,creator:q.id,tick:tick+1})
    expect(c.events.at(-1)).toMatchObject({kind,word:child.id,actors:[q.id,p.id]})
    expect(listener.lexicon.find(s=>s.concept===child.concept)).toMatchObject({from:p.id,word:child.id,verified:false})
    if(kind==='mutate'){
      expect(child.concept).toBe('water')
      expect(Array.from(child.form).filter((s,i)=>s!==original.form[i])).toHaveLength(1)
    }else{
      expect(child).toMatchObject({form:original.form,concept:'food'})
      expect(listener.lexicon).toHaveLength(1)
    }
  }
})

it('정보 공유를 끄면 혼자 이름을 붙일 수 있으나 주민 간 발화는 없고 언어를 끄면 발명도 없다',()=>{
  const {w,c,p,q,listener}=village(1)
  w.social.options.information=false
  nameObservation(w,p,'wood')
  languageStep(w,indexFor(w))
  expect(say(w,p,q,'wood','trade')).toBe(false)
  expect(c).toMatchObject({sent:0,heard:0,pending:[],counts:{coin:1}})
  expect(listener.lexicon).toEqual([])
  const disabled=createWorld('바닷말',2,{language:false})
  const [a,b]=disabled.residents
  const before=structuredClone(disabled.culture)
  nameObservation(disabled,a,'food')
  expect(clarity(disabled,a,b,'food')).toBe(1)
  expect(disabled.culture).toEqual(before)
})

it.each(['dialogue','innovation'] as const)('다음 %s 탐색은 최초 관련 사건까지 정상 틱을 재생한다',target=>{
  const w=createWorld('해솔섬'),copy=structuredClone(w)
  const {ticks,event}=advanceUntil(w,target)
  const kinds=target==='dialogue'?['learn','borrow','mutate','shift','miss','teach']:['discover','imitate','custom','mutate','shift']
  const first=w.culture.events.find(e=>kinds.includes(e.kind))
  expect(event).not.toBeNull()
  expect(first?.tick).toBe(ticks)
  const found=w.culture.events.find(e=>e.event===event)
  expect(found?.tick).toBe(ticks)
  expect(kinds).toContain(found?.kind)
  step(copy,ticks)
  expect(copy.culture).toEqual(w.culture)
})
