import './style.css'
import Simulation from './simulation.worker.ts?worker&inline'
import { calendar } from './engine/clock.ts'
import type { World } from './engine/types.ts'
import { speeds, tickDuration, type Command, type Snapshot, type Speed } from './protocol.ts'
import { writeSave, readSave, type Save } from './storage.ts'
import { WorldMap } from './map/index.ts'
import { Minimap } from './ui/minimap.ts'
import { sprite } from './ui/art.ts'
import { mount, byId, icon, button, safe } from './ui/shell.ts'
import { dateLabel, detail, directory, showHistory, showPerson, showWorld, type Tab } from './ui/inspector.ts'

mount()
const worker = new Simulation()
const command = (data: Command) => worker.postMessage(data)
const dialog = byId<HTMLDialogElement>('dialog')
const map = new WorldMap(byId('map'), id => select(id, false), stopFollow)
const mini = new Minimap(map, stopFollow)
const compact = matchMedia('(max-width: 780px)')
compact.addEventListener('change', () => showPanel(!compact.matches))
let world: World
let selected = 1
let favorites = new Set<number>()
let following = false
let tab: Tab = 'person'
let speed: Speed | 0 = 1
let preferred: Speed = 1
let resume: Speed | 0 = 0
let pending: Save | undefined
let previousWeather = ''
let toastTimer = 0

function notify(text: string, persistent = false) {
  const output = byId('toast')
  output.textContent = text
  output.hidden = false
  clearTimeout(toastTimer)
  if (!persistent) toastTimer = window.setTimeout(() => { output.hidden = true }, 2800)
}

function showPanel(open: boolean) {
  byId('inspector').hidden = !open
  byId('reopen').hidden = open
}

function redraw(reset = false) {
  if (!world) return
  map.update(world, selected, following, tickDuration(speed))
  mini.draw(world, selected, reset)
  const current = world.residents.find(p => p.id === selected)!
  byId('follow-label').textContent = following ? current.name+' 추적 중' : ''
  if (tab === 'person') showPerson(current, following, favorites.has(selected))
  if (tab === 'world') showWorld(world)
  if (tab === 'events') showHistory(world)
}

function switchTab(next: Tab) {
  if (tab !== next) byId('body').replaceChildren()
  tab = next
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(el => {
    el.setAttribute('aria-pressed', String(el.dataset.tab === tab))
  })
  showPanel(true)
  redraw()
}

function select(id: number, center: boolean) {
  if (dialog.open) dialog.close()
  selected = id
  following = false
  const p = world.residents.find(r => r.id === id)!
  if (center) map.center(p.x,p.y)
  switchTab('person')
}
function stopFollow() {
  if (following) {
    following = false
    redraw()
  }
}

function updateControls() {
  const label = speed ? '일시정지 (Space)' : '계속 진행 (Space)'
  const pause = byId('pause')
  pause.setAttribute('aria-label', label)
  pause.title = label
  pause.innerHTML = icon(speed ? 'Pause' : 'Play')
  byId('app').classList.toggle('paused',!speed)
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
    el.setAttribute('aria-pressed', String(Number(el.dataset.speed) === (speed || preferred)))
  }
}

worker.onmessage = ({ data }: MessageEvent<Snapshot>) => {
  const changed = speed !== data.speed
  world = data.world
  speed = data.speed
  if (speed) preferred = speed
  if (data.reset) {
    following = false
    favorites = new Set(pending?.favorites)
    const nearest = world.residents.reduce((best,p) => {
      const d = (a: typeof p) => Math.hypot(a.x-126,a.y-128)
      return d(p) < d(best) ? p : best
    })
    selected = pending?.selected ?? nearest.id
    map.reset()
    if (pending) {
      const p = world.residents.find(r=>r.id===selected)!
      map.center(p.x,p.y)
      notify('저장한 세계를 불러왔습니다. 일시정지 상태입니다.')
    }
    pending = undefined
    byId('seed').textContent = world.seed
    byId('body').replaceChildren()
    switchTab('person')
    showPanel(!compact.matches)
    byId('app').classList.add('loaded')
  }
  if (data.reset || changed) updateControls()
  const now = calendar(world.tick)
  byId('date').textContent = dateLabel(world.tick)
  byId('time').textContent = now.time
  byId('time').dataset.tick = String(world.tick)
  byId('temperature').textContent = world.temperature+'°C'
  const sky = world.weather === '맑음' ? (now.time < '06:00' || now.time >= '19:00' ? 'moon':'sun') : 'cloud'
  if (previousWeather !== sky) {
    previousWeather = sky
    byId('sky').innerHTML = sprite(sky,31)
  }
  byId('sky').title = world.weather
  byId('population').textContent = world.residents.filter(r => r.health).length+'명'
  byId('houses').textContent = world.houses.length+'채'
  redraw(data.reset)
}
worker.onerror = () => notify('시뮬레이션을 실행할 수 없습니다. 페이지를 새로고침해 주세요.',true)
command({ type:'create', seed:'해솔섬', population:30 })

