import type { makeReport } from '../../scripts/economy.ts'

// This function also runs in the standalone offline HTML. Keep all helpers inside.
export function bindEconomy(box:HTMLElement,data:ReturnType<typeof makeReport>) {
  const num=(x:number)=>x.toLocaleString('ko-KR')
  const pct=(n:number,d=1)=>d?(n/d*100).toFixed(2)+'%':'—'
  const signed=(v:number,places=2)=>(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(places)
  const points=(v:number)=>signed(v*100)+'%p'
  const fixed=(v:number)=>v.toFixed(4)
  const policies=['none','stockpile','barter','both'] as const
  const label={none:'둘 다 끔',stockpile:'비축만',barter:'교환만',both:'비축·교환'}
  type Trial=typeof data.summary.both
  type Getter=(t:Trial)=>number
  const hunger:Getter=t=>t.winter.hungryTicks/t.winter.personTicks
  const cold:Getter=t=>t.end.founders/t.pre.founders
  const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  box.innerHTML=`<div class="ws-head"><strong>첫겨울 관찰 기록</strong>
    <select aria-label="경제 실험 시드"><option value="-1">다섯 섬 전체</option>${data.bySeed.map((r,i)=>`<option value="${i}">${esc(r.seed)}</option>`).join('')}</select></div>
    <div class="ws-caption"></div><div class="ws-tabs">${['식량과 생존','재산 격차','겨울만 재실험'].map((s,i)=>
      `<button type="button" data-study="${i}">${s}</button>`).join('')}</div>
    <div class="ws-results" aria-live="polite"></div>`
  const select=box.querySelector('select')!
  const buttons=box.querySelectorAll<HTMLButtonElement>('button[data-study]')
  let tab=0
  const paint=()=>{
    const island=data.bySeed[Number(select.value)]
    const rows=island??data.summary
    const n=data.population*(island?1:data.bySeed.length)
    const a=rows.none,b=rows.both,q=b.winter
    const year:Getter=t=>t.day60.founders/n
    const indicator=(name:string,value:string)=>`<div><span>${name}</span><b>${value}</b></div>`
    const group=(...cells:string[])=>`<div class="ws-group">${cells.join('')}</div>`
    const table=(headers:string[],values:string[][])=>`<table><thead><tr>${headers.map(s=>`<th scope="col">${s}</th>`).join('')}</tr></thead><tbody>${values.map(([name,...cells])=>
      `<tr><th scope="row">${name}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    const grid=(headers:string[],cells:(r:Trial)=>string[])=>table(['조건',...headers],policies.map(k=>[label[k],...cells(rows[k])]))
    const chart=(title:string,get:Getter,max:number,format:(v:number)=>string=pct)=>`<h3>${title}</h3>
      ${policies.map(k=>`<div class="ws-bar"><span>${label[k]}</span><i><em style="width:${Math.min(100,get(rows[k])*100/max)}%"></em></i><b>${format(get(rows[k]))}</b></div>`).join('')}`
    const intro=`<p>비축과 교환을 모두 끈 상태에서 둘 다 켰을 때의 변화입니다. 네 조건 모두 수원 정보 공유, 긴급 지원, 세대 교체, 숙련과 상속을 유지했습니다.</p>`
    let html=''
    if(tab===0) {
      html=group(indicator('겨울 허기 시간',points(hunger(b)-hunger(a))),indicator('60일 생존율',points(year(b)-year(a))),
        indicator('60일 생존자',signed(b.day60.founders-a.day60.founders,0)+'명'))+intro+
        chart('겨울에 허기가 80 이상이던 시간',hunger,Math.max(.08,...policies.map(k=>hunger(rows[k]))))+
        `<p>아이를 포함한 모든 생존자의 겨울 생활 시간 중 허기 80 이상인 비율입니다.</p>`+
        chart('처음 살던 주민의 60일 생존율',year,1)+
        `<h3>겨울을 넘긴 사람들</h3>`+
        grid(['겨울 직전','겨울 끝','월동률'],r=>[num(r.pre.founders),num(r.end.founders),pct(cold(r))])+
        `<p>겨울 직전까지 살아남은 초기 주민 중 겨울을 넘긴 비율입니다. 60일째는 겨울이 끝나고 32틱이 더 지난 시점입니다.</p>`+
        grid(['허기 100','허기 사망','갈증 사망'],r=>[pct(r.winter.criticalTicks,r.winter.personTicks),num(r.winter.hungerDeaths),num(r.winter.thirstDeaths)])+
        `<p>허기 100도 주민 시간 비율입니다. 사망 수는 아이를 포함하며, 허기와 갈증이 동시에 한계에 이르면 갈증으로 기록합니다.</p>
        <p class="ws-note">이전 M3 규칙의 60일 생존율은 ${pct(year(rows.m3))}입니다. 숙련과 상속도 함께 달라져 비축·교환 효과는 위 네 조건에서 비교합니다.</p>`
    } else if(tab===1) {
      html=group(indicator('겨울 전 지니',signed(b.pre.wealthGini-a.pre.wealthGini,4)),
        indicator('60일 지니',signed(b.day60.wealthGini-a.day60.wealthGini,4)),
        indicator('상위 10% 몫',points(b.day60.topShare-a.day60.topShare)))+intro+
        chart('60일째 재산 지니계수',t=>t.day60.wealthGini,1,fixed)+
        `<p>생존자의 열매·물·목재·돌과 개인 비축분을 한 개씩 같은 값으로 셉니다. 집과 유산 잔여분은 제외합니다. 지니계수는 0에 가까울수록 고릅니다. 전체 지니계수와 상위 점유율은 다섯 섬 평균입니다.</p>`+
        grid(['겨울 전','겨울 끝','상위 10%'],r=>[fixed(r.pre.wealthGini),fixed(r.end.wealthGini),pct(r.day60.topShare)])+
        `<p>앞 두 열은 재산 지니계수입니다. 마지막 열은 60일째 재산이 많은 상위 10%의 점유율입니다.</p>
        <h3>60일째 식량을 가진 사람은 얼마나 될까?</h3>`+
        grid(['식량 지니','식량 0개','1인 식량'],r=>[fixed(r.day60.foodGini),pct(r.day60.foodless,r.day60.alive),(r.day60.food/r.day60.alive).toFixed(2)])+
        `<p>휴대분과 비축분을 모두 셉니다. 특정 시각에 식량이 없는 주민도 방금 식사를 마쳤을 수 있습니다.</p>
        <h3>같은 주민만 추려 본 재산 분포</h3>`+
        grid(['겨울 전','60일째'],r=>[fixed(r.common.preGini),fixed(r.common.finalGini)])+
        `<p>네 조건에서 모두 60일까지 산 초기 주민 ${num(b.common.n)}명을 추적했습니다. 생존자의 구성이 달라지는 영향을 줄이지만, 오래 산 사람만 남는 한계가 있습니다.</p>
        <p class="ws-note">비축과 교환을 켜고 상속만 끄면 60일 재산 지니계수는 ${fixed(rows.noInheritance.day60.wealthGini)}, 생존율은 ${pct(year(rows.noInheritance))}입니다.</p>`
    } else {
      const {locked,noWinterBarter:stop}=rows
      html=`<p>비축과 교환을 모두 켜고 가을까지 진행한 뒤, 같은 초기 주민 ${num(b.pre.founders)}명이 살아 있는 세계를 복제했습니다. 겨울 첫 틱부터 한 가지씩 막았습니다.</p>`+
        table(['겨울 조건','생존자','월동률','허기 ≥80'],[locked,stop,b].map((r,i)=>
          [['인출 중단','교환 중단','둘 다 유지'][i],num(r.end.founders),pct(cold(r)),pct(hunger(r))]))+
        `<h3>겨울에 허용했을 때의 월동률 차이</h3>`+
        group(indicator('비축분 인출',points(cold(b)-cold(locked))),indicator('물물교환',points(cold(b)-cold(stop))))+
        `<p>인출을 막으면 집에 가지러 가는 행동과 동거인에게 나누기도 멈춥니다. 상속은 유지합니다. 교환을 막으면 교환용 채집도 멈춥니다.</p>
        <p>비축한 채 겨울에만 교환을 허용하면 심한 허기 시간은 ${points(hunger(b)-hunger(stop))} 달라집니다. 연초부터 교환을 허용했을 때의 60일 생존율 차이는 ${points(year(b)-year(rows.stockpile))}입니다. 가을까지의 준비 과정도 함께 달라집니다.</p>
        <h3>둘 다 유지한 겨울의 식량 이동</h3>`+
        group(indicator('겨울 직전 비축',num(b.pre.storedFood)+'개'),indicator('비축분 인출',num(q.withdrawn)+'개'),indicator('열매 교환',num(q.foodTrades)+'건'))+
        `<p>같은 기간 열매 ${num(q.gathered)}개를 채집하고 ${num(q.consumed)}개를 먹었습니다. 겨울에 채집한 양보다 더 먹은 ${num(q.consumed-q.gathered)}개와 비교하면 인출량은 ${pct(q.withdrawn,q.consumed-q.gathered)}에 해당합니다. 꺼낸 식량이 모두 소비됐다는 뜻은 아닙니다.</p>
        <h3>누가 겨울을 넘겼을까?</h3>`+
        table(['가을 말 상태','겨울 직전','겨울 끝','월동률'],[q.noStore,q.stored,q.poor,q.rich].map((g,i)=>
          [['비축 없음','비축 보유','재산 하위','재산 상위'][i],num(g.n),num(g.survived),pct(g.survived,g.n)]))+
        `<p class="ws-note">섬별로 재산 상하위 25%의 경계에서 동점을 포함합니다. 두 경계가 같으면 해당 동점을 뺍니다. 주거와 수원 접근성도 달라 이 집단 간 차이만으로 인과를 판단할 수 없습니다.</p>`
    }
    buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===tab)))
    box.querySelector('.ws-caption')!.textContent='조건마다 초기 주민 '+num(n)+'명 · 60일 · 겨울 '+num(data.winterStart)+'~'+num(data.winterEnd)+'틱'
    box.querySelector('.ws-results')!.innerHTML=html
  }
  select.onchange=paint
  buttons.forEach((btn,i)=>btn.onclick=()=>{tab=i;paint()})
  paint()
}
