import './style.css'
import { startYears,updateYears } from './ui/years.ts'
import { unpackSnapshot, type WireSnapshot } from './snapshots.ts'
import { openChronicle } from './ui/chronicle.ts'
import { settlementSettings,bindSettlement,settlementOptions,openSettlement } from './ui/continuity.ts'
import { openContinuityReport } from './ui/continuity-study.ts'
import { openLongReport } from './ui/long-study.ts'
import Simulation from './simulation.worker.ts?worker&inline'
import { calendar } from './engine/clock.ts'
import type { Point, World } from './engine/types.ts'
import { speeds, tickDuration, type Command, type Progress, type Snapshot, type Speed } from './protocol.ts'
import { writeSave, readSave, type Save } from './storage.ts'
import { WorldMap } from './map/index.ts'
import { Minimap } from './ui/minimap.ts'
import { sprite } from './ui/art.ts'
import { mount, byId, icon, button, safe } from './ui/shell.ts'
import { waterHistory } from './ui/water-history.ts'
import { dateLabel, detail, directory, showHistory, showPerson, showWorld, type HistoryFilter, type Tab } from './ui/inspector.ts'
import { bondDetail, memoryDetail, showSocial, type SocialPage } from './ui/social.ts'
import { showFamily, lifeDetail, lineage, type FamilyPage } from './ui/family.ts'
import { showEconomy, findFlow, flowDetail, type EconomyPage } from './ui/economy.ts'
import { openEconomyReport } from './ui/economy-report.ts'
import { showPolitics, civicSettings, civicOptions, civicDetail, reserveDetail, type CivicPage } from './ui/politics.ts'
import { openPoliticsReport } from './ui/politics-study.ts'
import type { Concept } from './engine/culture.ts'
import { languageOptions, languageSettings, showLanguage, utteranceDetail, wordDetail, type LanguagePage } from './ui/language.ts'
import { openLanguageReport } from './ui/language-study.ts'
import { openPressure } from './ui/pressure.ts'
import { openComparison } from './ui/comparison.ts'
import { hazardLabels, type Hazard } from './engine/ecology.ts'
import { showNature, natureSettings, natureOptions, incidentDetails, responseDetail, updateAlert, openEcologyReport, type Layer, type NaturePage } from './ui/nature.ts'
import type { Species } from './engine/fauna.ts'

mount()
const worker = new Simulation()
const command = (data: Command) => worker.postMessage(data)
const dialog = byId<HTMLDialogElement>('dialog')
const map = new WorldMap(byId('map'), id => select(id, false,tab==='language'&&world.culture.options.language?'language':'person'), stopFollow)
map.onAnimal = id=>selectAnimal(id,false)
map.onGroup = id=>selectGroup(id,false)
const mini = new Minimap(map, stopFollow)
const compact = matchMedia('(max-width: 780px)')
compact.addEventListener('change', () => showPanel(!compact.matches))
let world: World
let selected = 1
let favorites = new Set<number>()
let following = false
let selectedAnimal:number|null=null
let animalFollowing=false
let tab: Tab = 'person'
let socialPage: SocialPage = 'trust'
let familyPage: FamilyPage = 'tree'
let economyPage: EconomyPage = 'island'
let naturePage:NaturePage='hazards'
let groupId:number|null=null
let civicPage:CivicPage='members'
let groupLayer=true
let languagePage:LanguagePage='dialogue'
let languageLayer=true
let concept:Concept='water'
let languageFocus:number|null=null
const layers=new Set<Layer>()
type Advance = Extract<Command,{type:'advance'}>['until']
let advancing: Advance | undefined
let runningYears=false
let historyFilter: HistoryFilter = 'all'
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
  if (!world.residents[selected-1].health) following = false
  const animal=selectedAnimal!==null ? world.fauna.animals.find(a=>a.id===selectedAnimal) : undefined
  if (!animal?.health) animalFollowing=false
  const political=tab==='politics'
  map.update(world, animal||political ? null:selected, following, tickDuration(speed))
  map.watchAnimal(animal?.id??null,animalFollowing)
  map.watchGroup(political?groupId:null,political&&groupLayer)
  map.watchLanguage(tab==='language'&&languageLayer&&world.culture.options.language,languagePage==='dialects'?concept:null)
  mini.draw(world,selected,reset,political?world.civic.groups.find(g=>g.id===groupId):animal)
  const current = world.residents.find(p => p.id === selected)!
  byId('follow-label').textContent = following ? current.name+' 추적 중' : animalFollowing && animal ? animal.name+' 추적 중' : ''
  if (tab === 'person') showPerson(world,current,following,favorites.has(selected))
  if (tab === 'social') showSocial(world, current, socialPage)
  if (tab === 'family') showFamily(world, current, familyPage, favorites.has(selected))
  if (tab === 'economy') showEconomy(world,current,economyPage)
  if (political) showPolitics(world,current,groupId,civicPage,groupLayer)
  if (tab==='language') showLanguage(world,current,languagePage,languageLayer,concept,languageFocus)
  if (tab === 'nature') showNature(world,current,naturePage,layers,selectedAnimal,animalFollowing)
  if (tab === 'world') showWorld(world)
  if (tab === 'events') showHistory(world,historyFilter)
}

