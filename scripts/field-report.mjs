import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const labels = {
  A: 'M4 기준', B: '재해', C: '곰', D: '곰과 들개, 길들이기 끔',
  E: '곰과 개, 길들이기 켬', F: '재해와 곰', G: '재해와 곰과 개, 길들이기 켬',
  H: '재해, 비축·교환 모두 끔', I: '재해, 비축만 켬', J: '재해, 교환만 켬',
}
const all = Object.keys(labels)
const main = all.slice(0, 7)
const economic = ['H','I','J','B']
const hazards = { typhoon:'태풍', flood:'홍수', quake:'지진', drought:'가뭄', fire:'산불', cold:'한파' }
const toggles = { G:'기본', W:'개의 경고 끔', P:'개의 방어 끔', K:'급식비 지원' }
const sum = (rs, f) => rs.reduce((total, r) => total + f(r), 0)
const div = (n, d) => d ? n / d : NaN
const mean = (rs, f) => div(sum(rs,f), rs.length)
const ratio = (rs, n, d) => div(sum(rs,n),sum(rs,d))
const num = (n, decimals = 0) => Number.isFinite(n)
  ? n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  : '—'
const sign = (n, decimals = 2) => !Number.isFinite(n) ? '—' :
  (n > 0 && n >= 0.5 * 10**-decimals ? '+' : '') + num(Math.abs(n) < 0.5 * 10**-decimals ? 0 : n, decimals)
const pct = (n, d = 2) => Number.isFinite(n) ? num(n*100,d)+'%' : '—'
const counts = (n,d) => num(n)+'/'+num(d)
const field = key => r => r[key]
const founders = r => r.day60.founders
const alive = r => r.day60.alive
const winterIn = r => r.pre.founders
const winterOut = r => r.end.founders
const donations = r => r.social.food + r.social.water
const days = r => r.annual.personTicks / 96
const donationsRate = r => 1000*donations(r)/days(r)
const trust = r => div(r.settlement.trust,r.settlement.edges)
const shared = r => div(r.settlement.sharing,alive(r))
const mortality = r => sum(Object.values(r.deaths), n => n)
const merge = (rows, f) => {
  const n = sum(rows, x => f(x).n), k = sum(rows, x => f(x).alive)
  return { n, k, rate:div(k,n), text:counts(k,n)+' ('+pct(div(k,n))+')' }
}
const signs = a => [a.filter(v=>v>0).length,a.filter(v=>v===0).length,a.filter(v=>v<0).length].join('/')
const survival = (n,total) => num(n)+' ('+pct(div(n,total))+')'

// A report must not silently accept a partial batch or compare unmatched worlds.
function match(data) {
  const {seeds, population, year, rows} = data
  assert.equal(year,5760)
  assert.equal(population,1000)
  assert(seeds.length>=5 && seeds.length===new Set(seeds).size)
  assert.equal(rows.length,seeds.length*all.length)
  const by = Object.fromEntries(all.map(k=>[k,seeds.map(seed=>{
    const r=rows.find(x=>x.seed===seed && x.arm===k)
    assert(r,seed+' '+k)
    const {settings:s,socialOptions:o}=r
    assert.equal(s.disasters,'BFGHIJ'.includes(k))
    assert.equal(s.wildlife,'CDEFG'.includes(k))
    assert.equal(s.bears,6)
    assert.equal(s.dogs,'CF'.includes(k)?0:18)
    assert.equal(s.taming,k!=='D')
    assert.equal(o.stockpile,!['H','J'].includes(k))
    assert.equal(o.barter,!['H','I'].includes(k))
    assert.equal(r.sky.length,year/96)
    assert.equal(r.atBirth.dog.n+r.atBirth.other.n,r.day60.births)
    assert.equal(r.atBirth.dog.alive+r.atBirth.other.alive,alive(r)-founders(r))
    assert.equal(r.checkpoint!==null,k==='G' && r.animals.bonds>0)
    if (r.paired.length) assert.deepEqual(r.paired.map(x=>x.toggle).sort(),['K','P','W'])
    const expected=r.incidents.filter(h=>h.ended!==null && h.ended+192<=year)
    assert.equal(r.post.length,expected.length)
    for (const item of r.post) {
      assert(expected.some(h=>h.id===item.id && h.ended===item.tick))
      assert(item.after && item.after.founders<=item.before.founders)
    }
    assert.equal(alive(r),population+r.day60.births-mortality(r))
    assert(winterOut(r)>=founders(r) && winterIn(r)>=winterOut(r))
    assert.equal(r.paired.length, r.arm==='G' && r.checkpoint!==null ? 3:0)
    for(const b of r.paired) assert.equal(alive(b),population+b.day60.births-mortality(b))
    return r
  })]))
  for (let i=0;i<seeds.length;i++) {
    for (const k of all) {
      assert.equal(by[k][i].startData,by.A[i].startData)
      assert.deepEqual(by[k][i].sky,by.A[i].sky)
      if (!by[k][i].settings.disasters) continue
      const clocks = r=>r.incidents.map(h=>[h.id,h.start,h.ended,h.kind,h.x,h.y,h.strength,h.duration])
      assert.deepEqual(clocks(by[k][i]),clocks(by.B[i]))
      const periods = r=>r.post.map(p=>[p.id,p.tick])
      assert.deepEqual(periods(by[k][i]),periods(by.B[i]))
    }
  }
  return by
}

