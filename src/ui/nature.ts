import { calendar } from '../engine/clock.ts'
import { communityHistory, cooperation } from '../engine/community.ts'
import { hazardLabels, type Disaster, type Reaction } from '../engine/ecology.ts'
import type { Point, Resident, World } from '../engine/types.ts'
import { icon, byId, safe } from './shell.ts'
import { portrait, sprite } from './art.ts'
import { setupAnimals, showAnimals } from './animals.ts'
import { bindEcology, type EcologyData } from './ecology-study.ts'
import './ecology-study.css'

const studies=import.meta.glob<EcologyData>('../../docs/M4_5_RESULT*.json',{eager:true,import:'default'})
const study=studies['../../docs/M4_5_RESULTS.json']
export function openEcologyReport(modal:(title:string,html:string)=>void,dialog:HTMLDialogElement){
  if(!study) return
  modal('1,000명이 맞은 첫해','<div class="ecology-study"></div>')
  bindEcology(dialog.querySelector('.ecology-study')!,study)
}

const hazardIcon = {typhoon:'Wind',flood:'Waves',quake:'Mountain',drought:'Sun',fire:'Flame',cold:'Snowflake'} as const
const dangers = {...hazardLabels,bear:'곰'}
export const responses:Record<Reaction,string> = {
  flee:'피난',rescue:'구조',warn:'경고',defend:'방어',repair:'복구',migrate:'이주',shelter:'피난처 제공',assist:'물자 지원',
}
const overlays = {danger:'위험도',flood:'침수',memory:'위험 기억',escape:'피난 경로',habitat:'동물 서식지'} as const
export type Layer=keyof typeof overlays
export type NaturePage='hazards'|'memory'|'animals'
const stamp=(tick:number)=>{
  const c=calendar(tick)
  return `${c.year}년 ${c.season} ${c.day}일 · ${c.time}`
}
const coord=(p:Point)=>p.x+', '+p.y
const stage=(d:Disaster)=>d.recovered!==null?'회복 완료':d.ended!==null?'회복 중':'진행 중'
const quantities=(n:number)=>n.toLocaleString('ko-KR')+'개'
function scale(id:string,name:string,low:string,high:string) {
  return `<label>${name}<select id="${id}">
    <option value="0.5">${low} · 0.5배</option><option value="1" selected>보통 · 1배</option><option value="2">${high} · 2배</option>
  </select></label>`
}
export function natureSettings() {
  return `<fieldset class="social-options terrain-options">
    <legend>자연환경</legend>
    <label><input id="disasters" type="checkbox" checked>자연재해 발생</label>
    ${scale('frequency','재해 빈도','드물게','자주')}
    ${scale('intensity','재해 강도','약하게','강하게')}
    ${scale('recovery','자원 회복','느리게','빠르게')}
    <label><input id="experiment" type="checkbox">실험 모드</label>
    <small>지도에서 재해를 일으키거나 동물을 추가할 위치를 고를 수 있습니다.</small>
  </fieldset>
  <fieldset class="social-options terrain-options">
    <legend>야생동물</legend>
    <label><input id="wildlife" type="checkbox" checked>야생동물 활성화</label>
    <label>${sprite('bear',19)}초기 곰 수<input id="bears" type="number" min="0" max="40" required value="6"></label>
    <label>${sprite('dog',19)}초기 들개 수<input id="dogs" type="number" min="0" max="50" required value="18"></label>
    <label><input id="taming" type="checkbox" checked>길들이기</label>
    <small>서로 신뢰하는 주민과 들개가 반려 관계를 맺을 수 있습니다.</small>
    <label><input id="domestication" type="checkbox" checked>가축화</label>
    <small>개가 부모의 성향을 물려받아 세대를 거치며 무리의 특성이 달라질 수 있습니다.</small>
  </fieldset>`
}
export function natureOptions(){
  return {
    disasters:byId<HTMLInputElement>('disasters').checked,
    frequency:Number(byId<HTMLSelectElement>('frequency').value),
    intensity:Number(byId<HTMLSelectElement>('intensity').value),
    recovery:Number(byId<HTMLSelectElement>('recovery').value),
    experiment:byId<HTMLInputElement>('experiment').checked,
    wildlife:byId<HTMLInputElement>('wildlife').checked,
    bears:byId<HTMLInputElement>('wildlife').checked?byId<HTMLInputElement>('bears').valueAsNumber:0,
    dogs:byId<HTMLInputElement>('wildlife').checked?byId<HTMLInputElement>('dogs').valueAsNumber:0,
    taming:byId<HTMLInputElement>('taming').checked,
    domestication:byId<HTMLInputElement>('domestication').checked,
  }
}
function text(id:string,s:string) {
  const el=byId(id)
  if(el.textContent!==s) el.textContent=s
}
function update(id:string,key:string,render:()=>string) {
  const el=byId(id)
  if (el.dataset.key===key) return
  el.dataset.key=key
  el.innerHTML=render()
}
export function updateAlert(w:World) {
  const last=w.env.incidents.findLast(d=>d.ended===null)
  const button=byId('weather-alert')
  button.hidden=!last
  if(!last) return
  button.dataset.incident=String(last.id)
  update('weather-alert',String(last.id)+'-'+last.kind,()=>icon(hazardIcon[last.kind],16)+hazardLabels[last.kind]+' 발생 · 현장 보기')
}

