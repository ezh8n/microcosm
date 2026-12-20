import { calendar } from '../engine/clock.ts'
import type { Animal } from '../engine/fauna.ts'
import type { World } from '../engine/types.ts'
import { byId, icon, safe } from './shell.ts'
import { sprite } from './art.ts'

const meters=[
  ['health','체력','heart'],['hunger','허기','food'],['thirst','갈증','water'],['fatigue','피로','moon'],
] as const
const traits={friendly:'친화성',aggression:'공격성',caution:'경계심',curiosity:'호기심'}
const looks=sprite('bear',37)
const stamp=(tick:number)=>{
  const c=calendar(tick)
  return `${c.year}년 ${c.season} ${c.day}일 · ${c.time}`
}
const gender=(a:Animal)=>a.sex==='male'?'수컷':'암컷'
const animal=(w:World,id:number)=>w.fauna.animals[id-1]
const name=(a:Animal)=>safe(a.name)
function put(id:string,value:string){
  const el=byId(id)
  if(el.textContent!==value) el.textContent=value
}
function keyed(id:string,key:string,draw:()=>string) {
  const el=byId(id)
  if(el.dataset.key!==key) {
    el.dataset.key=key
    el.innerHTML=draw()
  }
}
function link(a:Animal) {
  return `<button class="animal-kin" data-animal="${a.id}">${looks}${name(a)}${a.health?'':' · 사망'}${icon('ChevronRight',14)}</button>`
}
export function setupAnimals(w:World){
  const {wildlife,experiment}=w.nature
  byId('nature-top').innerHTML=`<div id="animal-summary" class="climate-card">
    ${sprite('bear',44)}
    <div><b id="animal-count"></b><small id="animal-demography"></small></div>
    </div>
    <button class="primary" data-until="encounter">${icon('FastForward',16)}다음 조우 · 최대 1년</button>
    ${experiment && wildlife?`<div class="nature-lab animal-lab">
      <b>${icon('FlaskConical',16)}실험 모드</b>
      <button id="pick-bear">${icon('Crosshair',15)}곰 추가</button>
    </div>`:''}`
  byId('nature-content').innerHTML=`<h3>${icon('Eye',16)}곰 목록</h3>
    <div id="animal-directory"></div>
    <h3>${icon('Shield',16)}곰과 주민</h3>
    <div class="stat"><span>조우 · 공격</span><b id="encounters"></b></div>
    <div class="stat"><span>방어 · 동행</span><b id="animal-defense"></b></div>
    <div class="stat"><span>빼앗긴 열매</span><b id="raided"></b></div>
    <small>이 섬에서 일어난 누적 횟수와 수량입니다.</small>`
}

function list(w:World) {
  const {animals,counts}=w.fauna
  const living=animals.filter(a=>a.health).length
  if (!byId('animal-summary')) setupAnimals(w)
  put('animal-count',w.nature.wildlife?'곰 '+living+'마리':'야생동물 꺼짐')
  put('animal-demography','출생 '+counts.births+' · 사망 '+counts.deaths)
  byId('nature-top').querySelector<HTMLButtonElement>('[data-until]')!.disabled=!living
  put('encounters',counts.encounters+'회 · '+counts.attacks+'회')
  put('animal-defense',counts.defenses+'회 · '+counts.escorted+'회')
  put('raided',counts.stolen+'개')
  // Keep live buttons stable while their positions and actions change.
  keyed('animal-directory',animals.length+'-'+living,()=>{
    if (!animals.length) return '<p class="quiet">이 섬에는 관찰할 곰이 없습니다.</p>'
    return [...animals].sort((a,b)=>Number(!a.health)-Number(!b.health)).map(a=>
      `<button data-animal="${a.id}" class="animal-row ${a.health?'':'animal-lost'}">
        ${looks}<span>${name(a)}<small id="animal-row-${a.id}"></small></span>${icon('ChevronRight',14)}
      </button>`).join('')
  })
  for(const a of animals) put('animal-row-'+a.id,gender(a)+' · '+a.age+'세 · '+a.action)
}

