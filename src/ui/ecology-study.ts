import type { FieldRow } from '../../scripts/field.ts'

export interface EcologyData {
  population:number
  year:number
  seeds:string[]
  rows:FieldRow[]
}

// Portable builds embed this function verbatim. Keep its helpers and labels local.
export function bindEcology(box:HTMLElement,data:EcologyData) {
  type Arm=FieldRow['arm']
  type Read=(row:FieldRow)=>number
  const main:Arm[]=['A','B','C','D','E','F','G']
  const market:Arm[]=['H','I','J','B']
  const names={A:'기존 M4',B:'재해',C:'곰',D:'곰과 들개',E:'곰과 개 · 길들이기',F:'재해와 곰',G:'모두 활성화',
    H:'둘 다 끔',I:'비축만',J:'교환만'}
  const hazards={typhoon:'태풍',flood:'홍수',quake:'지진',drought:'가뭄',fire:'산불',cold:'한파'}
  const tabs={survival:'생존',community:'협력과 재해',economy:'식량과 재산',pets:'반려견'}
  const periods={day60:'60일째',day30:'30일째',winter:'월동률'}
  let tab:keyof typeof tabs='survival',period:keyof typeof periods='day60'
  const sum=<T>(rows:T[],read:(r:T)=>number)=>rows.reduce((x,r)=>x+read(r),0)
  const num=(v:number)=>v.toLocaleString('ko-KR')
  const ratio=(x:number,n:number,d=2)=>n?(x/n).toFixed(d):'—'
  const pct=(x:number,n:number)=>n?(100*x/n).toFixed(2)+'%':'—'
  const points=(v:number)=>(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(2)+'%p'
  const tag=(a:Arm)=>`<b class="eco-tag" data-arm="${a}">${a}</b>`
  const table=(head:string[],rows:string[][])=>`<table><thead><tr>${head.map(s=>`<th scope="col">${s}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([k,...cells])=>`<tr><th scope="row">${k}</th>${cells.map(s=>`<td>${s}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  const cards=(...cells:[string,string][])=>`<div class="eco-cards">${cells.map(([k,v])=>`<div>${k}<strong>${v}</strong></div>`).join('')}</div>`
  const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const choice=(items:Record<string,string>,key:string)=>Object.entries(items)
    .map(([k,s])=>`<button type="button" data-${key}="${k}">${s}</button>`).join('')
  box.innerHTML=`<div class="eco-head"><strong>생태계 비교 실험</strong>
    <select aria-label="생태계 실험 시드"><option value="-1">전체 시드</option>
      ${data.seeds.map((s,i)=>`<option value="${i}">${escape(s)}</option>`).join('')}</select></div>
    <div class="eco-caption"></div>
    <div class="eco-tabs">${choice(tabs,'field')}</div>
    <div class="eco-periods">${choice(periods,'period')}</div>
    <div class="eco-result" aria-live="polite"></div>
    <div class="eco-footer">M4.5 · 실험 방법과 장기 관찰은 docs/M4_5_EXPERIMENTS.md에 정리했습니다.</div>`
  const select=box.querySelector('select')!
  const tabsList=box.querySelectorAll<HTMLButtonElement>('button[data-field]')
  const periodsList=box.querySelectorAll<HTMLButtonElement>('button[data-period]')
  const days=data.year/60
  function render(){
    const seed=data.seeds[Number(select.value)]
    const rows=seed===undefined?data.rows:data.rows.filter(r=>r.seed===seed)
    const group=(a:Arm)=>rows.filter(r=>r.arm===a)
    const total=(a:Arm,get:Read)=>sum(group(a),get)
    const base=group('A').length*data.population
    const rate=(a:Arm)=>pct(total(a,r=>r.day60.founders),base)
    const grid=(head:string[],arms:Arm[],get:(a:Arm)=>string[])=>table(['조건',...head],arms.map(a=>[tag(a),...get(a)]))
    const g=group('G')
    let html=''
    if(tab==='survival'){
      const survivors=(a:Arm)=>total(a,r=>period==='day30'?r.day30:period==='winter'?r.end.founders:r.day60.founders)
      const n=(a:Arm)=>period==='winter'?total(a,r=>r.pre.founders):base
      const diff=(a:Arm,b:Arm)=>n(a)&&n(b)?points(100*(survivors(a)/n(a)-survivors(b)/n(b))):'—'
      const widths=main.map(a=>n(a)?100*survivors(a)/n(a):0)
      const max=Math.min(100,Math.max(10,Math.ceil(Math.max(...widths)/10)*10))
      html=`<div class="eco-chart">${main.map((a,i)=>`<div class="eco-bar" data-series="${a}">
        <span>${tag(a)}${names[a]}</span><div><div style="width:${100*widths[i]/max}%"></div></div>
        <b>${pct(survivors(a),n(a))}</b></div>`).join('')}</div>
        <p>${period==='winter'?'겨울 직전까지 살아 있던 초기 주민 중 겨울이 끝날 때 생존한 비율입니다.':'초기 주민 중 '+periods[period]+'까지 살아남은 비율입니다.'} 막대 범위는 0~${max}%입니다.</p>`+
        cards(['재해 B − A',diff('B','A')],['길들이기 E − D',diff('E','D')],['전체 G − A',diff('G','A')])+
        `<p>D는 들개와 주민이 반려 관계를 맺지 않습니다. E와 G는 길들이기와 세대 간 유전을 허용합니다. 모든 조건에서 비축과 물물교환을 켰습니다.</p>
        <h3>60일까지 섬에 남은 사람</h3>`+
        grid(['초기 생존','출생','전체 사망','최종 인구'],main,a=>[
          num(total(a,r=>r.day60.founders)),num(total(a,r=>r.day60.births)),
          num(total(a,r=>data.population+r.day60.births-r.day60.alive)),num(total(a,r=>r.day60.alive))])+
        `<p>최종 인구에는 살아 있는 자녀도 포함합니다. 각 조건에 같은 섬과 같은 주민을 배치했으며, 수치는 선택한 섬을 합산했습니다.</p>
        <h3>사망 원인별 인원</h3>`+
        grid(['갈증','굶주림','재해','곰','기타'],main,a=>[
          ...['thirst','hunger','disaster','bear'].map(k=>num(total(a,r=>r.deaths[k]))),
          num(total(a,r=>r.deaths.age+r.deaths.unknown))])+
        `<p class="eco-note">같은 시드에서 조건을 바꾼 모의실험입니다. 환경과 행동이 서로 영향을 주므로 한 해의 차이를 다른 섬이나 실제 사회에 그대로 적용하기 어렵습니다.</p>`
    }else if(tab==='community'){
      const aid=(a:Arm)=>ratio(total(a,r=>r.social.food+r.social.water)*100*days,total(a,r=>r.annual.personTicks))
      html=`<h3>주민들은 위험할 때 더 협력했을까?</h3>`+
        grid(['나눔','구조','평균 신뢰','동거율'],main,a=>[aid(a),num(total(a,r=>r.relief.rescue)),
          ratio(total(a,r=>r.settlement.trust),total(a,r=>r.settlement.edges)),
          pct(total(a,r=>r.settlement.sharing),total(a,r=>r.day60.alive))])+
        `<p>나눔은 100명이 하루 동안 건넨 물과 열매 수량으로 환산했고, 구조는 누적 횟수입니다. 60일째 생존자 간 관계별 신뢰 평균과 같은 집에서 두 명 이상이 사는 주민 비율을 표시합니다.</p>
        <h3>곰이 있을 때 함께 움직인 횟수</h3>`+
        grid(['조우','공격','부상','공동 이동','이주'],main,a=>[num(total(a,r=>r.animals.encounters)),
          num(total(a,r=>r.animals.attacks)),num(total(a,r=>r.animals.wounds)),num(total(a,r=>r.groupMoves)),num(total(a,r=>r.relief.migrate))])+
        `<p>부상은 곰이 입힌 상처입니다. 공동 이동과 이주에는 재해 대응도 들어갑니다. 곰의 영향을 보려면 재해가 없을 때 A와 C를, 재해가 있을 때 B와 F를 비교하세요.</p>
        <h3>첫 재해에 노출된 주민의 이틀 뒤 생존율</h3>`+
        grid(['하위 인원','생존율','상위 인원','생존율'],['B','F','G'],a=>
          (['poor','rich'] as const).flatMap(k=>[num(total(a,r=>r.byAssets[k].n)),pct(total(a,r=>r.byAssets[k].alive),total(a,r=>r.byAssets[k].n))]))+
        `<p>재해 직전 재산 상하위 25% 경계의 동점을 포함하되 양쪽 경계가 같을 때는 동점을 뺍니다. 초기 주민마다 첫 노출만 세고, 이틀을 추적할 수 있는 재해만 포함합니다. 위치와 건강 상태도 달라 재산만의 효과로 해석하기 어렵습니다.</p>`
      const incidents=g.flatMap(r=>r.incidents)
      html+=`<h3>G · 재해가 지나간 자리</h3>`+table(['재해','발생','붕괴','회복 완료','일수'],
        (Object.keys(hazards) as (keyof typeof hazards)[]).map(k=>{
          const all=incidents.filter(d=>d.kind===k)
          const done=all.filter(d=>d.recovered!==null&&d.ended!==null)
          return [hazards[k],num(all.length),num(sum(all,d=>d.collapsed)),num(done.length),ratio(sum(done,d=>d.recovered!-d.ended!),done.length*days,1)]
        }))+`<p>회복한 사례에서 재해 종료 후 자원 재생 제한이 풀릴 때까지 걸린 평균 일수입니다. 집을 수리하는 시간은 별도입니다. 관찰이 끝나기 전 회복하지 못한 재해는 평균에서 제외했습니다.</p>`
    }else if(tab==='economy'){
      const post=(a:Arm)=>group(a).flatMap(r=>r.post.filter(p=>p.after))
      const hungry=(a:Arm)=>pct(sum(post(a),v=>v.period.hungryTicks),sum(post(a),v=>v.period.personTicks))
      html=`<h3>재해가 끝난 뒤 이틀 동안</h3>
        <p>같은 재해를 겪는 섬에서 야생동물을 끄고 비축과 물물교환 설정을 연초부터 바꿨습니다. 60일까지 이틀을 모두 관찰할 수 있는 재해만 포함합니다.</p>`+
        table(['경제 조건','재해 수','심한 허기','생존율'],market.map(a=>{
          const p=post(a)
          return [tag(a)+(a==='B'?'둘 다 켬':names[a]),num(p.length),hungry(a),
            pct(sum(p,v=>v.after!.founders),sum(p,v=>v.before.founders))]
        }))+
        `<p>허기 80 이상인 시간을 관찰 구간의 전체 생존 시간으로 나눈 값입니다. 생존율은 재해 종료 시 생존한 초기 주민 중 이틀 뒤에도 생존한 비율입니다.</p>
        <p class="eco-note">섬 전체를 집계해 피해 지역 밖의 주민도 포함합니다. 재해가 겹치면 같은 시간과 사람이 여러 번 들어갑니다. 재해 이전부터 달라진 생활 여건이 결과에 영향을 줍니다.</p>
        <h3>겨울의 식량과 60일째 재산 분포</h3>`+
        grid(['겨울 전 비축','겨울 허기','60일 생존','지니계수'],market,a=>[
          num(total(a,r=>r.pre.storedFood)),pct(total(a,r=>r.winter.hungryTicks),total(a,r=>r.winter.personTicks)),
          rate(a),ratio(total(a,r=>r.day60.wealthGini),group(a).length,4)])+
        `<p>비축은 겨울 직전 저장한 열매 수, 겨울 허기는 심한 허기 시간 비율입니다. 지니계수는 60일째 생존 주민의 재산 격차를 섬별로 구해 평균했습니다. 0에 가까울수록 재산이 고릅니다.</p>
        <h3>재해와 동물이 함께 있을 때</h3>`+
        grid(['열매 유실','비축 유실','교환','상위 10%'],['A','B','F','G'],a=>[
          num(total(a,r=>r.lost.food)),num(total(a,r=>r.pantryLost)),num(total(a,r=>r.totals.trades)),
          pct(total(a,r=>r.day60.topShare),group(a).length)])+
        `<p>A는 기존 M4, B는 재해, F는 재해와 곰, G는 전체 조건입니다. 열매와 비축 유실은 각각 재해로 잃은 자연 자원과 저장분입니다. 마지막 열은 60일째 상위 10%의 재산 점유율을 섬별로 평균했습니다.</p>`
    }else{
      const paired=g.filter(r=>r.checkpoint!==null&&r.paired.length===3)
      const baseN=paired.length*data.population
      const control=sum(paired,r=>r.day60.founders)
      const warned=paired.filter(r=>r.animals.dogWarnings).length
      const guarded=paired.filter(r=>r.animals.dogGuards).length
      const variants=[['G','원래 규칙'],['W','경고 끔'],['P','보호 끔'],['K','먹이 보조']] as const
      html=cards(['맺은 관계',num(total('G',r=>r.animals.bonds))+'건'],['위험 경고',num(total('G',r=>r.animals.dogWarnings))+'회'],
        ['먹은 열매',num(total('G',r=>r.animals.petFood))+'개'])+
        `<p>G의 누적 기록입니다. 반려 관계에는 재입양이, 열매에는 직접 찾은 먹이가 포함됩니다.</p>
        <h3>첫 반려 관계가 생긴 순간부터 다시 실행</h3>`
      if(!baseN) html+='<p>선택한 시드에는 비교할 수 있는 분기 기록이 없습니다.</p>'
      else html+=`<p>선택한 섬 중 ${paired.length}곳에서 같은 상태를 복제해 한 번에 한 가지 규칙만 바꿨습니다. 60일째 초기 주민 생존율과 원래 규칙 대비 차이입니다.</p>`+
        table(['규칙','생존율','차이','경고','보호'],variants.map(([k,s])=>{
          const trials=paired.map(r=>k==='G'?r:r.paired.find(v=>v.toggle===k)!)
          const alive=sum(trials,r=>r.day60.founders)
          return [s,pct(alive,baseN),k==='G'?'기준':points(100*(alive-control)/baseN),
            num(sum(trials,r=>r.animals.dogWarnings)),num(sum(trials,r=>r.animals.dogGuards))]
        }))+
        `<p>보호는 곰을 막은 횟수입니다. 먹이 보조는 주민이 반려견에게 열매를 줄 때 소지량을 차감하지 않은 경우입니다. 이 분기에서 총 ${num(sum(paired,r=>r.paired.find(v=>v.toggle==='K')!.animals.subsidy))}개를 보조했습니다.</p>
        <p class="eco-note">원래 규칙에서 경고가 나온 섬은 ${warned}곳, 보호가 나온 섬은 ${guarded}곳입니다. 행동이 발생하지 않은 섬에서는 해당 기능을 꺼도 보호 효과를 측정할 수 없습니다. 먹이 비용과 효과를 단순 합산하기도 어렵습니다.</p>`
      html+=`<h3>G · 반려견이 있던 가족의 생존율</h3>`+
        table(['30일째 집단','인원','평균 재산','60일 생존'],(['owner','other','childDog','childOther'] as const).map((k,i)=>{
          const n=total('G',r=>r.middle[k].n)
          return [['보호자','다른 성인','보호자의 아이','다른 아이'][i],num(n),ratio(total('G',r=>r.middle[k].assets),n),
            pct(total('G',r=>r.middle[k].alive),n)]
        }))+
        `<p>초기 주민 중 30일째 생존한 성인과 부모 기록이 있는 12세 미만 아이를 비교했습니다. 부모 중 한 명이라도 개를 키우면 보호자의 아이로 분류합니다. 표본이 없으면 — 로 표시합니다.</p>
        <h3>출생 당시 부모에게 반려견이 있었을까?</h3>`+
        table(['출생 시점','출생 수','60일째 생존'],(['dog','other'] as const).map(k=>[
          k==='dog'?'반려견 있음':'반려견 없음',num(total('G',r=>r.atBirth[k].n)),num(total('G',r=>r.atBirth[k].alive))]))+
        `<p>출생일에 따라 관찰 기간이 달라지고, 나중에 가족이 개를 맞이하거나 떠나보낼 수도 있습니다.</p>
        <p class="eco-note">돌볼 여유가 있는 주민일수록 반려견을 맞기 쉽습니다. 보호자와 다른 주민의 생존율 차이에는 이런 선택 편향이 들어갑니다. 개인이 맺은 반려 관계만으로 여러 세대에 걸친 가축화 여부를 판단할 수도 없습니다.</p>`
    }
    tabsList.forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.field)))
    periodsList.forEach(b=>b.setAttribute('aria-pressed',String(period===b.dataset.period)))
    box.querySelector<HTMLElement>('.eco-periods')!.hidden=tab!=='survival'
    box.querySelector('.eco-caption')!.textContent=`조건별 초기 주민 ${num(base)}명 · 시드 ${g.length}개 · 60일 관찰`
    box.querySelector('.eco-result')!.innerHTML=html
  }
  select.onchange=render
  tabsList.forEach(b=>b.onclick=()=>{tab=b.dataset.field as keyof typeof tabs; render()})
  periodsList.forEach(b=>b.onclick=()=>{period=b.dataset.period as keyof typeof periods; render()})
  render()
}
