import type { Animal } from '../engine/fauna.ts'
import type { Resident, World } from '../engine/types.ts'
import { portrait, sprite } from './art.ts'
import { byId, icon, safe } from './shell.ts'

export const animalGlyph=(a:Animal)=>a.species==='bear'?'bear':a.owner?'pet':'dog'
export const animalType=(a:Animal)=>a.species==='bear'?'곰':a.owner?'반려견':'들개'

// Each side forms its own memories. An absent memory is different from a neutral score.
function trust(a:Animal,p:Resident) {
  const human=p.pets.find(b=>b.id===a.id)
  const dog=a.humans.find(b=>b.id===p.id)
  return `주민의 신뢰 ${human?Math.round(human.trust):'–'} · 개의 신뢰 ${dog?Math.round(dog.trust):'–'}`
}
const arrow=()=>icon('ChevronRight',14)
export function ownerCard(w:World,a:Animal) {
  if(a.species!=='dog') return
  const el=byId('animal-owner')
  const p=a.owner?w.residents[a.owner-1]:undefined
  const history=[a.former,a.birthHome].map((id,i)=>{
    if(!id || id===a.owner || (i && id===a.former)) return ''
    const q=w.residents[id-1]
    return `<button data-person="${id}">${i?'태어난 집':'이전 보호자'} · ${safe(q.name)}${q.health?'':' (사망)'}${arrow()}</button>`
  }).join('')
  const score=p?trust(a,p):''
  const key=[p?.id,p?.health===0,score,history].join('-')
  if(el.dataset.key===key) return
  el.dataset.key=key
  el.innerHTML=p?`<button data-person="${p.id}">${portrait(p.id)}
    <span>보호자 · ${safe(p.name)}${p.health?'':' (사망)'}<small>${score}</small></span>${arrow()}</button>`:
    `<small>${w.nature.taming?'보호자 없이 지내고 있습니다.':'이 세계는 길들이기를 껐습니다.'}</small>`
  if(history) el.insertAdjacentHTML('beforeend',history)
}

export function personPets(w:World,p:Resident) {
  const box=byId('person-pets')
  const latest=p.life.records.findLastIndex(r=>r.kind==='companion')
  box.hidden=!p.pets.length && latest<0
  if(box.hidden) return
  const contacts=p.pets.map(link=>w.fauna.animals[link.id-1])
    .reverse().sort((a,b)=>Number(b.owner===p.id)-Number(a.owner===p.id))
  const key=[p.id,latest,...contacts.map(a=>[a.id,a.owner,a.former,!a.health,trust(a,p)].join(','))].join('/')
  if(box.dataset.key===key) return
  box.dataset.key=key
  box.innerHTML=`<div class="pet-links">${contacts.map(a=>{
    const state=!a.health?'사망':a.owner===p.id?'내 반려견':a.former===p.id?'이전 반려견':animalType(a)
    return `<button data-animal="${a.id}">${sprite(animalGlyph(a),32)}
      <span>${safe(a.name)} · ${state}<small>${trust(a,p)}</small></span>${arrow()}</button>`
  }).join('')}</div>${latest<0?'':`<button data-life="${latest}">${icon('BookOpen',15)}최근 반려 기록 ${arrow()}</button>`}`
}