function switchTab(next: Tab) {
  if(next!=='nature' || naturePage!=='animals'){
    selectedAnimal=null
    animalFollowing=false
    if(naturePage==='animals' && next!=='nature') naturePage='hazards'
  }
  if(next==='politics' || next==='nature' && naturePage==='animals') following=false
  if (tab !== next) byId('body').replaceChildren()
  tab = next
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(el => {
    el.setAttribute('aria-pressed', String(el.dataset.tab === tab))
  })
  showPanel(true)
  redraw()
}

function select(id: number, center: boolean, next:Tab = 'person',page:LanguagePage='lexicon') {
  if (dialog.open) dialog.close()
  if (tab===next && (tab==='social'||tab==='family'||tab==='economy')) byId('body').replaceChildren()
  selected = id
  familyPage = 'tree'
  socialPage = 'trust'
  economyPage = next==='economy' ? 'personal' : 'island'
  if(next==='language')languagePage=page
  following = false
  const p = world.residents.find(r => r.id === id)!
  if (center) map.center(p.x,p.y)
  switchTab(next)
}
function selectGroup(id:number|null,center:boolean,page:CivicPage='members'){
  const g=id===null?null:world.civic.groups.find(g=>g.id===id)
  if(g===undefined) return
  if(dialog.open) dialog.close()
  groupId=id
  civicPage=page
  if(center && g) map.center(g.x,g.y)
  switchTab('politics')
  byId('body').scrollTop=0
}
function selectAnimal(id:number,center:boolean) {
  const animal=world.fauna.animals.find(a=>a.id===id)
  if(!animal) return
  if(dialog.open) dialog.close()
  animalFollowing=false
  selectedAnimal=id
  naturePage='animals'
  if(center) map.center(animal.x,animal.y)
  switchTab('nature')
  byId('body').scrollTop=0
}
function stopFollow() {
  if (following || animalFollowing) {
    following = false
    animalFollowing=false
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

worker.onmessage = ({ data }: MessageEvent<WireSnapshot|Progress>) => {
  if('type' in data){updateYears(data,false);return}
  try {
    receive(unpackSnapshot(data,world))
  } finally {
    command({type:'received'})
  }
}

function receive(data: Snapshot) {
  const changed = speed !== data.speed
  world = data.world
  speed = data.speed
  if (speed) preferred = speed
  if (data.reset) {
    cancelPick()
    naturePage='hazards'
    groupId=null
    civicPage='members'
    groupLayer=true
    languagePage='dialogue'
    languageLayer=true
    languageFocus=null
    concept='water'
    for(const layer of layers) map.setLayer(layer,false)
    layers.clear()
    following = false
    socialPage = 'trust'
    familyPage = 'tree'
    economyPage = 'island'
    historyFilter = 'all'
    favorites = new Set(pending?.favorites)
    const nearest = world.residents.reduce((best,p) => {
      const d = (a: typeof p) => Math.hypot(a.x-126,a.y-128)
      return d(p) < d(best) ? p : best
    })
    selected = pending?.selected ?? nearest.id
    map.resetWorld()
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
  updateAlert(world)
  if(data.advancedYears){
    runningYears=false
    byId('app').inert=false
    updateYears(data.advancedYears,true)
    if(!dialog.open)notify('장기 진행을 멈췄습니다. 현재 시점에서 일시정지했습니다.')
  }
  if (data.added!==undefined){
    byId('app').inert=false
    if (data.added!==null) {
      selectAnimal(data.added,true)
      notify('동물을 추가했습니다 · 일시정지')
    } else {
      notify('여기에 동물을 추가할 수 없습니다. 육지와 개체 한도를 확인하세요.')
      showPanel(true)
      redraw()
    }
    return
  }
  if (data.advanced) {
    const {event,child} = data.advanced
    const target = advancing
    const entry = world.events.find(e=>e.id===event)
    advancing = undefined
    byId('app').inert = false
    if(target==='dialogue'||target==='innovation'){
      if(entry){
        following=false
        selected=entry.actors[0]
        languageFocus=entry.id
        languagePage='dialogue'
        map.center(entry.x,entry.y)
        switchTab('language')
        byId('body').scrollTop=0
      }else redraw()
      notify((entry?.text??(target==='dialogue'?'1년 동안 새 대화 기록이 없었습니다.':'1년 동안 새로운 변화가 없었습니다.'))+' · 일시정지')
      return
    }
    if(target==='group'||target==='vote'){
      if(entry?.group) selectGroup(entry.group,true,target==='vote'?'votes':'members')
      else redraw()
      const none=target==='group'?'새 집단이 생기지 않았습니다.':'새 표결이 없었습니다.'
      notify((entry?.text ?? '1년 동안 '+none)+' · 일시정지')
      return
    }
    if(target==='encounter'||target==='bond'){
      if(entry?.animal){
        selectAnimal(entry.animal,false)
        map.center(entry.x,entry.y)
      }else redraw()
      const none=target==='bond'?'1년 동안 새 반려 관계가 없었습니다.':'1년 동안 새 만남이 없었습니다.'
      notify((entry?.text ?? none)+' · 일시정지')
      return
    }
    if (target==='disaster') {
      if (entry) {
        following=false
        map.center(entry.x,entry.y)
      }
      naturePage='hazards'
      switchTab('nature')
      if(compact.matches && entry) showPanel(false)
      notify((entry?.text ?? '1년 동안 새 재해가 없었습니다.')+' · 일시정지')
      return
    }
    if (target==='winter' || target==='trade') {
      if (entry) {
        following = false
        selected = entry.actors[0]
        socialPage = 'trust'
        familyPage = 'tree'
        map.center(entry.x,entry.y)
      }
      economyPage = entry ? 'ledger' : 'island'
      byId('body').replaceChildren()
      switchTab('economy')
      if (entry) {
        byId<HTMLSelectElement>('flow-kind').value = 'trade'
        redraw()
      }
      const message = target==='winter' ? '겨울이 시작됐습니다.' : entry?.text ?? '1년 동안 성사된 교환이 없습니다.'
      notify(message+' · 일시정지')
      return
    }
    const id = child ?? entry?.actors[0]
    if (id && target !== 'year') select(id,true,'family')
    const none = target === 'birth' ? '1년 동안 출생이 없었습니다.' : '1년 동안 가족 사건이 없었습니다.'
    const message = target === 'year' ? '1년이 지났습니다.' : entry?.text ?? none
    notify(message + ' · 일시정지')
  }
  redraw(data.reset)
}
worker.onerror = () => {
  if(runningYears){runningYears=false;dialog.close()}
  advancing = undefined
  byId('app').inert = false
  notify('시뮬레이션을 실행할 수 없습니다. 페이지를 새로고침해 주세요.',true)
}
command({ type:'create', seed:'해솔섬', population:30, options:{continuity:{}} })

function modal(title: string, html: string) {
  cancelPick()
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
  if(runningYears)command({type:'stopYears'})
  if (!dialog.open) dialog.replaceChildren()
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
    <fieldset class="social-options">
      <legend>주민 간 교류</legend>
      <label><input type="checkbox" id="share" checked>${sprite('water',17)}수원 위치 공유</label>
      <label><input type="checkbox" id="aid" checked>${sprite('food',17)}물과 식량 나눔</label>
    </fieldset>
    <fieldset class="social-options">
      <legend>경제 활동</legend>
      <label><input type="checkbox" id="stockpile" checked>${sprite('house',17)}집에 열매 비축</label>
      <label><input type="checkbox" id="barter" checked>${icon('ArrowRightLeft',17)}이웃과 물물교환</label>
    </fieldset>
    ${settlementSettings()}
    ${natureSettings()}
    ${civicSettings()}
    ${languageSettings()}
    <button type="button" id="example">${sprite('water',16)}수원 공유 관찰용 설정 · 해솔섬 100명</button>
    <p>시드와 인원은 그대로 두고 조건을 하나씩 바꿔 비교해 보세요.</p>
    <p>현재 세계의 저장하지 않은 진행 상황은 사라집니다.</p>
    <button class="primary">세계 생성</button>
  </form>`)
  bindSettlement()
  const input = byId<HTMLInputElement>('new-seed')
  const wildlife=byId<HTMLInputElement>('wildlife')
  const language=byId<HTMLInputElement>('language')
  language.onchange=()=>{
    for(const key of ['variation','teaching','imitation'])byId<HTMLInputElement>(key).disabled=!language.checked
  }
  wildlife.onchange=()=>{
    for(const key of ['bears','dogs','taming','domestication']) byId<HTMLInputElement>(key).disabled=!wildlife.checked
  }
  byId('example').onclick = () => {
    input.value = '해솔섬'
    byId<HTMLInputElement>('count').value = '100'
    byId<HTMLInputElement>('share').checked = true
    bindSettlement()
    byId<HTMLInputElement>('aid').checked = true
    byId<HTMLInputElement>('stockpile').checked = true
    byId<HTMLInputElement>('barter').checked = true
  }
  byId('random').onclick = () => { input.value = '새섬-'+Math.floor(Math.random()*1e6) }
  byId('generate').onsubmit = e => {
    e.preventDefault()
    const seed = input.value.trim()
    if (!seed) { input.focus(); return }
    resume = 0
    preferred = 1
    command({type:'create',seed,population:byId<HTMLInputElement>('count').valueAsNumber,
      options:{continuity:settlementOptions(),...natureOptions(),...civicOptions(),...languageOptions(),information:byId<HTMLInputElement>('share').checked,aid:byId<HTMLInputElement>('aid').checked,
        stockpile:byId<HTMLInputElement>('stockpile').checked,barter:byId<HTMLInputElement>('barter').checked}})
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
    await writeSave(slot, { version:world.version, world, selected, favorites:[...favorites], savedAt:Date.now() })
    dialog.close()
    notify(`${slot}번 칸에 저장했습니다 · ${tick}틱`)
  } catch {
    modal('저장 실패','<p>브라우저의 저장 권한과 남은 공간을 확인해 주세요.</p>')
  }
}

function cancelPick(){
  map.pickLocation(null)
  byId('cancel-pick').hidden=true
  byId('app').classList.remove('choosing-place')
}

function pickIncident(species?:Species){
  if(!world.nature.experiment) return
  const kind=byId<HTMLSelectElement>('incident-kind')?.value as Hazard
  command({type:'play',speed:0})
  stopFollow()
  byId('toast').hidden=true
  const cancel=byId('cancel-pick')
  const label=species ? (species==='bear'?'곰 추가':'들개 추가'):hazardLabels[kind]
  cancel.querySelector('span')!.textContent=label+' · 지도에서 위치 선택'
  cancel.hidden=false
  byId('app').classList.add('choosing-place')
  if(compact.matches) showPanel(false)
  map.pickLocation((x,y)=>{
    cancelPick()
    if(species){
      byId('app').inert=true
      command({type:'animal',species,x,y})
      return
    }
    command({type:'disaster',kind,x,y})
    map.center(x,y)
    notify(hazardLabels[kind]+' · 실험 위치 ('+x+', '+y+')')
  })
}

function linkPlace(e:Point) {
  byId('goto').onclick = () => {
    stopFollow()
    map.center(e.x,e.y)
    dialog.close()
    if (compact.matches) showPanel(false)
  }
}

function inspectEvent(id: number) {
  const e = world.events.find(event=>event.id===id)??waterHistory(world).find(event=>event.id===id)
  if (!e) return
  modal(e.text, detail(e,world))
  linkPlace(e)
}

function inspectMemory(id:number) {
  const p = world.residents[selected-1]
  const memory = p.mind.memories.find(m=>m.event===id)
  if (!memory) return inspectEvent(id)
  modal(p.name+'의 기억',memoryDetail(world,p,memory))
  linkPlace(memory)
}

function inspectBond(id:number) {
  const p = world.residents[selected-1]
  const bond = p.mind.bonds.find(b=>b.other===id)
  if (bond) modal(p.name+' · '+world.residents[id-1].name,bondDetail(world,p,bond))
}

const controls: Record<string, () => void> = {
  'run-years':()=>startYears(modal,years=>{
    resume=0
    runningYears=true
    byId('app').inert=true
    command({type:'years',years})
  },()=>command({type:'stopYears'})),
  'years-open':()=>openChronicle(world,modal,dialog,linkPlace),
  'open-chronicle':()=>openChronicle(world,modal,dialog,linkPlace),
  'settle-open':()=>openSettlement(world,modal,linkPlace),
  'continuity-report':()=>openContinuityReport(modal,dialog),
  'long-report':()=>openLongReport(modal,dialog),
  'language-report':()=>openLanguageReport(modal,dialog),
  'language-overlay':()=>{languageLayer=!languageLayer;redraw()},
  'politics-report':()=>openPoliticsReport(modal,dialog),
  'group-return':()=>selectGroup(null,false),
  'group-layer':()=>{groupLayer=!groupLayer;redraw()},
  'group-location':()=>{
    const g=world.civic.groups.find(g=>g.id===groupId)
    if(g){
      groupLayer=true
      redraw()
      map.center(g.x,g.y)
      if(compact.matches) showPanel(false)
    }
  },
  'pick-bear':()=>pickIncident('bear'),
  'pick-dog':()=>pickIncident('dog'),
  'animal-follow':()=>{
    animalFollowing=!animalFollowing
    if(animalFollowing && compact.matches) showPanel(false)
    redraw()
  },
  'animal-locate':()=>{
    const a=world.fauna.animals.find(a=>a.id===selectedAnimal)
    if(a) map.center(a.x,a.y)
    if(compact.matches) showPanel(false)
  },
  'animal-list':()=>{
    selectedAnimal=null
    animalFollowing=false
    redraw()
    byId('body').scrollTop=0
  },
  'pick-incident':pickIncident,
  'cancel-pick':cancelPick,
  'economy-report':()=>openEconomyReport(modal,dialog),
  'ecology-report':()=>openEcologyReport(modal,dialog),
  compare:()=>openComparison(modal,dialog),
  pressure:()=>openPressure(modal,dialog),
  create:newWorld, new:newWorld, save:()=>void slots('save'), load:()=>void slots('load'),
  help:()=>modal('관찰 안내',`
    <h3>주민을 따라가 보세요</h3>
    <p>지도에서 주민을 고르면 선택 이유와 소지품을 볼 수 있습니다. 별을 누르면 주민 목록 맨 위에 표시됩니다. 추적 중 지도를 끌면 추적을 멈춥니다.</p>
    <h3>우물과 돌봄</h3>
    <p>세계 탭에서 정착 기록을 열면 우물별 식수와 빗물, 아이에게 물자를 준 이웃과 위험을 알린 몸짓을 볼 수 있습니다. 우물이나 사건을 고르면 지도 위치와 관련 주민을 찾아갈 수 있습니다.</p>
    <p>새 세계에서는 생존과 정착의 다섯 규칙을 각각 바꿀 수 있습니다. 이전 세계를 불러오면 저장 당시의 조건이 유지됩니다.</p>
    <h3>비축과 물물교환</h3>
    <p>경제 탭에서 겨울 첫날로 건너뛰면 섬에 남은 열매와 주민 간 재산 격차를 볼 수 있습니다. 다음 교환을 누르면 최대 1년 동안 거래를 기다렸다가 장부를 엽니다.</p>
    <p>장부에서 거래를 누르면 두 주민이 무엇을 주고받았는지, 왜 거절했는지 알 수 있습니다. 개인 화면에서는 채집 숙련도와 집에 비축한 열매를 확인하세요.</p>
    <p>지도의 청록색 화살표는 물물교환, 상자는 비축분이 오간 순간을 뜻합니다. 줄무늬 천막은 여러 가구가 거래하는 시장 후보지입니다.</p>
    <h3>집단과 정치</h3>
    <p>집단 탭에서 지도 깃발이나 목록을 누르면 구성원과 지도자, 표결 결과, 공동 창고와 외교를 살펴볼 수 있습니다. 주민 정보에서도 소속 집단으로 이동할 수 있습니다.</p>
    <p>다음 집단 또는 다음 표결을 누르면 섬 전체에서 해당 사건까지 최대 1년을 진행합니다. 표결 기록을 열어 주민별 선택과 이유를 확인하세요.</p>
    <h3>언어와 문화</h3>
    <p>언어 탭에서 다음 대화로 가면 누가 어떤 말을 전했고 상대가 어떻게 받아들였는지 볼 수 있습니다. 다음 변화는 발음이나 뜻이 바뀌거나 기술과 관습이 생긴 순간을 찾습니다.</p>
    <p>지도에서 주민을 눌러 어휘를 살펴보세요. 낱말을 누르면 처음 지은 사람과 이어진 말이 보입니다. 방언에서는 물이나 열매처럼 같은 대상을 부르는 말에 따라 지도의 색이 달라집니다.</p>
    <p>문화에서 누가 채집과 비축 기술을 익히고 이웃에게서 배웠는지 확인하세요. 새 세계를 만들 때 변이, 가족 교육과 모방을 조절할 수 있습니다.</p>
    <h3>자연재해와 주민 대응</h3>
    <p>자연 탭에서 동물을 누르거나 지도에서 곰과 개를 선택하세요. 행동과 기억, 혈통을 읽고 동물 추적을 누르면 움직임을 따라갑니다. 동물 서식지를 켜면 활동 영역을 살펴볼 수 있습니다.</p>
    <p>다음 인연을 누르면 들개와 주민이 새로 반려 관계를 맺을 때까지 최대 1년 진행합니다. 보호자를 눌러 서로의 신뢰와 생애 기록을 살펴보세요.</p>
    <p>자연 탭에서 다음 재해를 기다리거나 기록을 눌러 피해와 회복 상황을 보세요. 지도 표시는 여러 개를 함께 켤 수 있습니다. 주민 대응에서 선택한 주민의 위험 기억과 섬의 구조 기록을 확인할 수 있습니다.</p>
    <p>새 세계에서 실험 모드를 켜면 재해 종류를 정한 뒤 위치 선택을 누르고 지도에 직접 발생시킬 수 있습니다. 취소하려면 Esc를 누르세요.</p>
    <h3>가족과 생애</h3>
    <p>가족 탭의 다음 출생을 누르면 섬 전체에서 다음 아이가 태어날 때까지 최대 1년을 진행하고 멈춥니다. 가계도에서 부모나 자녀를 누르면 그 주민의 가계도가 열립니다. 생애에서는 주요 사건과 당시 위치를 볼 수 있습니다.</p>
    <p>별을 누른 주민은 사망 후에도 주민 목록의 즐겨찾기와 후손에서 다시 찾을 수 있습니다.</p>
    <h3>관계와 기억</h3>
    <p>관계 탭에서 두 사람이 서로를 얼마나 신뢰하는지 비교해 보세요. 기억을 누르면 당시 상황과 감정 변화를 확인할 수 있습니다.</p>
    <p>주민 머리 위에 물방울이 뜨면 수원 위치를 들었다는 뜻입니다. 하트는 물자 지원이나 첫 돌봄, 동반자 약속, 출생을 알립니다. 느낌표는 경쟁에서 밀리거나 요청을 거절당한 순간에 나타납니다.</p>
    <p>섬 이름을 눌러 해솔섬 100명 예시로 시작하면 첫날부터 수원 공유를 볼 수 있습니다. 세계 탭에서 최근 제보와 1,000명 실험 결과를 확인해 보세요.</p>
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
  close:()=>showPanel(false), reopen:()=>showPanel(true), 'follow-label':()=>switchTab(animalFollowing?'nature':'person'),
}

document.addEventListener('click', event => {
  const el = (event.target as Element).closest('button')
  if (!el || !world) return
  const data = el.dataset
  if (!byId('cancel-pick').hidden && !['plus','minus','reset'].includes(el.id)) cancelPick()
  if (data.until) {
    advancing = data.until as Advance
    byId('app').inert = true
    notify('시간을 진행하고 있습니다…',true)
    command({type:'advance',until:advancing})
  }
  else if (data.kin) select(Number(data.kin),true,'family')
  else if(data.language){
    languagePage=data.language as LanguagePage
    switchTab('language')
    byId('body').scrollTop=0
  }
  else if(data.concept){
    concept=data.concept as Concept
    redraw()
  }
  else if(data.speaker){
    select(Number(data.speaker),true,'language',data.skills?'practices':'lexicon')
    byId('body').scrollTop=0
  }
  else if(data.utterance){
    const e=world.culture.events.find(d=>d.event===Number(data.utterance))
    if(!e)return notify('최근 언어 기록에서 벗어난 사건입니다.')
    modal('언어와 문화',utteranceDetail(world,e))
    linkPlace(e)
  }
  else if(data.word){
    const word=world.culture.words[Number(data.word)-1]
    if(!word)return
    modal('낱말의 계보',wordDetail(world,word,selected))
    linkPlace(word)
  }
  else if(data.group) selectGroup(Number(data.group),true)
  else if(data.civic){
    civicPage=data.civic as CivicPage
    redraw()
    byId('body').scrollTop=0
  }
  else if(data.civicEvent){
    const record=civicDetail(world,Number(data.civicEvent))
    if(!record) return notify('최근 집단 기록에서 벗어난 사건입니다.')
    modal(record.title,record.html)
    linkPlace(record.point)
  }
  else if(data.reserve){
    const entry=reserveDetail(world,data.reserve)
    if(!entry) return notify('최근 공동 창고 장부에서 벗어난 내역입니다.')
    modal('공동 창고 장부',entry.html)
    linkPlace(entry.point)
  }
  else if(data.animal) selectAnimal(Number(data.animal),true)
  else if (data.nature) {
    naturePage=data.nature as NaturePage
    switchTab('nature')
  }
  else if (data.layer) {
    const layer=data.layer as Layer
    if(layers.has(layer)) layers.delete(layer)
    else layers.add(layer)
    map.setLayer(layer,layers.has(layer))
    redraw()
  }
  else if (data.incident) {
    const d=world.env.incidents.find(i=>i.id===Number(data.incident))
    if(d){
      modal(hazardLabels[d.kind]+' · 피해와 회복',incidentDetails(world,d))
      linkPlace(d)
    }
  }
  else if (data.response) {
    const detail=responseDetail(world,Number(data.response))
    if(detail) {
      modal('주민 대응',detail.html)
      linkPlace(detail.event)
    }
  }
  else if (data.economy) {
    economyPage = data.economy as EconomyPage
    switchTab('economy')
  }
  else if (data.assets) select(Number(data.assets),true,'economy')
  else if (data.flow) {
    const flow = findFlow(world,world.residents[selected-1],data.flow)
    if (!flow) return notify('더 이상 장부에 남아 있지 않습니다.')
    modal('장부 상세',flowDetail(world,flow))
    linkPlace(flow)
  }
  else if (data.place) {
    const [x,y] = data.place.split(',').map(Number)
    stopFollow()
    map.center(x,y)
    if (compact.matches) showPanel(false)
  }
  else if (data.family) {
    familyPage = data.family as FamilyPage
    switchTab('family')
  }
  else if (data.life !== undefined) {
    const p = world.residents[selected-1]
    const record = p.life.records[Number(data.life)]
    if (!record) return
    modal(p.name+'의 생애',lifeDetail(world,p,record))
    linkPlace(record)
  }
  else if (data.line) {
    const id = Number(data.line)
    const roots = id ? new Set([id]) : favorites
    modal(id ? world.residents[id-1].name+'의 후손' : '즐겨찾기와 후손',lineage(world,roots,favorites))
  }
  else if (data.tab) switchTab(data.tab as Tab)
  else if (data.filter) {
    historyFilter = data.filter as HistoryFilter
    showHistory(world,historyFilter)
  }
  else if (data.social) {
    socialPage = data.social as SocialPage
    switchTab('social')
  }
  else if (data.memory) inspectMemory(Number(data.memory))
  else if (data.bond) inspectBond(Number(data.bond))
  else if (data.network) select(Number(data.network),true,'social')
  else if (data.tips) {
    select(Number(data.tips),true,'social')
    socialPage = 'memories'
    redraw()
  }
  else if (data.person) select(Number(data.person),true)
  else if (data.event) inspectEvent(Number(data.event))
  else if (data.speed) {
    const speed = speeds.find(s=>s===Number(data.speed))!
    command({type:'play',speed})
  } else controls[el.id]?.()
})

document.addEventListener('change',event=>{
  const el=event.target
  if(!(el instanceof HTMLSelectElement)||el.id!=='speaker-select')return
  select(Number(el.value),true,'language',languagePage)
  byId('speaker-select').focus({preventScroll:true})
})

const keys: Record<string,string> = { ' ':'pause','.':'step','+':'plus','=':'plus','-':'minus','h':'reset' }
document.addEventListener('keydown', event => {
  if (!world || advancing || runningYears || dialog.open || event.ctrlKey || event.altKey || event.metaKey) return
  if(!byId('cancel-pick').hidden) {
    if(event.key==='Escape') cancelPick()
    return
  }
  if (event.target instanceof HTMLSelectElement) return
  const key = keys[event.key.toLowerCase()]
  if (!key) return
  event.preventDefault()
  controls[key]()
})