function experiments(w:World) {
  return w.nature.experiment ? `<div class="nature-lab"><b>${icon('FlaskConical',15)}실험 모드</b>
    <div class="row"><select id="incident-kind" aria-label="재해 종류">${Object.entries(hazardLabels).map(([k,l])=>
      `<option value="${k}">${l}</option>`).join('')}</select>
      <button id="pick-incident">${icon('Crosshair',15)}위치 선택</button></div></div>`:''
}
function setup(w:World,page:NaturePage) {
  byId('body').innerHTML=`<section id="nature-view" data-page="${page}">
    <nav class="segments" aria-label="자연환경">
      <button data-nature="hazards">재해</button><button data-nature="memory">주민 대응</button>
      <button data-nature="animals">동물</button>
    </nav>
    <div id="nature-top"></div>
    <h3>${icon('Layers3',16)}지도 표시</h3>
    <div class="layer-switches">${Object.entries(overlays).map(([k,v])=>
      `<button data-layer="${k}"><span></span>${v}</button>`).join('')}</div>
    <div id="nature-content"></div>
  </section>`
  byId('nature-view').querySelectorAll<HTMLButtonElement>('[data-nature]').forEach(b=>b.setAttribute('aria-pressed',String(page===b.dataset.nature)))
  if (page==='animals') setupAnimals(w)
  else if(page==='hazards'){
    const {disasters,frequency,intensity,recovery}=w.nature
    byId('nature-top').innerHTML=`
      <div class="climate-card">
        <span>${sprite('island',46)}</span>
        <div><b id="now-climate"></b><small id="soil"></small></div>
      </div>
      <button class="primary" data-until="disaster" ${disasters?'':'disabled'}>${icon('FastForward',16)}
      ${disasters?'다음 재해 · 최대 1년':'자연 발생 꺼짐'}</button>
      ${study?`<button id="ecology-report">${icon('ChartNoAxesCombined',16)}1,000명 실험 · 생태계 비교 ${icon('ChevronRight',15)}</button>`:''}
      ${experiments(w)}`
    byId('nature-content').innerHTML=`<h3>${icon('TriangleAlert',16)}재해 기록 <span id="incident-count"></span></h3>
      <div id="incidents"></div>
      <h3>${icon('House',16)}오두막과 식량</h3>
      <div class="stat"><span>손상 · 붕괴</span><b id="condition"></b></div>
      <div class="stat"><span>잃은 열매 · 비축분</span><b id="food-loss"></b></div>
      <small>재해에 따른 누적 손실입니다.</small>
      <h3>${icon('Trees',16)}자연환경 설정</h3>
      <small>발생 ${disasters?frequency+'배':'꺼짐'} · 강도 ${intensity}배 · 회복 ${recovery}배</small>
      ${w.nature.experiment?'':'<p class="quiet">새 세계에서 실험 모드를 켜면 재해 종류와 위치를 고를 수 있습니다.</p>'}`
  }else{
    byId('nature-top').innerHTML=`<div id="risk-profile"></div>
      <div class="trait-strip"><span>공포<b id="fear"></b></span><span>추위<b id="cold"></b></span><span>부상<b id="injury"></b></span></div>
      <p id="risk-reason"></p>`
    byId('nature-content').innerHTML=`<h3>${icon('BookOpen',16)}위험 기억</h3><div id="scars"></div>
      <h3>${icon('Shield',16)}함께 대처한 기록</h3><div id="joint-actions"></div>
      <h3>${icon('Shield',16)}섬 전체의 대응</h3>
      <div class="response-counts">${Object.entries(responses).map(([k,l])=>`<span>${l}<b id="response-${k}"></b></span>`).join('')}</div>
      <div id="response-list"></div>`
  }
  byId('body').scrollTop=0
}