function modal(title: string, html: string) {
  if (!dialog.open) {
    resume = speed
    if (speed) command({type:'play',speed:0})
  }
  dialog.innerHTML = `<div class="modal-head"><h2 id="modal-title">${safe(title)}</h2>
    ${button('dismiss','닫기','X')}</div><div class="modal-body">${html}</div>`
  if (!dialog.open) dialog.showModal()
  byId('dismiss').onclick = () => dialog.close()
}
dialog.addEventListener('close', () => {
  if (resume) command({type:'play',speed:resume})
  resume = 0
})
dialog.addEventListener('click', e => {
  if (e.target === dialog) dialog.close()
})

function newWorld() {
  modal('새 세계 만들기', `<form id="generate">
    <label for="new-seed">섬 이름 · 시드</label>
    <div class="row"><input id="new-seed" required maxlength="25" value="${safe(world.seed)}">
    <button id="random" type="button" title="무작위 시드">${icon('Dices')}</button></div>
    <label for="count">초기 주민 수</label>
    <input id="count" type="number" min="1" max="100" required value="30">
    <p>같은 시드와 인원으로 시작하면 같은 세계가 펼쳐집니다. 섬 크기는 256×256칸입니다.</p>
    <p>현재 세계의 저장하지 않은 진행 상황은 사라집니다.</p>
    <button class="primary">세계 생성</button>
  </form>`)
  const input = byId<HTMLInputElement>('new-seed')
  byId('random').onclick = () => { input.value = '새섬-'+Math.floor(Math.random()*1e6) }
  byId('generate').onsubmit = e => {
    e.preventDefault()
    const seed = input.value.trim()
    if (!seed) { input.focus(); return }
    resume = 0
    preferred = 1
    command({type:'create',seed,population:byId<HTMLInputElement>('count').valueAsNumber})
    dialog.close()
  }
}

async function slots(mode: 'save'|'load') {
  const save = mode === 'save'
  const title = save ? '세계 저장' : '세계 불러오기'
  modal(title,'<p id="waiting">저장 공간을 확인하고 있습니다…</p>')
  const waiting = byId('waiting')
  try {
    const data = await Promise.allSettled([1,2,3].map(readSave))
    if (!dialog.open || !waiting.isConnected) return
    modal(title, `<div class="slots">${data.map((result, i) => {
      const s = result.status === 'fulfilled' ? result.value : undefined
      const desc = result.status === 'rejected' ? '읽을 수 없는 저장' : '비어 있음'
      return `<button data-slot="${i}" ${!save && !s ? 'disabled':''}>
        <strong>0${i+1}</strong><div><b>${s ? safe(s.world.seed) : desc}</b>
        ${s ? `<small>${dateLabel(s.world.tick)} · ${calendar(s.world.tick).time} · ${s.world.tick}틱</small>`:''}
        </div>${icon('ChevronRight')}</button>`
    }).join('')}</div>
    <p>${save ? '이 브라우저의 기기에 저장됩니다.' : '불러오면 저장하지 않은 진행 상황은 사라집니다.'}</p>`)
    dialog.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(el => el.onclick = () => {
      const i = Number(el.dataset.slot)
      const result = data[i]
      const s = result.status === 'fulfilled' ? result.value : undefined
      if (save) {
        if (s || result.status === 'rejected') {
          modal('저장 덮어쓰기',`<p>${i+1}번 칸에 있던 세계가 현재 세계로 교체됩니다.</p>
            <button class="primary" id="confirm">덮어쓰기</button>`)
          byId('confirm').onclick = () => void store(i+1)
        } else void store(i+1)
      } else if (s) {
        resume = 0
        pending = s
        command({type:'restore', world:s.world})
        dialog.close()
      }
    })
  } catch {
    modal(title, '<p>브라우저에서 저장 공간을 사용할 수 없습니다.</p>')
  }
}

