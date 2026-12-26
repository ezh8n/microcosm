import { voices } from './voices.ts'
import type { Concept } from '../engine/culture.ts'
import { pennant } from './flags.ts'
import { groupColor } from '../engine/civic.ts'
import { drawAnimal } from './beasts.ts'
import type { Animal } from '../engine/fauna.ts'
import { Brush, cottage, hash } from './art.ts'
import { Landscape, TILE, decor } from './land.ts'
import { drawCursor, drawRest, person } from './people.ts'
import { terrainEffects,damagedHouse,riskTraces,type Layer } from './hazards.ts'
import { markets } from '../engine/wealth.ts'
import { SIZE, TICKS_PER_DAY, Terrain, type Point, type Resident, type World } from '../engine/types.ts'

interface Motion extends Point { targetX:number;targetY:number;start:number;duration:number;left:boolean }
interface Marker extends Point { id:number }
interface Pointer extends Point { startX:number;startY:number }

const limit=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,value))
const px=(tile:number)=>Math.round((tile+.5)*TILE)

function location(m:Motion,now:number) {
  const f=m.duration>0?limit((now-m.start)/m.duration,0,1):1
  return {x:m.x+(m.targetX-m.x)*f,y:m.y+(m.targetY-m.y)*f}
}

export class WorldMap {
  private readonly canvas:HTMLCanvasElement
  private readonly p:Brush
  private readonly onSelect:(id:number)=>void
  private readonly onPan:()=>void
  private centerX=SIZE/2
  private centerY=SIZE/2
  private defaultScale=2
  private scale=2
  private width=0
  private height=0
  private dpr=1
  private zoomLevel=1
  private world?:World
  private land?:Landscape
  private selected:number|null=null
  private following=false
  private animalId:number|null=null
  private animalFollowing=false
  onAnimal:(id:number)=>void=()=>{}
  watchAnimal(id:number|null,follow:boolean){
    if(this.animalId!==id || this.animalFollowing!==follow) this.dirty=true
    this.animalId=id
    this.animalFollowing=follow
  }
  private speaking=false
  private concept:Concept|null=null
  watchLanguage(show:boolean,concept:Concept|null) {
    if(show!==this.speaking || this.concept!==concept)this.dirty=true
    this.speaking=show
    this.concept=concept
  }
  private groupId:number|null=null
  private groupsShown=false
  private flags:Marker[]=[]
  onGroup:(id:number)=>void=()=>{}
  watchGroup(id:number|null,show:boolean) {
    if(this.groupId!==id||this.groupsShown!==show)this.dirty=true
    this.groupId=id
    this.groupsShown=show
  }
  private tickMs=0
  private markers:Marker[]=[]
  private stalls:Point[]=[]
  private readonly layers=new Set<Layer>()
  private picking:((x:number,y:number)=>void)|null=null
  pickLocation(fn:((x:number,y:number)=>void)|null) {
    this.picking=fn
    this.canvas.style.cursor=fn?'crosshair':'grab'
  }
  setLayer(layer:Layer,visible:boolean) {
    if(visible)this.layers.add(layer)
    else this.layers.delete(layer)
    this.dirty=true
  }
  private moves=new Map<number,Motion>()
  private readonly pointers=new Map<number,Pointer>()
  private dragged=false
  private clock=0
  private lastPaint=0
  private dirty=true

  constructor(canvas:HTMLCanvasElement,onSelect:(id:number)=>void,onPan:()=>void) {
    this.canvas=canvas
    this.onSelect=onSelect
    this.onPan=onPan
    this.p=new Brush(canvas.getContext('2d',{alpha:false})!)
    this.resize()
    this.reset()
    new ResizeObserver(()=>this.resize()).observe(canvas)
    canvas.style.touchAction='none'
    canvas.addEventListener('pointerdown',this.down)
    canvas.addEventListener('pointermove',this.move)
    canvas.addEventListener('pointerup',this.up)
    canvas.addEventListener('pointercancel',this.cancel)
    canvas.addEventListener('lostpointercapture',this.cancel)
    canvas.addEventListener('wheel',this.wheel,{passive:false})
    requestAnimationFrame(this.render)
  }

  get view() {
    return {x:this.centerX,y:this.centerY,width:this.width/(TILE*this.scale),
      height:this.height/(TILE*this.scale),zoom:this.zoomLevel}
  }

