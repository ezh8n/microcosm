import { TICKS_PER_YEAR, TICKS_PER_DAY } from '../engine/types.ts'
import type { Progress } from '../protocol.ts'
import { byId,icon } from './shell.ts'
import './years.css'

export function startYears(modal:(title:string,html:string)=>void,begin:(years:number)=>void,stop:()=>void){
  modal('이 섬의 시간을 진행하기',`<form id="years-form">
    <p>지금 보는 세계에서 시간을 앞당깁니다. 돌아올 시점을 남기려면 시작 전에 저장하세요.</p>
    <label for="year-span">진행 기간 · 1~300년</label>
    <div class="years-options">${[1,10,100,300].map(n=>`<button type="button" data-span="${n}">${n}년</button>`).join('')}</div>
    <input id="year-span" type="number" required min="1" max="300" step="1" value="10">
    <p>1년은 5,760틱입니다. 인구가 0명이 돼도 동물과 자연은 계속 변합니다. 진행 중 멈추면 그 시점까지의 변화가 남습니다.</p>
    <button class="primary" id="years-start">${icon('FastForward',16)}진행 시작</button>
  </form>
  <section id="years-track" hidden>
    <p id="years-status" role="status">시작하고 있습니다.</p>
    <progress id="years-progress" aria-label="경과 시간" max="1" value="0"></progress>
    <div class="years-counts"></div>
    <button class="primary" id="years-stop">${icon('Pause',16)}여기서 멈추기</button>
    <button class="primary" id="years-open" hidden>${icon('ScrollText',16)}연대기에서 살펴보기</button>
  </section>`)
  const form=byId<HTMLFormElement>('years-form')
  const input=byId<HTMLInputElement>('year-span')
  form.querySelectorAll<HTMLButtonElement>('[data-span]').forEach(b=>b.onclick=()=>{
    input.value=b.dataset.span!
    input.focus()
  })
  form.onsubmit=e=>{
    e.preventDefault()
    if(form.hidden||!form.reportValidity())return
    form.hidden=true
    byId('years-track').hidden=false
    byId('years-stop').focus()
    begin(input.valueAsNumber)
  }
  byId('years-stop').onclick=()=>{
    byId<HTMLButtonElement>('years-stop').disabled=true
    stop()
  }
}

export function updateYears(p:Progress,done:boolean){
  const root=document.getElementById('years-track')
  if(!root)return
  const bar=byId<HTMLProgressElement>('years-progress')
  bar.max=p.total
  bar.value=p.ticks
  const days=Math.floor((p.ticks%TICKS_PER_YEAR)/TICKS_PER_DAY)
  const elapsed=Math.floor(p.ticks/TICKS_PER_YEAR)+'년 '+days+'일'
  byId('years-status').textContent=elapsed+' / '+p.total/TICKS_PER_YEAR+'년 · '+
    (!done?'진행 중':p.ticks===p.total?'완료 · 일시정지':'중단 · 일시정지')
  root.querySelector('.years-counts')!.innerHTML=`<div>생존<b>${p.alive}명</b></div><div>출생<b>${p.births}명</b></div><div>사망<b>${p.deaths}명</b></div>`
  if(done){
    byId('years-stop').hidden=true
    const open=byId('years-open')
    open.hidden=false
    open.focus()
  }
}
