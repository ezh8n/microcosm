import { describe, expect, it } from 'vitest'
import { CAPACITY, createWorld, step } from '../src/engine/index.ts'
import { economyStep, harvestDelay, inherit, visitPantry, winter } from '../src/engine/economy.ts'
import { PANTRY_CAP, MARKET_WINDOW, gini, markets, skill, specialty, wealth } from '../src/engine/wealth.ts'
import { emptyStock, tile } from '../src/engine/rules.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { probes } from '../src/engine/probes.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import { sample } from '../scripts/experiment.ts'

function nearby() {
  const w=createWorld('물물교환',2)
  w.houses.length=0
  const [a,b]=w.residents
  b.x=a.x
  b.y=a.y
  a.inventory={...emptyStock(), food:3}
  b.inventory={...emptyStock(), water:3}
  a.hunger=b.hunger=a.thirst=b.thirst=10
  const index=indexFor(w)
  const run=(tick:number)=>{ w.tick=tick; economyStep(w,index) }
  return {a,b,index,w,run}
}
function home() {
  const f=nearby()
  const {a,b,w}=f
  a.home=b.home=1
  w.houses.push({id:1,owner:a.id,x:a.x,y:a.y})
  return f
}

describe('local barter',()=>{
  it('settles both legs after one tick, remembers both sides and observes the cooldown',()=>{
    const {w,a,b,run}=nearby()
    run(1)
    expect(w.economy.pending).toEqual([{from:1,to:2,give:'food',want:'water',due:2}])
    expect(a.inventory.water).toBe(0)
    run(2)
    expect(a.inventory).toMatchObject({food:2,water:1})
    expect(b.inventory).toMatchObject({food:1,water:2})
    expect(w.economy.totals).toMatchObject({offered:1,trades:1})
    expect(b.account.regulars).toEqual([{id:a.id,count:1,tick:2}])
    expect(a.account.last?.event).toEqual(w.events.at(-1)?.id)
    a.inventory.food=b.inventory.water=3
    a.inventory.water=b.inventory.food=0
    run(9)
    expect(w.economy.pending).toHaveLength(0)
    run(33)
    run(34)
    expect(w.economy.totals).toMatchObject({offered:2,trades:2,repeated:1})
    expect(a.account.regulars[0].count).toBe(2)
  })
  it.each(['distance','death','capacity','surplus','valuation'])('does not partially settle a failed %s check',why=>{
    const {w,a,b,run}=nearby()
    run(1)
    if (why==='distance') b.x+=3
    if (why==='death') b.health=0
    if (why==='capacity') a.inventory.water=CAPACITY.water
    if (why==='surplus') b.inventory.water=1
    if (why==='valuation') b.inventory.food=2
    const before=structuredClone([a.inventory,b.inventory])
    run(2)
    expect([a.inventory,b.inventory]).toEqual(before)
    expect(w.economy.totals.trades).toBe(0)
    expect(w.economy.totals[why==='valuation'?'declined':'expired']).toBe(1)
  })
  it('does not sell a reserved material and checks supply once more at construction',()=>{
    const {w,a,run}=nearby()
    a.inventory={...emptyStock(),wood:4,stone:2}
    run(1)
    expect(w.economy.pending).toHaveLength(1)
    a.plan={goal:'build',target:tile(a),route:[]}
    run(2)
    expect(w.economy.totals.expired).toBe(1)
    a.inventory.stone=1
    a.until=0
    step(w)
    expect(a.inventory.stone).toBe(1)
    expect(w.houses).toHaveLength(0)
  })
  it('does not initiate trades before age 12 or when disabled',()=>{
    const {w,a,run}=nearby()
    a.age=11
    run(1)
    run(2)
    a.age=24
    w.social.options.barter=false
    run(9)
    expect(w.economy.totals.offered).toBe(0)
  })
  it('identifies repeated public trade only inside a single 8×8 cell and time window',()=>{
    const {w}=nearby()
    const visit={tick:1,x:6,y:6,from:1,to:2,a:1,b:2}
    w.economy.visits=[visit,visit,visit,{...visit,b:3,x:8}]
    expect(markets(w)).toHaveLength(0)
    w.economy.visits.push({...visit,b:3,x:7})
    expect(markets(w)).toMatchObject([{x:7,trades:4,households:3}])
    w.tick=1+MARKET_WINDOW
    expect(markets(w)).toHaveLength(0)
  })
})

