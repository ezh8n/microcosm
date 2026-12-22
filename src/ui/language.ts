import {
  conceptLabels, concepts, contextLabels, cultureLabels, dialectColor,
  type Concept, type CultureEvent, type Practice, type PracticeKey,
} from '../engine/culture.ts'
import { practiceLabels } from '../engine/practices.ts'
import type { Resident, World } from '../engine/types.ts'
import { byId, icon, safe } from './shell.ts'
import { portrait, sprite } from './art.ts'
import { arrow, banner, personName, stamp } from './civic-history.ts'
import { dot, glyph, note, num, speechList, wordRow } from './language-history.ts'
export { languageLink, utteranceDetail, wordDetail } from './language-history.ts'

const pages={dialogue:'대화',lexicon:'어휘',dialects:'방언',practices:'문화'}
export type LanguagePage=keyof typeof pages
const settings={language:'언어와 문화',variation:'발음과 의미 변화',teaching:'가족의 낱말·생활 기술 교육',imitation:'기술 발견과 모방'}
export function languageSettings(){
  return `<fieldset class="social-options terrain-options"><legend>언어와 문화</legend>
    ${Object.entries(settings).map(([key,title])=>`<label><input type="checkbox" id="${key}" checked>${title}</label>`).join('')}
    <small>수원 위치 공유를 끄면 대화도 멈춥니다. 혼자 낱말을 짓거나 직접 보고 기술을 익힐 수는 있습니다.</small>
  </fieldset>`
}
export function languageOptions(){
  const read=(key:string)=>byId<HTMLInputElement>(key).checked
  return {language:read('language'),variation:read('variation'),teaching:read('teaching'),imitation:read('imitation')}
}

const speaker=(w:World,id:number)=>w.culture.speakers[id-1]
const rate=(hits:number,n:number)=>n?Math.round(hits*100/n)+'%':'—'
const summary=(...pairs:[string,string|number][])=>`<div class="civic-summary">${pairs.map(([label,v])=>
  `<span>${label}<b>${typeof v==='number'?num(v):v}</b></span>`).join('')}</div>`
// Stable controls let the user stay on the same item while the world advances.
function refresh(id:string,key:string,markup:()=>string){
  const el=byId(id)
  if(el.dataset.key===key)return
  el.dataset.key=key
  el.innerHTML=markup()
}
export function languageSummary(w:World,p:Resident){
  const btn=byId('person-language')
  btn.hidden=!w.culture.options.language
  if(btn.hidden)return
  const s=speaker(w,p.id)
  btn.querySelector('span')!.textContent=`낱말 ${s.lexicon.length} · 기술 ${s.practices.filter(v=>v.learned!==null).length}`
}

const personal=`<div class="voice-choice">
  <div id="speaker-photo"></div><label>관찰할 주민<select id="speaker-select"></select></label>
  <button id="speaker-person" title="주민 정보" aria-label="주민 정보">${icon('Eye',17)}</button>
  </div>`
const templates={
  dialogue:`<div id="latest-speech"></div>
    <h3>${icon('MessagesSquare',16)}섬의 대화</h3><div id="language-totals"></div>
    <h3>${icon('History',16)}최근 언어와 문화 기록</h3><div id="recent-speech"></div>`,
  lexicon:personal+`<div id="speaker-words"></div>
    <h3>${icon('History',16)}이 주민의 최근 기록</h3><div id="speaker-history"></div>`,
  dialects:`<nav id="concepts" aria-label="비교할 뜻">${concepts.map(k=>`<button data-concept="${k}">${glyph(k,20)}${conceptLabels[k]}</button>`).join('')}</nav>
    <div id="dialect-words"></div><div id="dialect-groups"></div>`,
  practices:personal+`<div id="speaker-skills"></div><div id="island-skills"></div>
    <h3>${icon('History',16)}발견과 모방의 기록</h3><div id="practice-history"></div>`,
}

