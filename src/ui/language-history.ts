import {
  conceptLabels, contextLabels, cultureLabels, dialectColor,
  type Concept, type CultureEvent, type Sense, type Word,
} from '../engine/culture.ts'
import { practiceLabels } from '../engine/practices.ts'
import type { World, WorldEvent } from '../engine/types.ts'
import { safe, icon } from './shell.ts'
import { portrait, sprite } from './art.ts'
import { arrow, banner, personName, stamp } from './civic-history.ts'

export const num=(n:number)=>n.toLocaleString('ko-KR')
export const glyph=(key:Concept,size=17)=>key==='danger'?icon('TriangleAlert',size):sprite(key==='home'?'house':key,size)
export const dot=(word:number)=>`<span class="language-dot" style="background:${dialectColor(word)}"></span>`
export const note=(msg:string)=>`<p class="language-note">${msg}</p>`
const location=`<button class="primary" id="goto">${icon('MapPin',16)}위치 보기</button>`
const wordOf=(w:World,id:number)=>w.culture.words[id-1]
const name=(w:World,id:number)=>personName(w,id)+' #'+id

export function languageLink(w:World,e:WorldEvent){
  if(w.culture.events.some(record=>record.event===e.id))
    return `<button data-utterance="${e.id}">${icon('MessagesSquare',16)}언어와 문화 기록</button>`
  return e.word?`<button data-word="${e.word}">${icon('Network',16)}낱말의 계보</button>`:''
}

const label=(w:World,e:CultureEvent)=>cultureLabels[e.kind]+
  (e.word?' · 「'+safe(wordOf(w,e.word).form)+'」':e.practice?' · '+practiceLabels[e.practice]:'')

export function speechList(w:World,events:CultureEvent[]){
  if(!events.length)return note('아직 남아 있는 기록이 없습니다.')
  return events.slice(-16).reverse().map(e=>`<button data-utterance="${e.event}" class="language-row">
    ${portrait(e.actors[0])}<span><small>${stamp(e.tick)}</small>
    <b>${label(w,e)}</b><small>${e.actors.length===2?personName(w,e.actors[1])+' → ':''}${personName(w,e.actors[0])}${e.context?' · '+contextLabels[e.context]:''}</small></span>${arrow}</button>`).join('')
}

function person(w:World,id:number,title:string,skills=false){
  return `<button data-speaker="${id}" ${skills?'data-skills="true"':''} class="language-row">${portrait(id)}<span>
    <small>${title}</small>${name(w,id)} · ${w.residents[id-1].life.generation}세대</span>${arrow}</button>`
}

const origin=(w:World,s:Sense)=>s.from===null?'스스로 지음':personName(w,s.from)+'에게서 배움'
export function wordRow(w:World,s:Sense){
  const word=wordOf(w,s.word)
  return `<button class="language-row language-entry" data-word="${s.word}">
    ${glyph(s.concept,22)}<span><b>${safe(word.form)}</b> · ${conceptLabels[s.concept]}
    <small>${origin(w,s)} · ${s.verified?'뜻 확인':'뜻 추정'}</small></span>
    <strong>${s.confidence}%<small>확신</small></strong>${arrow}</button>`
}

function branch(w:World,word:Word,active=false){
  const parent=word.parent?wordOf(w,word.parent):null
  const how=word.kind==='shift'&&parent?conceptLabels[parent.concept]+' → '+conceptLabels[word.concept]:cultureLabels[word.kind]
  return `<button data-word="${word.id}" class="language-row" ${active?'aria-current="true" disabled':''}>
    ${dot(word.id)}<span>${safe(word.form)} · ${conceptLabels[word.concept]} <small>${name(w,word.creator)} · ${stamp(word.tick)}</small></span>
    <strong>${how}</strong>${active?'':arrow}</button>`
}

export function wordDetail(w:World,word:Word,selected:number){
  const c=w.culture
  const personSense=c.speakers[selected-1].lexicon.find(s=>s.word===word.id)
  const owners=w.residents.filter(p=>p.health&&c.speakers[p.id-1].lexicon.some(s=>s.word===word.id))
  const children=c.words.filter(s=>s.parent===word.id)
  // Every parent points to an earlier entry. A very long lineage can be paged
  // by selecting the oldest visible ancestor.
  const path=[word]
  let next=word.parent
  while(next!==null&&path.length<20){
    const previous=wordOf(w,next)
    path.push(previous)
    next=previous.parent
  }
  const here=personSense?`<h3>${personName(w,selected)}의 기억</h3>
    <p>${origin(w,personSense)} · ${conceptLabels[personSense.concept]} · ${personSense.verified?'뜻 확인':'뜻 추정'} · 확신 ${personSense.confidence}%<br>
    처음 ${stamp(personSense.first)}<br>최근 ${stamp(personSense.last)} · 사용 ${num(personSense.uses)}회</p>`+
    (personSense.from?person(w,personSense.from,'이 말을 전한 주민'):''):''
  return `<div class="language-detail" id="word-tree">
    <div class="language-title">${glyph(word.concept,29)}<span>${safe(word.form)}
      <small>${conceptLabels[word.concept]} · 낱말 #${word.id} · 생존 화자 ${num(owners.length)}명</small></span></div>
    <h3>${icon('Network',16)}말이 이어진 순서</h3>
    ${next!==null?note('위쪽 낱말을 누르면 더 이전까지 거슬러 올라갈 수 있습니다.'):''}
    <div class="language-ancestry">${path.reverse().map(v=>branch(w,v,v.id===word.id)).join('')}</div>
    ${children.length?`<h3>이 말에서 나온 낱말 · ${num(children.length)}개</h3>
      <div class="language-branches language-scroll">${children.map(v=>branch(w,v)).join('')}</div>`:note('아직 이 말에서 갈라진 낱말이 없습니다.')}
    ${here}
    <h3>처음 기록된 곳 · ${word.x}, ${word.y}</h3>
    ${person(w,word.creator,'이 낱말을 만든 주민')}
    ${word.group?`<button class="language-row" data-group="${word.group}">${banner(word.group,23)}<span>당시 소속 · ${safe(w.civic.groups[word.group-1].name)}</span>${arrow}</button>`:note('처음 만들 때는 소속 집단이 없었습니다.')}
    ${owners.length?`<h3>현재 이 말을 아는 주민</h3><div class="language-people language-scroll">${owners.map(p=>`<button data-speaker="${p.id}">${name(w,p.id)}</button>`).join('')}</div>`:''}
    ${location}</div>`
}

export function utteranceDetail(w:World,e:CultureEvent){
  const [learner,other]=e.actors,word=e.word?wordOf(w,e.word):null
  return `<div class="language-detail" id="speech-record">
    <div class="language-title">${word?glyph(word.concept,26):icon('Hammer',24)}
      <span>${label(w,e)}<small>${stamp(e.tick)} · ${e.x}, ${e.y}</small></span></div>
    <h3>${e.context?contextLabels[e.context]+' · ':''}원인</h3><p>${safe(e.cause)}</p>
    <h3>결과</h3><p>${safe(e.result)}</p>
    ${other?person(w,other,e.practice?'함께한 이웃':'말을 전한 주민',!!e.practice):''}
    ${person(w,learner,other&&!e.practice?'말을 들은 주민':'당사자',!!e.practice)}
    <div class="event-actions">
      ${word?`<button data-word="${word.id}">${icon('Network',16)}${safe(word.form)} · 낱말의 계보</button>`:''}
      <button data-person="${learner}">${icon('Eye',16)}${personName(w,learner)} 관찰</button>
      ${location}
    </div></div>`
}
