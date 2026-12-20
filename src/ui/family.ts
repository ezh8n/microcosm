import { calendar } from '../engine/clock.ts'
import type { LifeEntry, LifeKind, Resident, World } from '../engine/types.ts'
import { byId, button, icon, safe } from './shell.ts'
import { portrait, sprite } from './art.ts'

export type FamilyPage = 'tree' | 'life'
const person = (w: World, id: number) => w.residents[id-1]
const stamp = (tick:number) => {
  const {year,season,day} = calendar(tick)
  return `${year}년 ${season} ${day}일`
}
const age = (p: Resident) => (p.health ? '' : '향년 ') + p.age + '세'
const status = (p: Resident) => p.health ? (p.age < 18 ? '미성년' : '성인') : '사망'
const kind: Record<LifeKind,string> = {
  arrival:'첫 기록', partner:'동반자', birth:'탄생', child:'자녀 출생', care:'돌봄',
  learn:'배움', adult:'성인', loss:'사별', death:'사망', home:'정착', companion:'반려 동물',
}
const cause = { thirst:'갈증', hunger:'굶주림', age:'노쇠', unknown:'미상', disaster:'자연재해', bear:'곰' }

// Count each descendant only once, even when both parents share an ancestor.
function descendants(w: World, roots: Set<number>) {
  const seen = new Set(roots)
  const queue = [...roots]
  for (const id of queue) {
    for (const child of person(w,id).life.children) {
      if (seen.has(child)) continue
      seen.add(child)
      queue.push(child)
    }
  }
  return queue.slice(roots.size).map(id=>person(w,id))
}

function relative(p:Resident, label:string, active=false) {
  const attrs = active ? `data-person="${p.id}"` : `data-kin="${p.id}"`
  return `<button ${attrs} class="relative${p.health ? '' : ' departed'}${active ? ' chosen' : ''}"
    aria-label="${label} ${safe(p.name)} · ${age(p)} · ${status(p)}">
    ${portrait(p.id)}<b>${safe(p.name)}</b><small>${p.health ? age(p) : '사망'}</small>
  </button>`
}

function inheritance(w:World, p:Resident) {
  const {parents} = p.life
  if (!parents.length) return ''
  const trio = [...parents.map(id=>person(w,id)),p]
  const traits = {reciprocity:'호혜성', caution:'경계심', risk:'위험 선호'}
  return `<table class="inherited" aria-label="부모와 자녀의 성격 비교">
    <thead><tr><th>성격</th>${trio.map(q=>`<th>${safe(q.name)}</th>`).join('')}</tr></thead>
    <tbody>${(Object.keys(traits) as (keyof typeof traits)[]).map(key=>`<tr>
      <td>${traits[key]}</td>${trio.map(q=>`<td>${q.mind.traits[key]}</td>`).join('')}
    </tr>`).join('')}</tbody>
  </table>`
}

function tree(w:World, p:Resident) {
  const {parents,children,partner} = p.life
  const heirs = descendants(w,new Set([p.id]))
  // A new partner need not be the other parent. Only draw direct descent lines.
  return `<div class="pedigree" aria-label="가계도">
    ${parents.length ? `<div class="branches parents">
      ${parents.map(id=>relative(person(w,id),'부모')).join('')}
    </div>` : `<small class="first-gen">${sprite('leaf',15)}섬의 첫 세대</small>`}
    <div class="subject">${relative(p,'선택한 주민',true)}</div>
    ${children.length ? `<div class="branches children">
      ${children.slice(0,4).map(id=>relative(person(w,id),'자녀')).join('')}
    </div>` : ''}
  </div>
  ${partner ? `<button data-kin="${partner}" class="kin-row">
    ${sprite('heart',16)}동반자 ${portrait(partner)}<b>${safe(person(w,partner).name)}</b>
    ${icon('ChevronRight',15)}</button>` : ''}
  ${children.length ? `<button class="kin-row" data-line="${p.id}">${icon('Network',16)}
    자녀 ${children.length}명<b>전체 후손 ${heirs.length}명</b>${icon('ChevronRight',15)}</button>` : ''}
  ${p.health && !partner && !children.length && !parents.length ? `<p class="quiet">아직 연결된 가족이 없습니다. 서로 신뢰하는 성인 주민은 동반자가 될 수 있습니다.</p>` : ''}
  ${inheritance(w,p)}`
}

