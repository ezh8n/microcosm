import { createLog } from './history.ts'
import { seedOf } from './random.ts'
import type { Point, Resident, World } from './types.ts'

export const concepts=['water','food','wood','stone','danger','home'] as const
export type Concept=typeof concepts[number]
export const conceptLabels:Record<Concept,string>={water:'물',food:'열매',wood:'목재',stone:'돌',danger:'위험',home:'집'}
export const cultureKeys=['language','variation','teaching','imitation'] as const
export type CultureOptions=Record<typeof cultureKeys[number],boolean>
export const cultureKinds=['coin','learn','borrow','mutate','shift','confirm','miss','teach','discover','imitate','forget','custom'] as const
export type CultureKind=typeof cultureKinds[number]
export const cultureLabels:Record<CultureKind,string>={coin:'새 낱말',learn:'습득',borrow:'차용',mutate:'발음 변화',shift:'의미 변화',confirm:'뜻 확인',miss:'오해',teach:'세대 전승',discover:'기술 발견',imitate:'모방',forget:'망각',custom:'관습'}
export const contexts=['contact','trade','warning','spring','family'] as const
export type Context=typeof contexts[number]
export const contextLabels:Record<Context,string>={contact:'이웃 대화',trade:'교역',warning:'경보',spring:'수원 제보',family:'가족 교육'}
export type PracticeKey='water'|'food'|'store'
export interface Practice {
  skill:PracticeKey;level:number;uses:number;last:number;learned:number|null;from:number|null
  mentor?:number;observed?:number;seen?:number
}
export interface Word extends Point {
  id:number;form:string;concept:Concept;parent:number|null;creator:number;tick:number
  group:number|null;kind:'coin'|'mutate'|'shift'
}
export interface Sense {
  word:number;concept:Concept;confidence:number;from:number|null;first:number;last:number;uses:number;verified:boolean
}
export interface Speaker {
  lexicon:Sense[];practices:Practice[];spoken:number;heard:number;understood:number;lastContact:number|null
}
export interface Message {
  from:number;to:number;word:number;due:number;context:Context;observed?:number
}
export interface CultureEvent extends Point {
  event:number;tick:number;kind:CultureKind;actors:number[];word:number|null
  cause:string;result:string;practice?:PracticeKey;context?:Context
}
export const MAX_WORDS=16384
export const MAX_CULTURE_EVENTS=192
export interface Culture {
  seed:number;options:CultureOptions;speakers:Speaker[];words:Word[];events:CultureEvent[]
  pending:Message[];counts:Record<CultureKind,number>
  sent:number;expired:number;understood:number;heard:number;family:number;cross:number
  warnings:number;warningDelay:number;trade:number;full:boolean
}
export const newSpeaker=():Speaker=>({lexicon:[],practices:[],spoken:0,heard:0,understood:0,lastContact:null})
export function createCulture(seed:string,people:number,input:Partial<CultureOptions>={}):Culture {
  const options={language:true,variation:true,teaching:true,imitation:true}
  for(const k of cultureKeys)if(input[k]!==undefined){
    if(typeof input[k]!=='boolean')throw new RangeError('잘못된 언어 설정 · '+k)
    options[k]=input[k]
  }
  if(!options.language)options.variation=options.teaching=options.imitation=false
  return {seed:seedOf('culture:'+seed),options,speakers:Array.from({length:people},newSpeaker),words:[],events:[],
    pending:[],counts:Object.fromEntries(cultureKinds.map(k=>[k,0])) as Record<CultureKind,number>,
    sent:0,expired:0,understood:0,heard:0,family:0,cross:0,warnings:0,warningDelay:0,trade:0,full:false}
}
export function cultureLog(w:World,kind:CultureKind,p:Resident,q:Resident|null,word:number|null,
  cause:string,result:string,practice?:PracticeKey,context?:Context) {
  const actors=q?[p.id,q.id]:[p.id]
  const c=w.culture
  const event=createLog(w,'culture',p,actors,p.name+' · '+cultureLabels[kind]+(word?' 「'+c.words[word-1].form+'」':''),cause,result)
  if(word)w.events.at(-1)!.word=word
  c.events.push({event,tick:w.tick,kind,actors,word,x:p.x,y:p.y,cause,result,practice,context})
  if(c.events.length>MAX_CULTURE_EVENTS)c.events.shift()
  c.counts[kind]++
  return event
}
export const dialectColor=(word:number)=>'hsl('+((137*word)%360)+' 64% 40%)'
