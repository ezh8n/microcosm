import { calendar } from '../engine/clock.ts'
import type { Animal } from '../engine/fauna.ts'
import type { World } from '../engine/types.ts'
import { byId, icon, safe } from './shell.ts'
import { sprite } from './art.ts'
import { animalGlyph, animalType, ownerCard } from './pets.ts'

const meters=[
  ['health','체력','heart'],['hunger','허기','food'],['thirst','갈증','water'],['fatigue','피로','moon'],
] as const
const traits={friendly:'친화성',aggression:'공격성',caution:'경계심',curiosity:'호기심'}
const faces={bear:sprite('bear',37),dog:sprite('dog',35),pet:sprite('pet',35)}
const face=(a:Animal)=>faces[animalGlyph(a)]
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
  return `<button class="animal-kin" data-animal="${a.id}">${face(a)}${name(a)}${a.health?'':' · 사망'}${icon('ChevronRight',14)}</button>`
}
export function setupAnimals(w:World){
  const {wildlife,experiment}=w.nature
  byId('nature-top').innerHTML=`<div id="animal-summary" class="climate-card">
    ${sprite('pet',42)}
    <div><b id="animal-count"></b><small id="animal-demography"></small></div>
    </div>
    <div class="row animal-skip">
      <button class="primary" data-until="encounter" title="다음 곰과의 조우까지 최대 1년">${icon('FastForward',16)}다음 조우</button>
      <button class="primary" data-until="bond" title="다음 반려 관계까지 최대 1년">${icon('FastForward',16)}다음 인연</button>
    </div>
    <small class="animal-caption">곰과의 조우 또는 반려 관계까지 최대 1년 진행</small>
    ${experiment && wildlife?`<div class="nature-lab animal-lab">
      <b>${icon('FlaskConical',16)}실험 모드</b>
      <button id="pick-bear">${sprite('bear',18)}곰 추가</button>
      <button id="pick-dog">${sprite('dog',18)}들개 추가</button>
    </div>`:''}`
  byId('nature-content').innerHTML=`<h3>${icon('Eye',16)}동물 목록
    <select id="animal-filter" aria-label="동물 종류"><option value="">전체</option>
      <option value="bear">곰</option><option value="dog">들개</option><option value="pet">반려견</option>
    </select></h3>
    <div id="animal-directory"></div>
    <h3>${sprite('pet',19)}개와 주민</h3>
    <div class="stat"><span>반려 관계 · 재입양</span><b id="pet-bonds"></b></div>
    <div class="stat"><span>위험 경고 · 보호</span><b id="pet-guards"></b></div>
    <div class="stat"><span>놀이 · 먹이 찾기 도움</span><b id="pet-play"></b></div>
    <div class="stat"><span>반려견이 먹은 열매 · 물</span><b id="pet-food"></b></div>
    <div class="stat"><span>개에게 준 열매 · 물</span><b id="pet-gifts"></b></div>
    <h3>${icon('Network',16)}세대별 친화성<span>${w.nature.domestication?'유전 켜짐':'유전 꺼짐'}</span></h3>
    <div id="pet-traits"></div>
    <small>세대별로 태어난 개의 타고난 친화성 평균입니다. 주민과 지내며 쌓은 신뢰는 물려받지 않습니다.</small>
    <h3>${icon('Shield',16)}곰과 주민</h3>
    <div class="stat"><span>조우 · 공격</span><b id="encounters"></b></div>
    <div class="stat"><span>방어 · 동행</span><b id="animal-defense"></b></div>
    <div class="stat"><span>빼앗긴 열매</span><b id="raided"></b></div>
    <small>이 섬에서 일어난 누적 횟수와 수량입니다.</small>`
}