export function showNature(w:World,p:Resident,page:NaturePage,layers:Set<Layer>,animal:number|null,tracking:boolean) {
  if(byId('nature-view')?.dataset.page!==page) setup(w,page)
  for(const b of byId('nature-view').querySelectorAll<HTMLButtonElement>('[data-layer]')){
    b.setAttribute('aria-pressed',String(layers.has(b.dataset.layer as Layer)))
  }
  if(page==='animals') return showAnimals(w,animal,tracking)
  if(page==='hazards'){
    const {incidents,moisture,losses,pantryLost}=w.env
    text('now-climate',w.weather+' · '+w.temperature+'°C')
    text('soil','토양 수분 '+Math.round(moisture)+'%')
    text('condition',w.houses.filter(h=>h.integrity && h.integrity<100).length+'채 · '+w.houses.filter(h=>h.integrity===0).length+'채')
    text('food-loss',quantities(losses.food)+' · '+quantities(pantryLost))
    text('incident-count','진행 '+incidents.filter(d=>d.ended===null).length+'건')
    update('incidents',incidents.map(d=>d.id+'-'+stage(d)).join('/'),()=>
      incidents.length ? [...incidents].reverse().map(d=>`<button data-incident="${d.id}" class="incident ${d.kind}">
        ${icon(hazardIcon[d.kind],20)}<span>${hazardLabels[d.kind]} · ${stage(d)}<small>${stamp(d.start)}</small></span>
        ${icon('ChevronRight',15)}</button>`).join('')
        : '<p class="quiet">기록된 재해가 없습니다.</p>')
    return
  }
  const s=p.safety
  update('risk-profile',String(p.id),()=>`<button class="risk-person" data-person="${p.id}">${portrait(p.id)}${safe(p.name)}${icon('ChevronRight',15)}</button>`)
  for(const key of ['fear','cold','injury'] as const) text(key,String(Math.round(s[key])))
  text('risk-reason',s.reason ? stamp(s.at)+' · '+(s.response?responses[s.response]:'최근 대응')+'\n'+s.reason : '아직 위험에 대응한 기록이 없습니다.')
  update('scars',p.id+'-'+s.scars.map(m=>m.tick+'-'+m.event).join('/'),()=>
    [...s.scars].reverse().map(m=>`<button class="risk-note" data-place="${coord(m)}">
      ${icon('MapPin',15)}<span>${dangers[m.kind]} · ${m.from?safe(w.residents[m.from-1].name)+'의 경고':'직접 경험'}
      <small>${stamp(m.tick)} · 위험 ${Math.round(m.severity)}</small></span></button>`).join('')||'<p class="quiet">위험한 장소를 기억하면 여기에 남습니다.</p>')
  for(const [key,value] of Object.entries(w.relief.counts)) text('response-'+key,String(value))
  update('joint-actions',p.id+'-'+w.relief.events.at(-1)?.event,()=>{
    const h=communityHistory(w,p.id)
    const recent=h.linked.filter(e=>e.actors.length>1||e.leader).slice(-3).reverse()
    return `<p class="quiet">최근 대응 ${w.relief.events.length}건 중 ${safe(p.name)}에게 도움이나 경고를 받은 주민 ${h.helped}명 · 대피할 때 뒤따른 주민 ${h.followers}명</p>`+
      recent.map(e=>{
        const other=e.leader===p.id?e.actors[0]:e.leader??e.actors.find(id=>id!==p.id)
        return `<button class="risk-note" data-response="${e.event}">${icon('Shield',15)}
          <span>${e.leader?'함께 대피':responses[e.kind]} · ${other?safe(w.residents[other-1].name):''}
          <small>${stamp(e.tick)} · ${dangers[e.danger]}</small></span>${icon('ChevronRight',15)}</button>`
      }).join('')
  })
  const recent=w.relief.events.slice(-12).reverse()
  update('response-list',String(recent[0]?.event),()=>recent.map(e=>`<button class="risk-note" data-response="${e.event}">
    ${icon('Shield',15)}<span>${safe(w.residents[e.actors[0]-1].name)} · ${responses[e.kind]}
    <small>${stamp(e.tick)} · ${dangers[e.danger]}</small></span>${icon('ChevronRight',15)}</button>`).join(''))
}

