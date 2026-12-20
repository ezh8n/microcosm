import { strict as assert } from 'node:assert'
import { readFileSync,writeFileSync } from 'node:fs'

const modes=['old','000','100','010','001','110','101','011','111']
const legends=['M4.5 기준','조직만','지도자','공동 비축','공동 대응','지도자·비축','지도자·대응','비축·대응','모두 켬']
const factors=['지도자','공동 비축','공동 대응']
const years=[10,20,30,40,100]
const crowded=['101','111']
const num=(x,d=0)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
const sign=(x,d=2)=>!Number.isFinite(x)?'—':Math.abs(x)<0.5*10**-d?num(0,d):(x>0?'+':'')+num(x,d)
const div=(a,b)=>b?a/b:NaN
const pct=r=>Number.isFinite(r)?num(r*100,2)+'%':'—'
const frac=(a,b)=>num(a)+'/'+num(b)
const rate=(a,b)=>frac(a,b)+' ('+pct(div(a,b))+')'
const sum=(rs,f=x=>x)=>rs.reduce((v,r)=>v+f(r),0)
const avg=(rs,f)=>div(sum(rs,f),rs.length)
const ratio=(rs,f,g)=>div(sum(rs,f),sum(rs,g))
const tuple=(...ns)=>ns.map(x=>num(x)).join('/')
const end=r=>r.annual.at(-1)
const residents=r=>end(r).alive
const initial=r=>end(r).founders
const died=r=>sum(Object.values(r.deaths))
const duration=r=>r.extinction??r.years
const lifespan=r=>r.personYears
const early=r=>r.early/600
const late=r=>r.late/600
const persisting=t=>r=>Number(r.annual[t].alive>0)
const at100=persisting(100)
const at30=persisting(30)
const entry=r=>r.winter.pre
const winter=r=>r.winter.end
const use=(r,key)=>r[key].food+r[key].water
const byKey=(rs,k)=>tuple(sum(rs,r=>r[k].food),sum(rs,r=>r[k].water))
const direction=xs=>tuple(xs.filter(x=>x>0).length,xs.filter(x=>x===0).length,xs.filter(x=>x<0).length)
const compare=(rs,f)=>rs.map(([a,b])=>f(b)-f(a))
const join=(a,b)=>a.map((r,i)=>[r,b[i]])
const checks=(rs,seedCount,v,n)=> {
  assert.equal(rs.length,seedCount)
  assert.equal(new Set(rs.map(r=>r.seed)).size,seedCount)
  for(const r of rs){
    assert.equal(r.v,v)
    assert.equal(r.n,n)
    assert.equal(r.years,n===30?100:1)
    assert.equal(r.days,r.years*60)
    assert.equal(r.annual.length,1+r.years)
    assert.equal(r.annual[0].alive,n)
    assert.equal(r.options.politics,v!=='old')
    for(const [i,s] of ['leaders','reserves','collective'].entries()) assert.equal(r.options[s],v[i]==='1')
    assert.equal(r.extinction===null,residents(r)>0)
    assert(duration(r)>0 && duration(r)<=r.years)
    assert.equal(n+r.births,residents(r)+died(r))
    assert.equal(end(r).births,r.births)
    assert.equal(end(r).successions,r.counts.succeed)
    assert.equal(end(r).transfers,use(r,'withdrawn'))
    assert.equal(use(r,'deposited')-use(r,'withdrawn')-use(r,'lost'),end(r).stores+use(r,'hidden'))
    assert.equal(r.winter.end,r.winter.winterHouse+r.winter.winterOutdoor)
    assert(r.winter.end<=r.winter.pre && r.winter.pre<=n)
    for(let t=0;t<=r.years;t++){
      const s=r.annual[t]
      assert.equal(s.year,t)
      assert(s.founders>=0 && s.founders<=s.alive && s.alive<=n+s.births)
      assert(s.members<=s.alive && s.led<=s.groups && s.rules<=s.groups)
      assert(s.privateGini>=0 && s.privateGini<=1 && s.storeGini>=0 && s.storeGini<=1)
      assert.equal(s.alive>0,r.extinction===null || t<r.extinction)
    }
  }
}
function index(rows,n,variants,seedCount){
  const seeds=rows.filter(r=>r.n===n && r.v===variants[0]).map(r=>r.seed)
  const by={}
  for(const k of variants){
    const path=rows.filter(r=>r.n===n && r.v===k)
    checks(path,seedCount,k,n)
    by[k]=seeds.map(s=>path.find(r=>r.seed===s))
    for(const [i,r] of by[k].entries()){
      const ref=by[variants[0]][i]
      assert(r)
      assert.equal(r.initialHash,ref.initialHash)
      assert.equal(r.weatherHash,ref.weatherHash)
      assert.equal(r.disasters,ref.disasters)
    }
  }
  return by
}
export function report({node,rows}){
  assert.equal(rows.length,37)
  const L=index(rows,30,modes,3)
  const C=index(rows,1000,crowded,5)
  const seeds=L.old.map(r=>r.seed)
  const old=L.old,full=L['111']
  const without=C['101'],withStore=C['111']
  const lines=[]
  const p=text=>lines.push(text,'')
  const table=(columns,data)=>{
    const names=columns.split('|')
    const row=cells=>'| '+cells.join(' | ')+' |'
    lines.push(row(names),row(names.map((_,i)=>i?'---:':'---')))
    for(const cells of data){
      assert.equal(cells.length,names.length,columns)
      assert(cells.every(v=>v!=null && !/NaN|undefined|Infinity/.test(String(v))))
      lines.push(row(cells))
    }
    lines.push('')
  }
  const tab=(keys,by,header,f)=>table('조건|'+header,keys.map((v,i)=>[v,...f(by[v],i)]))
  const delta=(a,b,f,d=2)=>sign(avg(b,f)-avg(a,f),d)
  const changed=(f,d=2)=>delta(old,full,f,d)
  const peopleAt=(rs,t)=>sum(rs,r=>r.annual[t].alive)
  const aliveAt=(rs,t)=>sum(rs,persisting(t))
  const islandRate=(rs,t)=>frac(aliveAt(rs,t),rs.length)
  const annualCell=(rs,t)=>islandRate(rs,t)+' · '+num(peopleAt(rs,t))
  const measured=rows.filter(r=>r.n===30)
  const treatments=factors.map((factor,i)=>modes.slice(1).filter(k=>k[i]==='0').map(a=>{
    const b=a.slice(0,i)+'1'+a.slice(i+1)
    return {factor,a,b,pairs:join(L[a],L[b])}
  }))
  const founders=(rs)=>sum(rs,initial)
  const share=(rs)=>sum(rs,initial)/sum(rs,r=>r.n)
  const wshare=(rs)=>ratio(rs,winter,entry)
  const broad=join(old,full)
  const markers=(rs,f)=>direction(compare(rs,f))
  const durations=(rs)=>rs.map(r=>r.extinction===null?'≥100':num(r.extinction,2))

  p('# M5 · 지도자, 공동 창고와 재난 대응이 섬의 수명을 바꿨나')
  p('**100년 뒤 주민이 남은 섬은 M4.5에서 '+islandRate(old,100)+'곳, M5의 세 기능을 모두 켰을 때 '+islandRate(full,100)+'곳이었다.** 100년 안에서 주민이 살았던 기간은 섬당 평균 '+num(avg(old,duration),2)+'년에서 '+num(avg(full,duration),2)+'년으로 늘었다. 반올림 전 평균 차이는 '+changed(duration)+'년이다. 전체 세대가 살아간 시간을 합치면 섬당 '+changed(lifespan,1)+'인·년의 차이다.')
  const surviving=full.filter(r=>residents(r)>0).map(r=>r.seed+' '+num(residents(r))+'명').join(', ')
  if(surviving) p('100년째 남은 주민은 **'+surviving+'**이었다. 그중 초기 주민은 '+num(founders(full))+'명, 관찰 중 태어난 후손은 '+num(sum(full,residents)-founders(full))+'명이었다. 마지막에 한 명이 살아 있어도 존속으로 세므로 앞으로도 세대가 이어질지는 알 수 없다.')
  p('30년째 생존한 섬은 각각 '+islandRate(old,30)+'곳과 '+islandRate(full,30)+'곳이고, 당시 인구는 총 '+num(peopleAt(old,30))+'명과 '+num(peopleAt(full,30))+'명이었다. 40년째에는 각각 '+islandRate(old,40)+'곳과 '+islandRate(full,40)+'곳에 주민이 남았다. [수원별 오염·접근 실패와 탈수 사망 분석](WATER_AUDIT.md)에서 기존 세 섬의 사망 경로를 확인할 수 있다.')
  p('**별도의 1,000명 실험**에서는 지도자와 공동 대응을 유지한 채 공동 비축만 추가했다. 60일 초기 주민 생존율은 '+pct(share(without))+'에서 '+pct(share(withStore))+'로 변했다. 첫겨울을 맞은 초기 주민의 월동률 차이는 '+sign(100*(wshare(withStore)-wshare(without)))+'%p였다.')
  p('## 같은 섬에서 조건을 바꾸는 방법')
  p('장기 실험은 초기 주민 30명으로 '+seeds.join(' · ')+'의 세 섬을 각각 100년 동안 관찰했다. M4.5 기준과 여덟 가지 조합을 모두 실행해 총 27개 경로를 얻었다. 곰 6마리, 들개 18마리, 재해와 기존 경제 규칙을 유지했다. 같은 시드에서는 지형, 자원, 초기 주민, 동물, 집과 난수 상태가 같고, 일별 기상 및 재해 발생 기록의 해시가 일치한다.')
  p('조건 코드의 세 자리는 순서대로 **지도자·공동 비축·공동 재난 대응**이다. 1은 해당 기능을 허용하고 0은 끈다. old는 M4.5 규칙이다. 000은 집단 가입, 표결, 갈등과 교역 협정을 허용한다. 개인 비축과 기존 이웃 간 구조는 모든 조건에서 유지했다. 규칙을 켜도 실제 소속, 선거, 창고 이용, 재난 대응은 주민 행동에 따라 달라진다. [집단 의사결정과 자원 이전](POLITICS.md)')
  p('시드가 독립 비교 단위다. 비교 수를 늘려도 장기 실험의 독립 표본은 세 섬이다. 아래 차이는 반올림하기 전에 같은 시드끼리 계산했다. 인원과 사건은 따로 표시하지 않으면 조건별 합계다. %p는 비율 간 차이이며 —는 관찰값 또는 분모가 없는 경우다.')
  p('## 주민은 언제까지 살았나')
  tab(modes,L,'제도|'+seeds.join('|')+'|평균 존속 연수|평균 인·년|처음 10년 평균 인구|마지막 10년 평균 인구',(rs,i)=>[
    legends[i],...durations(rs),num(avg(rs,duration),2),num(avg(rs,lifespan),1),num(avg(rs,early),2),num(avg(rs,late),2)
  ])
  p('시드별 수치는 시작부터 마지막 주민이 사망할 때까지의 연수다. 100년 말에 한 명이라도 살아 있으면 ≥100으로 표시하고 평균에는 100년만 넣는다. 이후 멸종 시점은 관찰하지 못한 우측 검열이다. 전체 '+measured.length+'개 경로 중 '+sum(measured,at100)+'개가 이에 해당한다. 0명 이후에도 100년까지 계속 계산했다.')
  p('인·년은 각 주민의 출생 또는 관찰 시작부터 사망 또는 관찰 종료까지의 틱 수를 합쳐 5,760으로 나눈 값이다. 첫 10년과 마지막 10년 평균 인구는 멸종 뒤의 0을 포함해 섬마다 각 기간 600일의 하루 종료 인구를 평균한 뒤 세 섬의 평균을 구했다.')
  p('### 시점별 생존한 섬 수와 인구')
  tab(modes,L,years.map(t=>t+'년').join('|'),rs=>years.map(t=>annualCell(rs,t)))
  p('각 칸은 **주민이 남은 섬 수/세 섬 · 그 시점의 전체 인구**다. 사회의 존속에는 자녀와 후손이 포함된다. 아래 표의 초기 주민과 후손은 별개로 센다.')
  tab(modes,L,'1년 초기/전체|10년 초기/전체|30년 초기/전체|100년 초기/후손|총출생|총사망',rs=>[
    ...[1,10,30].map(t=>frac(sum(rs,r=>r.annual[t].founders),peopleAt(rs,t))),
    frac(founders(rs),sum(rs,residents)-founders(rs)),num(sum(rs,r=>r.births)),num(sum(rs,died))
  ])
  p('장기 실험은 조건마다 90명으로 시작했다. 마지막 인구는 90명에 출생을 더하고 사망을 뺀 값이다. 초기 주민이 생애를 마쳐도 후손이 생존하면 사회는 계속된다.')

  p('## 각 제도를 따로 켰을 때의 변화')
  const show=(name,pairs)=>[
    name,num(pairs.length),sign(avg(compare(pairs,duration))),sign(avg(compare(pairs,lifespan)),1),
    sign(avg(compare(pairs,early))),sign(100*avg(compare(pairs,at30))),sign(100*avg(compare(pairs,at100))),
    markers(pairs,duration)
  ]
  const header='변경|짝 수|존속 연수|인·년|첫 10년 평균 인구|30년 존속률 %p|100년 존속률 %p|연수 증가/동일/감소'
  table(header,[
    show('old → 000',join(old,L['000'])),
    show('old → 111',broad),
    show('000 → 111',join(L['000'],full)),
    ...treatments.map((sets,i)=>show(factors[i]+' 평균',sets.flatMap(s=>s.pairs)))
  ])
  p('각 기능의 평균은 다른 두 기능을 고정한 네 가지 조합마다 세 시드를 짝지어, 해당 기능을 켠 값에서 끈 값을 뺀 12개 차이의 단순평균이다. 30년·100년 존속률은 해당 시점까지 주민이 한 명 이상 남은 섬의 비율이다. 생존 기간을 관찰 종료 시점에서 잘랐으므로 양쪽 모두 100년을 넘기면 기간 차이는 0년으로 기록된다.')
  const effect=treatments.map((sets,i)=>factors[i]+' '+sign(avg(compare(sets.flatMap(s=>s.pairs),duration)))+'년')
  p('다른 기능 설정을 균등하게 둔 평균 존속 기간 변화는 **'+effect.join(', ')+'**이었다. 기능을 하나만 켠 경우와 구별해야 한다. 예를 들어 지도자를 단독으로 켠 000 → 100의 변화는 '+delta(L['000'],L['100'],duration)+'년이었다.')
  p('### 배경 조건별 12가지 비교')
  table(header,treatments.flatMap(sets=>sets.map(({factor,a,b,pairs})=>show(factor+' '+a+' → '+b,pairs))))
  const influence=treatments.map((sets,i)=>{
    const effects=sets.map(({pairs})=>avg(compare(pairs,duration)))
    return factors[i]+' '+sign(Math.min(...effects))+'~'+sign(Math.max(...effects))+'년'
  })
  p('다른 기능을 어떻게 묶느냐에 따른 평균 존속 기간 변화의 범위는 '+influence.join(', ')+'이었다. 세 가지 평균을 더하면 정치 제도 전체의 효과가 된다고 가정할 수 없다. 000에서도 교역과 집단 관계가 작동하며, 기능 사이의 상호작용과 시드별 경로 차이가 남는다.')
  const leaderAlone=L['100']
  const sameFate=join(L['000'],leaderAlone).filter(([a,b])=>a.extinction===b.extinction && a.personYears===b.personYears).length
  p('지도자만 허용한 100에서는 선출·승계가 '+num(sum(leaderAlone,r=>r.counts.elect+r.counts.succeed))+'회 있었고 지도자가 수원 제보를 시도한 횟수는 '+num(sum(leaderAlone,r=>r.directions))+'회였다. 000과 100에서 섬의 존속 기간과 누적 인·년이 모두 같은 경우는 '+frac(sameFate,leaderAlone.length)+'곳이었다. 창고나 공동 대응과 함께 작동하는 지도자의 효과는 위 표의 다른 비교에서 확인할 수 있다.')
  p('### 같은 섬에서 기준과 모든 기능을 켠 경우')
  table('시드|기준 → M5 존속 연수|연수 차이|기준 → M5 인·년|출생 차이|탈수 사망 차이|30년 인구 차이',broad.map(([a,b],i)=>[
    seeds[i],durations([a,b]).join(' → '),Math.abs(duration(b)-duration(a))<0.005?sign((duration(b)-duration(a))*5760,0)+'틱':sign(duration(b)-duration(a)),
    num(a.personYears,1)+' → '+num(b.personYears,1),sign(b.births-a.births,0),
    sign(b.deaths.thirst-a.deaths.thirst,0),sign(b.annual[30].alive-a.annual[30].alive,0)
  ]))
  const nearEqual=broad.filter(([a,b])=>Math.abs(duration(a)-duration(b))<0.005)
  if(nearEqual.length) p('연수 차이가 0.005년 미만인 '+nearEqual.map(([a,b])=>a.seed+'의 차이 '+sign((duration(b)-duration(a))*5760,0)+'틱').join(', ')+'은 연 단위로 반올림하면 보이지 않는다. 하루는 96틱이다. 조건을 바꿔도 모든 섬에서 비슷한 개선이 나타난다고 볼 수 없다.')
  p('## 사망 원인과 활동 시간')
  const lossRate=rs=>1000*ratio(rs,r=>r.deaths.thirst,lifespan)
  const mortality=(by,keys)=>tab(keys,by,'탈수|허기|재해|곰|노화|미상|탈수 비중|1,000인·년당 탈수 사망',rs=>[
    ...['thirst','hunger','disaster','bear','age','unknown'].map(k=>num(sum(rs,r=>r.deaths[k]))),
    pct(ratio(rs,r=>r.deaths.thirst,died)),num(lossRate(rs),1)
  ])
  mortality(L,modes)
  p('사망자는 태어난 자녀까지 포함한다. 탈수 사망자는 '+num(sum(old,r=>r.deaths.thirst))+'명에서 '+num(sum(full,r=>r.deaths.thirst))+'명으로 늘었다. 같은 기간 전체 생존 시간은 '+num(sum(old,lifespan),1)+'인·년에서 '+num(sum(full,lifespan),1)+'인·년으로 늘었다. 1,000인·년당 탈수 사망은 기준 '+num(lossRate(old),1)+'명, 모두 켠 경우 '+num(lossRate(full),1)+'명이다. 오래 살아남거나 출생이 많아지면 위험에 놓이는 기간도 늘어난다. 사망자의 사인별 구성비와 생존 시간당 사망률을 함께 봐야 한다.')
  p('탈수는 마지막에 기록된 사인이다. 어떤 수원이 오염됐는지, 길을 찾지 못했는지, 마실 물이 실제로 남았는지는 이 표만으로 구분할 수 없다. [수원별 기록](WATER_AUDIT.md)의 추적 범위를 넘어 특정 요소가 사망을 막았다고 단정하지 않는다.')
  p('## 실제로 어떤 활동이 일어났나')
  const activation=(rs,key)=>{
    const times=rs.map(r=>r.first[key]).filter(t=>t>0)
    if(!times.length) return '—'
    return num(times.length)+'곳 · '+(Math.min(...times)===Math.max(...times)?num(times[0]):num(Math.min(...times))+'~'+num(Math.max(...times)))+'일'
  }
  tab(modes,L,'결성|선거|규칙 표결|창고 출고|공동 대피 안내|직접 지원',rs=>
    ['found','elect','vote','withdraw','rally','supply'].map(k=>activation(rs,k)))
  p('각 칸은 활동이 한 번 이상 있었던 섬 수와 시뮬레이션 시작 후 처음 확인한 날의 범위다. 하루마다 누적량을 확인했다. 출고는 실제로 식량이나 물을 받은 경우만 센다. 이 표의 —는 해당 활동이 기록되지 않았다는 뜻이다.')
  const civic=(by,keys)=>tab(keys,by,'결성/가입|거절/탈퇴|표결/만료|선출/승계|공석|역대 지도자|협정/갈등|분열/통합/해산',rs=>{
    const events=(...keys)=>tuple(...keys.map(k=>sum(rs,r=>r.counts[k])))
    return [events('found','join'),events('reject','leave'),events('vote','expire'),events('elect','succeed'),
      events('resign'),num(sum(rs,r=>r.powerHolders)),events('treaty','conflict'),events('split','merge','dissolve')]
  })
  civic(L,modes)
  p('가입은 새로 결성할 때 참여한 두 사람을 제외한다. 탈퇴에는 사망에 따른 소속 정리가 포함되고 표결에는 부결이 포함된다. 선출에는 연임이 포함되고 승계는 다른 사람에게 권한이 넘어간 사건이다. 공석 뒤에 후임이 없을 수도 있다. 역대 지도자는 매일 관찰한 고유 인물 수라 하루 이내에 끝난 임기를 놓칠 수 있다.')
  const publicStock=(by,keys)=>tab(keys,by,'창고 입고|출고|재해 손실|해산 뒤 잔여|종료 시 활동 창고 재고|최초 10년 출고',rs=>[
    ...['deposited','withdrawn','lost','hidden'].map(k=>byKey(rs,k)),
    num(sum(rs,r=>end(r).stores)),num(sum(rs,r=>r.annual[Math.min(10,r.years)].transfers))
  ])
  publicStock(L,modes)
  p('입고부터 해산 뒤 잔여까지는 식량/물 순서다. 마지막 두 열은 두 물자의 합계다. 활동 중인 집단의 최종 재고와 해산 뒤 잔여를 더하면 누적 입고에서 출고와 재해 손실을 뺀 값과 일치한다. 집단 분열·통합 시 창고 간 이전은 별도의 입고 실적으로 세지 않았다.')
  const stockRatio=(rs,field)=>pct(ratio(rs,r=>r[field].water,r=>r.deposited.water))
  p('111의 공동 창고에 맡긴 물 '+num(sum(full,r=>r.deposited.water))+'단위 중 '+stockRatio(full,'withdrawn')+'가 주민에게 돌아갔다. 장부상 재해 손실은 '+stockRatio(full,'lost')+'였다. 해산한 창고에 남은 물자도 재해 피해를 입고 마지막 주민이 숨진 뒤에도 재해가 이어진다. 100년간의 재고 손실 전부를 주민이 살아 있는 동안 발생한 손실이나 탈수의 원인으로 간주할 수 없다.')
  const responses=(by,keys)=>tab(keys,by,'지도자 수원 제보|공동 대피 안내|경고 도착/발송|직접 지원|지원 식량/물|이웃 따라 대피|구조|이주',rs=>[
    num(sum(rs,r=>r.directions)),num(sum(rs,r=>r.counts.rally)),frac(sum(rs,r=>r.delivered),sum(rs,r=>r.alerts)),
    num(sum(rs,r=>r.counts.supply)),byKey(rs,'supplied'),num(sum(rs,r=>r.moves)),num(sum(rs,r=>r.relief.rescue)),
    num(sum(rs,r=>r.relief.migrate))
  ])
  responses(L,modes)
  p('수원 제보는 지도자가 전송을 시도한 횟수다. 공동 대피 안내 한 번에 여러 사람에게 경고할 수 있다. 경고 도착은 수신자가 정보를 받은 횟수이며 실제로 위험을 피했는지는 별도 결과다. 이웃 따라 대피, 구조와 이주는 원래의 가족·이웃 간 도움도 포함한다. 각 기능에 참여한 사람만 추려 비교하면 건강하고 오래 사는 주민에게 참여 기회가 더 많았다는 선택 편향이 생긴다.')

  if(!sum(measured,r=>r.directions)) p('27개 장기 경로에서 지도자가 직접 수원 정보를 먼저 보낸 사례는 없었다. 기존 주민들의 수원 공유는 계속 작동했다. 이 실험에서 나타난 생존 변화에 지도자 전용 수원 제보가 기여했다고 해석할 수 없다. 111에서는 공동 대응으로 물 '+num(sum(full,r=>r.supplied.water))+'단위를 직접 건넸고, 공동 창고에서는 '+num(sum(full,r=>r.withdrawn.water))+'단위를 받았다. 물 전달 후 실제로 갈증을 해소했는지는 이 집계로 알 수 없다.')
  p('## 1,000명 실험 · 공동 비축만 추가하면')
  p('장기 실험과 별도로 '+without.map(r=>r.seed).join(' · ')+'에서 한 해를 관찰했다. 101과 111 모두 집단, 지도자, 공동 재난 대응을 허용했다. 두 조건의 유일한 설정 차이는 공동 창고다. 처음부터 각 조건을 적용해 겨울 전까지 누적된 효과도 포함했다. 30일은 2,880틱, 겨울은 4,288~5,727틱, 60일은 5,760틱이다.')
  tab(crowded,C,'30일 초기 생존|월동 생존/진입|60일 초기 생존|출생|사망|최종 인구',rs=>[
    rate(sum(rs,r=>r.firstHalf),sum(rs,r=>r.n)),rate(sum(rs,winter),sum(rs,entry)),rate(founders(rs),sum(rs,r=>r.n)),
    num(sum(rs,r=>r.births)),num(sum(rs,died)),num(sum(rs,residents))
  ])
  const largePairs=join(without,withStore)
  table('시드|101 월동률|111 월동률|월동률 차이 %p|101 60일 생존|111 60일 생존|60일 차이 %p|111 창고 출고',
    largePairs.map(([a,b])=>[
      a.seed,pct(wshare([a])),pct(wshare([b])),sign(100*(wshare([b])-wshare([a]))),
      num(initial(a)),num(initial(b)),sign((initial(b)-initial(a))/10),byKey([b],'withdrawn')
    ]))
  p('공동 창고를 켠 조건에서 초기 주민이 60일까지 더 적게 살아남은 섬은 **'+frac(compare(largePairs,initial).filter(x=>x<0).length,largePairs.length)+'곳**이었다. 111과 101의 차이는 '+sign(founders(withStore)-founders(without),0)+'명, 생존율로는 '+sign(100*(share(withStore)-share(without)))+'%p다. 월동률은 겨울 직전까지 살아 있던 초기 주민을 분모로 하며 전체 값은 섬별 인원 수를 합산해 구했다.')
  const house=(rs,yes)=>{
    const a=sum(rs,r=>yes?r.winter.winterHouse:r.winter.winterOutdoor)
    const b=sum(rs,r=>yes?r.winter.housed:r.winter.pre-r.winter.housed)
    return {text:rate(a,b),ratio:div(a,b)}
  }
  tab(crowded,C,'거처 있음, 월동/진입|거처 없음, 월동/진입|거처 유무 차이 %p|60일 거처/생존',rs=>[
    house(rs,true).text,house(rs,false).text,sign(100*(house(rs,true).ratio-house(rs,false).ratio)),
    rate(sum(rs,r=>end(r).housed),sum(rs,residents))
  ])
  const gap=yes=>sign(100*(house(withStore,yes).ratio-house(without,yes).ratio))
  p('거처가 있는 초기 주민의 월동률 변화는 '+gap(true)+'%p, 거처가 없는 초기 주민은 '+gap(false)+'%p다. 거처는 겨울 진입 직전의 주택 배정 상태로 나눴다. 최종 거주율은 출생자를 포함한 전체 생존자가 분모다. 주택은 자원이나 건강 상태와도 관련되고 조건에 따라 입주자도 바뀐다. 같은 사람에게 주택을 제공한 효과로 해석할 수 없다.')
  table('시드|101 거처 있음|111 거처 있음|101 거처 없음|111 거처 없음',largePairs.map(pair=>[
    pair[0].seed,...pair.map(r=>house([r],true).text),...pair.map(r=>house([r],false).text)
  ]))
  p('표 안의 인원은 겨울 생존자/겨울 진입자 순이다. 겨울 중 집을 옮기더라도 진입 시점의 분류를 유지했다.')
  mortality(C,crowded)
  p('출생자를 포함한 탈수 사망자 수의 차이는 '+sign(sum(withStore,r=>r.deaths.thirst)-sum(without,r=>r.deaths.thirst),0)+'명이었다. 첫해 초기에 사망한 주민의 관찰 시간은 1인·년보다 짧기 때문에 1,000인·년당 사망자는 1,000명을 넘을 수 있다. 이 값은 주민별 사망 확률과 단위가 다르다.')
  p('### 60일의 개인 재산과 공동 재고')
  const inequality=(rs,key,total)=>avg(rs.filter(r=>end(r)[total]>0),r=>end(r)[key])
  tab(crowded,C,'개인 재산 합계|1인당 재산|개인 지니|공동 재고|활동 집단|집단당 재고|공동 지니|집단원/생존',rs=>[
    num(sum(rs,r=>end(r).totalPrivate)),num(ratio(rs,r=>end(r).totalPrivate,residents),2),
    num(inequality(rs,'privateGini','totalPrivate'),3),num(sum(rs,r=>end(r).stores)),num(sum(rs,r=>end(r).groups)),
    num(ratio(rs,r=>end(r).stores,r=>end(r).groups),2),num(inequality(rs,'storeGini','stores'),3),
    rate(sum(rs,r=>end(r).members),sum(rs,residents))
  ])
  table('시드|101 개인 지니|111 개인 지니|개인 지니 차이|111 활동 창고 재고|111 공동 지니',
    largePairs.map(([a,b])=>[a.seed,num(end(a).privateGini,3),num(end(b).privateGini,3),
      sign(end(b).privateGini-end(a).privateGini,3),num(end(b).stores),end(b).stores?num(end(b).storeGini,3):'—']))
  p('개인 재산은 각 생존자가 가진 식량·물·목재·석재와 사적 비축량의 합이다. 공동 재고는 집단별 식량과 물을 합한 값이다. 개인 지니의 관찰 단위는 주민이고 공동 지니는 활동 집단이다. 공동 재고를 개인 재산에 다시 더하지 않았다. 지니계수는 합계가 양수인 섬별 계수를 단순평균했다. 그 안에서 재고가 0인 활동 집단도 포함했다. 비축 기능을 끈 경우에는 공동 지니를 계산하지 않았다.')
  p('### 1,000명 조건의 창고·지도자·공동 대응')
  tab(crowded,C,'입고 식량/물|출고 식량/물|손실 식량/물|해산 후 잔여 식량/물|60일 지도자 수|규칙 시행 집단',rs=>[
    ...['deposited','withdrawn','lost','hidden'].map(k=>byKey(rs,k)),num(sum(rs,r=>end(r).led)),num(sum(rs,r=>end(r).rules))
  ])
  civic(C,crowded)
  responses(C,crowded)
  p('공동 창고를 켰을 때 1,000명 실험에서 주민이 맡긴 물은 '+num(sum(withStore,r=>r.deposited.water))+'단위, 받은 물은 '+num(sum(withStore,r=>r.withdrawn.water))+'단위였다. 물 입고량 대비 출고량은 '+stockRatio(withStore,'withdrawn')+'다.')
  const activeWater=sum(withStore,r=>r.deposited.water-r.withdrawn.water-r.lost.water-r.hidden.water)
  p('물 손실과 해산한 창고의 잔여분까지 빼면 활동 집단의 창고에는 여전히 **'+num(activeWater)+'단위**가 남았다. 60일 시점에 분배 규칙을 시행 중인 집단은 '+rate(sum(withStore,r=>end(r).rules),sum(withStore,r=>end(r).groups))+'이었다. 규칙이 만료됐거나 창고가 멀리 있으면 물이 있어도 꺼내 쓰기 어렵다. 재고 집중과 낮은 출고 비율은 추가 조사할 단서다. 사망 시각의 소속 창고 접근성까지 이 시험에서 기록하지 않아 남은 물이 탈수 사망을 얼마나 설명하는지 확정할 수 없다.')
  p('111에서 지도자가 수원 정보를 먼저 보낸 횟수는 '+num(sum(withStore,r=>r.directions))+'회였다. 지도자 승계는 101에서 '+num(sum(without,r=>r.counts.succeed))+'회, 111에서 '+num(sum(withStore,r=>r.counts.succeed))+'회였다. 공동 대응을 통한 직접 지원은 '+num(sum(without,r=>r.counts.supply))+'회에서 '+num(sum(withStore,r=>r.counts.supply))+'회로 달라졌다.')
  p('장기 실험과 동일하게 사건은 모든 시드의 누적 합계다. 종료 시점의 지도자 수는 그때 실제로 지도자가 있는 집단 수이며 누적 선출·승계와 다르다. 창고의 출고량이 많아도 생존이 개선됐는지는 60일 생존자와 월동 결과로 따로 확인해야 한다.')
  p('이 대조는 인구 1,000명의 첫해다. 초기 30명 섬의 100년 대조와는 생존 지표, 인구 밀도, 시드 수, 관찰 기간이 다르다. 두 실험의 차이를 인구 규모 하나의 효과로 단정할 수 없다.')
  p('## 실행 비용과 검산')
  const perf=(by,keys)=>tab(keys,by,'실행 수|평균 초|평균 틱/초|최저~최고 틱/초|최대 RSS MiB|세계당 재해 수',rs=>[
    num(rs.length),num(avg(rs,r=>r.ms)/1000,1),num(avg(rs,r=>r.tps)),
    num(Math.min(...rs.map(r=>r.tps)))+'~'+num(Math.max(...rs.map(r=>r.tps))),
    num(Math.max(...rs.map(r=>r.rss))),num(avg(rs,r=>r.disasters),1)
  ])
  p('**초기 30명 · 100년**')
  perf(L,modes)
  p('**초기 1,000명 · 1년**')
  perf(C,crowded)
  p('Node.js '+node+' 환경에서 실행했다. 측정 시간에는 세계 생성, 매일의 재고 검사, 연도별 인구 조사와 멸종 뒤 빈 시간이 들어간다. 일찍 멸종하면 처리할 주민이 없어 틱 처리 속도가 빨라질 수 있다. 최대 RSS는 프로세스별로 15일마다 측정한 상주 메모리 중 가장 큰 값이다. 병렬 실행 수와 기기에 따라 재측정 값은 달라진다.')
  p('[원자료](M5_RESULTS.json) · [실험 실행기](../scripts/governance.ts) · [보고서 생성기](../scripts/governance-report.mjs) · [기존 100년 관찰](CENTURY.md)')
  p('저장된 원자료로 이 보고서만 다시 만들려면 두 번째 명령부터 실행한다. 첫 명령의 마지막 인자는 동시 실행 프로세스 수다. 세 번째 명령은 파일을 덮어쓰지 않고 원자료에서 계산한 문서와 현재 문서를 대조한다.')
  lines.push('~~~sh','node scripts/governance.ts .civic-runs 3','node scripts/governance-report.mjs','node scripts/governance-report.mjs --check','~~~','')
  p('실행기는 하루마다 자원 수지를 대조하고 연도별로 소속 중복, 지도자 소속, 재고 상한을 확인한다. old의 멸종 시각, 탈수 사망 수와 연도별 인구는 보존된 M4.5 결과와 대조한다. 보고서 생성기는 37개 실행의 시드와 조건 수, 초기 상태와 환경 해시, 출생·사망 수지, 관찰 시점과 공동 재고 정산을 다시 확인한다.')
  return lines.join('\n')
}
if(import.meta.filename===process.argv[1]){
  const path=new URL('../docs/M5_EXPERIMENTS.md',import.meta.url)
  const data=JSON.parse(readFileSync(new URL('../docs/M5_RESULTS.json',import.meta.url),'utf8'))
  const output=report(data)
  if(process.argv.includes('--check')) assert.equal(readFileSync(path,'utf8').replace(/\r\n/g,'\n'),output)
  else writeFileSync(path,output)
}