export function render(data, century) {
  const arms = match(data)
  const {seeds,population,year} = data
  const n=seeds.length, total=n*population
  const lines=[]
  const p = s=>lines.push(s,'')
  const table=(labels,values)=>{
    const row = cells=>'| '+cells.join(' | ')+' |'
    const cols=labels.split('|')
    lines.push(row(cols),row(cols.map((_,i)=>i===0?'---':'---:')))
    for(const cells of values) {
      assert.equal(cells.length,cols.length,labels)
      assert(cells.every(v=>v!=null && !/undefined|NaN|Infinity/.test(String(v))))
      lines.push(row(cells))
    }
    lines.push('')
  }
  const armTable=(keys,header,f)=>table('조건|'+header,keys.map(k=>[k,...f(arms[k],k)]))
  const diff=(a,b,f=founders)=>arms[b].map((r,i)=>f(r)-f(arms[a][i]))
  const overall=(k,f=founders)=>sum(arms[k],f)
  const finalRate=k=>overall(k)/total
  const delta=(a,b)=>sign(100*(overall(b)-overall(a))/total)
  const weightedTrust=rs=>ratio(rs,r=>r.settlement.trust,r=>r.settlement.edges)
  const material=rs=>1000*ratio(rs,donations,days)
  const beforeAfter=(rs,f,g)=>num(sum(rs,f))+' → '+num(sum(rs,g))
  const firstLine=k=>pct(finalRate(k))+' ('+counts(overall(k),total)+')'
  const forks=arms.G.filter(r=>r.checkpoint!==null)
  const branch=(r,k)=>k==='G'?r:r.paired.find(b=>b.toggle===k)
  const dogs=rs=>sum(rs,r=>r.animals.bonds)
  const dangerPairs=[['A','B'],['C','F'],['E','G']]
  const periods=k=>arms[k].flatMap(r=>r.post)
  const foodless=intervals=>ratio(intervals,i=>i.period.starvedTicks,i=>i.period.personTicks)
  const recap=intervals=>ratio(intervals,i=>i.after.founders,i=>i.before.founders)
  const wealthRank=(k,rank)=>merge(arms[k],r=>r.byAssets[rank])
  const rankedGap=k=>100*(wealthRank(k,'rich').rate-wealthRank(k,'poor').rate)
  const successfullyTamed=arms.G.filter(r=>r.animals.bonds>0).length
  const selection=century.reports.map(r=>r.selection)
  const genetic=selection.filter(s=>s.first)
  const child=(k,yes)=>merge(arms[k],r=>yes?r.atBirth.dog:r.atBirth.other)

  p('# M4.5 · 1,000명이 사는 섬의 첫해')
  p('초기 주민의 60일 생존율은 기존 M4 환경에서 **'+firstLine('A')+'**, 재해와 동물을 모두 켠 환경에서 **'+firstLine('G')+'**였다. 합산 차이는 '+delta('A','G')+'%p였지만 시드별로는 '+sign(Math.min(...diff('A','G'))/10)+'~'+sign(Math.max(...diff('A','G'))/10)+'%p로 방향이 달랐다. 재해만 추가한 변화는 '+delta('A','B')+'%p, 곰만 추가한 변화는 '+delta('A','C')+'%p였다.')
  p('재해를 겪은 섬에서 비축과 물물교환을 함께 켜면 둘 다 껐을 때보다 60일 생존율이 **'+delta('H','B')+'%p** 달라졌다. 재해가 잦아든 뒤 이틀 동안 식량이 없고 허기가 심했던 시간의 비율은 '+pct(foodless(periods('H')))+'에서 '+pct(foodless(periods('B')))+'로 바뀌었다. 두 지표는 각각 첫해 전체와 재해 직후를 보여 준다.')
  p('외부 개입 없이 G의 '+counts(successfullyTamed,n)+'개 섬에서 개와 주민이 동행을 시작했다. 길들이기에 성공한 개가 있어도 여러 세대에 걸친 가축화를 판정하려면 장기 관찰이 필요하다. [100년 관찰](CENTURY.md)에서 그 기준을 충족한 섬은 '+counts(genetic.length,selection.length)+'개였다.')
  p('## 비교 방법')
  p('시드는 '+seeds.join(' · ')+'이다. 256×256칸의 섬마다 초기 주민 1,000명으로 시작했다. 조건당 '+num(total)+'명이며 같은 시드를 반복해 조건을 바꿨다. 독립적인 비교 단위는 섬 '+n+'개다. 시드별 편차를 제시하고 유의성 검정은 하지 않았다.')
  p('하루는 96틱, 한 해는 '+num(year)+'틱이다. 30일과 60일은 각각 2,880틱과 5,760틱이다. 시뮬레이션이 첫날 아침에 시작하므로 겨울은 4,288~5,727틱이다. 4,287틱에 살아 있던 **초기 주민** 중 5,727틱까지 생존한 비율을 겨울 생존율로 삼았다. 겨울 종료와 60일 관측 사이에는 33틱이 있다.')
  p('별도 표시가 없으면 횟수와 인원은 '+n+'개 섬의 합계, 비율은 분자와 분모를 합산한 값이다. %p는 두 비율의 차이이며 —는 분모가 없음을 뜻한다. A~G는 비축과 물물교환을 모두 켰다. 곰은 처음에 6마리, 개는 18마리이며 각 조건에 등장하는 종만 배치했다. H·I·J는 B와 같은 재해 조건에서 경제 규칙만 바꿨다.')
  p('## 생존과 인구')
  table('조건|환경|30일 생존|겨울 생존/진입|60일 생존|출생|사망|최종 인구',all.map(k=>{
    const rs=arms[k]
    return [k,labels[k],survival(overall(k,field('day30')),total),
      counts(sum(rs,winterOut),sum(rs,winterIn))+' ('+pct(ratio(rs,winterOut,winterIn))+')',
      survival(overall(k),total),num(sum(rs,r=>r.day60.births)),num(sum(rs,mortality)),num(sum(rs,alive))]
  }))
  p('30일·60일 생존자 수에서 그동안 태어난 자녀는 제외했다. 출생과 사망은 전 세대를 포함하며 최종 인구는 초기 '+num(total)+'명에 출생을 더하고 사망을 뺀 값이다.')
  p('### 같은 시드에서 관찰한 60일 생존자 수')
  table('시드|'+all.join('|'),seeds.map((s,i)=>[s,...all.map(k=>num(founders(arms[k][i])))]))
  table('변경|무엇을 바꿨나|평균 차이 %p|시드별 최소~최대 %p|증가/동일/감소 섬',[
    ['A','B','재해'],['C','F','곰이 있는 섬에 재해'],['E','G','곰과 개가 있는 섬에 재해'],
    ['A','C','곰'],['B','F','재해가 있는 섬에 곰'],['C','D','들개'],['D','E','길들이기'],
    ['F','G','들개와 길들이기'],['A','G','재해와 모든 동물'],
  ].map(([a,b,title])=>{
    const change=diff(a,b).map(d=>100*d/population)
    return [a+' → '+b,title,delta(a,b),sign(Math.min(...change))+' ~ '+sign(Math.max(...change)),signs(change)]
  }))
  p('재해만 추가했을 때 평균 생존율은 소폭 올랐지만 생존자가 늘어난 섬은 '+counts(diff('A','B').filter(x=>x>0).length,n)+'개였다. 재해가 생존을 돕는다는 해석에는 주의해야 한다. 재해가 없는 섬에 곰만 추가한 A → C에서는 '+counts(diff('A','C').filter(x=>x<0).length,n)+'개 섬에서 생존자가 줄었다.')
  p('### 전 세대 사망 원인')
  armTable(all,'갈증|허기|노화|재해|곰|미상',rs=>['thirst','hunger','age','disaster','bear','unknown'].map(k=>num(sum(rs,r=>r.deaths[k]))))
  p('사망 원인은 엔진에 남은 최종 원인 한 가지다. 재해로 수원을 잃은 뒤 탈수로 죽었다면 갈증에 집계된다. 재해와 곰이 생존에 미친 전체 효과는 같은 시드의 조건별 차이와 함께 읽어야 한다.')
  p('G에서 가장 큰 사망 원인은 갈증으로, 전체 사망의 '+pct(ratio(arms.G,r=>r.deaths.thirst,mortality),1)+'를 차지했다. 재해로 인한 직접 사망은 '+num(overall('G',r=>r.deaths.disaster))+'명이었다.')
  p('### 겨울 식량과 빈부격차')
  armTable(all,'연간 부족률|겨울 부족 인·일|겨울 부족률|겨울 허기율|겨울 전 → 후 비축량|재산 지니 전 → 후|60일 지니|상위 10% 점유율',rs=>[
    pct(ratio(rs,r=>r.annual.starvedTicks,r=>r.annual.personTicks)),
    num(sum(rs,r=>r.winter.starvedTicks)/96,1),
    pct(ratio(rs,r=>r.winter.starvedTicks,r=>r.winter.personTicks)),
    pct(ratio(rs,r=>r.winter.hungryTicks,r=>r.winter.personTicks)),
    beforeAfter(rs,r=>r.pre.storedFood,r=>r.end.storedFood),
    num(mean(rs,r=>r.pre.wealthGini),3)+' → '+num(mean(rs,r=>r.end.wealthGini),3),
    num(mean(rs,r=>r.day60.wealthGini),3),pct(mean(rs,r=>r.day60.topShare)),
  ])
  p('매 틱 종료 시 모든 생존자를 관찰했다. 허기 80 이상이면서 휴대·비축 식량이 모두 없는 시간을 식량 부족으로 정했다. 한 주민의 96틱이 1인·일이다. 부족률과 허기율의 분모는 각 기간 전체 생존 인·틱이다. 차이는 반올림 전 수치로 계산했다. 비축량은 살아 있는 주민의 보관 식량 합계다.')
  p('재산은 식량, 물, 목재, 석재의 소지량과 개인 비축량을 더한 물리적 단위다. 지니계수와 상위 10% 점유율은 시점별 생존자를 대상으로 섬마다 계산한 다음 평균했다. 사망과 출생으로 구성도 변하므로 개인별 재산 변화와는 구별해야 한다.')

  p('## 재해별 피해와 회복 시간')
  const incidents=arms.B.flatMap(r=>r.incidents)
  const duration=(rs,until,from)=>num(mean(rs.filter(x=>x[until]!==null),x=>(x[until]-x[from])/96),2)
  p('B의 '+num(incidents.length)+'개 사건을 한 번씩 집계했다. 다른 조건에서도 동일한 시드에는 같은 종류·시각·위치·강도의 재해가 발생했다. 조건에 따라 현장의 재고와 주택, 주민의 위치가 달라져 피해는 달라질 수 있다.')
  table('종류|발생|피해 칸|유실 식량/물/목재/석재|비축 손실|파손 중 붕괴/전체 파손|평균 지속일|평균 회복일|회복 완료/발생',
    Object.entries(hazards).map(([kind,title])=>{
      const rs=incidents.filter(h=>h.kind===kind)
      return [title,num(rs.length),num(sum(rs,h=>h.affected)),
        ['food','water','wood','stone'].map(k=>num(sum(rs,h=>h.lost[k]))).join('/'),
        num(sum(rs,h=>h.pantry)),counts(sum(rs,h=>h.collapsed),sum(rs,h=>h.damaged)),
        duration(rs,'ended','start'),duration(rs,'recovered','ended'),
        counts(rs.filter(h=>h.recovered!==null).length,rs.length)]
    }))
  p('지속일은 시작부터 진정까지, 회복일은 진정부터 해당 사건의 환경 제약이 해제될 때까지의 평균이다. 각 기간이 끝난 사건만 평균에 넣었다. '+num(incidents.filter(h=>h.ended===null).length)+'건은 60일에 아직 진행 중이었다. 토양과 수원의 제약이 풀려도 재고·주택·인구 회복에는 시간이 더 걸릴 수 있다. 지도 손실과 비축 손실은 따로 셌다. 같은 장소가 여러 번 피해를 볼 수 있다. [피해 판정 규칙](DISASTERS.md)')
  p('## 1. 재해가 주민 간 협력을 늘렸나')
  const emergency=rs=>sum(rs,r=>r.relief.rescue+r.relief.assist+r.relief.shelter)
  const positive=dangerPairs.filter(([a,b])=>material(arms[b])>material(arms[a])).length
  p('재해만 추가한 A → B에서 구조·긴급 지원·피난처 제공은 '+num(emergency(arms.A))+'회에서 '+num(emergency(arms.B))+'회로 늘었다. 일상적인 물과 식량 전달은 1,000인·일당 '+num(material(arms.A),2)+'회에서 '+num(material(arms.B),2)+'회로 변했다. 동물 구성이 같은 세 비교 중 일상 지원률이 증가한 경우는 '+positive+'개였다.')
  armTable(main,'일상 지원|1,000인·일당|수원 정보|위험 경고|구조|긴급 지원|피난처 제공|수리|재해 부상',rs=>[
    num(sum(rs,donations)),num(material(rs),2),num(sum(rs,r=>r.social.shared)),
    ...['warn','rescue','assist','shelter','repair'].map(k=>num(sum(rs,r=>r.relief[k]))),
    num(sum(rs,r=>r.injuries)),
  ])
  p('일상 지원은 물과 식량 요청을 받고 실제로 건넨 횟수다. 보답은 이미 포함되어 있다. 수원 위치 전달, 위험 경고, 구조와 긴급 지원은 각기 다른 행동이다. 한 사람을 여러 차례 돕거나 위험을 전할 수 있으므로 구조 횟수로 구조된 인원이나 막은 사망 수를 추정할 수 없다. 재해 부상은 이전 부상이 없는 주민이 새로 부상을 입은 횟수다.')
  p('## 2. 비축과 물물교환은 재해 이후 회복에 도움이 됐나')
  const windows=periods('B')
  const complete=windows.length
  const overlaps=sum(arms.B,r=>r.post.filter((v,i,a)=>i>0 && v.tick<a[i-1].tick+192).length)
  const checkFood = (a,b)=>sign(100*(foodless(periods(b))-foodless(periods(a)))),checkSurvival = (a,b)=>sign(100*(recap(periods(b))-recap(periods(a))))
  p('동일한 재해 '+complete+'건의 진정 직후부터 이틀 동안 비축과 교환을 함께 켠 B는 둘 다 끈 H에 비해 초기 주민 생존율이 **'+checkSurvival('H','B')+'%p**, 식량 부족률이 **'+checkFood('H','B')+'%p** 달라졌다. 이틀간의 생존율과 겨울을 포함한 60일 생존율은 다른 질문에 답한다.')
  armTable(economic,'경제 규칙|진정 → 이틀 후 초기 주민|이틀 생존율|부족률|식량/명 전 → 후|거주율 전 → 후|이틀간 거래|60일 생존율',(_,k)=>{
    const ws=periods(k)
    const stream=(key,fmt)=>['before','after'].map(t=>fmt(ratio(ws,i=>i[t][key],i=>i[t].alive))).join(' → ')
    return [{H:'둘 다 끔',I:'비축',J:'교환',B:'두 가지'}[k],
      beforeAfter(ws,i=>i.before.founders,i=>i.after.founders),pct(recap(ws)),pct(foodless(ws)),
      stream('food',x=>num(x,2)),stream('housed',x=>pct(x,1)),num(sum(ws,i=>i.after.trades-i.before.trades)),pct(finalRate(k))]
  })
  table('비교|추가한 규칙|이틀 생존율 차이 %p|부족률 차이 %p|이틀 생존율 증가/동일/감소 사건|60일 생존율 차이 %p',
    [['H','I','비축'],['J','B','교환 중 비축'],['H','J','교환'],['I','B','비축 중 교환'],['H','B','두 가지']].map(([a,b,title])=>{
      const base=periods(a)
      const changes=periods(b).map((v,i)=>div(v.after.founders,v.before.founders)-div(base[i].after.founders,base[i].before.founders)).filter(Number.isFinite)
      return [a+' → '+b,title,checkSurvival(a,b),checkFood(a,b),signs(changes),delta(a,b)]
    }))
  p('같은 시드와 사건 번호로 묶어 진정 시점과 그 뒤 192틱을 관찰했다. 60일까지 이틀을 채우지 못한 '+num(incidents.length-complete)+'건은 제외했다. 직전 관찰 기간과 겹친 사건은 '+num(overlaps)+'건이다. 같은 주민이 여러 기간에 포함될 수 있다. 이틀 생존율은 모든 사건의 진정 시 생존한 초기 주민 수를 합친 값이 분모다. 식량과 거주율은 출생자를 포함한 섬 전체 생존자 기준이다.')
  p('물물교환을 유지하고 비축을 더한 J → B의 60일 생존율 차이는 '+delta('J','B')+'%p였다. 비축을 유지하고 교환을 더한 I → B의 차이는 '+delta('I','B')+'%p였다. 두 비교에서 이틀 동안의 부족률 차이는 각각 '+checkFood('J','B')+'%p와 '+checkFood('I','B')+'%p였다.')
  p('두 규칙을 함께 켜면 '+counts(diff('H','B').filter(x=>x>0).length,n)+'개 섬에서 60일 생존자가 늘었다. 특히 겨울 생존율은 '+pct(ratio(arms.H,winterOut,winterIn))+'에서 '+pct(ratio(arms.B,winterOut,winterIn))+'로 높아졌다. 그러나 60일 생존자의 평균 재산 지니계수도 '+num(mean(arms.H,r=>r.day60.wealthGini),3)+'에서 '+num(mean(arms.B,r=>r.day60.wealthGini),3)+'로 높아졌다. 전체 생존 개선과 재산 격차 확대가 함께 나타났다.')
  p('규칙은 첫날부터 다르므로 재해 전의 자산, 생존자 구성, 정착지부터 달라진다. 표는 그동안 누적된 경제 규칙의 효과를 포함하며, 같은 주민에게 재해 직후에만 물자를 준 효과를 분리하지 않는다. 자연환경의 회복 주기는 규칙상 경제 설정과 독립적이다.')
  p('## 3. 재산이 많은 주민의 재해 직후 생존율은 얼마나 달랐나')
  p('재해만 추가한 B에서 상위 집단의 이틀 생존율과 하위 집단의 차이는 **'+sign(rankedGap('B'))+'%p**였다. 재산 격차가 사망 위험을 직접 만들었다고 결론 내리기에는 주거 위치와 기존 건강 상태 등의 차이가 남아 있다.')
  armTable(['B','F','G','H','I','J'],'하위 생존/관찰|상위 생존/관찰|상위 − 하위 %p|상위 우세/동일/하위 우세 섬',(rs,k)=>[
    wealthRank(k,'poor').text,wealthRank(k,'rich').text,sign(rankedGap(k)),
    signs(rs.map(({byAssets:{poor,rich}})=>div(rich.alive,rich.n)-div(poor.alive,poor.n))),
  ])
  p('재해 시작 한 틱 전, 살아 있던 초기 주민 전체의 재산 순위로 상하위 25%를 구했다. 경계의 동점자는 모두 포함하며 두 경계가 같으면 그 동점자는 제외했다. 사건 중심에서 명목 반경 안에 들어 있던 사람마다 첫 노출만 골라 발생 후 192틱까지 추적했다. 이틀간 추적할 수 있는 사건만 포함했다. 실제 피해가 번진 칸이나 부상자만을 뜻하지 않는다. 앞 절의 관찰 시작점은 재해가 진정된 때라는 차이가 있다.')
  p('## 4. 곰이 집단 정착과 공동 이동을 촉진했나')
  const sharing=rs=>ratio(rs,r=>r.settlement.sharing,alive)
  const shift=(a,b)=>sign(100*(sharing(arms[b])-sharing(arms[a])))+'%p'
  const group=r=>r.groupMoves
  const moves=(a,b)=>sign(overall(b,group)-overall(a,group),0)+'회'
  p('곰을 추가했을 때 60일의 공동 거주 비율은 재해가 없는 A → C에서 **'+shift('A','C')+'**, 재해가 있는 B → F에서 **'+shift('B','F')+'** 달라졌다. 이웃을 따라 대피하기 시작한 횟수의 차이는 각각 '+moves('A','C')+', '+moves('B','F')+'였다.')
  p('공동 거주율이 높아진 섬은 A → C에서 '+counts(diff('A','C',shared).filter(x=>x>0).length,n)+'개, B → F에서 '+counts(diff('B','F',shared).filter(x=>x>0).length,n)+'개였다. 한 섬 안에서 같이 대피하는 일이 늘어도 같은 집에 정착하는 비율까지 늘어나는지는 별도로 살펴야 한다.')
  armTable(main,'입주 주택|2인 이상 주택|공동 거주/생존|공동 거주율|대피|동행 대피|이주|공동 채집',rs=>[
    num(sum(rs,r=>r.settlement.occupied)),num(sum(rs,r=>r.settlement.shared)),
    counts(sum(rs,r=>r.settlement.sharing),sum(rs,alive)),pct(sharing(rs)),
    num(sum(rs,r=>r.relief.flee)),num(sum(rs,group)),num(sum(rs,r=>r.relief.migrate)),num(sum(rs,r=>r.animals.escorted)),
  ])
  p('거주지는 60일에 집이 배정된 상태로 측정했다. 공동 거주는 둘 이상이 같은 집에 속한 경우다. 동행 대피는 가까운 이웃의 피난 방향을 참고해 출발한 횟수, 이주는 피해를 본 집을 떠나 새집을 얻은 횟수다. 두 지표를 합쳐 집단 이주 가구 수로 읽을 수 없다. 곰을 본 뒤 다른 주민의 채집에 합류한 횟수는 별도로 센다.')
  armTable(['C','D','E','F','G'],'조우|1,000인·일당 조우|공격|공격/조우|부상|직접 사망|주민 방어|약탈/식량',rs=>{
    const c=k=>sum(rs,r=>r.animals[k])
    return [num(c('encounters')),num(1000*c('encounters')/sum(rs,days),2),num(c('attacks')),
      pct(div(c('attacks'),c('encounters'))),num(c('wounds')),num(sum(rs,r=>r.deaths.bear)),
      num(c('defenses')),counts(c('raids'),c('stolen'))]
  })
  p('조우는 곰이 행동할 때 한 명 이상의 사람을 발견한 횟수다. 한 사람을 반복해서 볼 수 있다. 부상은 체력이 줄어든 공격 횟수, 방어는 직접 맞선 주민 참여 횟수다. 약탈은 횟수와 사라진 식량 단위를 함께 표시했다. 곰의 출현만으로 주민들이 위험을 기억하고 행동을 바꿀 수 있다.')

  const bearWorlds=['C','D','E','F','G'].flatMap(k=>arms[k])
  const bearAttacks=sum(bearWorlds,r=>r.animals.attacks)
  p('곰이 있는 '+num(bearWorlds.length)+'개 세계에서 조우 '+num(sum(bearWorlds,r=>r.animals.encounters))+'회 중 공격은 '+num(bearAttacks)+'회였다. 60일에 남은 곰은 '+num(sum(bearWorlds,r=>r.bears.alive))+'마리였다. '+(!bearAttacks?'곰과 함께 살 때 나타난 생존율 차이를 직접 공격으로 설명할 수 없다.':'공격의 분포와 지속 기간을 함께 살펴야 한다.')+' 위험 기억과 대피에 따른 이동 변화, 자원 접근 차이도 원인 후보이며 이 실험은 각각의 기여를 분리하지 않았다.')
  p('## 5. 반려견의 보호 효과가 추가 식량 비용보다 컸나')
  const countForks=forks.length
  const br=(k,f)=>sum(forks,r=>f(branch(r,k)))
  const offset=k=>br(k,founders)-br('G',founders)
  const disabled=k=>-offset(k)
  const baseWarnings=br('G',r=>r.animals.dogWarnings), baseGuards=br('G',r=>r.animals.dogGuards)
  p('**보호가 비용을 상쇄했다고 판단할 근거는 부족하다.** 첫 동행이 생긴 '+counts(countForks,n)+'개 섬에서 개의 경고는 '+num(baseWarnings)+'회, 직접 방어는 '+num(baseGuards)+'회였다. 60일 초기 생존자 수를 비교하면 기본과 경고를 끈 조건의 차이(G − W)는 '+sign(disabled('W'),0)+'명, 기본과 방어를 끈 조건의 차이(G − P)는 '+sign(disabled('P'),0)+'명이었다. 급식비를 지원했을 때 기본 대비 생존자 차이(K − G)는 '+sign(offset('K'),0)+'명이었다.')
  p('### 한 시점에서 기능을 하나씩 바꾼 결과')
  p('각 G 세계에서 첫 유대가 생긴 틱을 마친 뒤 모든 상태와 난수열을 복사했다. 기본 G는 개입 없이 계속 진행했다. W는 개가 보내는 경고만, P는 곰을 막는 개의 행동만 껐다. K는 주민이 이미 돌보고 있는 개에게 식량을 건네기로 결정한 뒤 그 비용 한 단위를 지원했다. 물, 야생에서 섭취한 식량과 동행 이전 급식은 원래 비용을 유지한다.')
  table('시드|첫 동행 틱|기본 생존자|W − G 명|P − G 명|K − G 명|G 경고/방어|K 지원량',forks.map(r=>[
    r.seed,num(r.checkpoint),num(founders(r)),...['W','P','K'].map(k=>sign(founders(branch(r,k))-founders(r),0)),
    counts(r.animals.dogWarnings,r.animals.dogGuards),num(branch(r,'K').animals.subsidy),
  ]))
  table('조건|60일 생존자|기본 대비 %p|최종 인구|갈증 사망|허기 사망|개 경고|개 방어|반려견 식량|지원량',
    Object.entries(toggles).map(([k,t])=>[
      k+' '+t,num(br(k,founders)),sign(100*div(offset(k),countForks*population)),num(br(k,alive)),
      num(br(k,r=>r.deaths.thirst)),num(br(k,r=>r.deaths.hunger)),
      ...['dogWarnings','dogGuards','petFood','subsidy'].map(key=>num(br(k,r=>r.animals[key]))),
    ]))
  p('두 표의 차이는 각 개입에서 기본값을 뺀 수치다. 분모는 해당 시드의 전체 초기 주민 '+num(countForks*population)+'명이다. 개가 실제로 경고한 섬은 '+counts(forks.filter(r=>r.animals.dogWarnings>0).length,countForks)+'개였다. 급식비 지원으로 생존자가 늘어난 섬은 '+counts(forks.filter(r=>founders(branch(r,'K'))>founders(r)).length,countForks)+'개였다. 급식으로 소모한 한 단위는 이후 교환과 이동에도 영향을 줄 수 있다. 기능별 차이를 더해 총효과로 해석할 수 없다. '+(baseGuards===0?'기본 조건에서 직접 방어가 한 번도 발생하지 않아 그 효과를 추정할 수 없었다.':'직접 방어 사례가 드물어 개인별 효과를 일반화하기 어렵다.'))
  p('### 보호자가 된 주민의 출발점')
  const adults=[]
  for(const k of ['E','G']) for(const [fieldName,when] of [['day5','5일'],['middle','30일']]){
    for(const key of ['owner','other']){
      const get=r=>r[fieldName][key]
      const start=merge(arms[k],get)
      const per=f=>div(sum(arms[k],r=>get(r)[f]),start.n)
      adults.push([k+' '+when,key==='owner'?'보호자':'비보호자',start.text,
        num(per('assets'),2),num(per('health'),1),pct(per('housed'),1)])
    }
  }
  table('조건과 기준일|분류|60일 생존/기준일 인원|평균 재산|평균 체력|거주율',adults)
  const subgroup=(k,key)=>merge(arms[k],r=>r.middle[key]).rate
  p('기준일에 생존한 만 18세 이상 초기 주민만 포함했다. G의 30일 보호자와 비보호자 간 생존율 차이는 '+sign(100*(subgroup('G','owner')-subgroup('G','other')))+'%p였다. 재산·체력·거주율은 분류한 날의 값이다. 건강하고 여유가 있는 주민이 먼저 개를 돌볼 수 있다. 실제로 G에서 30일 보호자는 평균 체력이 조금 높았지만 평균 재산은 더 적었다. 이미 개를 돌보느라 지출한 비용과 기준일까지 살아남은 사람만 포함되는 선택 편향이 모두 반영될 수 있다. 이후의 재입양과 이별도 있으므로 이 차이는 보호 효과의 추정치로 쓰지 않았다.')
  p('## 6. 반려견이 있는 가족의 아이는 더 안전했나')
  p('**자료가 적어 우열을 가리기 어렵다.** 출생 시점에 부모가 개를 돌보던 아이는 E의 '+num(child('E',true).n)+'명, G의 '+num(child('G',true).n)+'명이었다. 같은 아이를 출생 때와 30일에 각각 관찰할 수 있어 두 표본을 더할 수 없다.')
  const kids=[]
  for(const k of ['E','G']) {
    kids.push([k,'출생 직후',child(k,true).text,child(k,false).text])
    kids.push([k,'30일, 12세 미만',merge(arms[k],r=>r.middle.childDog).text,merge(arms[k],r=>r.middle.childOther).text])
  }
  table('조건|가족 분류 시점|부모 중 보호자 있음, 생존/관찰|보호자 없음, 생존/관찰',kids)
  p('부모 기록이 있는 자녀 중 어느 한 부모라도 살아 있는 개를 돌봤는지로 구분했다. 결과는 60일까지의 모든 원인 생존율이다. 출생 시점이 늦을수록 추적 기간이 짧으며 부모의 초기 자원과 집 위치도 다르다. 표본이 없는 집단의 0/0은 생존율 0%를 뜻하지 않는다.')
  p('## 7. 개가 스스로 사람과 동행하고 여러 세대에 걸쳐 가축화됐나')
  p('첫해 G에서 주민과 개가 동행을 시작한 사건은 **'+num(dogs(arms.G))+'회**였다. 종료 시점의 보호자는 '+num(overall('G',field('keepers')))+'명이었다. 동행 이후 개가 야생으로 돌아가거나 다른 가족에게 입양될 수 있으므로 누적 사건 수는 고유한 사람이나 개의 수와 다르다.')
  armTable(['D','E','G'],'동행 발생 섬|동행|재입양|유기·복귀|최종 보호자|놀이|사냥 성공|경고|방어',rs=>[
    counts(rs.filter(r=>r.animals.bonds>0).length,n),num(dogs(rs)),num(sum(rs,r=>r.animals.adopted)),
    num(sum(rs,r=>r.animals.abandoned)),num(sum(rs,r=>r.keepers)),
    ...['play','hunts','dogWarnings','dogGuards'].map(key=>num(sum(rs,r=>r.animals[key]))),
  ])
  armTable(['C','D','E','F','G'],'곰 출생/최종|개 출생/최종|개 최고 세대|동물 야생 섭취 식량/물|주민이 준 식량/물|반려견 총섭취 식량/물',rs=>[
    ...['bears','dogs'].map(key=>counts(sum(rs,r=>r[key].born),sum(rs,r=>r[key].alive))),
    Math.max(...rs.map(r=>r.dogs.maxGeneration))||'—',
    counts(sum(rs,r=>r.eaten.food),sum(rs,r=>r.eaten.water)),
    counts(sum(rs,r=>r.animals.dogFood),sum(rs,r=>r.animals.dogWater)),
    counts(sum(rs,r=>r.animals.petFood),sum(rs,r=>r.animals.petWater)),
  ])
  p('주민 급식량은 동행 전후에 사람이 직접 건넨 양이다. 반려견의 총섭취량은 동행 중 야생에서 직접 섭취한 양과 급식량을 포함한다. 집계 대상이 겹치므로 더하지 않는다. 성공한 사냥은 숲의 식량을 함께 쓰는 추상 모델이다. [상호작용과 비용 규칙](DOMESTICATION.md)')
  const elapsed=genetic.length?genetic.map(s=>s.first.year+'년차, '+s.first.generation+'세대').join(' · '):'관측되지 않아 소요 세대를 추정할 수 없었다'
  p('1,000명 환경의 한 해는 가축화에 필요한 여러 세대를 평가하기에 짧다. 별도의 [초기 30명, 100년 실험](CENTURY.md)에서 기준 충족률은 **'+counts(genetic.length,selection.length)+' ('+pct(genetic.length/selection.length,1)+')**였다. 3세대 이상인 두 살 이상의 개가 4마리 이상 살고, 이 집단의 평균 친화성이 첫 세대보다 10점 이상 높으며 공격성과 경계심은 낮고, 보호자가 있는 개도 존재하는 상태가 3년 연속 유지되어야 한다. 최초 충족 시점은 '+elapsed+'. 성견 수 기준을 한 번이라도 충족한 섬은 '+counts(selection.filter(s=>s.candidateYears>0).length,selection.length)+'개였다. 작은 집단에서 번식이 일찍 멈추면 이 기준을 평가할 기회 자체가 줄어든다.')
  p('## 8. 위험한 환경일수록 신뢰와 협력이 증가했나')
  const comparisons=[...dangerPairs,['A','C'],['B','F'],['A','G']]
  const increased=comparisons.filter(([a,b])=>weightedTrust(arms[b])>weightedTrust(arms[a]) && material(arms[b])>material(arms[a])).length
  p('위험 요인을 더한 아래 여섯 비교에서 평균 신뢰와 일상 지원률이 모두 높아진 경우는 **'+counts(increased,comparisons.length)+'개**였다. 표의 비교들은 같은 섬을 재사용하며, 재해와 곰의 노출 빈도를 한 가지 척도로 순위 매기지 않았다.')
  table('변경|평균 신뢰 전 → 후|신뢰 변화|신뢰 증가/동일/감소 섬|일상 지원률 변화|지원률 증가/동일/감소 섬|구조 횟수 변화',
    comparisons.map(([a,b])=>[
      a+' → '+b,num(weightedTrust(arms[a]),2)+' → '+num(weightedTrust(arms[b]),2),
      sign(weightedTrust(arms[b])-weightedTrust(arms[a])),
      signs(diff(a,b,trust)),sign(material(arms[b])-material(arms[a])),signs(diff(a,b,donationsRate)),
      sign(sum(diff(a,b,r=>r.relief.rescue),v=>v),0),
    ]))
  p('재해만 추가한 세 비교에서 평균 신뢰는 모두 올랐고 일상 지원률은 모두 내려갔다. 곰만 추가한 두 비교에서는 반대였다. 위험이 커질수록 두 지표가 함께 오른다는 일관된 경향은 확인되지 않았다.')
  p('신뢰는 60일에 생존한 주민이 다른 생존자에게 가진 방향별 관계의 평균이며 범위는 −100~100이다. 기억에서 사라진 관계는 제외된다. 일상 지원률은 생존 1,000인·일당 전달 횟수다. 구조가 늘어도 위험에 노출된 횟수나 도움을 청한 횟수가 함께 늘 수 있다. 생존자와 관계망 구성도 달라지므로 개인의 성격이 더 협력적으로 바뀌었다는 결론까지 내릴 수 없다.')
  p('## 처리 성능과 재현')
  armTable(all,'평균 실행 초|평균 틱/초|최저~최고 틱/초|최대 힙 MiB|최대 RSS MiB',rs=>{
    const perf=rs.map(r=>r.perf)
    return [num(mean(perf,r=>r.ms)/1000,1),num(mean(perf,r=>r.tps),1),
      num(Math.min(...perf.map(r=>r.tps)),1)+' ~ '+num(Math.max(...perf.map(r=>r.tps)),1),
      num(Math.max(...perf.map(r=>r.heapMiB)),1),num(Math.max(...perf.map(r=>r.rssMiB)),1)]
  })
  p('조건별 독립 실행 '+n+'회의 평균과 범위다. 생성, 측정, 매일의 재고 검산을 포함하며 G는 체크포인트 생성까지 포함한다. 분기 실행은 시간과 메모리 집계에서 제외했다. 매일 한 번 기록한 Node.js 프로세스의 힙 사용량과 상주 메모리 최댓값이므로 순간 최고점은 더 클 수 있다. 동시 실행 수와 기기에 따라 성능은 달라진다.')
  p('[실험 스크립트](../scripts/field.ts) · [수집한 원자료](M4_5_RESULTS.json) · [보고서 생성기](../scripts/field-report.mjs) · [장기 관찰 원자료](CENTURY.json)')
  p('프로젝트 루트에서 Node.js 24 이상으로 실행한다. 첫 명령은 시드와 조건마다 별도 프로세스를 실행하며 마지막 숫자는 동시 실행 수다. 저장된 원자료에서 이 문서만 다시 생성하려면 두 번째 명령만 실행한다.')
  lines.push('~~~sh','node scripts/field.ts .field-runs 4','node scripts/field-report.mjs','node scripts/field-report.mjs --check','~~~','')
  p('실험 스크립트는 같은 시드의 지형·자원·주민·주택·초기 난수 상태 해시, 일별 날씨와 온도, 활성화된 재해 일정을 대조한다. A의 30일 초기 생존자와 겨울 전후·60일 상태는 기존 M4 원자료와 일치해야 한다. 보고서 생성기는 '+num(data.rows.length)+'개 기본 실행과 '+num(countForks*3)+'개 분기의 인구 수지, 조건별 사건 시각, 시드 짝을 다시 확인한다. `--check`는 문서가 원자료와 일치하는지 검사한다.')
  return lines.join('\n')
}

if (process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  const file=name=>new URL('../docs/'+name,import.meta.url)
  const read=name=>JSON.parse(readFileSync(file(name),'utf8'))
  const result=render(read('M4_5_RESULTS.json'),read('CENTURY.json'))
  const path=file('M4_5_EXPERIMENTS.md')
  if (process.argv.includes('--check')) assert.equal(readFileSync(path,'utf8').replace(/\r\n/g,'\n'),result)
  else writeFileSync(path,result)
}