  private get offset() {
    return this.width>=900?120/(TILE*this.scale):0
  }

  private resize() {
    const rect=this.canvas.getBoundingClientRect()
    const x=this.centerX-this.offset
    this.width=rect.width
    this.height=rect.height
    this.dpr=Math.min(2,window.devicePixelRatio||1)
    this.canvas.width=Math.round(rect.width*this.dpr)
    this.canvas.height=Math.round(rect.height*this.dpr)
    this.defaultScale=rect.width<640
      ?limit(rect.width/340,1.08,1.48)
      :limit(Math.max(rect.width/750,rect.height/460),1.5,2.75)
    this.scale=this.defaultScale*this.zoomLevel
    this.centerX=x+this.offset
    this.dirty=true
  }

  update(world:World,selected:number|null,follow:boolean,tickMs:number) {
    const old=this.world
    const now=performance.now()
    const changed=!old||world.seed!==old.seed||world.tick<old.tick||
      world.residents.length<old.residents.length
    if(changed||!this.land||world.houses.length<old.houses.length) this.land=new Landscape(world)
    else if(world.houses.length>old.houses.length) this.land.extend(world)
    if(changed) this.moves.clear()
    if(changed||old.tick!==world.tick||tickMs!==this.tickMs){
      for(const a of world.fauna.animals){
        if(!a.health && a.id!==this.animalId) {this.moves.delete(-a.id);continue}
        const prev=this.moves.get(-a.id)
        if(prev && prev.targetX===a.x && prev.targetY===a.y && tickMs)continue
        const pt=prev?location(prev,now):a
        const d=Math.hypot(pt.x-a.x,pt.y-a.y)
        const duration=tickMs && d>0 && d<=4 ? Math.min(750,tickMs*6):0
        this.moves.set(-a.id,{...{x:pt.x,y:pt.y},targetX:a.x,targetY:a.y,start:now,duration,
          left:a.x===pt.x?prev?.left??false:a.x<pt.x})
      }
      for(const a of world.residents){
        const prev=this.moves.get(a.id)
        const start=prev?location(prev,now):a
        const d=Math.hypot(start.x-a.x,start.y-a.y)
        const duration=tickMs&&d>0&&d<=3?Math.min(650,tickMs):0
        this.moves.set(a.id,{x:start.x,y:start.y,targetX:a.x,targetY:a.y,start:now,duration,
          left:a.x===start.x?prev?.left??a.id%2===0:a.x<start.x})
      }
    }
    if (world!==old) this.stalls=markets(world)
    this.world=world
    this.selected=selected
    this.following=follow
    this.tickMs=tickMs
    this.dirty=true
  }

  center(x:number,y:number) {
    this.centerX=limit(x+this.offset,0,SIZE-1)
    this.centerY=limit(y,0,SIZE-1)
    this.dirty=true
  }

  resetWorld(){
    // Two saves may share seed, population and tick but have different histories.
    this.world=undefined
    this.watchAnimal(null,false)
    this.watchGroup(null,false)
    this.flags=[]
    this.markers=[]
    this.reset()
  }

  reset(){
    this.zoomLevel=1
    this.scale=this.defaultScale
    this.center(SIZE/2-(this.width<640?5:0),SIZE/2)
  }

  zoom(factor:number) {
    this.scaleAt(factor,this.width/2-this.offset*this.scale*TILE,this.height/2)
  }

  private scaleAt(factor:number,x:number,y:number) {
    const old=this.scale
    this.zoomLevel=limit(this.zoomLevel*factor,Math.min(.1,Math.max(.045,Math.min(this.width,this.height)/(SIZE*TILE*this.defaultScale))),4)
    this.scale=this.defaultScale*this.zoomLevel
    const k=(1/old-1/this.scale)/TILE
    this.centerX=limit(this.centerX+(x-this.width/2)*k,0,SIZE-1)
    this.centerY=limit(this.centerY+(y-this.height/2)*k,0,SIZE-1)
    this.dirty=true
  }

  private point(e:PointerEvent|WheelEvent) {
    const r=this.canvas.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }

