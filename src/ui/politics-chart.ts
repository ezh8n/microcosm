import type { PoliticsData } from '../../scripts/politics-data.ts'

// A single renderer for Vite, the offline app, and the independent HTML note.
export function bindPolitics(box:HTMLElement,data:PoliticsData) {
  type Row=PoliticsData['rows'][number]
  type V=Row['v']
  const sections={century:'100년 인구',effects:'제도 효과',winter:'공동 창고',water:'탈수 사망'}
  const rules=['지도자','공동 창고','공동 대응']
  const years=[20,30,40,100]
  const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const num=(x:number)=>x.toLocaleString('ko-KR',{maximumFractionDigits:1})
  const pct=(x:number,n:number)=>n?(x*100/n).toFixed(2)+'%':'—'
  const delta=(x:number)=>Math.abs(x)<.005?'0.00':(x>0?'+':'−')+Math.abs(x).toFixed(2)
  const sum=<T>(rows:T[],read:(r:T)=>number)=>rows.reduce((s,r)=>s+read(r),0)
  const mean=(rows:Row[],read:(r:Row)=>number)=>sum(rows,read)/rows.length
  const capped=(r:Row)=>r.extinction??100
  const policy=(v:V)=>v==='old'?'기존 M4.5':v==='000'?'집단만':v==='111'?'모두 활성화':rules.filter((_,i)=>v[i]==='1').join(' + ')
  const codes:V[]=['000','100','010','001','110','101','011','111']
  const fixed=(v:number)=>v.toFixed(2)
  const heading=(s:string)=>`<h3>${s}</h3>`
  const p=(s:string)=>`<p>${s}</p>`
  const note=(s:string)=>`<p class="gov-note">${s}</p>`
  const cards=(...cells:[string,string][])=>`<div class="gov-cards">${cells.map(([k,v])=>
    `<div>${k}<strong>${v}</strong></div>`).join('')}</div>`
  const table=(head:string[],rows:string[][])=>`<table><thead><tr>${head.map(k=>`<th scope="col">${k}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([k,...values])=>`<tr><th scope="row">${k}</th>${values.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  const options=(items:string[],selected:number)=>items.map((s,i)=>`<option value="${i}" ${i===selected?'selected':''}>${esc(s)}</option>`).join('')
  const picker=(id:string,title:string,items:string[],selected:number)=>`<label class="gov-picker">${title}
    <select id="study-${id}">${options(items,selected)}</select></label>`
  let page:keyof typeof sections='century',seed='',variant:V='111',effect=0,caseIndex=0
  let waterView=0,source=-1
  const sites=data.sources.trim().split(/\r?\n/).slice(1).map(line=>{
    const [name,...fields]=line.split(',')
    const [id,x,y,...cols]=fields.map(Number)
    return {name,id,x,y,ticks:cols.slice(0,8),looks:cols.slice(8,16),chosen:cols[16],attempts:cols[17],outcomes:cols.slice(18,26),units:cols[26]}
  })
  const lineChart=(labels:string[],series:number[][],xMarks:string[],max:number)=>{
    const colors=['#97613b','#236947']
    const path=(values:number[])=>values.map((v,i)=>`${(8+i*384/(values.length-1)).toFixed(2)},${(106-v*98/max).toFixed(2)}`).join(' ')
    return `<div class="gov-graph">
      <div class="gov-legend">${labels.map((s,i)=>`<span style="--ink-line:${colors[i]}">${s}</span>`).join('')}</div>
      <svg viewBox="0 0 400 116" aria-hidden="true"><path stroke="#dfd1ad" d="M8 8h384M8 57h384M8 106h384" stroke-width="1"/>
        ${series.map((v,i)=>`<polyline points="${path(v)}" stroke="${colors[i]}" fill="none"
          stroke-linejoin="round" stroke-linecap="round" stroke-width="2.6" ${i===0?'stroke-dasharray="5 4"':''}/>`).join('')}</svg>
      <div class="gov-scale">${xMarks.map(s=>`<span>${s}</span>`).join('')}</div></div>`
  }
  function century(rows:Row[]){
    const a=rows.filter(r=>r.v==='old'),b=rows.filter(r=>r.v===variant)
    const curve=(rr:Row[])=>a[0].alive.map((_,i)=>sum(rr,r=>r.alive[i]))
    const series=[curve(a),curve(b)],max=Math.max(...series.flat())
    const extinct=(r:Row)=>r.extinction===null?'100년 생존':fixed(r.extinction)+'년'
    const head=picker('combination','비교 조건',codes.map(policy),codes.indexOf(variant))
    return head+cards(['100년째 유인도',b.filter(r=>r.alive[100]).length+' / '+b.length],
      ['존속 기간 차이',delta(mean(b,capped)-mean(a,capped))+'년'],
      ['주민 생존 연수',num(sum(b,r=>r.personYears))+'인년'])+
      heading('출생과 사망을 반영한 연말 인구')+
      lineChart(['기존 M4.5',policy(variant)],series,['시작','25년','50년','75년','100년'],max)+
      p(`세로축은 0~${max}명입니다. 선택한 섬의 모든 세대 인구를 합산했습니다. 시작 주민은 섬마다 30명입니다.`)+
      table(['조건',...years.map(y=>y+'년')],series.map((line,i)=>[i?'선택 조건':'기존',...years.map(y=>num(line[y])+'명')]))+
      heading('마지막 주민이 사망한 시점')+
      table(['시드','기존','선택 조건','선택 인년'],b.map(r=>[esc(r.seed),extinct(a.find(q=>q.seed===r.seed)!),extinct(r),num(r.personYears)]))+
      note('존속 기간은 주민이 한 명이라도 남은 기간입니다. 최대 100년으로 계산해 섬별 차이를 평균했습니다. 1인년은 주민 한 명이 1년간 살아간 시간입니다. 후손의 생존 기간도 들어갑니다.')+
      heading('100년 동안 기록된 변화')+
      table(['조건','출생','탈수 사망','승계','공동 지원'],[a,b].map((rr,i)=>[i?'선택 조건':'기존',num(sum(rr,r=>r.births)),
        num(sum(rr,r=>r.deaths.thirst)),num(sum(rr,r=>r.succession)),num(sum(rr,r=>r.supplied.food+r.supplied.water))]))+
      p('지원은 대피 중 주고받은 물과 열매의 합계입니다. 오래 존속한 섬일수록 사건을 더 많이 겪을 수 있습니다.')
  }
  function matched(rows:Row[]){
    const all=rows.filter(r=>r.v!=='old')
    const pair=(i:number)=>{
      const off=all.filter(r=>r.v[i]==='0')
      const on=off.map(r=>all.find(q=>q.seed===r.seed && q.v===r.v.slice(0,i)+'1'+r.v.slice(i+1))!)
      return {on,off}
    }
    const {on,off}=pair(effect)
    const change=(a:Row[],b:Row[],read:(r:Row)=>number)=>delta(mean(b,read)-mean(a,read))
    const yearsAlive=(r:Row)=>r.personYears
    const inhabited=(rr:Row[],year:number)=>rr.filter(r=>r.alive[year]>0).length
    return heading('한 번에 한 가지 제도만 켰을 때')+
      p(`집단 형성을 허용한 여덟 조건에서 시드와 다른 두 설정이 같은 경우만 짝지었습니다. 제도마다 ${on.length}쌍의 평균 차이입니다.`)+
      table(['켠 제도','존속 기간','주민 생존 연수'],rules.map((s,i)=>{
        const {off:a,on:b}=pair(i)
        return [s,change(a,b,capped)+'년',change(a,b,yearsAlive)+'인년']
      }))+picker('effect','제도 선택',rules,effect)+
      cards(['더 오래 존속',on.filter((r,i)=>capped(r)>capped(off[i])).length+'쌍'],
        ['같은 기간',on.filter((r,i)=>capped(r)===capped(off[i])).length+'쌍'],
        ['더 짧게 존속',on.filter((r,i)=>capped(r)<capped(off[i])).length+'쌍'])+
      heading('각 시점에 주민이 남은 섬')+
      table(['조건',...years.map(y=>y+'년')],[off,on].map((rr,i)=>[i?'켬':'끔',...years.map(y=>inhabited(rr,y)+' / '+rr.length)]))+
      heading('다른 두 제도에 따라 달라지는 결과')+
      table(['기존 설정','기간 차이','인년 차이'],codes.filter(v=>v[effect]==='0').map(v=>{
        const a=off.filter(r=>r.v===v),b=on.filter((_,i)=>off[i].v===v)
        return [policy(v),change(a,b,capped)+'년',change(a,b,yearsAlive)]
      }))+note('각 시드는 네 쌍에 반복됩니다. 100년째 생존한 섬은 100년까지만 셌습니다. 같은 차이가 다른 섬에서도 나타날지는 이 표만으로 알 수 없습니다.')
  }
  function winter(rows:Row[]){
    const a=rows.filter(r=>r.v==='101'),b=rows.filter(r=>r.v==='111'),n=b.length*1000
    const compare=(head:string[],read:(rr:Row[])=>string[])=>table(['창고',...head],[[ '끔',...read(a)],['켬',...read(b)]])
    const rate=(rr:Row[])=>sum(rr,r=>r.winter.end)/sum(rr,r=>r.winter.pre)
    return heading('공동 창고가 첫겨울을 바꿨을까?')+
      p(`각 섬에서 주민 1,000명으로 시작했습니다. 지도자와 공동 대응, 개인 비축과 교환은 두 조건에서 모두 유지했습니다. 조건별 초기 주민은 ${num(n)}명입니다.`)+
      cards(['월동률 차이',delta(100*(rate(b)-rate(a)))+'%p'],
        ['열매 인출',num(sum(b,r=>r.withdrawn.food))+'개'],['물 인출',num(sum(b,r=>r.withdrawn.water))+'개'])+
      compare(['30일 생존','60일 생존','월동률'],rr=>[pct(sum(rr,r=>r.firstHalf),n),pct(sum(rr,r=>r.founders),n),pct(sum(rr,r=>r.winter.end),sum(rr,r=>r.winter.pre))])+
      p('30일과 60일은 초기 주민의 생존율입니다. 월동률은 겨울 직전까지 살아 있던 초기 주민 중 겨울을 넘긴 비율입니다.')+
      heading('겨울에 들어간 사람을 주거 상태로 나누면')+
      compare(['집 있음','월동률','집 없음','월동률'],rr=>{
        const houses=sum(rr,r=>r.winter.housed),outside=sum(rr,r=>r.winter.pre)-houses
        return [num(houses),pct(sum(rr,r=>r.winter.winterHouse),houses),num(outside),pct(sum(rr,r=>r.winter.winterOutdoor),outside)]
      })+heading('첫해의 사망 원인과 지도자 교체')+
      compare(['갈증','굶주림','재해','곰','승계'],rr=>[...(['thirst','hunger','disaster','bear'] as const).map(k=>num(sum(rr,r=>r.deaths[k]))),num(sum(rr,r=>r.succession))])+
      heading('60일째 재산과 공동 자산')+
      compare(['개인 지니','공동 지니','공동 재고'],rr=>[mean(rr,r=>r.privateGini).toFixed(4),rr===b?mean(rr,r=>r.storeGini).toFixed(4):'—',num(sum(rr,r=>r.stores))])+
      note('사망자에는 자녀가 포함됩니다. 개인 지니는 생존자 간 물품 수, 공동 지니는 활동 중인 집단 간 공동 재고의 격차를 섬별로 계산해 평균했습니다. 지니계수는 0에 가까울수록 고릅니다.')
  }
  type Water=PoliticsData['water'][number]
  const status:Record<string,string>={reachable:'경로 있음',noRoute:'경로 없음',outOfSight:'시야 밖',polluted:'오염',blockedOrDry:'차단·고갈',dry:'고갈'}
  const verb:Record<string,string>={move:'이동',explore:'탐색',gather:'채집',drink:'음수',eat:'식사',rest:'휴식',build:'건축',dead:'사망'}
  const siteLabel=(tile:number)=>'('+tile%256+', '+Math.floor(tile/256)+')'
  const which=()=>data.water.find(r=>r.seed===seed)??data.water[0]
  const current=(r:Water)=>r.cases[caseIndex]??r.cases[0]
  function history(r:Water){
    const c=current(r)
    if(!c)return p('이 섬에서 갈증으로 사망한 주민이 없습니다.')
    const f=c.ending!
    const profile=picker('case','사망 주민',r.cases.map(c=>`${c.name} #${c.id} · ${c.age}세 · ${Math.floor(c.tick/5760)+1}년`),caseIndex)
    const last=r.cases.find(v=>v.tick===r.base.extinct)
    const final=last===c?note(`이 섬의 마지막 주민입니다. 마지막 하루에 관찰한 ${c.history.length}회 중 ${c.history.filter(v=>v[4]==='reachable').length}회는 깨끗한 물로 가는 길이 있었습니다.`):
      last?`<button id="study-last">이 섬의 마지막 주민 · ${esc(last.name)} #${last.id} 보기 ›</button>`:''
    const at=(t?:number)=>t===undefined?'기록 없음':num(c.tick-t)+'틱 전'
    const rows=[...c.history,[f.tick,f.thirst,f.water,f.action,f.status,f.tile,f.health] as const]
    const location=c.source===undefined?'':`<button id="study-source-link">${c.attempt===undefined?'관련 수원':'마지막 시도 수원'} ${siteLabel(c.source)} 보기 ›</button>`
    return profile+final+heading(`${esc(c.name)} · ${c.generation}세대 · ${num(c.tick)}틱 사망`)+
      cards(['마지막 음수',at(c.drink)],['마지막 채집',at(c.gather)],['죽기 직전 수원',status[f.status]])+
      p(`사망 직전 ${siteLabel(f.tile)}에서 보인 수원은 ${f.visible}곳, 물이 있고 오염이나 차단이 없는 곳은 ${f.usable}곳입니다. ${c.context?.reason?esc(c.context.reason):''}`)+
      (f.water?note(`물 ${f.water}개를 지닌 채 숨졌습니다. ${c.delays?'마지막 하루에 물을 갖고 갈증이 50 이상이었지만 대피·구조나 행동 대기로 일반 행동을 선택하지 못한 시간은 '+c.delays+'틱이었습니다.':''} 체력 피해를 먼저 계산하므로 마시기 전에 숨질 수 있습니다.`):'')+
      p(`마지막 채집 시도는 ${at(c.attempt)}, 다른 주민에게 물을 받은 시점은 ${at(c.received)}입니다.`)+location+
      heading('마지막 하루의 행동과 생존 상태')+
      table(['사망 전','행동','갈증','소지 물','체력','수원'],rows.map(([tick,thirst,water,action,s,,health])=>
        [tick===c.tick?'직전':String(c.tick-tick)+'틱',verb[action]??esc(action),num(thirst),String(water),num(health),status[s]]))+
      p('하루는 96틱입니다. 직전 행은 사망 처리 순간의 상태이며, 앞선 행은 8틱 간격으로 관찰한 기록입니다. 이전에 물을 마신 시점은 하루보다 오래전일 수도 있습니다.')+
      (c.peer?note(`사망 시점에 살아 있던 같은 연령대의 가까운 주민은 ${esc(c.peer.name)}(${c.peer.age}세)입니다. ${c.peer.history.length?'마지막 관찰 갈증은 '+num(c.peer.history.at(-1)![1])+'입니다. ':''}이후에도 생존했는지는 이 비교로 알 수 없습니다.`):note('사망 시점에 비교할 수 있는 같은 연령대의 생존자가 없습니다.'))+
      p('기록된 사인은 탈수입니다. 경로가 있었다고 해서 시간 안에 물을 마실 수 있었다고 단정할 수 없으며, 직전 환경만으로 이전 행동을 설명할 수도 없습니다.')
  }
  function sources(r:Water){
    const all=sites.filter(s=>s.name===r.seed).sort((a,b)=>b.attempts-a.attempts||a.id-b.id)
    const index=Math.max(0,all.findIndex(s=>s.id===source))
    const s=all[index]
    const mask=['사용 가능','고갈','오염','고갈·오염','차단','고갈·차단','오염·차단','세 조건 모두']
    const total=sum(s.ticks,x=>x),looks=sum(s.looks,x=>x)
    const outcomes=['길을 못 찾음','이동 중 단절','고갈','오염','차단','소지 한도','행동 중단','채집 성공']
    return picker('source','수원',all.map(q=>siteLabel(q.id)+' · 시도 '+num(q.attempts)+'회'),index)+
      cards(['경로 시도',num(s.attempts)+'회'],['채집 성공',pct(s.outcomes[7],s.attempts)],['얻은 물',num(s.units)+'개'])+
      heading('수원 상태가 달라진 시간과 관찰 횟수')+
      table(['상태','시간 비율','관찰 횟수','관찰 비율'],mask.map((label,i)=>[label,pct(s.ticks[i],total),num(s.looks[i]),pct(s.looks[i],looks)]))+
      p('여러 원인이 겹치는 틱을 별도 행에 두어 한 번씩만 셉니다. 시간은 주민이 사라진 뒤에도 100년까지 집계하며, 관찰은 주민이 물을 찾을 때 시야에 들어온 횟수입니다.')+
      heading('경로를 찾기 시작한 뒤의 결과')+
      table(['결과','횟수','비율'],outcomes.map((label,i)=>[label,num(s.outcomes[i]),pct(s.outcomes[i],s.attempts)]))+
      note('한 주민이 같은 수원을 여러 번 찾을 수 있습니다. 시야 안에 수원이 있어도 목적지로 선택하지 않을 수 있고, 이동 도중 물이 고갈되거나 행동이 바뀔 수도 있습니다.')
  }
  function clean(r:Water){
    const {scans}=r
    const trials=[r.base,r.control]
    return heading('같은 재해에서 수원 오염만 껐을 때')+
      table(['조건','탈수 사망','100년째 인구','멸종 시점'],trials.map((a,i)=>[i?'오염 끔':'기존',num(a.thirst),num(a.alive),a.extinct===null?'미관찰':fixed(a.extinct/5760)+'년']))+
      note('M4.5의 같은 섬에서 재해를 유지하고 물의 오염 여부만 바꿨습니다. 이동과 출생, 생존 시간도 함께 달라집니다. 사망자 수 차이만으로 개별 사망의 원인을 오염 하나로 확정할 수 없습니다.')+
      heading('기존 조건에서 주민이 물을 찾았을 때')+
      table(['탐색 결과','횟수','비율'],[['수원 후보 발견',scans.found],['시야 내 수원 없음',scans.outOfSight],
        ['물이 있으나 오염',scans.stockedPolluted],['고갈 또는 차단',scans.dryOrBlocked]].map(([k,n])=>[String(k),num(Number(n)),pct(Number(n),scans.total)]))+
      p('수원이 보여도 물이 없거나 길이 막혔을 수 있습니다. 후보 발견은 실제 채집 성공과 구분합니다.')
  }
  box.innerHTML=`<div class="gov-top"><strong></strong><select id="study-seed" aria-label="실험 시드"></select></div>
    <div class="gov-tabs">${Object.entries(sections).map(([k,title])=>`<button data-study-page="${k}">${title}</button>`).join('')}</div>
    <div class="gov-water" hidden>${['사망자별','수원별','오염 대조'].map((title,i)=>`<button data-audit="${i}">${title}</button>`).join('')}</div>
    <div class="gov-results" aria-live="polite"></div>`
  const select=box.querySelector<HTMLSelectElement>('#study-seed')!
  const results=box.querySelector<HTMLElement>('.gov-results')!
  const tabs=box.querySelectorAll<HTMLButtonElement>('[data-study-page]')
  const modes=box.querySelectorAll<HTMLButtonElement>('[data-audit]')
  const audit=box.querySelector<HTMLElement>('.gov-water')!
  function render(){
    const wet=page==='water'
    const n=page==='winter'?1000:30
    const pool=data.rows.filter(r=>r.n===n)
    const seeds=wet?data.water.map(r=>r.seed):['',...new Set(pool.map(r=>r.seed))]
    if(!seeds.includes(seed))seed=seeds[0]
    select.innerHTML=options(seeds.map(s=>s||'전체 시드'),seeds.indexOf(seed))
    const rows=pool.filter(r=>!seed||r.seed===seed)
    box.querySelector('.gov-top strong')!.textContent=wet?'M4.5 · 30명 · 100년':n===30?'30명 · 100년':'1,000명 · 첫해'
    tabs.forEach(b=>b.setAttribute('aria-pressed',String(page===b.dataset.studyPage)))
    audit.hidden=!wet
    modes.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===waterView)))
    results.innerHTML=page==='century'?century(rows):page==='effects'?matched(rows):page==='winter'?winter(rows):[history,sources,clean][waterView](which())
    const picker=results.querySelector<HTMLSelectElement>('select')
    if(picker)picker.onchange=()=>{
      const i=picker.selectedIndex
      if(page==='century')variant=codes[i]
      else if(page==='effects')effect=i
      else if(waterView===0){caseIndex=i;source=-1}
      else source=sites.filter(s=>s.name===seed).sort((a,b)=>b.attempts-a.attempts||a.id-b.id)[i].id
      render()
      results.querySelector('select')?.focus({preventScroll:true})
    }
    const final=results.querySelector<HTMLButtonElement>('#study-last')
    if(final)final.onclick=()=>{
      const r=which()
      caseIndex=r.cases.findIndex(c=>c.tick===r.base.extinct)
      render()
      results.querySelector('select')?.focus({preventScroll:true})
    }
    const link=results.querySelector<HTMLButtonElement>('#study-source-link')
    if(link)link.onclick=()=>{source=current(which()).source!;waterView=1;render()}
  }
  select.onchange=()=>{
    seed=select.selectedOptions[0].textContent!
    if(page!=='water'&&!select.selectedIndex)seed=''
    caseIndex=0
    source=-1
    render()
  }
  tabs.forEach(b=>b.onclick=()=>{
    page=b.dataset.studyPage as keyof typeof sections
    waterView=0;caseIndex=0;source=-1
    render()
  })
  modes.forEach((b,i)=>b.onclick=()=>{waterView=i;render()})
  render()
}
