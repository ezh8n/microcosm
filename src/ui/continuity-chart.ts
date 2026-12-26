import type { ContinuityData } from '../../scripts/continuity-data.ts'

// The standalone report embeds this function without its containing module.
export function bindContinuity(root:HTMLElement,{rows}:ContinuityData){
  type Row=ContinuityData['rows'][number]
  type Totals=NonNullable<Row['totals']>
  const pages={years:'인구 추이',effect:'규칙 비교',family:'세대 교체',water:'물과 사망'}
  type Page=keyof typeof pages
  const islandNames=rows.filter(r=>r.mode==='full').map(r=>r.seed)
  const original=islandNames.filter(s=>['해솔섬','바람골','여울'].includes(s))
  const extra=islandNames.filter(s=>!original.includes(s))
  const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const fmt=(v:number)=>v.toLocaleString('ko-KR')
  const years=(n:number)=>fmt(n)+'년'
  const difference=(n:number)=>(n>0?'+':'')+n.toFixed(2)+'년'
  const pct=(n:number,d:number)=>d?(100*n/d).toFixed(2)+'%':'—'
  const hundred=(n:number,d:number)=>d?(100*n/d).toFixed(2)+'명':'—'
  const sum=<T>(a:T[],get:(r:T)=>number)=>a.reduce((n,r)=>n+get(r),0)
  const durations=(a:Row[],limit:number)=>sum(a,r=>Math.min(r.extinct??limit,limit))/a.length
  const population=(a:Row[],year:number)=>sum(a,r=>r.annual[year]??0)
  const occupied=(a:Row[],year:number)=>a.filter(r=>r.annual[year]>0).length
  const duration=(r:Row)=>r.extinct===null?years(r.years)+' 이상':r.extinct.toFixed(2)+'년'
  const cards=(...items:string[][])=>'<div class="gov-cards">'+items.map(([k,v])=>`<div>${k}<strong>${v}</strong></div>`).join('')+'</div>'
  const table=(headers:string[],body:string[][])=>`<table><thead><tr>${headers.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead>
    <tbody>${body.map(([k,...values])=>`<tr><th scope="row">${k}</th>${values.map(v=>'<td>'+v+'</td>').join('')}</tr>`).join('')}</tbody></table>`
  const get=(seed:string,mode:'base'|'full')=>rows.find(r=>r.seed===seed&&r.mode===mode)!
  const horizon=(a:Row[])=>Math.min(...a.map(r=>r.years))
  const span=(s:string)=>horizon([get(s,'base'),get(s,'full')])
  const colors=['#97471d','#226346']
  const labels=['M7','M7.5']
  let page:Page='years'
  let limit=Math.min(...islandNames.map(span)),year=Math.min(limit,100)
  let metric:'people'|'islands'='people'
  root.classList.add('continuity-study')
  root.innerHTML=`<div class="gov-top"><strong>M7과 M7.5 비교</strong>
    <select aria-label="관찰할 섬" id="continuity-seed">
      <option value="">전체 ${islandNames.length}개 섬</option>
      <option value="original">기존 ${original.length}개 섬</option>
      <option value="extra">추가 ${extra.length}개 섬</option>
      ${islandNames.map(s=>`<option value="${esc(s)}">${esc(s)} · ${years(span(s))}</option>`).join('')}
    </select></div>
    <div class="gov-tabs">${Object.entries(pages).map(([id,name])=>`<button data-continuity-tab="${id}">${name}</button>`).join('')}</div>
    <div class="continuity-results"></div>`
  const seed=root.querySelector<HTMLSelectElement>('#continuity-seed')!
  const output=root.querySelector<HTMLElement>('.continuity-results')!
  const tabs=root.querySelectorAll<HTMLButtonElement>('[data-continuity-tab]')
  const chosen=()=>seed.value==='original'?original:seed.value==='extra'?extra:seed.value?[seed.value]:islandNames
  const groups=()=>[chosen().map(s=>get(s,'base')),chosen().map(s=>get(s,'full'))]
  const full=()=>groups()[1].map(r=>r.totals!)
  const totals=(f:(g:Totals[])=>string)=>groups().map(g=>f(g.map(r=>r.totals!)))
  const allYears=()=>{
    const common=Math.min(...chosen().map(span))
    const longer=chosen().filter(s=>span(s)>common)
    return longer.length?`관찰 기간은 ${longer.map(s=>esc(s)+' '+years(span(s))).join(', ')}, 나머지 섬은 ${years(common)}입니다.`:
      `${years(common)} 동안의 누적 기록입니다.`
  }
  function timeline(){
    const [base,changed]=groups()
    const common=horizon([...base,...changed])
    const n=changed.length
    const read=metric==='people'?population:occupied
    const lines=[base,changed].map(g=>Array.from({length:limit+1},(_,i)=>read(g,i)))
    const peak=Math.max(...lines.flat())
    const max=metric==='people'?Math.ceil(peak/10)*10:n
    const X=(i:number)=>42+388*i/limit,Y=(v:number)=>146-127*v/max
    const graph=lines.map((points,j)=>
      `<polyline points="${points.map((v,i)=>X(i).toFixed(1)+','+Y(v).toFixed(1)).join(' ')}" fill="none" stroke="${colors[j]}" stroke-width="2.6" stroke-dasharray="${j?'none':'6 3'}" stroke-linejoin="round"/>`)
    const periods=[...new Set([10,30,100,300,common].filter(x=>x<=common))]
    const measure=metric==='people'?'인구':'존속한 섬'
    const extended=changed.filter(r=>r.years>common)
    output.innerHTML=cards(
      ['M7.5 · 100년',occupied(changed,100)+'/'+n+'섬'],
      ['M7.5 · '+years(common),occupied(changed,common)+'/'+n+'섬'],
      ['평균 존속 차이',difference(durations(changed,common)-durations(base,common))])+
      (extended.length?`<p>${extended.map(r=>esc(r.seed)+'을 선택하면 '+years(r.years)+'까지 볼 수 있습니다.').join(' ')}</p>`:'')+
      `<div class="gov-graph">
        <div class="continuity-range">
          <select aria-label="관찰할 지표" id="continuity-metric">
            <option value="people">연말 인구${n>1?' 합계':''}</option>
            <option value="islands" ${metric==='islands'?'selected':''}>존속한 섬 수</option>
          </select>
          <select aria-label="그래프 기간" id="continuity-limit">${periods.map(i=>`<option value="${i}" ${limit===i?'selected':''}>첫 ${years(i)}</option>`).join('')}</select>
        </div>
        <svg id="continuity-graph" viewBox="0 0 455 176" role="img" aria-label="두 규칙에서 ${years(limit)}간 ${measure} 변화">
          ${[...new Set([0,Math.round(max/2),max])].map(v=>`<path d="M42 ${Y(v)}H430" stroke="#d7bf8d"/><text x="34" y="${Y(v)+5}" text-anchor="end">${fmt(v)}</text>`).join('')}
          ${Array.from({length:6},(_,i)=>`<text x="${X(i*limit/5)}" y="167" text-anchor="middle">${fmt(i*limit/5)}</text>`).join('')}
          ${graph.join('')}<g id="continuity-guide"></g>
        </svg>
        <div class="gov-legend"><span style="--ink-line:${colors[0]}">M7 · 기존</span><span style="--ink-line:${colors[1]}">M7.5 · 새 규칙</span></div>
        <label class="continuity-range"><span id="continuity-date"></span>
          <input id="continuity-year" type="range" min="0" max="${limit}" value="${year}" aria-label="경과 연도"></label>
      </div>
      <div id="continuity-detail" aria-live="polite"></div>
      <p>그래프를 누르거나 막대를 움직이면 그해 인구와 주민이 한 명 이상 남은 섬 수를 볼 수 있습니다. 섬마다 ${fmt(changed[0].annual[0])}명으로 시작했고 이후 인구에는 후손도 포함됩니다. 외부 이주가 없어 마지막 주민이 숨진 뒤의 인구는 0으로 기록했습니다.</p>
      <h3>마지막 주민이 숨질 때까지</h3>`+
      table(['섬','M7','M7.5'],changed.map((r,i)=>[esc(r.seed),duration(base[i]),duration(r)]))+
      `<p>평균 존속은 각 섬에서 마지막 주민이 숨지기까지의 시간을 최대 ${years(common)}까지 셉니다. 평균 차이는 M7.5에서 M7을 뺀 값입니다. 관찰이 끝나도 주민이 남은 섬은 그 뒤의 수명을 알 수 없습니다.</p>`+
      `<h3>처음 살던 주민의 첫해 생존</h3>`+
      table(['규칙','첫해 생존','생존율'],[base,changed].map((g,i)=>{
        const lived=sum(g,r=>r.founders1),started=population(g,0)
        return [labels[i],fmt(lived)+'/'+fmt(started)+'명',pct(lived,started)]
      }))
    const slider=output.querySelector<HTMLInputElement>('#continuity-year')!
    const period=output.querySelector<HTMLSelectElement>('#continuity-limit')!
    const picker=output.querySelector<HTMLSelectElement>('#continuity-metric')!
    const svg=output.querySelector<SVGSVGElement>('#continuity-graph')!
    const show=()=>{
      year=Number(slider.value)
      output.querySelector('#continuity-date')!.textContent=year?years(year)+' 말':'시작'
      output.querySelector('#continuity-guide')!.innerHTML=`<path d="M${X(year)} 10V146" stroke="#725335" stroke-width="1.5" stroke-dasharray="3 2"/>`+
        lines.map((v,i)=>`<circle cx="${X(year)}" cy="${Y(v[year])}" r="${i?3.5:5.5}" fill="${colors[i]}" stroke="#fff8e3" stroke-width="1.4"/>`).join('')
      output.querySelector('#continuity-detail')!.innerHTML=table(
        ['규칙',year?years(year)+' 인구':'시작 인구','존속한 섬','평균 존속'],
        [base,changed].map((g,i)=>[labels[i],fmt(population(g,year))+'명',occupied(g,year)+'/'+n,durations(g,common).toFixed(2)+'년']))
    }
    slider.oninput=show
    svg.onclick=e=>{
      const box=svg.getBoundingClientRect()
      slider.value=String(Math.round((((e.clientX-box.left)/box.width)*455-42)*limit/388))
      show()
    }
    picker.onchange=()=>{
      metric=picker.value as typeof metric
      timeline()
      output.querySelector<HTMLSelectElement>('#continuity-metric')!.focus()
    }
    period.onchange=()=>{
      limit=Number(period.value)
      year=Math.min(year,limit)
      timeline()
      output.querySelector<HTMLSelectElement>('#continuity-limit')!.focus()
    }
    show()
  }
  const rules={
    base:['새 규칙 모두','기존 M7과 새 규칙을 모두 적용한 M7.5를 비교합니다.'],
    noCare:['아이 돌봄','추가로 아이에게 물과 열매를 건네거나, 떨어진 자녀에게 돌아가는 행동만 끕니다. 기존 부모 지원은 유지합니다.'],
    noHousehold:['동반자 재회·동거','동반자를 찾아가고, 빈자리가 있는 동반자의 집에 함께 사는 행동만 끕니다. 기존 동반자와 출산 조건은 유지합니다.'],
    noEmergency:['긴급 음수','위험에 대응하거나 행동을 기다리는 중에 가진 물을 급히 마시는 행동만 끕니다.'],
    noWaterworks:['우물과 빗물','우물을 짓고, 빗물을 모아 끓이고, 우물에서 물을 긷는 행동만 끕니다.'],
    noSignals:['위험을 알리는 몸짓','위험을 목격한 주민이 이웃에게 경고와 함께 보내는 몸짓만 끕니다.']
  }
  type Rule=keyof typeof rules
  let rule:Rule='base'
  function effects(){
    const selected=chosen()
    const available=(Object.keys(rules) as Rule[]).filter(k=>rows.some(r=>r.mode===k&&selected.includes(r.seed)))
    if(!available.includes(rule))rule='base'
    const before=rows.filter(r=>r.mode===rule&&selected.includes(r.seed))
    const after=before.map(r=>get(r.seed,'full'))
    const end=horizon([...before,...after])
    const meanBefore=durations(before,end),meanAfter=durations(after,end)
    const deltas=before.map((r,i)=>durations([after[i]],end)-durations([r],end))
    const extent=Math.max(1,...deltas.map(Math.abs))
    const count=before.length
    output.innerHTML=`<label class="gov-picker">비교할 규칙
      <select id="continuity-rule">${available.map(k=>`<option value="${k}" ${rule===k?'selected':''}>${rules[k][0]}</option>`).join('')}</select></label>
      <p>${rules[rule][1]}</p>`+
      cards(['규칙 끔',meanBefore.toFixed(2)+'년'],['모두 켬',meanAfter.toFixed(2)+'년'],['평균 존속 차이',difference(meanAfter-meanBefore)])+
      `<h3>규칙을 켜면 얼마나 오래 이어졌나</h3>
      <div class="gov-graph">
        <div class="continuity-scale"><span>짧아짐</span><span>길어짐</span></div>
        ${deltas.map((d,i)=>`<div class="continuity-bar"><span>${esc(before[i].seed)}</span>
          <div aria-hidden="true"><span style="background:${colors[d>0?1:0]};left:${50+Math.min(0,d)*50/extent}%;width:${50*Math.abs(d)/extent}%"></span></div>
          <strong>${difference(d)}</strong></div>`).join('')}
      </div>
      <p>같은 섬에서 규칙을 켰을 때의 존속 기간에서 껐을 때의 기간을 뺐습니다. 각 섬을 최대 ${years(end)}까지 세므로 종료 시점에 두 조건 모두 주민이 남았다면 차이는 0년입니다.</p>
      <h3>${years(end)} 말의 인구와 존속</h3>`+
      table(['조건','인구','존속한 섬','존속 비율'],[before,after].map((g,i)=>[
        i?'모두 켬':'규칙 끔',fmt(population(g,end))+'명',occupied(g,end)+'/'+count,pct(occupied(g,end),count)
      ]))+
      `<p class="gov-note">두 조건을 함께 관찰한 ${count}개 섬만 비교했습니다. 처음부터 규칙을 바꾸면 이후 태어나는 사람과 행동도 달라질 수 있습니다. 표본이 작아 다른 섬에서도 같은 결과가 나온다고 단정할 수 없습니다.</p>`+
      (available.length===1?'<p>선택한 섬에는 개별 규칙을 끈 실험이 없습니다. 기존 섬을 선택하면 규칙별 비교를 볼 수 있습니다.</p>':'')
    const select=output.querySelector<HTMLSelectElement>('#continuity-rule')!
    select.onchange=()=>{
      rule=select.value as Rule
      effects()
      output.querySelector<HTMLSelectElement>('#continuity-rule')!.focus()
    }
  }
  function family(){
    const group=full()
    const births=sum(group,r=>r.births),adult=sum(group,r=>r.adult),parents=sum(group,r=>r.parents)
    const heads=['후손의 생애',...labels]
    const number=(key:'births'|'adult'|'parents'|'infantDeaths'|'childDeaths')=>totals(g=>fmt(sum(g,r=>r[key])))
    const share=(key:'adult'|'parents'|'infantDeaths')=>totals(g=>pct(sum(g,r=>r[key]),sum(g,r=>r.births)))
    output.innerHTML=cards(['M7.5 출생',fmt(births)+'명'],['18세 도달',fmt(adult)+'명'],['부모가 됨',fmt(parents)+'명'])+
      `<p>${allYears()} 섬에서 태어난 후손의 기록만 셉니다.</p>`+
      table(heads,[
        ['출생 수',...number('births')],
        ['100인년당 출생',...totals(g=>hundred(sum(g,r=>r.births),sum(g,r=>r.personYears)))],
        ['2세 전 사망',...number('infantDeaths')],
        ['2세 전 사망 비율',...share('infantDeaths')],
        ['18세 전 사망',...number('childDeaths')],
        ['종료 시 18세 미만',...totals(g=>fmt(sum(g,r=>r.births-r.adult-r.childDeaths)))],
        ['18세 도달',...number('adult')],
        ['18세 도달 비율',...share('adult')],
        ['부모가 됨',...number('parents')],
        ['부모가 된 비율',...share('parents')],
        ['가장 먼 후손',...totals(g=>fmt(Math.max(...g.map(r=>r.generation)))+'세대')]
      ])+
      `<p>비율의 분모는 관찰 중 태어난 후손 전체입니다. 관찰이 끝날 때 아직 어린 주민도 포함합니다. 18세 전 사망에는 2세 전 사망도 들어갑니다. 100인년당 출생 수는 처음 살던 주민과 후손의 생존 기간을 합한 100년당 출생 수입니다.</p>
      <h3>M7.5에서 이어진 세대</h3>`+
      table(['섬','출생','18세 도달','부모','최대 세대'],groups()[1].map(r=>{
        const v=r.totals!
        return [esc(r.seed),fmt(v.births),fmt(v.adult),fmt(v.parents),fmt(v.generation)]
      }))+
      `<p>처음 살던 주민은 0세대입니다. 한 번이라도 자녀를 둔 후손은 부모로 한 번만 셉니다.</p>
      <h3>M7.5에서 가족을 돌본 기록</h3>`+
      table(['행동','누적 합계'],[
        ['아이에게 물과 열매 건네기',fmt(sum(group,r=>r.counts.care))+'개'],
        ['자녀·동반자와 재회',fmt(sum(group,r=>r.counts.reunion))+'회'],
        ['동반자 집에 입주',fmt(sum(group,r=>r.counts.cohabit))+'회']
      ])+
      '<p>물과 열매는 추가 돌봄으로 건넨 양입니다. 같은 주민의 행동도 일어날 때마다 셉니다. 분모가 없으면 —로 표시합니다.</p>'
  }
  function water(){
    const group=full()
    const water=(key:keyof Totals['works'])=>sum(group,r=>r.works[key])
    const sources=water('groundwater')+water('rain')
    const remaining=sources-water('drawn')-water('lost')
    const counts=(key:keyof Totals['counts'])=>fmt(sum(group,r=>r.counts[key]))+'회'
    const deaths=(key:keyof Totals['causes'])=>totals(g=>fmt(sum(g,r=>r.causes[key]))+'명')
    output.innerHTML=cards(['M7.5 탈수 사망',fmt(sum(group,r=>r.causes.thirst))+'명'],['긴급 음수',counts('emergency')],['우물 건설',counts('well')])+
      `<p>${allYears()}</p>`+
      table(['사망 기록',...labels],[
        ['전체 사망',...totals(g=>fmt(sum(g,r=>r.deaths))+'명')],
        ['탈수',...deaths('thirst')],
        ['굶주림',...deaths('hunger')],
        ['노화',...deaths('age')],
        ['재해',...deaths('disaster')],
        ['곰',...deaths('bear')],
        ['사망 중 탈수 비율',...totals(g=>pct(sum(g,r=>r.causes.thirst),sum(g,r=>r.deaths)))],
        ['100인년당 탈수 사망',...totals(g=>hundred(sum(g,r=>r.causes.thirst),sum(g,r=>r.personYears)))],
        ['총 생존 기간',...totals(g=>fmt(Math.round(sum(g,r=>r.personYears)))+'인년')]
      ])+
      `<p>처음 살던 주민과 후손 모두를 셉니다. 인구가 커지거나 오래 살면 사망자 수도 늘 수 있어, 주민들이 살아 있던 기간을 합한 100년당 탈수 사망 수도 함께 표시합니다.</p>
      <h3>M7.5에서 우물에 모은 물</h3>`+
      table(['물의 이동','횟수','물의 양'],[
        ['지하수 유입','—',fmt(water('groundwater'))],
        ['빗물 받기',counts('rain'),fmt(water('rain'))],
        ['빗물 끓이기',counts('filter'),fmt(water('filtered'))],
        ['물통에 긷기',counts('draw'),fmt(water('drawn'))],
        ['집 붕괴로 잃은 물','—',fmt(water('lost'))],
        ['우물에 남은 물','—',fmt(remaining)]
      ])+
      `<p>물의 양은 게임 속 물 한 개를 기준으로 셉니다. 모은 물 ${fmt(sources)}개는 지하수와 빗물의 합입니다. 끓인 빗물은 이미 받은 물에 포함됩니다. 물통에 담은 뒤 실제로 마셨는지는 이 장부만으로 알 수 없습니다.</p>
      <h3>M7.5에서 이웃에게 위험을 알린 몸짓</h3>`+
      table(['행동','누적 합계'],[
        ['위험을 보고 몸짓으로 경고',counts('signal')],
        ['익힌 몸짓을 다시 알아봄',counts('recognize')]
      ])+
      '<p>이웃의 몸짓을 보고 현장에서 뜻을 확인한 뒤 다시 알아본 횟수입니다. 같은 주민도 여러 번 셀 수 있습니다. 개별 행동의 영향은 규칙 비교에서 살펴볼 수 있습니다.</p>'
  }
  function render(){
    for(const b of tabs)b.setAttribute('aria-pressed',String(page===b.dataset.continuityTab))
    if(page==='years')timeline()
    if(page==='effect')effects()
    if(page==='family')family()
    if(page==='water')water()
  }
  for(const b of tabs)b.onclick=()=>{page=b.dataset.continuityTab as Page;render()}
  seed.onchange=()=>{
    limit=Math.min(...chosen().map(span))
    year=Math.min(year,limit)
    render()
  }
  render()
}
