import { TICKS_PER_DAY, TICKS_PER_YEAR, type World, type WorldEvent } from './types.ts'

// Never alter the sequence or 200-entry retention policy of the interactive log.
// Archive at most the first example of each type per calendar year, even after
// extinction. Every birth, death and word remains in the existing life or word
// records, which the reader also indexes. No new archive indexes are serialized.
export const MAX_YEARS=400
export const samples=['start','birth','death','partner','build','share','aid','trade','politics','culture','disaster','response'] as const
const sampleSet=new Set<WorldEvent['kind']>(samples)
export const yearAt=(tick:number)=>Math.floor((tick+TICKS_PER_DAY/3)/TICKS_PER_YEAR)+1

function begin(w:World){
  return {
    start:w.tick, births:0, deaths:0, adults:0, samples:[] as WorldEvent[],
    incidents:w.env.next-1, warnings:w.relief.counts.warn, flights:w.relief.counts.flee,
    trades:w.economy.totals.trades, words:w.culture.words.length,
  }
}
type OpenYear=ReturnType<typeof begin>
export interface Chronicle {
  current:OpenYear
  past:Year[]
}
export type Year=ReturnType<typeof summarize>

export function summarize(w:World,row=w.chronicle?.current??begin(w)){
  let alive=0, young=0, generation=0, thirst=0
  for(const p of w.residents){
    if(p.health){
      alive++
      if(p.age<18)young++
      generation=Math.max(generation,p.life.generation)
    }else if(p.life.cause==='thirst' && p.life.died!==null && p.life.died>=row.start)thirst++
  }
  return {
    start:row.start, alive, young, generation, thirst,
    births:row.births, deaths:row.deaths, adults:row.adults, samples:row.samples,
    incidents:w.env.next-1-row.incidents, warnings:w.relief.counts.warn-row.warnings,
    flights:w.relief.counts.flee-row.flights, trades:w.economy.totals.trades-row.trades,
    words:w.culture.words.length-row.words,
  }
}

// A pre-M7 save may have no archive. Start at its first new observation,
// without fabricating earlier years or filling gaps from the rolling log.
export function rememberEvent(w:World,e:WorldEvent){
  const book=w.chronicle??={current:begin(w),past:[]}
  const row=book.current
  if(e.kind==='birth')row.births++
  if(e.kind==='death')row.deaths++
  if(e.kind==='adult')row.adults++
  if(sampleSet.has(e.kind) && !row.samples.some(a=>a.kind===e.kind)){
    // The caller may finish annotating this very object with word, incident,
    // group or predecessor IDs after createLog returns.
    row.samples.push(e)
  }
}

// Called before any midnight actions on day one of spring. The year shown
// by the game calendar starts 32 ticks before each experiment anniversary.
export function closeYear(w:World){
  const book=w.chronicle
  if(!book){
    w.chronicle={current:begin(w),past:[]}
    return
  }
  book.past.push(summarize(w,book.current))
  if(book.past.length>MAX_YEARS)book.past.shift()
  book.current=begin(w)
}