function setup(w:World){
  const {language:enabled,imitation,variation}=w.culture.options
  const talk=w.social.options.information
  const innovate=imitation||variation&&talk
  const caption=!talk?'수원 위치 공유가 꺼져 있어 주민들이 대화하지 않습니다.':
    !innovate?'발음과 의미 변화, 기술 발견과 모방이 꺼져 있습니다.':'섬 전체에서 다음 사건까지 최대 1년 진행'
  byId('body').innerHTML=`<section id="language-view">
    ${enabled?`<div class="language-seek">
      <button data-until="dialogue" class="primary" ${talk?'':'disabled'} title="섬 전체에서 다음 대화 기록까지 최대 1년">${icon('FastForward',14)}다음 대화</button>
      <button data-until="innovation" class="primary" ${innovate?'':'disabled'} title="발음·뜻의 변화나 기술 발견·모방·관습까지 최대 1년">${icon('FastForward',14)}다음 변화</button>
      <button id="language-overlay" title="지도에 대화와 방언 표시" aria-label="지도에 대화와 방언 표시">${icon('Layers3',17)}</button>
      </div>
      <small class="language-caption">${caption}</small>
      <nav id="language-pages" class="segments" aria-label="언어와 문화 관찰">
        ${Object.entries(pages).map(([id,label])=>`<button data-language="${id}">${label}</button>`).join('')}
      </nav>`:`<h3>언어와 문화 꺼짐</h3>${note('새 세계를 만들 때 언어와 문화를 켜면 주민들이 서로 주고받은 말과 기술을 관찰할 수 있습니다.')}`}
    <button id="language-report">${icon('ChartNoAxesCombined',15)}언어 실험 · 대화와 전승 ${arrow}</button>
    <div id="language-content"></div>
  </section>`
}

function moment(w:World,e:CultureEvent){
  const [to,from]=e.actors,word=e.word?w.culture.words[e.word-1]:null
  const subject=(id:number)=>`<button data-speaker="${id}" ${e.practice?'data-skills="true"':''} class="language-face" title="${personName(w,id)}의 ${e.practice?'기술':'어휘'}">${portrait(id)}${personName(w,id)}</button>`
  const token=word?`<button class="spoken-word" data-word="${word.id}" title="낱말의 계보">
      <b>${safe(word.form)}</b>
      <small>${glyph(word.concept,15)}${conceptLabels[word.concept]}</small>
    </button>`:`<div class="spoken-skill">${icon('Hammer',21)}<b>${e.practice?practiceLabels[e.practice]:cultureLabels[e.kind]}</b></div>`
  return `<div class="spoken">
    <small>${e.context?contextLabels[e.context]:e.practice?'생활 기술':'낱말'} · ${stamp(e.tick)}</small>
    <div class="language-scene">${from?subject(from)+arrow:''}${token}${arrow}${subject(to)}</div>
    <button data-utterance="${e.event}" class="language-result">
      <span><b>${cultureLabels[e.kind]}</b> ${safe(e.result)}</span>${arrow}
    </button>
  </div>`
}
function dialogue(w:World,focus:number|null){
  const c=w.culture,counts=c.counts
  const latest=c.events.find(e=>e.event===focus&&e.tick===w.tick)??c.events.at(-1)
  refresh('latest-speech',String(latest?.event),()=>latest?moment(w,latest):
    note(w.social.options.information?'주민들이 주변을 탐색하고 있습니다. 다음 대화를 눌러 처음 말을 주고받는 순간을 찾아보세요.':'주민들이 처음 낱말을 지으면 여기에 나타납니다.'))
  refresh('language-totals',[c.words.length,c.heard,c.understood,c.expired,counts.borrow,counts.teach,counts.shift,counts.mutate,c.full].join('-'),()=>
    summary(['낱말 누계',c.words.length],['들은 말',c.heard],['이해율',rate(c.understood,c.heard)])+
    summary(['차용',counts.borrow],['세대 전승',counts.teach],['발음·뜻 변화',counts.mutate+counts.shift])+
    note(`알아들은 말 ${num(c.understood)}건, 이해하지 못한 말 ${num(c.heard-c.understood)}건입니다. 전달되지 않은 말 ${num(c.expired)}건은 제외합니다.`)+
    (c.full?note('낱말 기록 한도에 도달해 새 낱말을 추가할 수 없습니다.'):''))
  refresh('recent-speech',String(c.events.at(-1)?.event),()=>speechList(w,c.events))
}

