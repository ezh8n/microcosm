import type { ContinuityData } from '../../scripts/continuity-data.ts'
import { bindContinuity } from './continuity-chart.ts'
import './politics-study.css'
import './continuity-study.css'

declare const __MICROCOSM_M75__:ContinuityData|null

export function openContinuityReport(modal:(title:string,html:string)=>void,dialog:HTMLDialogElement){
  const data=__MICROCOSM_M75__
  if(!data){
    modal('세대 교체 실험','<p>이 빌드에 세대 교체 실험 자료가 없습니다.</p>')
    return
  }
  modal('물 저장과 돌봄이 바꾼 세대 교체','<div class="politics-study"></div>')
  bindContinuity(dialog.querySelector('.politics-study')!,data)
}
