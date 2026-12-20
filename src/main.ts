import { calendar } from './engine/clock.ts'
const now = calendar(0)
document.querySelector('#app')!.textContent = `Microcosm · ${now.year}년 ${now.season} ${now.day}일 ${now.time}`
