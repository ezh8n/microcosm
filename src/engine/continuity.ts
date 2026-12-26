import { createLog } from './history.ts'
import { seedOf } from './random.ts'
import { createWorks,validWorks,type Works } from './waterworks.ts'
import { SIZE,type Resident,type World } from './types.ts'
import type { RiskMemory } from './ecology.ts'

export const continuityDefaults={care:true,household:true,emergency:true,waterworks:true,signals:true}
export type ContinuityOptions=typeof continuityDefaults
export const labels={
  care:'아이 돌봄',reunion:'가족 재회',cohabit:'공동 거주',well:'우물 건설',rain:'빗물 모으기',
  filter:'빗물 끓이기',draw:'우물 이용',emergency:'긴급 음수',signal:'위험 몸짓',recognize:'신호 인식',
}
type Kind=keyof typeof labels
const gestures=['손을 높이 흔들기','두 팔을 교차하기','어깨를 두드리기','주먹을 들어 올리기']
interface Sign {
  scores:number[]
  pending:{cue:number;incident:number;tick:number;from:number}|null
}
interface Entry {
  id:number; tick:number; kind:Kind; x:number; y:number; actors:number[]; cause:string; result:string
}
export interface Continuity {
  version:1
  options:ContinuityOptions
  works:Works
  counts:Record<Kind,number>
  events:Entry[]
  signs:Record<number,Sign>
}
export function createContinuity(options:Partial<ContinuityOptions>={}):Continuity {
  return {version:1,options:{...continuityDefaults,...options},works:createWorks(),events:[],signs:{},
    counts:{care:0,reunion:0,cohabit:0,well:0,rain:0,filter:0,draw:0,emergency:0,signal:0,recognize:0}}
}

// Count every act. Sample frequent events to keep the ordinary event stream useful.
export function mark(w:World,kind:Kind,p:Resident,q:Resident|null,cause:string,result:string){
  const s=w.continuity!
  const n=++s.counts[kind]
  if(n>5 && n%20 && (kind==='draw'||kind==='signal'||kind==='reunion'||kind==='care'&&p.life.care!==2))return 0
  const actors=q?[p.id,q.id]:[p.id]
  const id=createLog(w,'other',p,actors,p.name+'의 '+labels[kind],cause,result)
  s.events.push({id,tick:w.tick,kind,x:p.x,y:p.y,actors,cause,result})
  if(s.events.length>96)s.events.shift()
  return id
}

// A gesture has no shared meaning until the observer can match the warning
// with firsthand evidence. It never carries a second location or a new route.
export function confirmSignal(w:World,p:Resident,incident?:number){
  const sign=w.continuity?.signs[p.id],note=sign?.pending
  if(!sign||!note||incident!==note.incident)return
  if(w.tick-note.tick<=24)sign.scores[note.cue]++
  sign.pending=null
}
export function riskClarity(w:World,p:Resident,q:Resident,m:RiskMemory,spoken:number){
  const s=w.continuity
  if(!s?.options.signals||!w.social.options.information||!m.incident||m.from||w.tick-m.tick>24)return spoken
  const learned=s.signs[p.id]?.scores
  const cue=learned?.some(Boolean)?learned.indexOf(Math.max(...learned)):seedOf(w.seed+':sign:'+p.id)%gestures.length
  const sign=s.signs[q.id]??={scores:[0,0,0,0],pending:null}
  const understood=sign.scores[cue]>0
  sign.pending={cue,incident:m.incident,tick:w.tick,from:p.id}
  mark(w,'signal',p,q,'직접 본 위험을 이웃에게 경고합니다.',q.name+'에게 ‘'+gestures[cue]+'’ 몸짓을 보냈습니다.')
  if(!understood)return spoken
  mark(w,'recognize',q,p,'이전에 ‘'+gestures[cue]+'’ 뒤에 위험을 직접 확인했습니다.',
    spoken<1?'말로 다 전하지 못한 위험의 강도를 파악했습니다.':'이미 이해한 경고를 몸짓으로도 알아봤습니다.')
  return 1
}

export function validContinuity(w:World){
  const s=w.continuity
  if(s===undefined)return true
  const nat=(n:number)=>Number.isSafeInteger(n)&&n>=0
  const actor=(id:number)=>nat(id)&&!!w.residents[id-1]
  if(!s||s.version!==1||!s.options||!s.counts||!Array.isArray(s.events)||s.events.length>96||
    !s.signs||typeof s.signs!=='object'||Array.isArray(s.signs)||
    !(Object.keys(continuityDefaults) as (keyof ContinuityOptions)[]).every(k=>typeof s.options[k]==='boolean')||
    !(Object.keys(labels) as Kind[]).every(k=>nat(s.counts[k]))||!validWorks(w))return false
  let last=0
  for(const e of s.events){
    if(!e||!Object.hasOwn(labels,e.kind)||!s.counts[e.kind]||!nat(e.id)||e.id<=last||e.id>(w.events.at(-1)?.id??0)||
      !nat(e.tick)||e.tick>w.tick||!nat(e.x)||!nat(e.y)||e.x>=SIZE||e.y>=SIZE||
      !Array.isArray(e.actors)||!e.actors.length||e.actors.length>2||!e.actors.every(actor)||
      typeof e.cause!=='string'||typeof e.result!=='string')return false
    const source=w.events.find(a=>a.id===e.id)
    if(source&&(source.kind!=='other'||source.tick!==e.tick||source.x!==e.x||source.y!==e.y||
      source.actors.join()!==e.actors.join()||source.cause!==e.cause||source.result!==e.result))return false
    last=e.id
  }
  let verified=0
  for(const [key,sign] of Object.entries(s.signs)){
    if(!s.options.signals||!actor(+key)||String(+key)!==key||!sign||!Array.isArray(sign.scores)||
      sign.scores.length!==gestures.length||!sign.scores.every(nat))return false
    verified+=sign.scores.reduce((n,v)=>n+v,0)
    const m=sign.pending
    if(m!==null&&(!m||!nat(m.cue)||m.cue>=gestures.length||!actor(m.from)||m.from===+key||!nat(m.tick)||
      m.tick>w.tick||!nat(m.incident)||!m.incident||m.incident>=w.env.next))return false
  }
  const {counts:c,options:o,works:b}=s
  if(!o.emergency&&c.emergency||!o.care&&c.care||!o.household&&c.cohabit||
    !o.signals&&c.signal||!o.waterworks&&(c.well||c.draw||c.filter||c.rain))return false
  return c.emergency<=w.totals.consumed.water&&verified<=c.signal&&c.recognize<=c.signal&&
    b.drawn>=c.draw&&b.drawn<=2*c.draw&&b.filtered>=c.filter&&b.filtered<=4*c.filter&&
    b.rain>=c.rain&&b.rain<=4*c.rain&&b.wells.length<=c.well
}