function biography(p:Resident) {
  const {born, died, care, records, cause:why} = p.life
  const summary = born !== null ? `${stamp(born)} 출생` : '섬의 첫 세대'
  const ending = !p.health ? `${died !== null ? stamp(died)+' ' : ''}사망 · ${why ? cause[why] : '미상'}` : ''
  return `<div class="life-summary">
    <b>${summary}</b>${ending ? `<span>${ending}</span>` : ''}
    ${born !== null ? `<span>부모가 건넨 물과 열매 · ${care}단위</span>` : ''}
  </div>
  <div class="biography">${records.map((r,i)=>`<button data-life="${i}">
      <small>${stamp(r.tick)}</small><b>${kind[r.kind]}</b>
      <span>${safe(r.text)}</span>${icon('ChevronRight',15)}
    </button>`).reverse().join('')}</div>`
}

export function showFamily(w:World,p:Resident,page:FamilyPage,favorite:boolean) {
  const box = byId('body')
  if (!byId('family-view')) box.innerHTML = `<section class="family">
    <div class="profile">
      <button class="family-avatar" data-person="${p.id}" title="주민 정보 보기">${portrait(p.id)}</button>
      <div class="kin-name"><strong>${safe(p.name)}</strong><small id="generation"></small></div>
      ${button('locate','주민 위치로 이동','LocateFixed')}
      ${button('star','이 가계 즐겨찾기','Star')}
    </div>
    <nav class="segments" aria-label="가족과 생애">
      <button data-family="tree">${icon('Network',16)}가계도</button>
      <button data-family="life">${icon('ScrollText',16)}생애 <b id="entry-count"></b></button>
    </nav>
    <div id="family-view"></div>
    <div class="leap">
      <button data-until="birth" class="primary">${icon('Baby',17)}다음 출생</button>
      <button data-until="year">${icon('FastForward',15)}1년 진행</button>
    </div>
    <small class="leap-note">다음 출생은 최대 1년까지 진행한 뒤 멈춥니다.</small>
  </section>`
  const {generation,records,partner,children,parents,care} = p.life
  byId('generation').textContent = `${generation}세대 · ${age(p)}`
  byId('entry-count').textContent = String(records.length)
  byId('star').setAttribute('aria-pressed',String(favorite))
  const view = byId('family-view')
  // Only rebuild when the selected panel changes. Movement and birthdays
  // elsewhere on the island must not interrupt reading an older record.
  const key = page === 'tree' ? [p.id,...parents,...children,partner].flatMap(id=>{
    const q = id ? person(w,id) : null
    return [id,q?.age,!!q?.health]
  }).join('/')+'-'+w.residents.length : [records.length,care].join('/')
  if (view.dataset.page === page && view.dataset.key === key) return
  const scroll = view.dataset.page === page ? box.scrollTop : 0
  view.dataset.page = page
  view.dataset.key = key
  box.querySelectorAll('[data-family]').forEach(b=>b.setAttribute('aria-pressed', String(b.getAttribute('data-family')===page)))
  view.innerHTML = page === 'tree' ? tree(w,p) : biography(p)
  box.scrollTop = scroll
}

export function lifeDetail(w:World,p:Resident,record:LifeEntry) {
  const {tick,x,y,event,actors} = record
  return `<p class="when">${stamp(tick)} · ${calendar(tick).time} · (${x}, ${y})</p>
    <h3>${kind[record.kind]}</h3><p>${safe(record.text)}</p>
    <h3>배경</h3><p>${safe(record.cause)}</p>
    <div class="event-actions">
      ${actors.filter(id=>id!==p.id).map(id=>`<button data-kin="${id}">${icon('Network')}${safe(person(w,id).name)}의 가족 보기</button>`).join('')}
      ${w.events.some(e=>e.id===event) ? `<button data-event="${event}">${icon('History')}섬의 기록 보기</button>` : ''}
      <button class="primary" id="goto">${icon('MapPin')}당시 위치 보기</button>
    </div>`
}

export function lineage(w:World, roots:Set<number>, favorites:Set<number>) {
  const heirs = descendants(w,roots)
  const relatives = [...Array.from(roots,id=>person(w,id)), ...heirs]
  const alive = heirs.filter(q=>q.health).length
  return `<p class="line-stats">선택한 주민 ${roots.size}명 · 후손 ${heirs.length}명 중 ${alive}명 생존</p>
    <div class="directory bloodline">${relatives.map(q=>`<button data-kin="${q.id}" class="${q.health ? '' : 'departed'}">
      ${portrait(q.id)}<b>${safe(q.name)}${favorites.has(q.id)?' ★':''}</b>
      <small>${q.life.generation}세대</small><span>${age(q)}</span>${icon('ChevronRight',15)}
    </button>`).join('')}</div>`
}
