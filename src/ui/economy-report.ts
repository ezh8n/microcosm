import report from '../../docs/M4_RESULTS.json' with {type:'json'}
import { bindEconomy } from './economy-study.ts'
import './economy-report.css'

export function openEconomyReport(modal:(title:string,html:string)=>void,dialog:HTMLDialogElement) {
  modal('비축과 교환이 바꾼 첫겨울', '<div class="winter-study"></div>')
  bindEconomy(dialog.querySelector('.winter-study')!,report)
}