function detail(a:Animal){
  byId('nature-top').innerHTML=`<div id="animal-profile" class="profile" data-id="${a.id}">
    <div class="animal-portrait">${sprite('bear',48)}</div>
    <div><strong id="animal-name">${name(a)}</strong><small id="animal-age"></small></div>
    <button id="animal-locate" title="지도로 이동">${icon('MapPin',15)}<span id="animal-point"></span></button>
    </div>
    <div class="doing"><div>${icon('Footprints',16)}<b id="animal-action"></b></div><p id="animal-reason"></p></div>
    <div class="meters">${meters.map(([k,title,glyph])=>`<div class="meter ${k}">
      ${sprite(glyph,18)}${title}<div class="track"><div id="animal-bar-${k}"></div></div><b id="animal-${k}"></b></div>`).join('')}</div>
    <div class="row actions">
      <button class="primary" id="animal-follow">${icon('LocateFixed',16)}<span></span></button>
      <button id="animal-list">${icon('List',16)}목록</button>
    </div>`
  byId('nature-content').innerHTML=`
    <div class="stat"><span>활동 영역</span><b>거점에서 ${a.range}칸</b></div>
    <button id="animal-den" data-place="${a.den.x},${a.den.y}">${icon('MapPin',15)}거점 · ${a.den.x}, ${a.den.y}${icon('ChevronRight',14)}</button>
    <div class="stat"><span>감각 범위</span><b>${a.sense}칸</b></div>
    <div class="stat"><span>이동 속도</span><b>8틱에 ${a.speed}칸</b></div>
    <div class="stat"><span>먹이</span><b>${a.diet.map(k=>k==='food'?'열매':'물').join(' · ')}</b></div>
    <h3>${icon('Network',16)}혈통과 유전 <span>${a.generation}세대</span></h3>
    <div class="response-counts">${Object.entries(traits).map(([k,l])=>`<span>${l}<b>${Math.round(a.traits[k as keyof typeof traits])}</b></span>`).join('')}</div>
    <div id="animal-family"></div>
    <h3>${icon('Users',16)}사람과 동물에 대한 신뢰</h3>
    <div id="animal-bonds"></div>
    <h3>${icon('BookOpen',16)}기억</h3>
    <div id="animal-memories"></div>`
}
function relations(w:World,a:Animal) {
  keyed('animal-family',a.parents.concat(a.children).map(id=>id+'-'+!!animal(w,id).health).join('/'),()=>[
    ['부모',a.parents] as const,['새끼',a.children] as const,
  ].map(([title,ids])=>`<small>${title} · ${ids.length?ids.length+'마리':'기록 없음'}</small>`+
    ids.map(id=>link(animal(w,id))).join('')).join(''))
  const ties=(['humans','kin'] as const).flatMap(k=>a[k].map(b=>({...b,human:k==='humans'})))
    .sort((left,right)=>right.tick-left.tick)
  keyed('animal-bonds',ties.map(t=>[t.id,t.trust,t.human].join('-')).join('/'),()=>ties.map(t=>{
    const label=t.human ? safe(w.residents[t.id-1].name):name(animal(w,t.id))
    const value=Math.round(t.trust)
    return `<button class="animal-kin" data-${t.human?'person':'animal'}="${t.id}">
      ${t.human?icon('Eye',16):looks}${label}<b class="${value<0?'negative':'positive'}">${value>0?'+':''}${value}</b>${icon('ChevronRight',14)}</button>`
  }).join('')||'<p class="quiet">아직 관계가 없습니다.</p>')
  const events=new Set(w.events.map(e=>e.id))
  keyed('animal-memories',a.memories.map(m=>m.tick+'/'+(m.event&&events.has(m.event)?m.event:'')).join('-'),()=>
    [...a.memories].reverse().map(m=>{
      const target=m.event && events.has(m.event)?`data-event="${m.event}"`:`data-place="${m.x},${m.y}"`
      return `<button class="risk-note" ${target}><span><small>${stamp(m.tick)}</small>${safe(m.text)}</span>${icon('MapPin',15)}</button>`
    }).join('')||'<p class="quiet">아직 기억이 없습니다.</p>')
}

export function showAnimals(w:World,id:number|null,tracking:boolean){
  const a=id===null ? undefined:animal(w,id)
  if(!a) return list(w)
  if(byId('animal-profile')?.dataset.id!==String(id)) detail(a)
  put('animal-age',gender(a)+' · '+a.age+'세')
  put('animal-point',a.x+', '+a.y)
  put('animal-action',a.action)
  put('animal-reason',a.died===null ? a.reason:stamp(a.died)+' · '+(a.cause || a.reason))
  for(const [k] of meters){
    const v=Math.round(a[k])
    put('animal-'+k,String(v))
    byId('animal-bar-'+k).style.width=v+'%'
  }
  const follow=byId<HTMLButtonElement>('animal-follow')
  follow.disabled=!a.health
  follow.setAttribute('aria-pressed',String(tracking))
  follow.querySelector('span')!.textContent=tracking?'추적 중':'동물 추적'
  relations(w,a)
}