async function store(slot: number) {
  try {
    const tick = world.tick
    await writeSave(slot, { version:1, world, selected, favorites:[...favorites], savedAt:Date.now() })
    dialog.close()
    notify(`${slot}번 칸에 저장했습니다 · ${tick}틱`)
  } catch {
    modal('저장 실패','<p>브라우저의 저장 권한과 남은 공간을 확인해 주세요.</p>')
  }
}

function inspectEvent(id: number) {
  const e = world.events.find(event=>event.id===id)
  if (!e) return
  modal(e.text, detail(e,world))
  byId('goto').onclick = () => {
    stopFollow()
    map.center(e.x,e.y)
    dialog.close()
    if (compact.matches) showPanel(false)
  }
}

const controls: Record<string, () => void> = {
  create:newWorld, new:newWorld, save:()=>void slots('save'), load:()=>void slots('load'),
  help:()=>modal('관찰 안내',`
    <h3>주민을 따라가 보세요</h3>
    <p>지도에서 주민을 고르면 선택 이유와 소지품을 볼 수 있습니다. 별을 누르면 주민 목록 맨 위에 표시됩니다. 추적 중 지도를 끌면 추적을 멈춥니다.</p>
    <h3>지도와 시간</h3>
    <p>끌어서 이동하고 휠이나 두 손가락으로 확대합니다. 왼쪽 아래 전체 지도를 누르면 해당 위치로 이동합니다.</p>
    <p>스페이스바로 재생과 정지를 전환합니다. 마침표를 누르면 15분씩 진행합니다. H 키로 처음 위치에 돌아옵니다.</p>
    <h3>생활과 기록</h3>
    <p>체력은 높을수록, 허기·갈증·피로는 낮을수록 좋습니다. 기록에서 사건의 원인과 위치를 확인하세요.</p>
    <p>진행 상황은 직접 저장해야 합니다. 세계를 불러오면 일시정지 상태로 시작합니다.</p>`),
  step:()=>command({type:'step'}),
  pause:()=>command({type:'play',speed:speed ? 0 : preferred}),
  plus:()=>map.zoom(1.3), minus:()=>map.zoom(1/1.3),
  reset:()=>{ stopFollow(); map.reset() },
  follow:()=>{
    following = !following
    if (compact.matches && following) showPanel(false)
    redraw()
  },
  locate:()=>{ const p=world.residents.find(p=>p.id===selected)!; map.center(p.x,p.y) },
  star:()=>{
    if (favorites.has(selected)) favorites.delete(selected)
    else favorites.add(selected)
    redraw()
  },
  people:()=>modal('주민 목록', directory(world,favorites)),
  list:()=>controls.people(),
  settlement:()=>switchTab('world'),
  close:()=>showPanel(false), reopen:()=>showPanel(true), 'follow-label':()=>switchTab('person'),
}

document.addEventListener('click', event => {
  const el = (event.target as Element).closest('button')
  if (!el || !world) return
  const data = el.dataset
  if (data.tab) switchTab(data.tab as Tab)
  else if (data.person) select(Number(data.person),true)
  else if (data.event) inspectEvent(Number(data.event))
  else if (data.speed) {
    const speed = speeds.find(s=>s===Number(data.speed))!
    command({type:'play',speed})
  } else controls[el.id]?.()
})

const keys: Record<string,string> = { ' ':'pause','.':'step','+':'plus','=':'plus','-':'minus','h':'reset' }
document.addEventListener('keydown', event => {
  if (!world || dialog.open || event.ctrlKey || event.altKey || event.metaKey) return
  const key = keys[event.key.toLowerCase()]
  if (!key) return
  event.preventDefault()
  controls[key]()
})