function list(w:World) {
  const {animals,counts}=w.fauna
  const living=animals.filter(a=>a.health)
  const dogs=living.filter(a=>a.species==='dog')
  const pets=dogs.filter(a=>a.owner).length
  const bears=living.length-dogs.length
  if (!byId('animal-summary')) setupAnimals(w)
  put('animal-count',w.nature.wildlife?`곰 ${bears}마리 · 들개 ${dogs.length-pets}마리`:'야생동물 꺼짐')
  put('animal-demography',`반려견 ${pets}마리 · 출생 ${counts.births} · 사망 ${counts.deaths}`)
  byId('nature-top').querySelector<HTMLButtonElement>('[data-until="encounter"]')!.disabled=!bears
  byId('nature-top').querySelector<HTMLButtonElement>('[data-until="bond"]')!.disabled=!dogs.length||!w.nature.taming
  put('pet-bonds',counts.bonds+'회 · '+counts.adopted+'회')
  put('pet-guards',counts.dogWarnings+'회 · '+counts.dogGuards+'회')
  put('pet-play',counts.play+'회 · '+counts.hunts+'회')
  put('pet-food',counts.petFood+'개 · '+counts.petWater+'개')
  put('pet-gifts',counts.dogFood+'개 · '+counts.dogWater+'개')
  keyed('pet-traits',String(animals.length),()=>{
    const generations=new Map<number,number[]>()
    for(const a of animals) if(a.species==='dog'){
      if(!generations.has(a.generation)) generations.set(a.generation,[])
      generations.get(a.generation)!.push(a.traits.friendly)
    }
    return [...generations].map(([g,values])=>{
      const mean=Math.round(values.reduce((s,n)=>s+n,0)/values.length)
      return `<div class="trait-row">${g}세대 · ${values.length}마리<div class="track"><div style="width:${mean}%"></div></div><b>${mean}</b></div>`
    }).join('')||'<p class="quiet">개의 혈통 기록이 없습니다.</p>'
  })
  put('encounters',counts.encounters+'회 · '+counts.attacks+'회')
  put('animal-defense',counts.defenses+'회 · '+counts.escorted+'회')
  put('raided',counts.stolen+'개')
  // Keep live buttons stable while their positions and actions change.
  const filter=byId<HTMLSelectElement>('animal-filter')
  filter.onchange=()=>list(w)
  const rows=animals.filter(a=>!filter.value||animalGlyph(a)===filter.value)
  keyed('animal-directory',filter.value+rows.map(a=>[a.id,!!a.health,a.owner].join(':')).join('/'),()=>{
    if (!rows.length) return '<p class="quiet">해당하는 동물이 없습니다.</p>'
    return rows.sort((a,b)=>Number(!a.health)-Number(!b.health)).map(a=>
      `<button data-animal="${a.id}" class="animal-row ${a.health?'':'animal-lost'}">
        ${face(a)}<span>${name(a)}<small id="animal-row-${a.id}"></small></span>${icon('ChevronRight',14)}
      </button>`).join('')
  })
  for(const a of rows) put('animal-row-'+a.id,(a.species==='dog'?animalType(a)+' · ':'')+gender(a)+' · '+a.age+'세 · '+a.action)
}

function detail(a:Animal){
  byId('nature-top').innerHTML=`<div id="animal-profile" class="profile" data-id="${a.id}">
    <div id="animal-face" class="animal-portrait"></div>
    <div><strong id="animal-name">${name(a)}</strong><small id="animal-age"></small></div>
    <button id="animal-locate" title="지도로 이동">${icon('MapPin',15)}<span id="animal-point"></span></button>
    </div>
    ${a.species==='dog'?'<div class="companions" id="animal-owner"></div>':''}
    <div class="doing"><div>${icon('Footprints',16)}<b id="animal-action"></b></div><p id="animal-reason"></p></div>
    <div class="meters">${meters.map(([k,title,glyph])=>`<div class="meter ${k}">
      ${sprite(glyph,18)}${title}<div class="track"><div id="animal-bar-${k}"></div></div><b id="animal-${k}"></b></div>`).join('')}</div>
    <div class="row actions">
      <button class="primary" id="animal-follow">${icon('LocateFixed',16)}<span></span></button>
      <button id="animal-list">${icon('List',16)}목록</button>
    </div>`
  byId('nature-content').innerHTML=`
    <div class="stat"><span>활동 영역</span><b>거점에서 ${a.range}칸</b></div>
    <button id="animal-den">${icon('MapPin',15)}<span></span>${icon('ChevronRight',14)}</button>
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
  keyed('animal-family',a.parents.concat(a.children).map(id=>[id,!!animal(w,id).health,animal(w,id).owner].join('-')).join('/'),()=>[
    ['부모',a.parents] as const,['새끼',a.children] as const,
  ].map(([title,ids])=>`<small>${title} · ${ids.length?ids.length+'마리':'기록 없음'}</small>`+
    ids.map(id=>link(animal(w,id))).join('')).join(''))
  const ties=(['humans','kin'] as const).flatMap(k=>a[k].map(b=>({...b,human:k==='humans'})))
    .sort((left,right)=>right.tick-left.tick)
  keyed('animal-bonds',ties.map(t=>[t.id,t.trust,t.human].join('-')).join('/'),()=>ties.map(t=>{
    const label=t.human ? safe(w.residents[t.id-1].name):name(animal(w,t.id))
    const value=Math.round(t.trust)
    return `<button class="animal-kin" data-${t.human?'person':'animal'}="${t.id}">
      ${t.human?icon('Eye',16):face(animal(w,t.id))}${label}<b class="${value<0?'negative':'positive'}">${value>0?'+':''}${value}</b>${icon('ChevronRight',14)}</button>`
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
  keyed('animal-face',animalGlyph(a),()=>sprite(animalGlyph(a),48))
  put('animal-age',(a.species==='dog'?animalType(a)+' · ':'')+gender(a)+' · '+a.age+'세')
  ownerCard(w,a)
  const den=byId('animal-den')
  den.dataset.place=a.den.x+','+a.den.y
  den.querySelector('span')!.textContent='거점 · '+a.den.x+', '+a.den.y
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