export function incidentDetails(w:World,d:Disaster) {
  const ticks=(d.ended??w.tick)-d.start
  const items=[['중심 · 반경',coord(d)+' · '+d.radius+'칸'],['강도',Math.round(d.strength)],
    ['지속 시간',ticks+'틱'],['피해 범위',d.affected+'칸'],['손상 · 붕괴',d.damaged+'채 · '+d.collapsed+'채'],
    ['열매 · 비축분 손실',quantities(d.lost.food)+' · '+quantities(d.pantry)],
    ['물 · 목재 손실',quantities(d.lost.water)+' · '+quantities(d.lost.wood)]]
  if(d.ended!==null) items.push(['회복에 걸린 시간',((d.recovered??w.tick)-d.ended)+'틱'+(d.recovered===null?' 경과':'')])
  const related=w.events.filter(e=>e.incident===d.id && e.actors.length).slice(-4).reverse()
  return `<p class="when">${stamp(d.start)} · ${stage(d)}</p>
    <h3>발생 원인</h3><p>${safe(d.cause)}</p>
    ${items.map(([k,v])=>`<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('')}
    <div class="event-actions">
      <button class="primary" id="goto">${icon('MapPin')}현장으로 이동</button>
      ${related.map(e=>`<button class="nature-related" data-event="${e.id}">${safe(e.text)}${icon('ChevronRight',14)}</button>`).join('')}
    </div>`
}
export function responseDetail(w:World,id:number){
  const e=w.relief.events.find(r=>r.event===id)
  if(!e) return
  const history=cooperation(w,e)
  const persons=e.leader?[...new Set([...e.actors,e.leader])]:e.actors
  const sign=(v:number)=>v>0?'+'+v:String(v)
  const incident=history.incident && w.env.incidents.find(d=>d.id===history.incident)
  return {event:e,html:`<p class="when">${stamp(e.tick)} · (${coord(e)})</p>
    <h3>${dangers[e.danger]} · ${responses[e.kind]}</h3><p>${safe(e.reason)}</p>
    ${history.effect?`<p>${safe(history.effect)}</p>`:''}
    ${history.recipient && history.trustChange!==null && history.moodChange!==null?
      `<p class="when">${safe(w.residents[history.recipient-1].name)}의 신뢰 ${sign(history.trustChange)} · 기분 ${sign(history.moodChange)}</p>`:''}
    <div class="event-actions">${persons.map(pid=>`<button data-person="${pid}">${icon('Eye')}${safe(w.residents[pid-1].name)} 관찰</button>`).join('')}
    ${incident?`<button data-incident="${incident.id}">${dangers[incident.kind]} 피해 보기</button>`:''}
    <button class="primary" id="goto">${icon('MapPin')}현장으로 이동</button></div>`}
}
