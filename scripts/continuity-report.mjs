import { strict as assert } from 'node:assert'
import { readFileSync,writeFileSync } from 'node:fs'
import { verify,seeds } from './continuity.ts'

const {node,rows}=JSON.parse(readFileSync('docs/M75_RESULTS.json','utf8'))
verify(rows)
const arms=['base','full']
const all=arms.map(mode=>rows.filter(r=>r.mode===mode))
const sum=(a,f)=>a.reduce((n,r)=>n+f(r),0)
const add=(a,k)=>sum(a,r=>r[k])
const years=(a,limit=300)=>sum(a,r=>Math.min(r.extinct??limit,limit))/a.length
const occupied=(a,y)=>a.filter(r=>r.annual[y]>0).length
const pct=(n,d)=>(100*n/d).toFixed(2)+'%'
const compare=(k,f)=>[k,...all.map(f)]
const count=k=>a=>add(a,k)
const rate=(num,den)=>a=>add(a,num)+' / '+add(a,den)+' ('+pct(add(a,num),add(a,den))+')'
const t=n=>n.toFixed(2)
const signed=n=>(n>0?'+':'')+t(n)
const table=(titles,body)=>[titles,['---',...titles.slice(1).map(()=>'---:')],...body].map(a=>'| '+a.join(' | ')+' |').join('\n')
const [base,full]=all
const metrics=[
  compare('첫해 초기 주민 생존',a=>add(a,'founders1')+' / 180 ('+pct(add(a,'founders1'),180)+')'),
  ...[50,100,120,125,300].map(y=>compare(y+'년 존속한 섬 · 인구',a=>occupied(a,y)+' / 6 · '+sum(a,r=>r.annual[y])+'명')),
  compare('평균 존속 기간',a=>t(years(a))+'년'),
  compare('누적 인년',a=>t(add(a,'personYears'))),
  compare('출생',count('births')),
  compare('100인년당 출생',a=>t(100*add(a,'births')/add(a,'personYears'))),
  compare('2세 전 사망 / 출생',rate('infantDeaths','births')),
  compare('18세 전 사망 / 출생',rate('childDeaths','births')),
  compare('성년 도달 / 출생',rate('adult','births')),
  compare('부모가 된 후손 / 성년 후손',rate('parents','adult')),
  compare('탈수 사망 / 전체 사망',rate('thirst','deaths')),
  compare('100인년당 탈수 사망',a=>t(100*add(a,'thirst')/add(a,'personYears'))),
  ...Object.entries({age:'노쇠',hunger:'굶주림',bear:'곰',disaster:'재난'}).map(([k,v])=>compare(v+' 사망',a=>sum(a,r=>r.causes[k]))),
]
const controls={base:'M7',noCare:'돌봄 제외',noHousehold:'동거·동반자 재회 제외',noEmergency:'긴급 음수 제외',
  noWaterworks:'우물·빗물 제외',noSignals:'위험 몸짓 제외',full:'다섯 규칙 모두'}
