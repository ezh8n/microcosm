import { strict as check } from 'node:assert'
import { readFileSync, writeFileSync } from 'node:fs'
import { arch, platform } from 'node:os'
import { isDeepStrictEqual } from 'node:util'
import { serialize } from 'node:v8'
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads'
import { createWorld, step } from '../src/engine/index.ts'
import { TICKS_PER_DAY as DAY, TICKS_PER_YEAR as YEAR, type World } from '../src/engine/types.ts'
import type { Snapshot } from '../src/protocol.ts'
import { snapshotEncoder, unpackSnapshot, type WireSnapshot } from '../src/snapshots.ts'
import { decode, type Save } from '../src/storage.ts'

const ms=(n:number)=>+n.toFixed(4)
const frame=(world:World):Snapshot=>({world,speed:50,reset:false})
const state=(world:World):Save=>({world,version:world.version,selected:1,favorites:[],savedAt:0})
const population=(w:World)=>w.residents.reduce((n,p)=>n+Number(p.health>0),0)
function distribution(times:number[]){
  const a=times.slice().sort((a,b)=>a-b)
  const percentile=(p:number)=>ms(a[Math.ceil(a.length*p)-1])
  return {samples:times.length,p50:percentile(.5),p95:percentile(.95)}
}

// Sample exactly the same state for the old full-copy protocol and the
// periodic delta. Alternate order. No timer, DOM, browser queue or paint cost.
// Track the V8 byte length separately from synchronous MessagePort costs.
export function measure(w:World){
  const {port1,port2}=new MessageChannel()
  const roundTrip=<T>(value:T):T=>{
    port1.postMessage(value)
    return receiveMessageOnPort(port2)!.message as T
  }
  try{
    const encode=snapshotEncoder()
    const start=w.tick
    let seen=unpackSnapshot(roundTrip(encode({...frame(w),reset:true}))).world
    check(isDeepStrictEqual(seen,w))
    const latencies:number[]=[],active=[population(w)]
    const fullTime:number[]=[],deltaTime:number[]=[]
    let fullBytes=0,deltaBytes=0,quiet=0
    for(let i=1;i<=DAY;i++){
      const t=performance.now()
      step(w)
      latencies.push(performance.now()-t)
      active.push(population(w))
      if(i%8)continue
      const s=frame(w)
      let before:Snapshot,wire:WireSnapshot
      const original=()=>{
        const now=performance.now()
        before=roundTrip(s)
        fullTime.push(performance.now()-now)
      }
      const incremental=()=>{
        const now=performance.now()
        wire=encode(s,true)
        seen=unpackSnapshot(roundTrip(wire),seen).world
        deltaTime.push(performance.now()-now)
      }
      if(i%16){original();incremental()}else{incremental();original()}
      check(isDeepStrictEqual(before!.world,seen),'재구성한 화면과 전체 화면이 다릅니다. '+w.tick)
      check('baseTick' in wire!)
      if(!('danger' in wire.world.env))quiet++
      fullBytes+=serialize(s).byteLength
      deltaBytes+=serialize(wire).byteLength
    }
    const save=state(seen)
    const saveBytes=serialize(save).byteLength
    const t=performance.now()
    const restored=decode(structuredClone(save)).world
    const restoreMs=ms(performance.now()-t)
    const ref=structuredClone(w)
    step(ref,12)
    step(restored,12)
    check(isDeepStrictEqual(ref,restored),'저장한 화면에서 이어간 상태가 다릅니다. '+w.tick)
    const duration=latencies.reduce((a,b)=>a+b,0)
    return {
      start,founders:w.founders,min:Math.min(...active),max:Math.max(...active),end:active.at(-1)!,
      dead:w.residents.length-active.at(-1)!,words:w.culture.words.length,years:w.chronicle?.past.length??0,
      tickMs:distribution(latencies),durationMs:ms(duration),tps:Math.round(1000*DAY/duration),
      frames:fullTime.length,quiet,fullBytes,deltaBytes,fullMs:distribution(fullTime),deltaMs:distribution(deltaTime),
      saveBytes,restoreMs,resumedTicks:12,
    }
  }finally{port1.close();port2.close()}
}

