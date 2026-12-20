import { bindPolitics } from './politics-chart.ts'
import type { PoliticsData } from '../../scripts/politics-data.ts'
import './politics-study.css'

declare const __MICROCOSM_M5__:PoliticsData|null
export function openPoliticsReport(modal:(title:string,html:string)=>void,dialog:HTMLDialogElement){
  const data=__MICROCOSM_M5__
  if(!data){
    modal('집단과 생존','<p>아직 이 빌드에 실험 데이터가 없습니다.</p>')
    return
  }
  modal('집단이 바꾼 섬의 생존','<div class="politics-study"></div>')
  bindPolitics(dialog.querySelector('.politics-study')!,data)
}