const original=full.slice(0,3)
const effects=Object.entries(controls).map(([mode,title])=>{
  const a=rows.filter(r=>r.mode===mode&&seeds.slice(0,3).includes(r.seed))
  return [title,...a.map(r=>r.extinct===null||r.extinct>100?'100 이상':t(r.extinct)),t(years(a,100)),
    signed(years(original,100)-years(a,100)),occupied(a,100)+'/3',sum(a,r=>r.annual[100])]
})
const stat=k=>sum(full,r=>r.counts[k])
const water=k=>sum(full,r=>r.works[k])
const m=rows.filter(r=>r.years===1000)
assert(m.every(r=>r.ticks===5760000))
const active=rows.filter(r=>r.years<1000)
const doc=`# M7.5 생존과 정착 실험

**여섯 섬의 평균 존속 기간이 ${t(years(base))}년에서 ${t(years(full))}년으로 ${t(years(full)-years(base))}년 늘었다.** 100년이 지나도 네 섬에 주민 12명이 남았으나 125년에는 모두 사라졌다. 마지막까지 이어진 푸른곶에서도 124.81년에 마지막 주민이 사망했다.

[원자료 27건](M75_RESULTS.json) · [해솔섬의 성년 후손 네 명](M75_HAESOL.md) · [가족 규칙](KINSHIP.md) · [우물 수지](WATERWORKS.md)

## 같은 출발점에서 여섯 섬 비교

${table(['섬','M7 마지막 사망(년)','M7.5 마지막 사망(년)','증감(년)','100년 인구','출생','18세 도달','부모가 된 후손','후손 깊이'],
  full.map((r,i)=>[r.seed,t(base[i].extinct),t(r.extinct),signed(r.extinct-base[i].extinct),r.annual[100],r.births,r.adult,r.parents,r.generation]))}

오른쪽 다섯 열은 M7.5 결과다. 실험의 후손 깊이는 초기 주민을 0으로 둔 혈통의 최대 세대 차이다. 게임의 가계도는 초기 주민을 1세대로 표시한다. 기존 세 시드의 평균 존속 차이는 ${signed(years(original)-years(base.slice(0,3)))}년, 추가 세 시드는 ${signed(years(full.slice(3))-years(base.slice(3)))}년이다.

${table(['지표','M7','M7.5'],metrics)}

- 2세 전 사망은 줄었고 성년이 된 후손과 부모가 된 후손은 늘었다. 그러나 전체 출생이 누적 생존 시간보다 느리게 늘어 100인년당 출생은 감소했다. 인년은 각 주민이 섬에서 실제로 살아간 시간을 합한 값이다. 가임 인구만 따로 계산한 출산율과 구별해야 한다.
- 탈수 사망 건수는 비슷했지만 생존 시간당 탈수 사망은 줄었다. 탈수는 여전히 M7.5 전체 사망의 절반 이상이다. 새 규칙은 긴급 음수와 우물 외에도 가족의 위치, 보유량과 재난 경보 해석을 바꾼다.
- [해솔섬 추적](M75_HAESOL.md)에서 후손 15명 중 11명이 18세 전에 사망했다. 성년 후손끼리 동반자를 검토할 수 있었던 가까운 만남에서는 서로의 신뢰가 기준에 못 미쳤다. 이 섬 하나의 기록을 다른 다섯 섬에 일반화하지 않는다.

## 규칙을 하나씩 뺀 100년 비교

${table(['조건','해솔섬','바람골','여울','평균(년)','모두 켬과 차이(년)','100년 존속','100년 인구'],effects)}

섬별 기간은 100년까지만 센다. 평균 차이는 모두 켠 기간에서 각 행의 기간을 뺀 값이다. 양수면 해당 규칙을 포함한 쪽이 평균적으로 더 오래 존속했다. 두 조건 모두 100년을 넘으면 기여 차이를 이 표에서 판별할 수 없다.

- 우물과 빗물을 뺀 조건에서 평균 존속 기간이 가장 짧았다. 바람골에서는 28.23년에 멸종했지만 해솔섬에서는 오히려 우물이 없는 쪽이 더 오래갔다.
- 다섯 기능을 모두 켠 조합이 모든 섬에서 가장 오래 지속되지는 않았다. 집을 합치면 위치와 이웃, 다음 행동이 달라지고 이후 출생자도 달라진다. 수치는 공통 시작점에서 규칙 조합을 바꾼 결과다. 단일 행동으로 구한 생명 수를 알려주지 않는다.

## 어떤 행동이 실제로 일어났나

M7.5 여섯 섬의 초기 주민과 후손을 합해 긴급 음수 ${stat('emergency')}회, 아이에게 물자 전달 ${stat('care')}회, 가족 재회 ${stat('reunion')}회, 동반자 집 입주 ${stat('cohabit')}회가 있었다. 매번 가까이 돌아올 때 재회를 세므로 같은 두 사람의 반복 이동이 포함된다. 기존 부모 돌봄에서 줬을 물자도 새 경로로 먼저 건네면 전달에 포함한다.

${table(['섬','우물 건설','지하수','모은 빗물','끓인 빗물','취수량','유실','긴급 음수','몸짓 전달','재인식'],
  full.map(({seed,counts:c,works:b})=>[seed,c.well,b.groundwater,b.rain,b.filtered,b.drawn,b.lost,c.emergency,c.signal,c.recognize]))}

지하수 ${water('groundwater')}개와 빗물 ${water('rain')}개가 들어와 ${water('drawn')}개를 길었고 ${water('lost')}개가 유실됐다. 정수는 보유 물의 종류만 바꾼다. 우물 수지는 각 실행이 실제로 종료된 연말 기준이다. 가온섬에서는 멸종 후에도 자연환경과 우물 수지가 바뀔 수 있다. 몸짓을 다시 알아본 경우에는 이미 말을 알아들은 경우도 포함된다.

## 재현과 검증

1. Node ${node}에서 \`pnpm continuity .continuity-runs 4\`로 원자료를 만들고 \`pnpm continuity:audit\`로 해솔섬을 다시 관찰한다. \`pnpm continuity:report\`로 이 문서를 갱신한다. 검증만 할 때는 뒤의 두 명령에 각각 \`--check\`를 붙인다.
2. 30명씩 여섯 시드에 M7과 M7.5를 적용한 12개 실행과 기존 세 섬에서 규칙을 하나씩 끈 15개 실행이다. 같은 시드의 지형, 자원, 주민, 동물, 집, 초기 난수 상태와 공통 기간의 일별 날씨·재해를 대조했다. 기존 세 섬의 M7은 보존된 M7 수치와 연말 인구, 사망 틱, 사인까지 비교했다.
3. 1년은 5,760틱이다. 300년 공통 관찰에서 가온섬 두 조건은 1,000년까지 각각 5,760,000틱을 실제 진행하고 첫해 및 이후 100년마다 저장 검증기를 통과했다. 나머지는 멸종한 해의 말에 멈춘 뒤 외부 이주가 없어 남은 인구를 0으로 채웠다. 마지막 사망은 생애 기록의 정확한 틱으로 계산했다.
4. 자원·소지품·공동 창고 수지와 정착 상태를 매년 확인했다. 가온섬을 제외한 25개 실행은 초당 ${Math.min(...active.map(r=>r.tps))}~${Math.max(...active.map(r=>r.tps))}틱이었다. 가온섬은 빈 기간이 길어 초당 ${m.map(r=>r.tps).join(' · ')}틱으로 따로 기록했다. 병렬 실행 중 측정한 값이며 기기 성능 보장은 아니다.
`
const file='docs/M75_EXPERIMENTS.md'
if(process.argv.includes('--check'))assert.equal(readFileSync(file,'utf8').replaceAll('\r\n','\n'),doc)
else writeFileSync(file,doc)
console.log('M7.5 원자료와 보고서 검증 통과')