  private wheel=(e:WheelEvent)=>{
    e.preventDefault()
    const point=this.point(e)
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.height:1)
    this.scaleAt(Math.exp(-limit(delta,-180,180)*.0016),point.x,point.y)
  }

  private down=(e:PointerEvent)=>{
    if(e.button!==0) return
    this.canvas.setPointerCapture(e.pointerId)
    const {x,y}=this.point(e)
    this.pointers.set(e.pointerId,{x,y,startX:x,startY:y})
    this.dragged=this.pointers.size>1
  }

  private flagAt(x:number,y:number) {
    if(!this.groupsShown)return
    const s=this.scale
    for(let i=this.flags.length-1;i>=0;i--) {
      const f=this.flags[i],dx=x-f.x,dy=y-f.y
      if((Math.abs(dx)<Math.max(7,4*s)&&dy>=-32*s-5&&dy<5*s+5)||
        (dx>=0&&dx<19*s&&dy>=-28*s&&dy<=-12*s))return f.id
    }
  }
  private hit(x:number,y:number) {
    let closest:number|undefined, distance=Infinity
    const sx=Math.max(12,9*this.scale),sy=Math.max(15,12*this.scale)
    for(const m of this.markers) {
      const d=((x-m.x)/sx)**2+((y-m.y)/sy)**2
      if(d<1.25&&d<distance) { distance=d; closest=m.id }
    }
    return closest
  }

  private move=(e:PointerEvent)=>{
    const {x,y}=this.point(e)
    const prev=this.pointers.get(e.pointerId)
    if(!prev) {
      this.canvas.style.cursor=this.picking?'crosshair':this.flagAt(x,y)===undefined&&this.hit(x,y)===undefined?'grab':'pointer'
      return
    }
    if(!this.dragged&&Math.hypot(x-prev.startX,y-prev.startY)<4) return
    if(!this.dragged||this.following||this.animalFollowing) {
      this.animalFollowing=false
      this.following=false
      this.onPan()
    }
    this.dragged=true
    this.canvas.style.cursor='grabbing'
    if(this.pointers.size===2) {
      const other=[...this.pointers.values()].find(pt=>pt!==prev)!
      const dist=Math.max(1,Math.hypot(prev.x-other.x,prev.y-other.y))
      this.scaleAt(Math.hypot(x-other.x,y-other.y)/dist,other.x,other.y)
    } else {
      this.centerX=limit(this.centerX+(prev.x-x)/this.scale/TILE,0,SIZE-1)
      this.centerY=limit(this.centerY+(prev.y-y)/this.scale/TILE,0,SIZE-1)
    }
    prev.x=x
    prev.y=y
    this.dirty=true
  }

  private up=(e:PointerEvent)=>{
    if(!this.dragged&&this.pointers.has(e.pointerId)) {
      const {x,y}=this.point(e)
      if(this.picking) {
        const fn=this.picking
        this.pickLocation(null)
        this.cancel(e)
        fn(limit(Math.round(this.centerX+(x-this.width/2)/(this.scale*TILE)),0,SIZE-1),
          limit(Math.round(this.centerY+(y-this.height/2)/(this.scale*TILE)),0,SIZE-1))
        return
      }
      const flag=this.flagAt(x,y)
      if(flag!==undefined) {
        this.onGroup(flag)
        this.cancel(e)
        return
      }
      const id=this.hit(x,y)
      if(id!==undefined) { if(id<0) this.onAnimal(-id); else this.onSelect(id) }
    }
    this.cancel(e)
  }

  private cancel=(e:PointerEvent)=>{
    this.pointers.delete(e.pointerId)
    this.canvas.style.cursor='grab'
  }

  private render=(now:number)=>{
    requestAnimationFrame(this.render)
    const world=this.world
    if(!world||!this.land||this.width===0||this.height===0) return
    const delta=Math.min(60,now-this.lastPaint)
    if(!this.dirty&&(!this.tickMs||delta<1000/45)) return
    this.dirty=false
    this.lastPaint=now
    if(this.tickMs) this.clock+=delta
    const focus=this.animalId!==null && this.animalFollowing ? -this.animalId : this.following?this.selected:null
    if(focus!==null) {
      const move=this.moves.get(focus)
      if(move) {
        const pt=location(move,now)
        const k=this.tickMs?1-Math.pow(.01,delta/240):1
        this.centerX+=(pt.x+this.offset-this.centerX)*k
        this.centerY+=(pt.y-this.centerY)*k
      }
    }
    const p=this.p,g=p.ctx
    const width=this.width/this.scale,height=this.height/this.scale
    const ox=(this.centerX+.5)*TILE-width/2,oy=(this.centerY+.5)*TILE-height/2
    const s=this.scale*this.dpr
    g.setTransform(s,0,0,s,-Math.round(ox*s),-Math.round(oy*s))
    g.imageSmoothingEnabled=false
    const minX=Math.max(0,Math.floor(ox/TILE)-2),maxX=Math.min(SIZE,Math.ceil((ox+width)/TILE)+2)
    const minY=Math.max(0,Math.floor(oy/TILE)-1),maxY=Math.min(SIZE,Math.ceil((oy+height)/TILE)+3)
    const detail=width*height<2900000
    p.box(ox-1,oy-1,width+3,height+3,'#266b9d')
    this.land.draw(g,ox,oy,width,height,detail)
    if(detail) {
      for(let j=minY;j<maxY;j++) for(let i=minX;i<maxX;i++) decor(p,world,i,j,this.clock,this.land.cleared)
    }
    terrainEffects(p,world,this.clock,this.layers,[minX,minY,maxX,maxY],detail)
    for(const house of world.houses) {
      if(house.x<minX||house.x>maxX||house.y<minY||house.y>maxY) continue
      const x=px(house.x), y=px(house.y)
      if((house.integrity??100)>25) {
        g.drawImage(cottage(house.id%4),x-32,y-48)
        if(detail) this.smoke(x+12,y-49,house.id)
      }
      damagedHouse(p,house,x,y)
    }
    if(detail && world.continuity)for(const a of world.continuity.works.wells){
      const h=world.houses[a.house-1]
      if(h.x<minX||h.x>maxX||h.y<minY||h.y>maxY||(h.integrity??100)<=25)continue
      const x=px(h.x)+16,y=px(h.y)+1
      // Stone lip, winch and a separate amber tank for untreated rain.
      p.box(x+1,y+10,19,3,'#59462c77')
      p.box(x,y,14,11,'#4c3b38')
      p.box(x+1,y+1,12,8,'#ac9981')
      p.box(x+1,y+5,12,1,'#726259')
      p.box(x+7,y+6,1,3,'#726259')
      p.box(x-1,y-1,16,5,'#ede2bd')
      p.box(x+1,y,12,3,'#4a423a')
      if(a.clean)p.box(x+1,y,Math.ceil(a.clean*1.5),2,'#46c1d8')
      for(const dx of [0,12])p.box(x+dx,y-8,2,9,'#78452d')
      p.box(x-1,y-9,16,2,'#593524')
      p.box(x+6,y-7,1,6,'#eec060')
      p.box(x+14,y+3,6,8,'#5f412e')
      p.box(x+15,y+4,4,6,'#aa6e34')
      if(a.raw)p.box(x+15,y+4,4,2,'#88c2b6')
    }
    // Keep the map legible and avoid rapid light pulses at very high speeds.
    if (detail && (!this.tickMs || this.tickMs >= 25)) {
      const hour = (world.tick / TICKS_PER_DAY * 24 + 8) % 24
      const night = limit((Math.abs(hour-12)-5)/3,0,1)
      if (night>0) {
        g.fillStyle = 'rgba(35,41,109,' + (.35*night) + ')'
        g.fillRect(ox-1,oy-1,width+3,height+3)
        g.globalAlpha = night
        for (const h of world.houses) {
          if(h.x<minX||h.x>maxX||h.y<minY||h.y>maxY) continue
          for (const dx of [-15,9]) {
            const x=px(h.x)+dx,y=px(h.y)-16
            p.box(x-2,y-2,10,11,'#ffb33842')
            p.box(x,y,6,7,'#ffed82')
            p.box(x+2,y,1,7,'#b16839')
            p.box(x,y+3,6,1,'#b16839')
          }
        }
        g.globalAlpha=1
      }
    }
    if(detail && this.scale>=1) {
      for(const m of this.stalls) {
        if(m.x<minX||m.x>maxX||m.y<minY||m.y>maxY) continue
        this.stall(px(m.x)+13,px(m.y)+12)
      }
    }
    this.markers=[]
    if(this.layers.has('habitat')){
      g.save()
      for(const a of world.fauna.animals) if(a.health && (this.animalId===null||a.id===this.animalId)){
        g.beginPath()
        g.arc(px(a.den.x),px(a.den.y),a.range*TILE,0,Math.PI*2)
        g.fillStyle=a.species==='dog'?'#20957512':'#b6743119'
        g.fill()
        g.lineWidth=1.5/this.scale
        g.strokeStyle=a.species==='dog'?'#15544888':'#532e18bb'
        g.setLineDash([6/this.scale,5/this.scale])
        g.stroke()
        p.box(px(a.den.x)-4,px(a.den.y)-4,9,9,'#57321b')
        p.box(px(a.den.x)-2,px(a.den.y)-2,5,5,'#fdce66')
      }
      g.restore()
    }
    riskTraces(p,world,this.layers,this.selected)
    const selected=world.residents.find(a=>a.id===this.selected)
    for(const a of world.residents) if(a!==selected) this.resident(a,now,ox,oy,detail,world.tick)
    for(const a of world.fauna.animals) if(a.health || this.animalId===a.id) this.beast(a,now,ox,oy,detail)
    if(selected) this.resident(selected,now,ox,oy,detail,world.tick)
    this.flags=[]
    if(this.groupsShown) {
      const visible=world.civic.groups.filter(a=>a.ended===null&&a.x>=minX&&a.x<=maxX&&a.y>=minY&&a.y<=maxY)
      visible.sort((a,b)=>Number(a.id===this.groupId)-Number(b.id===this.groupId))
      for(const a of visible) {
        const x=px(a.x),y=px(a.y)
        this.flags.push({id:a.id,x:(x-ox)*this.scale,y:(y-oy)*this.scale})
        g.save()
        g.translate(x,y)
        if(detail)pennant(p,a,this.clock,a.id===this.groupId)
        else {
          const r=(a.id===this.groupId?7:5)/this.scale
          p.box(-r,-r,2*r,2*r,'#fff4d3')
          p.box(-r*.75,-r*.75,1.5*r,1.5*r,groupColor(a.id))
        }
        g.restore()
      }
    }
    if(detail) this.weather(world,ox,oy,width,height)
    if(this.speaking)voices(g,world,this.markers,this.selected,this.concept,this.dpr,this.scale)
  }

  private beast(a:Animal,now:number,ox:number,oy:number,detail:boolean){
    const motion=this.moves.get(-a.id)
    const pt=motion?location(motion,now):a
    const x=px(pt.x), y=px(pt.y)+6, p=this.p,g=p.ctx
    const cx=(x-ox)*this.scale,cy=(y-oy-10)*this.scale
    if(cx< -72||cy< -72||cx>this.width+72||cy>this.height+72)return
    this.markers.push({id:-a.id,x:cx,y:cy})
    const selected=this.animalId===a.id
    if(!detail){
      const u=1/this.scale
      p.box(x-4*u,y-4*u,8*u,8*u,selected?'#ffce3b':'#532e18')
      p.box(x-2*u,y-2*u,4*u,4*u,a.owner?'#45eddf':a.species==='dog'?'#fff1bd':'#eda552')
      return
    }
    if(selected) {
      p.oval(x,y,14,5,'#57301d')
      p.oval(x,y,13,4,'#fff7c8')
      p.oval(x,y,11,3,'#f7ad31')
    } else p.shadow(x,y,11,3)
    g.save()
    g.translate(x,y)
    drawAnimal(p,a,this.clock,!!motion && motion.start+motion.duration>now,motion?.left??false)
    g.restore()
    if(a.health && this.scale>=1) {
      if(/겨울잠|휴식/.test(a.action))drawRest(p,x+10,y-21)
      else if(/공격|위협|경계/.test(a.action))this.signal(x+10,y-32,'conflict')
      else if(/먹기|약탈/.test(a.action))this.signal(x+10,y-32,'store')
    }
    if(selected) drawCursor(p,x,y-35+Math.round(Math.sin(this.clock/220)))
  }

  private resident(a:Resident,now:number,ox:number,oy:number,detail:boolean,tick:number) {
    const motion=this.moves.get(a.id)!
    const pt=location(motion,now)
    const p=this.p,g=p.ctx
    // Babies travel with a guardian. Offset their smaller portrait so either can be selected.
    const infant=a.age<2 && a.health>0
    const side=infant && this.world?.terrain[a.y*SIZE+a.x+1]===Terrain.River ? -1:1
    const x=px(pt.x)+(infant?side*10:0),y=px(pt.y)+5
    const cx=(x-ox)*this.scale,cy=(y-oy-11)*this.scale
    if(cx< -64||cy< -64||cx>this.width+64||cy>this.height+64) return
    const selected=a.id===this.selected
    if (a.action==='dead' && !selected && tick-(a.life.died??0)>TICKS_PER_DAY*4) return
    this.markers.push({x:cx,y:cy+(infant?5:0)*this.scale,id:a.id})
    if(!detail) {
      g.beginPath()
      g.arc(x,y,(selected?4.5:3)/this.scale,0,2*Math.PI)
      g.fillStyle=selected?'#ffad1a':'#fffad3'
      g.fill()
      g.strokeStyle='#412c23'
      g.lineWidth=1.25/this.scale
      g.stroke()
      return
    }
    if(selected) {
      p.oval(x,y,10,4,'#70431a')
      p.oval(x,y,9,3,'#fffbe0')
      p.oval(x,y,8,2,'#e4ab21')
    } else p.shadow(x,y,7,2)
    if(this.groupsShown&&a.group!==null&&a.group===this.groupId){
      p.oval(x,y,9,3,'#fff5dc')
      p.oval(x,y,8,2,groupColor(a.group))
      if(this.world?.civic.groups[a.group-1]?.leader===a.id){
        p.box(x-5,y-30,11,5,'#532e18')
        p.box(x-4,y-29,9,3,'#ffc750')
        for(const d of [-4,0,4])p.box(x+d-1,y-32,3,3,'#ffc750')
      }
    }
    if(a.action==='dead') {
      p.box(x-4,y-8,9,9,'#504544')
      p.box(x-3,y-9,7,9,'#afa9a0')
      p.box(x,y-7,1,5,'#5b4d4c')
      p.box(x-1,y-6,3,1,'#5b4d4c')
    } else {
      const moving=motion.start+motion.duration>now
      const step=moving?[0,1,2,1][Math.floor(this.clock/120)%4]:1
      const awake=a.action!=='rest'
      const idle=!moving&&awake&&Math.sin(this.clock/370+a.id*8)>.78?1:0
      g.save()
      g.translate(x,y-idle)
      if(motion.left) g.scale(-1,1)
      if(a.age<18) { const size = infant ? .58 : a.age<12 ? .74 : .88; g.scale(size,size) }
      g.drawImage(person(a.id,a.action,step),-12,-25)
      g.restore()
      if(!awake && !infant) drawRest(p,x+6,y-20-Math.round(Math.sin(this.clock/440)*2))
      const memory=a.mind.memories.findLast(m=>m.received || m.source==='heard' ||
        ((m.kind==='compete' || m.kind==='refuse') && m.trustDelta < -1))
      const milestone=a.life.records.at(-1)
      const flow=a.account.last
      const response=a.safety.response
      if(response && tick-a.safety.at<10 && this.scale>=1) {
        this.signal(x+10,y-29,['rescue','shelter','assist','repair'].includes(response)?'aid':'conflict')
      } else if (milestone && ['birth','child','partner','care'].includes(milestone.kind) && tick-milestone.tick<20 && this.scale>=1) {
        this.signal(x+3,y-(infant?23:34),'aid')
      } else if(flow && this.scale>=1 && tick-flow.tick<8 &&
        (flow.kind==='trade'||flow.kind==='deposit'||flow.kind==='withdraw'||flow.kind==='redistribute')) {
        this.signal(x+10,y-29,flow.kind==='trade'?'trade':flow.kind==='redistribute'?'aid':'store')
      } else if(memory && tick-memory.tick<8 && this.scale>=1) {
        this.signal(x+10,y-29, memory.received ? 'aid' : memory.kind==='share' ? 'tip' : 'conflict')
      }
    }
    if(selected) drawCursor(p,x,y-34+Math.round(Math.sin(this.clock/220)))
  }

  // Draw at the latest exchange, not a building or a pathfinding target.
  private stall(x:number,y:number) {
    const p=this.p, edge='#54372c'
    p.shadow(x,y,12,3)
    for(const dx of [-8,6]){
      p.box(x+dx,y-14,3,15,edge)
      p.box(x+dx+1,y-11,1,9,'#d9964c')
    }
    p.box(x-9,y-18,19,3,edge)
    p.box(x-11,y-16,23,6,edge)
    for(let i=0;i<5;i++){
      const dx=x-10+i*4
      p.box(dx+1,y-17,3,3,i%2?'#ffda8c':'#da4332')
      p.box(dx,y-15,4,4,i%2?'#fff3c3':'#f15e3b')
      p.box(dx,y-12,4,2,i%2?'#e8b45e':'#c73a2c')
      p.box(dx+1,y-10,3,1,edge)
    }
    p.box(x-9,y-5,19,5,edge)
    p.box(x-8,y-4,17,2,'#da8544')
    p.box(x-10,y-6,21,2,'#ffce70')
    for(const dx of [-5,-2,3]) p.box(x+dx,y-8,3,3,dx===3?'#86bd42':'#d54130')
    p.box(x-4,y-9,3,2,'#497532')
  }

  private signal(x:number,y:number,kind:'aid'|'tip'|'conflict'|'trade'|'store') {
    const p=this.p
    p.box(x-1,y-1,13,11,'#493428')
    p.box(x-2,y,15,9,'#493428')
    p.box(x,y+9,4,2,'#493428')
    p.box(x-1,y,13,9,'#fffae6')
    p.box(x+1,y+9,2,1,'#fffae6')
    if(kind==='trade') {
      for(let j=0;j<2;j++){
        const c=j?'#c95b26':'#087b70',dy=y+2+j*4
        p.box(x+1,dy,9,1,c)
        for(let k=1;k<3;k++) p.box(x+(j?1+k:9-k),dy-k,1,k*2+1,c)
      }
    } else if(kind==='store') {
      p.box(x+1,y+2,9,6,'#82492b')
      p.box(x+2,y+3,7,4,'#ea9a40')
      p.box(x+1,y+4,9,1,'#99512f')
      p.box(x+4,y+4,3,2,'#fff494')
      p.box(x+2,y+1,7,1,'#be652a')
    } else if(kind==='tip') {
      for(let j=0;j<4;j++) p.box(x+5-j,y+j+1,1+2*j,3,'#2685b4')
      p.box(x+3,y+7,5,1,'#26669a')
      p.box(x+4,y+4,2,2,'#83ddeb')
    } else if(kind==='aid') {
      p.box(x+2,y+1,3,2,'#cf3b38')
      p.box(x+6,y+1,3,2,'#cf3b38')
      for(let j=0;j<5;j++) p.box(x+1+j,y+2+j,9-2*j,2,'#d84642')
      p.box(x+2,y+2,2,1,'#ffc8a8')
    } else {
      p.box(x+4,y+1,3,4,'#ae4a23')
      p.box(x+4,y+6,3,2,'#ae4a23')
    }
  }

  private smoke(x:number,y:number,id:number){
    for(let j=0;j<3;j++){
      const t=((this.clock*.008+id*3+j*7)%21)/21
      this.p.ctx.globalAlpha=.63*(1-t)
      this.p.oval(Math.round(x+t*9),Math.round(y-t*20),Math.round(1+t*5),Math.round(1+t*3),'#fff9ed')
    }
    this.p.ctx.globalAlpha=1
  }

  private weather(world:World,x:number,y:number,w:number,h:number) {
    if(world.weather==='비'||world.weather==='눈') {
      const rain=world.weather==='비'
      this.p.box(x-1,y-1,w+2,h+2,rain?'#2f5b9c24':'#cbe6f129')
      for(let i=0;i<220;i++){
        const py=(hash(i,0)%2000+this.clock*(rain?.24:.02))%h
        const u=x+((hash(i,1)%2000-py*.32+w)%w), v=y+py
        if(rain){
          this.p.box(u,v,1,3,'#e4faff66')
          this.p.box(u-1,v+3,1,3,'#ecfbff77')
        } else this.p.box(u,v,2,2,'#ffffffb3')
      }
    }
  }
}