function chooseSpeaker(w:World,p:Resident){
  const select=byId<HTMLSelectElement>('speaker-select')
  refresh('speaker-select',String(w.residents.length),()=>w.residents.map(q=>
    `<option value="${q.id}">${safe(q.name)} #${q.id} · ${q.life.generation}세대</option>`).join(''))
  select.value=String(p.id)
  refresh('speaker-photo',String(p.id),()=>portrait(p.id))
  byId('speaker-person').dataset.person=String(p.id)
}

function lexicon(w:World,p:Resident){
  chooseSpeaker(w,p)
  const s=speaker(w,p.id)
  refresh('speaker-words',[p.id,!!p.health,s.spoken,s.heard,s.understood,JSON.stringify(s.lexicon)].join('-'),()=>
    (!p.health?note('사망할 때 남긴 어휘입니다.'):'')+
    summary(['한 말',s.spoken],['들은 말',s.heard],['이해율',rate(s.understood,s.heard)])+
    `<h3>${icon('BookMarked',16)}개인 어휘 · ${s.lexicon.length}개</h3>`+
    (s.lexicon.length?s.lexicon.map(a=>wordRow(w,a)).join('')+note('낱말을 누르면 이 말을 지은 주민과 이전 발음, 뜻의 변화를 볼 수 있습니다.'):
    note('아직 기억하는 낱말이 없습니다.')))
  refresh('speaker-history',p.id+'-'+w.culture.events.at(-1)?.event,()=>speechList(w,w.culture.events.filter(e=>e.actors.includes(p.id))))
}

