import data from '../../docs/PRESSURE.json' with {type:'json'}

import type centuryRows from '../../docs/M3_CENTURY.json'
import type crowdedRows from '../../docs/M3_CROWDED.json'

// This function also runs inside the offline report. Keep it independent of the application.
export function bindAnalysis(box:HTMLElement,report:typeof data,sourceCSV:string,centuries:typeof centuryRows,crowded:typeof crowdedRows) {
  const select = <T extends HTMLElement=HTMLElement>(s:string)=>box.querySelector<T>(s)!
  const counts = (n:number)=>n.toLocaleString('ko-KR')
  const rate = (n:number,d:number)=> d ? (n/d*100).toFixed(2)+'%' : '—'
  const delta = (n:number,d:number)=> (n>0?'+':n<0?'−':'')+(Math.abs(n)*100/d).toFixed(2)+'%p'
  const colour = (v:number)=>v<0?'loss':'gain'
  const escape = (label:string)=>label.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const options = (labels:string[])=>labels.map((s,i)=>`<option value="${i}">${escape(s)}</option>`).join('')
  const columns=['전체','1~30일','31~60일','겨울']
  const sites=sourceCSV.trim().split(/\r?\n/).slice(1).map(s=>{
    const [seed,mode,period,...raw]=s.split(',')
    const [x,y,ticks,crowded,empty,peak,stock,cap,conflicts,users,gathered]=raw.map(Number)
    return {seed,mode,period,x,y,ticks,crowded,empty,peak,stock,cap,conflicts,users,gathered}
  })
  box.innerHTML=`<div class="analysis-head"><b>협력과 생존</b>
    <select aria-label="분석 시드">${options(['전체 시드',...report.bySeed.map(r=>r.seed)])}</select></div>
    <small id="population-note"></small>
    <div class="analysis-tabs">${['겨울 실험','수원별 혼잡','지원자 생존','M3 세대'].map((s,i)=>`<button data-panel="${i}">${s}</button>`).join('')}</div>
    <div class="analysis-content"></div>`
  let tab=0, period=0, mode=1
  let chosen = ''
  const seed=select<HTMLSelectElement>('select')
  const area=select('.analysis-content')
  const table=(headers:string[],rows:(string|number)[][])=>`<table><thead><tr>${headers.map(s=>'<th>'+s+'</th>').join('')}</tr></thead>
    <tbody>${rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table>`
  const update=()=>{
    const index=Number(seed.value)
    const r=index ? report.bySeed[index-1]:report.summary
    const off=r.none,on=r.both
    const base=report.population*(index?1:report.bySeed.length)
    select('#population-note').textContent='M2 재실험 · 조건별 '+counts(base)+'명 · 60일 경과'
    box.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.panel)===tab)))
    if (tab===3) {
      select('#population-note').textContent='M3 세대 교체 · 조건별 '+counts(base)+'명 · 60일 경과'
      const group=crowded.filter(row=>!index || row.seed===report.bySeed[index-1].seed)
      const total=(i:number,key:'foundersAlive'|'descendantsAlive'|'births'|'alive')=>
        group.reduce((v,row)=>v+row.arms[i][key],0)
      const series=centuries.filter(row=>!index || row.seed===report.bySeed[index-1].seed)
      const diff=total(3,'foundersAlive')-total(0,'foundersAlive')
      const chart=series.length ? `<h4>30명으로 시작한 섬의 100년</h4>
        <svg class="century" viewBox="0 0 420 127" role="img" aria-label="경과 연도별 생존 인구">
          ${[0,30,60,90,120].map(y=>`<text x="22" y="${104-y*.8}" text-anchor="end">${y}</text><path d="M28 ${101-y*.8}H401" stroke="#dacba9"/>`).join('')}
          ${[0,20,40,60,80,100].map(x=>`<text x="${29+x*3.69}" y="120" text-anchor="middle">${x}년</text>`).join('')}
          ${series.map(row=>{
            const color=['#3273a1','#438343','#b76724'][centuries.indexOf(row)]
            const dots=row.history.map(t=>[29+t.year*3.69,101-t.alive*.8])
            return `<polyline stroke="${color}" fill="none" stroke-width="2.3" points="${dots.map(p=>p.join(',')).join(' ')}"/>
              ${dots.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="2.7" fill="${color}"><title>${row.seed} · ${row.history[i].year}년 뒤 ${row.history[i].alive}명</title></circle>`).join('')}`
          }).join('')}
        </svg>
        ${table(['시드','출생','사망','최종 인구','세대'],series.map(row=>[
          `<b style="color:${['#3273a1','#356938','#a45017'][centuries.indexOf(row)]}">${row.seed}</b>`,
          row.births,row.deaths,row.descendantsAlive,row.generation]))}
        <small>세 섬의 초기 주민은 100년 뒤 모두 사망했습니다. 최종 인구는 섬에서 태어난 후손입니다. 연도별 점은 시작, 1년, 이후 10년 간격의 관측값입니다.</small>`
        : '<p>30명으로 시작하는 100년 실험은 해솔섬, 바람골, 여울에서 진행했습니다. 분석 시드를 바꾸면 결과를 볼 수 있습니다.</p>'
      area.innerHTML=`<h4>첫 세대의 생존과 아이들의 탄생</h4>
        ${table(['교류 설정','첫 세대 생존율','출생','자녀 생존','총 인구'],['둘 다 끔','수원만','나눔만','둘 다 켬'].map((s,i)=>[
          s,rate(total(i,'foundersAlive'),base),total(i,'births'),total(i,'descendantsAlive'),counts(total(i,'alive'))]))}
        <p>두 기능을 켰을 때 첫 세대 생존율 차이는 <strong class="${colour(diff)}">${delta(diff,base)}</strong>입니다. 출산과 돌봄을 포함한 결과입니다.</p>
        <small>자녀 생존은 출생 시점과 무관하게 60일째 살아 있는 아이의 수입니다. 이 실험에서는 겨울 재생량을 바꾸지 않았습니다.</small>
        ${chart}`
    } else if (tab===0) {
      const rows=[
        ['기본 환경',off.at60,on.at60],['물 2배',off.boost.water,on.boost.water],
        ['열매 2배',off.boost.food,on.boost.food],['둘 다 2배',off.boost.both,on.boost.both],
      ] as const
      area.innerHTML=`<h4>겨울부터 재생량을 바꾸면</h4>
        <div class="analysis-key"><span>두 기능 끔</span><span>두 기능 켬</span><small>60일 뒤 생존율</small></div>
        ${rows.map(([label,a,b])=>`<div class="duo-row"><b>${label}</b>
          <div>${[a,b].map(v=>`<span><b><i style="width:${v/base*100}%"></i></b>${rate(v,base)}</span>`).join('')}</div>
          <strong class="${colour(b-a)}">${delta(b-a,base)}</strong></div>`).join('')}
        <small>겨울 첫날 자정 직전의 세계를 복사해 재생에 성공할 때마다 채워지는 양만 바꿨습니다. 칸별 재고 상한은 같습니다.</small>
        ${table(['생존자 수','두 기능 끔','두 기능 켬'],[
          ['30일 뒤',counts(off.at30),counts(on.at30)],['겨울 직전',counts(off.preWinter),counts(on.preWinter)],
          ['60일 뒤 · 기본',counts(off.at60),counts(on.at60)],['60일 뒤 · 열매 2배',counts(off.boost.food),counts(on.boost.food)]])}
        <p>기본 환경에서는 협력한 쪽의 생존자가 겨울에 더 많이 줄었습니다. 다섯 섬 모두 열매 재생량만 늘리면 협력한 쪽이 더 많이 살아남았습니다.</p>
        <small>두 기능은 수원 위치 공유와 물·열매 나눔입니다. 이 실험에서는 출생과 노화를 통한 사망을 제외했습니다.</small>`
    } else if (tab===1) {
      const key=(['whole','early','late','winter'] as const)[period]
      const left=off[key],right=on[key]
      const metrics:(string|number)[][]=[
        ['수원당 채집 인원',... [left,right].map(x=>(x.users/x.activeSources).toFixed(1))],
        ['동시 접근 비중',... [left,right].map(x=>rate(x.crowdedTicks,x.waterSeekerTicks))],
        ['빈 수원 접근',... [left,right].map(x=>rate(x.emptyTicks,x.waterSeekerTicks))],
        ['물가 열매 잔량',... [left,right].map(x=>rate(x.foodStock,x.foodCap))],
        ['물 경쟁¹',... [left,right].map(x=>(x.waterConflicts*report.day*100/x.personTicks).toFixed(2))],
        ['열매 경쟁¹',... [left,right].map(x=>(x.foodConflicts*report.day*100/x.personTicks).toFixed(2))],
      ]
      area.innerHTML=`<div class="analysis-head"><b>수원 이용과 주변 식량</b>
        <select aria-label="분석 기간">${options(columns)}</select></div>
        ${table(['측정값','두 기능 끔','두 기능 켬'],metrics)}
        <small>같은 수원을 두 명 이상이 목표로 한 시간의 비중입니다. 열매 잔량은 목표 수원 13칸 안의 재고를 합산한 비율입니다. ¹ 생존자 100명당 하루 사건 수</small>
        <div class="analysis-head sites"><b>개별 수원</b>
        <select aria-label="수원 실험 조건">${options(['두 기능 끔','두 기능 켬'])}</select></div>
        <select class="source" aria-label="개별 수원"></select><div class="site-info"></div>`
      const periodBox=select<HTMLSelectElement>('[aria-label="분석 기간"]')
      periodBox.value=String(period)
      periodBox.onchange=()=>{ period=Number(periodBox.value);update() }
      const modeBox=select<HTMLSelectElement>('[aria-label="수원 실험 조건"]')
      modeBox.value=String(mode)
      modeBox.onchange=()=>{ mode=Number(modeBox.value);update() }
      const list=sites.filter(s=>s.period===key && s.mode===(mode?'both':'none') && (!index || s.seed===report.bySeed[index-1].seed) && s.ticks>0)
        .sort((a,b)=>b.crowded-a.crowded||b.ticks-a.ticks)
      const field=select<HTMLSelectElement>('.source')
      field.innerHTML=options(list.map(s=>`${s.seed} (${s.x}, ${s.y}) · ${s.users}명 채집`))
      const siteID = (s:typeof sites[number])=>[s.seed,s.x,s.y].join('/')
      field.selectedIndex=Math.max(0,list.findIndex(s=>siteID(s)===chosen))
      const details=()=>{
        const s=list[Number(field.value)]
        chosen=s ? siteID(s):''
        select('.site-info').innerHTML=s?`<div class="site-gauge"><i style="width:${rate(s.crowded,s.ticks)}"></i></div>
          <p>동시 접근 ${rate(s.crowded,s.ticks)} · 최대 ${s.peak}명 · 물 ${counts(s.gathered)}단위 채집</p>
          <small>주변 열매 잔량 ${rate(s.stock,s.cap)} · 빈 수원 접근 ${rate(s.empty,s.ticks)} · 물 경쟁 ${s.conflicts}건<br>동시 접근한 누적 시간이 긴 수원부터 표시합니다.</small>`:'접근 기록이 없습니다.'
      }
      field.onchange=details
      details()
    } else {
      const d=r.donors
      const rows=[['전체',d.all],['마지막 1개',d.last],['여분 보유',d.spare],['물',d.water],['열매',d.food]] as const
      const pairs=[['전체',d.pairs.all],['마지막 1개',d.pairs.last],['여분 보유',d.pairs.spare]] as const
      area.innerHTML=`<h4>처음 나눠 준 뒤의 생존율</h4>
        ${table(['첫 지원','인원','1일 뒤','7일 뒤','60일째'],rows.map(([s,x])=>[s,counts(x.n),rate(x.after1.alive,x.after1.n),rate(x.after7.alive,x.after7.n),rate(x.at60,x.n)]))}
        <small>한 사람의 첫 지원만 셉니다. 1일·7일 뒤 생존율은 해당 기간을 끝까지 관찰할 수 있었던 사람을 기준으로 합니다. 60일째는 실험 종료 시점입니다.</small>
        <h4>그 한 번만 거절했다면</h4>
        ${table(['지원자 7일 뒤','표본','지원','거절'],pairs.map(([s,x])=>[s,x.n,rate(x.given.after7.donor,x.n),rate(x.refused.after7.donor,x.n)]))}
        <p>같은 주민의 같은 시점에서 첫 지원 한 번만 바꿔 재실행했습니다. 지원받은 쪽의 7일 뒤 생존율은 지원 시 ${rate(d.pairs.all.given.after7.recipient,d.pairs.all.n)}, 거절 시 ${rate(d.pairs.all.refused.after7.recipient,d.pairs.all.n)}였습니다.</p>
        <small>마지막 한 개를 건넨 사례와 여분이 있던 사례를 나눠 뽑았습니다. 표본 비율이 전체 지원자 분포와 다릅니다.</small>
        <h4>모두가 마지막 한 개를 남긴다면</h4>
        <p>60일 생존자는 ${counts(on.at60)}명에서 ${counts(r.keepLast.at60)}명으로 달라집니다. 생존율 차이는 ${delta(r.keepLast.at60-on.at60,base)}입니다.</p>`
    }
  }
  seed.onchange=()=>{chosen='';update()}
  box.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(button=>button.onclick=()=>{tab=Number(button.dataset.panel);update()})
  update()
}
