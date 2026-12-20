import report from '../../docs/M2_COMPARISON.json' with { type: 'json' }

const days = [1,2,7,15,30,60] as const
const arms = ['none','information','aid','both'] as const
const labels = ['둘 다 끔','수원 공유만','물자 지원만','둘 다 켬']
const fmt = (n:number) => n.toLocaleString('ko-KR')
const rate = (n:number, base:number) => (n*100/base).toFixed(2)+'%'
const change = (n:number, base:number) => (n>0?'+':n<0?'−':'')+(Math.abs(n)*100/base).toFixed(2)+'%p'
const escaped = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

function section(rows: typeof report.runs, index:number) {
  const base = rows.length * report.population
  const series = arms.map(a => days.map(d=>rows.reduce((n,r)=>n+r.results[a].checkpoints[d],0)))
  const changes = days.map((_,j)=>series[3][j]-series[0][j])
  const arm = (i: number) => rows.map(r=>r.results[arms[i]])
  const access = (i:number) => {
    const group = arm(i)
    const seen = group.reduce((n,g)=>n+g.visibleWater.count,0)
    const survived = group.reduce((n,g)=>n+g.visibleWater.survived,0)
    return [rate(survived,seen),rate(series[i][5]-survived,base-seen)]
  }
  const control = access(0), together = access(3)
  return `<div data-sample="${index}" ${index ? 'hidden' : ''}>
    <div class="comparison-base">조건별 ${fmt(base)}명 · ${rows.length}개 시드 · 1년은 60일</div>
    <div class="comparison-days" aria-label="관찰 시점">${days.map((day,j)=>`<button data-day="${j}" aria-pressed="${day===60}">${day}일</button>`).join('')}</div>
    ${days.map((d,j)=>`<div data-bars="${j}" ${d===60?'':'hidden'}>
      <div class="comparison-head"><b>${d}일 후 생존율</b><span>둘 다 켰을 때 <strong class="${changes[j] < 0 ? 'loss':'gain'}">${change(changes[j],base)}</strong></span></div>
      ${series.map((s,i)=>`<div class="comparison-row">
        <span>${labels[i]}</span><div><i style="width:${rate(s[j],base)}"></i></div><b>${rate(s[j],base)}</b><small>${fmt(s[j])}명</small>
      </div>`).join('')}
    </div>`).join('')}
    <div class="comparison-trend">
      <b>두 기능을 켰을 때 생존율 차이</b>
      <div class="trend-grid">${days.map((d,j)=>{
        const value = changes[j]*100/base
        return `<button data-day="${j}" aria-label="${d}일째 ${change(changes[j],base)}" aria-pressed="${d===60}">
          <span class="${value<0?'loss':'gain'}">${change(changes[j],base).replace('%p','')}</span>
          <div class="trend-plot"><em style="height:${Math.abs(value)*2}%;${value<0?'top':'bottom'}:50%"></em></div>
          ${d}일
        </button>`
      }).join('')}</div>
      <small>두 기능을 모두 끈 조건과의 차이(%p)</small>
    </div>
    <table aria-label="처음 수원이 보였는지에 따른 1년 뒤 생존율"><thead>
      <tr><th>초기 시야별 1년 생존율</th><th>둘 다 끔</th><th>둘 다 켬</th></tr>
      </thead><tbody>
      <tr><td>수원이 보임</td><td>${control[0]}</td><td>${together[0]}</td></tr>
      <tr><td>수원이 안 보임</td><td>${control[1]}</td><td>${together[1]}</td></tr>
    </tbody></table>
  </div>`
}

export function comparisonMarkup() {
  const groups = [report.runs,...report.runs.map(row=>[row])]
  return `<div class="comparison">
    <div class="comparison-toolbar"><b>생존율 비교</b>
      <select aria-label="실험 시드">${groups.map((runs,i)=>`<option value="${i}">${i ? escaped(runs[0].seed) : '전체 시드'}</option>`).join('')}</select>
    </div>
    ${groups.map(section).join('')}
    <p>같은 초기 인구와 지형, 날씨에서 시드별 1,000명씩 관찰했습니다. 물자 지원은 물과 열매를 한 단위씩 나누는 행동입니다.</p>
    <small>저장된 M2 실험 결과입니다. 현재 진행 중인 섬의 통계와 별개입니다. 관찰 날짜 사이의 생존율은 추정하지 않았습니다.</small>
  </div>`
}

export function bindComparison(box: HTMLElement) {
  let day = '5'
  const seed = box.querySelector('select')!
  const update = () => {
    box.querySelectorAll<HTMLElement>('[data-sample]').forEach(el=>{el.hidden=el.dataset.sample!==seed.value})
    box.querySelectorAll<HTMLElement>('[data-bars]').forEach(el=>{el.hidden=el.dataset.bars!==day})
    box.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.day===day)))
  }
  box.querySelectorAll('button').forEach(el=>el.onclick=()=>{ day=el.dataset.day!; update() })
  seed.onchange=update
}

export function openComparison(modal:(title:string, html:string)=>void, dialog:HTMLDialogElement) {
  modal('1,000명 실험 결과',comparisonMarkup())
  bindComparison(dialog.querySelector<HTMLElement>('.comparison')!)
}