// Count living speakers in one pass. Every person contributes at most one
// form per concept. Groups and map colors refer to the same word identities.
function dialects(w:World,concept:Concept,overlay:boolean){
  byId('concepts').querySelectorAll<HTMLButtonElement>('[data-concept]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.concept===concept)))
  const totals=new Map<number,number>()
  const local=new Map<number,Map<number,number>>()
  let alive=0,known=0
  for(const p of w.residents){
    if(!p.health)continue
    alive++
    const entry=speaker(w,p.id).lexicon.find(s=>s.concept===concept)
    if(!entry)continue
    known++
    const key=entry.word
    totals.set(key,(totals.get(key)??0)+1)
    const group=p.group??0
    if(!local.has(group))local.set(group,new Map())
    const vocab=local.get(group)!
    vocab.set(key,(vocab.get(key)??0)+1)
  }
  const ranking=(t:Map<number,number>)=>[...t].sort((a,b)=>b[1]-a[1]||a[0]-b[0])
  refresh('dialect-words',[concept,overlay,alive,...totals].join('-'),()=>
    `<h3>${conceptLabels[concept]} · ${totals.size}가지 말</h3>
      <small>생존자 ${alive}명 중 ${known}명이 표현을 알고 있습니다.</small>`+
    (known?`<div class="language-scroll">${ranking(totals).map(([id,n])=>
      `<button class="language-bar" data-word="${id}">${dot(id)}<span>${safe(w.culture.words[id-1].form)}</span>
        <span class="track"><span style="width:${100*n/known}%;background:${dialectColor(id)}"></span></span>${n}명</button>`).join('')}</div>`+
      note((overlay?'지도 색은 여기 표시된 낱말과 같습니다.':'지도 표시를 켜면 주민의 낱말을 색으로 볼 수 있습니다.')+' 발음이 같아도 따로 생긴 말은 나눠 셉니다.'):
      note('다른 뜻을 선택해 보세요.')))
  const groups=w.civic.groups.filter(g=>g.ended===null)
  refresh('dialect-groups',concept+'-'+JSON.stringify(groups.map(g=>[g.id,g.members.length,...local.get(g.id)??[]])),()=>
    `<h3>${icon('Flag',16)}집단별 어휘</h3>`+
    (groups.length?groups.map(g=>{
      const entries=ranking(local.get(g.id)??new Map())
      return `<div class="language-group"><button data-group="${g.id}">${banner(g.id,23)}${safe(g.name)} · ${g.members.length}명${arrow}</button>
        <div class="language-people">${entries.map(([id,n])=>`<button data-word="${id}">${dot(id)}${safe(w.culture.words[id-1].form)} ${n}명</button>`).join('')||'<small>아직 부르는 말이 없습니다.</small>'}</div></div>`
    }).join('')+note('현재 소속된 주민의 말만 집단별로 표시합니다. 이웃이나 가족에게서 배운 말은 집단 경계를 넘을 수 있습니다.'):
    note('현재 활동 중인 집단이 없습니다.')))
}

function practice(w:World,t:Practice){
  const status=t.learned===null?'익히는 중':t.level===100?'관습':'습득'
  const teacher=t.learned===null?t.mentor:t.from
  const source=teacher?`<button data-speaker="${teacher}" data-skills="true">${personName(w,teacher)}의 시범 ${arrow}</button>`:t.learned===null?'직접 연습':'스스로 발견'
  return `<div class="language-practice">
    <div>${sprite(t.skill==='store'?'house':t.skill,18)}${practiceLabels[t.skill]}<b>${status}</b></div>
    <div class="language-level"><span class="track"><span style="width:${t.level}%"></span></span>${t.level}점</div>
    <small>${source} · 시범 관찰 ${num(t.seen??0)}회 · 성공 ${num(t.uses)}회</small>
    <small>최근 ${stamp(t.last)}</small></div>`
}
function practices(w:World,p:Resident){
  chooseSpeaker(w,p)
  const c=w.culture,s=speaker(w,p.id)
  refresh('speaker-skills',[p.id,!!p.health,JSON.stringify(s.practices)].join('-'),()=>
    `<h3>${icon('Hammer',16)}${personName(w,p.id)}의 생활 기술${!p.health?' · 생전':''}</h3>`+
    (!c.options.imitation?note('이 세계는 기술 발견과 모방이 꺼져 있습니다.'):
      s.practices.length?s.practices.map(t=>practice(w,t)).join('')+
      note('시범만 보아서는 59점까지입니다. 직접 성공해 60점에 도달하면 기술을 익힙니다. 30일 이상 쓰지 않으면 잊을 수 있습니다.'):
      note('아직 관찰하거나 연습한 기술이 없습니다.')))
  const list=w.residents.filter(q=>q.health).flatMap(q=>speaker(w,q.id).practices.filter(t=>t.learned!==null))
  const k=c.counts
  const stats=(Object.keys(practiceLabels) as PracticeKey[]).map(key=>{
    const same=list.filter(t=>t.skill===key)
    return [key,same.length,same.filter(t=>t.level===100).length] as const
  })
  refresh('island-skills',[k.discover,k.imitate,k.custom,k.forget,...stats].join('-'),()=>
    `<h3>${icon('Users',16)}섬의 기술 보유자</h3>`+
    stats.map(([key,n,m])=>`<div class="language-count">${practiceLabels[key]}<b>${n}명 · 관습 ${m}명</b></div>`).join('')+
    summary(['발견',k.discover],['모방',k.imitate],['망각',k.forget])+
    note('보유자는 현재 살아 있는 주민입니다. 발견·모방·망각은 섬 전체의 누계입니다.'))
  refresh('practice-history',String(c.events.at(-1)?.event),()=>speechList(w,c.events.filter(e=>e.practice)))
}

export function showLanguage(w:World,p:Resident,page:LanguagePage,overlay:boolean,concept:Concept,focus:number|null){
  if(!byId('language-view'))setup(w)
  if(!w.culture.options.language)return
  byId('language-overlay').setAttribute('aria-pressed',String(overlay))
  const el=byId('language-content')
  if(el.dataset.page!==page){
    el.dataset.page=page
    el.innerHTML=templates[page]
    byId('language-pages').querySelectorAll<HTMLButtonElement>('[data-language]').forEach(btn=>
      btn.setAttribute('aria-pressed',String(btn.dataset.language===page)))
  }
  if(page==='dialogue')dialogue(w,focus)
  if(page==='lexicon')lexicon(w,p)
  if(page==='dialects')dialects(w,concept,overlay)
  if(page==='practices')practices(w,p)
}
