import type { LongData } from '../../scripts/long-data.ts'

// The portable report embeds this function without its containing module.
export function bindLong(root:HTMLElement,{rows,first,controls}:LongData){
  type Trial=LongData['rows'][number]
  type Mode=Trial['mode']
  const modes:Mode[]=['off','words','skills','both']
  const label={off:'둘 다 끔',words:'언어만',skills:'기술만',both:'둘 다 켬'}
  const colors={off:'#9a4b26',words:'#186087',skills:'#77518e',both:'#28603c'}
  const dash={off:'5 3',words:'8 2 2 2',skills:'2 2',both:'none'}
  const pages={years:'300년 인구',effect:'기능 비교',family:'세대 교체',risk:'수원·재난',controls:'규칙 변경'}
  type Page=keyof typeof pages
  const YEAR=5760
  const fmt=(n:number)=>n.toLocaleString('ko-KR')
  const pct=(n:number,d:number)=>d?(100*n/d).toFixed(2)+'%':'—'
  const rate=(n:number,d:number)=>d?fmt(n)+'/'+fmt(d):'—'
  const sum=<T>(a:T[],f:(r:T)=>number)=>a.reduce((s,r)=>s+f(r),0)
  const date=(t:number|null)=>t===null?'없음':(t/YEAR).toFixed(2)+'년'
  const signed=(n:number)=>(n>0?'+':'')+n.toFixed(2)+'년'
  const duration=(r:Trial)=>(r.extinct??300*YEAR)/YEAR
  const average=(a:Trial[])=>sum(a,duration)/a.length
  const islands=[...new Set(rows.map(r=>r.seed))]
  const original=[...new Set(first.map(r=>r.seed))]
  const more=islands.some(name=>!original.includes(name))
  const esc=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const marker=(m:Mode)=>`<span class="long-key" style="color:${colors[m]}"><svg width="20" height="6" aria-hidden="true"><path d="M0 3H20" stroke="currentColor" stroke-width="3" stroke-dasharray="${dash[m]}"/></svg>${label[m]}</span>`
  const table=(head:string[],body:string[][])=>`<table><thead><tr>${head.map(x=>'<th scope="col">'+x+'</th>').join('')}</tr></thead>
    <tbody>${body.map(([key,...values])=>`<tr><th scope="row">${key}</th>${values.map(v=>'<td>'+v+'</td>').join('')}</tr>`).join('')}</tbody></table>`
  const cards=(...items:string[][])=>'<div class="gov-cards">'+items.map(([k,v])=>`<div>${k}<strong>${v}</strong></div>`).join('')+'</div>'
  let page:Page='years',year=30,limit=300
  const metrics={population:'전체 인구',descendants:'후손',young:'18세 미만'}
  let metric:keyof typeof metrics='population'
  let comparison=0
  root.classList.add('long-study')
  root.innerHTML=`<div class="gov-top"><strong>언어와 생활 기술</strong>
    <select aria-label="관찰할 섬" id="long-seed">
      <option value="">M6 세 섬</option>${more?`<option value="all">전체 ${islands.length}개 섬</option>`:''}
      ${islands.map(s=>`<option>${esc(s)}</option>`).join('')}
    </select></div>
    <div class="gov-tabs">${Object.entries(pages).map(([id,name])=>`<button data-long-tab="${id}">${name}</button>`).join('')}</div>
    <div class="long-results"></div>`
  const seed=root.querySelector<HTMLSelectElement>('#long-seed')!
  const output=root.querySelector<HTMLElement>('.long-results')!
  const tabs=root.querySelectorAll<HTMLButtonElement>('[data-long-tab]')
  const chosen=()=>!seed.value?original:seed.value==='all'?islands:[seed.value]
  const select=(m:Mode)=>rows.filter(r=>r.mode===m&&chosen().includes(r.seed))
  const eligible=(m:Mode,at:number)=>select(m).filter(r=>r.annual[at]>0).length
  const populationAt=(r:Trial,i:number)=>metric==='young'?(r.young[i]??0):
    (r.annual[i]??0)-(metric==='descendants'?(r.founders[i]??0):0)
  function firstYear(){
    const selected=first.filter(r=>chosen().includes(r.seed))
    if(!selected.length)return ''
    const nIslands=new Set(selected.map(r=>r.seed)).size
    return `<h3>초기 주민은 첫해에 얼마나 살아남았나</h3>`+
      table(['시작 인원','둘 다 끔','둘 다 켬'],[30,1000].map(n=>[fmt(n)+'명',...['off','both'].map(m=>{
        const k=sum(selected.filter(r=>r.n===n&&r.mode===m),r=>r.founders)
        return rate(k,n*nIslands)+'<br>'+pct(k,n*nIslands)
      })]))+
      `<p>M6의 첫해 실험 중 ${nIslands}개 섬입니다. 처음 살던 사람만 셉니다. 300년 관찰은 섬마다 30명으로 시작해 후손을 포함합니다.</p>`
  }

  function population(){
    const count=chosen().length
    const paths=modes.map(m=>{
      const group=select(m)
      return Array.from({length:limit+1},(_,i)=>sum(group,r=>populationAt(r,i)))
    })
    const max=Math.ceil(Math.max(1,...paths.flat())/10)*10
    const X=(i:number)=>39+399*i/limit,Y=(v:number)=>146-131*v/max
    const lines=paths.map((line,j)=>{
      const m=modes[j]
      return `<polyline points="${line.map((v,i)=>X(i).toFixed(1)+','+Y(v).toFixed(1)).join(' ')}" fill="none" stroke="${colors[m]}" stroke-width="${m==='both'?2.8:2}" stroke-dasharray="${dash[m]}" stroke-linejoin="round"/>`
    })
    output.innerHTML=cards(['섬당 시작 인원','30명'],['둘 다 켬 · 100년',rate(eligible('both',100),count)+'섬'],['둘 다 켬 · 300년',rate(eligible('both',300),count)+'섬'])+
      `<div class="gov-graph">
        <div class="long-range"><select aria-label="관찰할 인구" id="long-metric">${Object.entries(metrics).map(([k,v])=>`<option value="${k}" ${k===metric?'selected':''}>${v}${count>1?' 합계':''}</option>`).join('')}</select>
          <select aria-label="그래프 기간" id="long-limit">${[10,30,100,300].map(i=>`<option value="${i}" ${i===limit?'selected':''}>첫 ${i}년</option>`).join('')}</select></div>
        <svg id="long-graph" viewBox="0 0 455 174" role="img" aria-label="네 조건에서 ${limit}년간 연말 ${metrics[metric]} 변화">
          ${[0,max/2,max].map(v=>`<path d="M39 ${Y(v)}H438" stroke="#d7bf8d"/><text x="31" y="${Y(v)+5}" text-anchor="end">${v}</text>`).join('')}
          ${Array.from({length:6},(_,i)=>`<text x="${X(i*limit/5)}" y="166" text-anchor="middle">${i*limit/5}</text>`).join('')}
          ${lines.join('')}<g id="long-guide"></g>
        </svg>
        <label class="long-range"><span id="long-date"></span>
          <input id="long-year" type="range" min="0" max="${limit}" value="${year}" aria-label="경과 연도"></label>
      </div>
      <div id="long-detail" aria-live="polite"></div>
      <p>카드와 표의 존속은 주민이 한 명 이상 남은 섬을 셉니다. 평균 존속은 각 섬의 마지막 사망까지 걸린 시간을 최대 300년까지 셉니다. 그래프를 누르거나 막대를 움직이면 해당 연도의 인구를 볼 수 있습니다.</p>`+firstYear()
    const slider=output.querySelector<HTMLInputElement>('#long-year')!
    const range=output.querySelector<HTMLSelectElement>('#long-limit')!
    const graph=output.querySelector<SVGSVGElement>('#long-graph')!
    const show=()=>{
      year=Number(slider.value)
      output.querySelector('#long-date')!.textContent=year?year+'년 말':'시작'
      output.querySelector('#long-guide')!.innerHTML=`<path d="M${X(year)} 9V146" stroke="#6f5033" stroke-width="1.5" stroke-dasharray="3 2"/>`+
        paths.map((p,i)=>`<circle cx="${X(year)}" cy="${Y(p[year])}" r="4" fill="${colors[modes[i]]}" stroke="#fff8e3" stroke-width="1.4"/>`).join('')
      output.querySelector('#long-detail')!.innerHTML=table(['규칙',year?year+'년 인구':'시작 인구','존속한 섬','평균 존속'],modes.map((m,i)=>[
        marker(m),fmt(paths[i][year])+'명',rate(eligible(m,year),count),average(select(m)).toFixed(2)+'년'
      ]))
    }
    const metricPicker=output.querySelector<HTMLSelectElement>('#long-metric')!
    metricPicker.onchange=()=>{
      metric=metricPicker.value as keyof typeof metrics
      population()
      output.querySelector<HTMLSelectElement>('#long-metric')!.focus()
    }
    slider.oninput=show
    graph.onclick=e=>{
      const bounds=graph.getBoundingClientRect()
      slider.value=String(Math.round((((e.clientX-bounds.left)/bounds.width)*455-39)*limit/399))
      show()
    }
    range.onchange=()=>{
      limit=Number(range.value)
      year=Math.min(year,limit)
      population()
      output.querySelector<HTMLSelectElement>('#long-limit')!.focus()
    }
    show()
  }

  function effects(){
    const pairs:[Mode,Mode,string][]=[
      ['off','words','언어 추가 · 기술 끔'],['skills','both','언어 추가 · 기술 켬'],
      ['off','skills','기술 추가 · 언어 끔'],['words','both','기술 추가 · 언어 켬'],
      ['off','both','언어와 기술 함께 추가'],
    ]
    const results=pairs.map(([a,b,title])=>{
      const before=select(a),after=select(b)
      const bySeed=before.map(r=>{
        const start=duration(r),end=duration(after.find(q=>r.seed===q.seed)!)
        return {seed:r.seed,start,end,delta:end-start}
      })
      return {a,b,title,bySeed,change:average(after)-average(before)}
    })
    const pair=results[comparison]
    const scale=Math.max(1,...pair.bySeed.map(v=>Math.abs(v.delta)))
    output.innerHTML=`<label class="gov-picker">조건 바꾸기
      <select id="long-compare">${results.map((v,i)=>`<option value="${i}" ${i===comparison?'selected':''}>${v.title}</option>`).join('')}</select></label>`+
      cards(['추가 전 평균',average(select(pair.a)).toFixed(2)+'년'],['추가 후 평균',average(select(pair.b)).toFixed(2)+'년'],['평균 차이',signed(pair.change)])+
      `<div class="gov-graph"><div class="gov-scale"><b>존속 기간 감소</b><b>증가</b></div>
        ${pair.bySeed.map(v=>`<div class="long-bar">
          <span>${esc(v.seed)}</span><span class="long-track"><span style="width:${50*Math.abs(v.delta)/scale}%;${v.delta<0?'right:50%;background:#a4522a':'left:50%;background:#356c48'}"></span></span>
          <strong>${signed(v.delta)}</strong></div>`).join('')}</div>`+
      table(['섬',label[pair.a],label[pair.b]],pair.bySeed.map(v=>[esc(v.seed),v.start.toFixed(2)+'년',v.end.toFixed(2)+'년']))+
      '<h3>같은 섬에서 기능 하나를 바꾼 결과</h3>'+
      table(['추가한 기능','평균 차이','늘어난 섬'],results.slice(0,4).map(v=>[v.title,signed(v.change),rate(v.bySeed.filter(t=>t.delta>0).length,v.bySeed.length)]))+
      `<p class="gov-note">같은 시드로 시작해 설정을 바꾼 두 세계를 비교합니다. 차이는 추가 후에서 추가 전을 뺀 값입니다. 다른 기능의 상태에 따라 결과가 달라질 수 있어 차이를 더할 수 없습니다.</p>
      <p>각 섬의 존속 기간은 최대 300년까지만 계산했습니다. 300년 뒤의 생존은 알 수 없습니다. 선택한 시드의 관찰값이라 다른 섬에서도 같은 결과가 나온다고 단정하기 어렵습니다.</p>`
    const picker=output.querySelector<HTMLSelectElement>('#long-compare')!
    picker.onchange=()=>{
      comparison=Number(picker.value)
      effects()
      output.querySelector<HTMLSelectElement>('#long-compare')!.focus()
    }
  }
  type Measures={ [K in keyof Trial]:Trial[K] extends number?K:never }[keyof Trial]
  const total=(group:Trial[],key:Measures)=>sum(group,r=>r[key])
  function family(){
    const full=select('both')
    const births=total(full,'births')
    const failures={water:'물 부족',food:'식량 부족',health:'건강·피로',spacing:'출산 간격',distance:'거리',home:'거주지',newPair:'동반 기간',trust:'신뢰',limit:'자녀 수'}
    const missed=(key:keyof typeof failures|'checks'|'eligible')=>sum(full,r=>r.after?.[key]??0)
    const checks=missed('checks')
    const gaps=full.flatMap(r=>r.extinct!==null&&r.lastBirth!==null?[r.extinct-r.lastBirth]:[])
    const gap=gaps.length>1?date(Math.min(...gaps))+'~'+date(Math.max(...gaps)):date(gaps[0]??null)
    const generations=Array.from({length:Math.max(...full.map(r=>r.generation))},(_,i)=>full.flatMap(r=>r.cohorts.filter(c=>c.generation===i+1)))
    const reasons=(Object.keys(failures) as (keyof typeof failures)[]).sort((a,b)=>missed(b)-missed(a))
    output.innerHTML=cards(['태어난 후손',fmt(births)+'명'],['성인이 된 후손',fmt(total(full,'adult'))+'명'],['부모가 된 후손',fmt(total(full,'parents'))+'명'])+
      '<h3>언어와 기술을 켠 섬의 세대 교체</h3>'+
      table(['섬','출생','18세 전 사망','부모가 됨','최대 세대'],full.map(r=>[
        esc(r.seed),fmt(r.births),fmt(r.childDeaths),fmt(r.parents),fmt(r.generation)+'세대'
      ]))+
      '<p>관찰 중 18세에 도달한 후손을 성인으로 셉니다. 부모가 된 사람은 성인 수에도 포함합니다.</p>'+
      '<details><summary>세대별 생애 기록</summary>'+
      table(['세대','전체','성인','부모','탈수 사망'],generations.map((g,i)=>[
        (i+1)+'세대',fmt(sum(g,c=>c.total)),fmt(sum(g,c=>c.adult)),fmt(sum(g,c=>c.parents)),fmt(sum(g,c=>c.thirst))
      ]))+'<p>1세대는 처음 섬에 있던 주민입니다. 성인과 부모 수는 관찰 중 한 번이라도 해당 조건에 도달한 사람을 셉니다.</p></details>'+
      '<h3>마지막 출생부터 섬의 멸종까지</h3>'+
      table(['섬','마지막 출생','마지막 짝','멸종','출생 공백'],full.map(r=>[
        esc(r.seed),date(r.lastBirth),date(r.lastPair),r.extinct===null?'300년 존속':date(r.extinct),
        r.lastBirth===null?'—':date((r.extinct??300*YEAR)-r.lastBirth)
      ]))+
      `<p>시작부터 흐른 시간입니다. 마지막 짝은 두 사람 모두 18~48세인 동반자의 출산 조건을 마지막으로 검사한 시점입니다. 실제 출산에는 주거와 건강, 거리, 신뢰, 식량과 물 등의 조건도 필요합니다.</p>
      <p class="gov-note">출생 공백은 마지막 출생부터 멸종 또는 관찰 종료까지의 기간입니다. ${gaps.length?'멸종한 섬에서 출생 공백은 '+gap+'이었습니다.':''}</p>`+
      '<h3>마지막 출생 뒤의 출산 조건</h3>'+
      (checks?`<p>두 사람 모두 18~48세인 동반자의 출산 조건을 ${fmt(checks)}번 검사했습니다. 그중 ${fmt(missed('eligible'))}번은 아래 조건을 모두 충족했습니다.</p>`+
        table(['충족하지 못한 조건','해당 횟수','검사 중 비율'],reasons.filter(k=>missed(k)>0).map(k=>[failures[k],fmt(missed(k)),pct(missed(k),checks)]))+
        '<p>출산 간격은 이전 출생부터 6년 이상이어야 합니다. 같은 가족이라도 조건을 검사할 때마다 셉니다. 여러 조건이 동시에 부족할 수 있으며 조건을 모두 충족해도 반드시 출산하지는 않습니다.</p>':
        '<p>마지막 출생 뒤 두 사람 모두 18~48세인 동반자의 검사 기록이 없습니다.</p>')+
      '<h3>주민 100인년당 출생 빈도</h3>'+
      table(['규칙','출생 수','성인 비율','부모 비율'],modes.map(m=>{
        const a=select(m),n=total(a,'births')
        return [marker(m),(100*n/total(a,'personYears')).toFixed(2)+'명',pct(total(a,'adult'),n),pct(total(a,'parents'),n)]
      }))+
      '<p>모든 주민이 살아 있던 기간의 합으로 출생 수를 나눠 100인년당 출생 수를 구했습니다. 성인과 부모 비율은 각 조건에서 태어난 전체 후손을 기준으로 합니다. 분모가 없으면 —로 표시합니다.</p>'
  }
  function risk(){
    const full=select('both')
    const deaths=full.flatMap(r=>r.last.map(d=>({...d,seed:r.seed})))
    const thirst=sum(full,r=>r.causes.thirst)
    const causes:Record<string,string>={thirst:'탈수',hunger:'굶주림',age:'노화',disaster:'재해',bear:'곰',unknown:'미상'}
    const actions:Record<string,string>={explore:'탐색',move:'이동',gather:'채집',drink:'음수',eat:'식사',rest:'휴식',build:'건축',dead:'사망'}
    output.innerHTML=cards(['탈수 사망',fmt(thirst)+'명'],['물 소지',fmt(total(full,'carried'))+'명'],['재해 노출',fmt(total(full,'exposed'))+'명'])+
      '<h3>언어와 기술을 켠 섬의 사망 원인</h3>'+
      table(['섬','탈수','굶주림','노화','재해','곰'],full.map(r=>[esc(r.seed),...(['thirst','hunger','age','disaster','bear'] as const).map(k=>fmt(r.causes[k]))]))+
      `<p class="gov-note">탈수 사망자 중 직전 하루를 12번 모두 관찰한 ${fmt(total(full,'sampled'))}명 가운데 ${fmt(total(full,'unreachable'))}명은 매번 갈 수 있는 깨끗한 수원이 없었습니다. 탈수 사망자 중 ${fmt(total(full,'carried'))}명은 물을 가진 채 숨졌고 ${fmt(total(full,'exposed'))}명은 직전 하루 재해에 노출됐습니다. ${fmt(total(full,'delayed'))}명은 물을 가졌지만 위험에 대응하는 동안 물을 마시지 못한 적도 있습니다. 이 조건은 겹칠 수 있습니다.</p>`+
      (deaths.length?`<label class="gov-picker">사망 직전 하루
       <select id="long-death">${deaths.map((d,i)=>`<option value="${i}">${esc(d.seed)} · ${esc(d.name)} #${d.id} · ${causes[d.cause]??'미상'}</option>`).join('')}</select></label>
       <div id="long-record" aria-live="polite"></div>
       <p>섬마다 가장 늦게 숨진 10명까지 보여 줍니다. 수원 상태를 8틱마다 확인한 결과로 항목끼리 겹칠 수 있습니다. 경로 실패는 당사자가 시도한 경우만 셉니다. 물 마시기 지연은 가진 물이 있고 갈증이 50 이상이지만 다른 일로 마시지 못한 시간입니다. 위험 대응에는 재해 외에 곰과의 조우, 이웃 구조와 집 수리도 포함될 수 있습니다. 분모가 없으면 —로 표시합니다.</p>`:'')+
      '<h3>수원 접근과 재해 대피</h3>'+
      table(['규칙','후보 없음','경로 실패','경보 후 대피'],modes.map(m=>{
        const a=select(m)
        return [marker(m),pct(total(a,'missed'),total(a,'scans')),pct(total(a,'noPath'),total(a,'paths')),pct(total(a,'fled'),total(a,'warnings'))]
      }))+
      `<p>수원을 살핀 횟수 중 사용할 후보가 없던 비율, 경로를 시험한 횟수 중 실패한 비율, 첫 경보를 받은 뒤 하루 이내 대피한 비율입니다. 경보는 주민과 재난의 조합마다 처음 받은 한 건만 셉니다. 경보 전 이미 대피했거나 실험 종료 시점까지 하루가 남지 않은 경우는 뺐습니다.</p>
       <p>두 기능을 모두 켰을 때 수원 탐색 ${fmt(total(full,'scans'))}회, 경로 시험 ${fmt(total(full,'paths'))}회, 경보 ${fmt(total(full,'warnings'))}건을 관찰했습니다. 재해와 사망이 가까웠다는 사실만으로 사망 원인을 단정할 수 없습니다.</p>`
    if(!deaths.length)return
    const selectDeath=output.querySelector<HTMLSelectElement>('#long-death')!
    const show=()=>{
      const d=deaths[Number(selectDeath.value)]
      output.querySelector('#long-record')!.innerHTML=`<div class="long-case">
        <strong>${esc(d.name)} · ${d.generation}세대 · ${d.age}세 · ${causes[d.cause]??'미상'}</strong>
        <p>${date(d.tick)} 경과 · ${fmt(d.tick)}틱<br>마지막 행동은 ${actions[d.action]??esc(d.action)}, 소지한 물은 ${d.water}단위였습니다.</p>
        ${table(['주변 수원 조사','횟수'],[
          ['시야에 수원이 없음',rate(d.out,d.samples)],
          ['고갈된 수원이 있음',rate(d.dry,d.samples)],
          ['물은 있지만 오염된 수원이 있음',rate(d.polluted,d.samples)],
          ['차단된 수원이 있음',rate(d.blocked,d.samples)],
          ['깨끗한 물이 있으나 길이 없음',rate(d.unroutable,d.samples)],
          ['깨끗한 수원에 접근 가능',rate(d.reachable,d.samples)]
        ])}
        <p>경로 실패 ${fmt(d.noPath)}회 · 물 마시기 지연<br>위험 대응 ${fmt(d.delayed)}틱 · 행동 대기 ${fmt(d.busy)}틱<br>경보 ${fmt(d.warnings)}건 · 대피 ${fmt(d.fled)}건 · 재해 노출 ${fmt(d.danger)}틱${d.incident?' (최근 '+esc(d.incident)+')':''}</p>
      </div>`
    }
    selectDeath.onchange=show
    show()
  }
  function variations(){
    const seeds=chosen().filter(s=>original.includes(s))
    if(!controls){
      output.innerHTML='<p class="gov-note">이 빌드에 규칙 변경 실험 자료가 없습니다.</p>'
      return
    }
    if(!seeds.length){
      output.innerHTML='<p class="gov-note">규칙 변경 실험은 해솔섬, 바람골, 여울에서만 진행했습니다. 관찰할 섬을 바꾸면 해당 기록이 표시됩니다.</p>'
      return
    }
    const base=select('both').filter(r=>seeds.includes(r.seed))
    const conditions={clearTips:'수원 제보 보정',clearWarnings:'위험 경보 보정',muteWarnings:'경보 끔',emergencyDrink:'긴급 음수',noWaterPollution:'오염 방지'}
    const list=(Object.keys(conditions) as (keyof typeof conditions)[])
    const check=controls.checks.filter(r=>seeds.includes(r.seed))
    const n=sum(check,c=>c.pairs)
    const comparison=(name:string,records:{extinct:number|null;births:number;thirst:number}[])=>[
      name,(sum(records,r=>(r.extinct??100*YEAR)/YEAR)/records.length).toFixed(2)+'년',
      rate(records.filter(r=>r.extinct===null).length,records.length),
      fmt(sum(records,r=>r.births)),fmt(sum(records,r=>r.thirst))
    ]
    const linked=sum(check,r=>r.linked),early=sum(check,r=>r.underway)
    const exposure=!linked?'직전 하루에 직접 겪은 재해의 시작 시각을 확인할 수 있는 주민은 없었습니다.':
      early?`직전 하루에 겪은 재해의 시작 시각을 확인한 ${fmt(linked)}명 가운데 ${fmt(early)}명은 규칙을 바꾸기 전에 해당 재해가 시작됐습니다.`:
        `직전 하루에 겪은 재해의 시작 시각을 확인한 ${fmt(linked)}명 모두 규칙을 바꾼 뒤에 해당 재해가 시작됐습니다.`
    output.innerHTML=`<h3>처음부터 규칙 하나를 바꾼 100년 실험</h3>
      <p>M6의 ${seeds.map(esc).join(', ')} 기록입니다. 언어와 생활 기술을 모두 켠 상태에서 한 규칙만 바꿨습니다. 평균 존속은 100년까지만 측정했습니다.</p>`+
      table(['규칙','평균 존속','존속한 섬','출생','탈수 사망'],[
        comparison('기본',base.map(r=>({extinct:r.extinct!==null&&r.extinct<=100*YEAR?r.extinct:null,births:r.births,thirst:r.causes.thirst}))),
        ...list.map(k=>comparison(conditions[k],controls.years.filter(r=>seeds.includes(r.seed)&&r.key===k)))
      ])+
      `<p>보정은 낯선 표현 때문에 제보나 경보가 약해지는 효과만 없앱니다. 경보 끔은 주민 간 재해 경보를 차단합니다. 긴급 음수는 위험 대응이나 행동 대기 중 갈증이 95 이상이면 생존 판정 전에 가진 물을 마십니다. 오염 방지는 새 재해 오염을 막습니다.</p>
      <h3>같은 사람의 사망 직전으로 돌아가면</h3>
      <p>기본 조건에서 탈수로 숨진 ${fmt(sum(check,r=>r.deaths))}명을 대상으로 사망 나흘 전 또는 실험 시작 시점으로 돌아갔습니다. 그때 살아 있던 ${fmt(n)}명을 추적했습니다.</p>`+
      table(['바꾼 규칙','사망 시점 생존','3일 뒤 생존','3일 내 사망'],
        (['emergencyDrink','noWaterPollution','muteWarnings'] as const).map(k=>{
          const effects=check.map(r=>r.changes.find(c=>c.key===k)!)
          const after=sum(effects,c=>c.after)
          return [conditions[k],rate(sum(effects,c=>c.alive),n),rate(after,n),rate(n-after,n)]
        }))+
      `<p class="gov-note">주민별로 같은 시점에서 새 규칙을 섬 전체에 적용했습니다. 사망 시점은 원래 숨진 시각입니다. 마지막 열에는 그 시각까지 이미 숨진 사람도 포함됩니다. 3일 뒤 살아 있더라도 장기 생존은 알 수 없습니다.</p>
      <p>${exposure} 오염 방지를 켜도 바꾸기 전에 생긴 오염은 남습니다.</p>`
  }
  function render(){
    for(const b of tabs)b.setAttribute('aria-pressed',String(page===b.dataset.longTab))
    if(page==='years')population()
    if(page==='effect')effects()
    if(page==='family')family()
    if(page==='risk')risk()
    if(page==='controls')variations()
  }
  for(const b of tabs)b.onclick=()=>{page=b.dataset.longTab as Page;render()}
  seed.onchange=render
  render()
}