const seed='해솔섬'
const scenarios=[[30,0],[100,0],[1000,0],[1000,1],[30,100],[30,300]]
function record(){
  const rows:ReturnType<typeof measure>[]=[]
  let w:World|undefined
  for(const [n,years] of scenarios){
    if(!w||w.founders!==n)w=createWorld(seed,n)
    step(w,years*YEAR-w.tick)
    const row=measure(w)
    rows.push(row)
    console.log(n,years,row.min,row.max,row.tps,row.fullBytes,row.deltaBytes)
  }
  return {node:process.version,platform:platform(),arch:arch(),seed,rows}
}
export function verifyMeasurements(report:ReturnType<typeof record>){
  check.equal(report.seed,seed)
  check.deepEqual(report.rows.map(r=>[r.founders,r.start/YEAR]),scenarios)
  for(const r of report.rows){
    check.equal(r.tickMs.samples,DAY)
    check.equal(r.frames,DAY/8)
    check.equal(r.resumedTicks,12)
    check.equal(r.deltaMs.samples,r.frames)
    check.equal(r.fullMs.samples,r.frames)
    check(r.min<=r.end&&r.end<=r.max&&r.max<=1000)
    if(r.start===0)check.equal(r.min,r.founders)
    check.equal(r.years,Math.floor(r.start/YEAR))
    check(r.quiet>=0&&r.quiet<=r.frames)
    check(r.fullBytes>0&&r.deltaBytes>0&&r.saveBytes>0&&r.durationMs>0&&r.tps>0)
    for(const a of [r.tickMs,r.fullMs,r.deltaMs])check(a.p50>=0&&a.p50<=a.p95)
  }
}
export function performanceReport(report:ReturnType<typeof record>){
  verifyMeasurements(report)
  const label=(r:ReturnType<typeof measure>)=>r.founders.toLocaleString('en-US')+'명 · '+(r.start?r.start/YEAR+'년 경과':'첫날')
  const msPair=(d:ReturnType<typeof distribution>)=>d.p50.toFixed(3)+' / '+d.p95.toFixed(3)
  const mb=(n:number)=>(n/1e6).toFixed(3)
  const table=(header:string[],values:string[][])=>[
    '| '+header.join(' | ')+' |',
    '| --- |'+' ---: |'.repeat(header.length-1),
    ...values.map(row=>'| '+row.join(' | ')+' |'),
  ].join('\n')
  const rows=report.rows
  return [
    '# M7 · 인구 규모와 기록 누적에 따른 성능',
    '시드 '+report.seed+'의 기본 설정을 '+(report.platform==='win32'?'Windows':report.platform)+' '+report.arch+'와 Node.js '+report.node+'에서 측정했다. 각 행은 시작 직후 또는 표시한 연수만큼 지난 뒤의 하루 96틱이다. 구간 전체에서 매 틱마다 생존자를 셌다. 1년은 5,760틱이다. 각 연도는 실험 시작 시각을 기준으로 한다.',
    '## 시뮬레이션과 저장',
    table(['시작 인구와 구간','생존자 범위','구간 말 누적 사망','틱/초','틱 p50 / p95 (ms)','저장 (MB)','복원 검사 (ms)'],
      rows.map(r=>[label(r),r.min===r.max?String(r.min):r.min+'~'+r.max,String(r.dead),String(r.tps),msPair(r.tickMs),mb(r.saveBytes),r.restoreMs.toFixed(2)])),
    '틱/초는 96을 엔진 호출에만 걸린 초의 합으로 나눈 값이다. 구간 시작 전에 공간 색인을 준비한다. 시작 전 진행과 전송·저장·렌더링은 측정에서 제외했다. 세기 단위 구간에는 주민이 남지 않아 1,000명 연속 실행의 성능과 직접 비교할 수 없다. 재해와 자원 회복 등 환경 계산은 계속된다.',
    '구간 끝에서 화면에 재구성한 세계 전체의 저장 객체를 측정했다. 복원 검사 시간에는 구조화 복제와 저장본 유효성 검사 1회가 포함된다. IndexedDB의 디스크 대기 시간은 측정하지 않았다. 모든 구간에서 복원 후 12틱 동안 진행한 최종 상태가 원본에서 같은 길이로 재생한 상태와 일치했다.',
    '## 화면 전송',
    table(['시작 인구와 구간','재난 지도 재사용','전체 (MB/회)','변경분 (MB/회)','감소율','전체 p50 / p95 (ms)','변경분 p50 / p95 (ms)'],
      rows.map(r=>[label(r),r.quiet+'/'+r.frames,mb(r.fullBytes/r.frames),mb(r.deltaBytes/r.frames),((1-r.deltaBytes/r.fullBytes)*100).toFixed(1)+'%',msPair(r.fullMs),msPair(r.deltaMs)])),
    '각 구간에서 8틱마다 같은 시점의 전체 상태와 변경분을 한 번씩 전송하고 순서를 번갈아 적용했다. 총 '+rows.reduce((n,r)=>n+r.frames,0)+'쌍 모두 복원한 세계의 모든 필드가 일치했다. Node의 같은 스레드에서 MessageChannel 송수신을 사용해 전송과 화면 데이터 재조립 비용을 측정했다. 브라우저 스케줄링과 그리기 비용은 들어가지 않는다. MB는 V8 직렬화 길이를 1,000,000으로 나눈 추정치다.',
    '각 구간의 백분위는 오름차순 자료에서 표본 수에 비율을 곱해 올림한 순위의 값이다. 전송 12회의 p95는 가장 느린 표본이다. 한 시드에서 한 번 관측했고 다른 장기 실험이 병행됐다. 처리량과 지연은 장비, 동시 부하와 메모리 정리에 따라 달라진다. 변경분을 구성하는 비용 때문에 전송량 감소가 시간 단축으로 이어지지 않는 경우도 있다.',
    '## 재사용 경계와 재현',
    '주기적 화면 갱신에서 지형과 자원 종류, 이미 도착한 낱말, 사망 처리가 끝난 사람과 동물, 마감된 연도 기록을 다시 보내지 않는다. 사망한 틱의 갱신은 그대로 보낸다. 재해 지도의 경우 두 화면 모두 재해가 완전히 회복된 상태이고 그 사이 새 재해가 없을 때만 재사용한다. 해가 바뀌면 과거 기록 전체를 보낸다. 새로운 세계, 저장 복원, 수동 명령의 응답은 전체 상태다. 누락되거나 순서가 어긋난 변경분은 이전 세계에 합치지 않는다.',
    '저장소에서 `pnpm performance`를 실행하면 [측정값](M7_PERFORMANCE.json)과 이 문서를 갱신한다. `pnpm performance --check`는 기록된 측정 구간과 문서 일치를 확인한다. [측정 코드](../scripts/performance.ts) · [전송 코드](../src/snapshots.ts) · [회귀 검사](../tests/performance.test.ts)',
  ].join('\n\n')+'\n'
}
if(import.meta.filename===process.argv[1]){
  const path='docs/M7_PERFORMANCE.json',doc='docs/PERFORMANCE.md'
  const checkOnly=process.argv.includes('--check')
  const report=checkOnly?JSON.parse(readFileSync(path,'utf8')):record()
  const markdown=performanceReport(report)
  if(checkOnly)check.equal(readFileSync(doc,'utf8').replaceAll('\r\n','\n'),markdown)
  else{
    writeFileSync(path,JSON.stringify(report,null,2)+'\n')
    writeFileSync(doc,markdown)
  }
}