describe('property and food reserves',()=>{
  it('requires a home visit and keeps inventory, pantry and withdrawals balanced',()=>{
    const {w,a,index}=home()
    a.account.pantry=PANTRY_CAP-1
    a.inventory.food=4
    const before=wealth(a)
    a.x++
    expect(visitPantry(w,a,index)).toBe(false)
    a.x--
    expect(visitPantry(w,a,index)).toBe(true)
    expect(a.inventory.food).toBe(3)
    expect(wealth(a)).toBe(before)
    expect(visitPantry(w,a,index)).toBe(false)
    w.tick=4288
    a.inventory.food=1
    probes.set(w,{lockPantry:true})
    expect(visitPantry(w,a,index)).toBe(false)
    probes.delete(w)
    expect(visitPantry(w,a,index)).toBe(true)
    expect(a.inventory.food).toBe(3)
    expect(a.account.pantry).toBe(PANTRY_CAP-2)
    expect(w.economy.totals).toMatchObject({deposited:1,withdrawn:2})
  })
  it('only shares an emergency ration with a hungry co-resident when willing',()=>{
    const {w,a,b,index}=home()
    a.account.pantry=2
    a.mind.traits.reciprocity=0
    b.hunger=70
    expect(visitPantry(w,b,index)).toBe(false)
    a.mind.traits.reciprocity=80
    b.home=null
    expect(visitPantry(w,b,index)).toBe(false)
    b.home=1
    expect(visitPantry(w,b,index)).toBe(true)
    expect(a.account.pantry).toBe(1)
    expect(b.inventory.food).toBe(1)
    expect(w.economy.totals).toMatchObject({redistributed:1,withdrawn:1})
    expect(visitPantry(w,b,index)).toBe(false)
  })
  it('transfers only an estate that fits, with no additional units and no revival',()=>{
    const {w,a,b}=home()
    a.account.pantry=4
    b.account.pantry=PANTRY_CAP-1
    const total=wealth(a)+wealth(b)
    a.life.partner=b.id
    inherit(w,a)
    expect(wealth(a)).toBe(7)
    a.health=0
    inherit(w,a)
    expect(b.inventory.food).toBe(4)
    expect(b.account.pantry).toBe(PANTRY_CAP)
    expect(b.account.inherited).toBe(5)
    expect(wealth(a)).toBe(2)
    expect(wealth(a)+wealth(b)).toBe(total)
  })
  it('does not distribute to deceased heirs or when inheritance is disabled',()=>{
    const {w,a,b}=nearby()
    a.life.children=[b.id]
    a.health=b.health=0
    inherit(w,a)
    b.health=90
    w.social.options.inheritance=false
    inherit(w,a)
    expect(w.economy.totals.inherited).toBe(0)
  })
  it('learns from actual units and resolves ties without assigning a profession',()=>{
    const {a}=nearby()
    a.account.harvested.food=24
    expect(harvestDelay(a,'food',skill(a,'food'))).toBe(2)
    a.account.harvested.water=30
    expect(specialty(a)).toBe(null)
    a.account.harvested.water=60
    expect(harvestDelay(a,'water',skill(a,'water'))).toBe(1)
    expect(harvestDelay(a,'food',skill(a,'food'))).toBe(3)
  })
  it('uses an order-independent physical stock Gini, with all-zero conventions',()=>{
    expect(gini([])).toBe(0)
    expect(gini([0,0])).toBe(0)
    expect(gini([1,1,1])).toBe(0)
    expect(gini([4,0,0,0])).toBe(.75)
    expect(()=>gini([1,-1])).toThrow()
    expect(()=>gini([Infinity])).toThrow()
  })
  it('advances to a real exchange and the exact calendar boundary with conserved stocks',()=>{
    const w=createWorld('해솔섬')
    const initial=sample(w)
    const result=advanceUntil(w,'trade')
    expect(w.events.find(e=>e.id===result.event)?.kind).toBe('trade')
    advanceUntil(w,'winter')
    expect(w.tick).toBe(4288)
    expect([4287,4288,5727,5728].map(winter)).toEqual([false,true,true,false])
    expect(w.economy.totals.deposited).toBeGreaterThan(0)
    step(w,1440)
    expect(w.economy.totals.withdrawn).toBeGreaterThan(0)
    sample(w,initial)
  },30000)
})
