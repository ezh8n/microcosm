import { Brush, hash, nature, surface, type Flora } from './art.ts'
import { Resource, SIZE, Terrain, type Point, type World } from '../engine/types.ts'

export const TILE=16
const CHUNK=12
const PX=CHUNK*TILE

// Noise on a square lattice. Sample using world coordinates so edges match.
function noise(x:number, y:number, scale:number) {
  const u=x/scale, v=y/scale
  const i=Math.floor(u), j=Math.floor(v)
  const s=u-i, t=v-j
  return ((hash(i,j)&255)*(1-s)*(1-t) + (hash(i+1,j)&255)*s*(1-t)
    +(hash(i,j+1)&255)*(1-s)*t + (hash(i+1,j+1)&255)*s*t)/255
}

// Cached base terrain and trails. The landforms and paths are cosmetic;
// resource and resident markers always use the current world snapshot.
const colors = [
  0x7cbe57,0x8ac651,0x97ce54,0xa0d45b,0xacd95d,0xb5db62,0xbedd68,
  0x6aa651,0x79b651,0x8bc35d,0x9bce5d,0xb3d361,
  0x94ac61,0xaab968,0xb5ca6c,0xc3c978,0xd2cf82,
  0xd0aa60,0xe6c076,0xedd089,0xf6d897,0xfadd98,
  0xa16f3e,0xc69350,0xe2bc68,0xf3d987,0xffe49f,
  0x266b9d,0x2d85b5,0x3396c3,0x36a4cc,0x39b2d4,0x46c5d9,
  0x6fdeda,0xaff1da,0xf0ffe9,0x608a4d,0x7da538,
].map(rgb=>0xff000000 | ((rgb&255)<<16) | (rgb&0xff00) | (rgb>>16))

const shore=27

function isWater(t:number) { return t===Terrain.River||t===Terrain.Sea||t===Terrain.Bridge }

function flower(p:Brush,x:number,y:number,r:number) {
  p.box(x,y,1,3,'#4b9a43')
  p.box(x-1,y+1,3,1,'#68b338')
  const color = ['#fffacc','#ffffff','#ffbb75','#f9968d','#ffffcb'][r%5]
  p.box(x-1,y-1,3,1,color)
  p.box(x,y-2,1,3,color)
  p.box(x,y-1,1,1,r%5===3?'#fff59c':'#f6a634')
}

interface Crossing { y:number; start:number; end:number }

function bridges(terrain:Uint8Array) {
  const result:Crossing[]=[]
  for (let i=0;i<terrain.length;i++) {
    if(terrain[i]!==Terrain.Bridge) continue
    const start=i%SIZE, y=Math.floor(i/SIZE)
    while(terrain[i+1]===Terrain.Bridge) i++
    result.push({y,start,end:i%SIZE})
  }
  return result
}

// Connect houses to the nearest bridge or an existing path. Route on land,
// preferring grass over forest, with the final step at the front door.
function trails(w:World,crossings:Crossing[]) {
  const result:Point[]=[]
  const existing=new Set<number>()
  for(const b of crossings) {
    existing.add(b.y*SIZE+b.start-1)
    existing.add(b.y*SIZE+b.end+1)
  }
  for(const house of w.houses) {
    const origin=house.y*SIZE+house.x
    const queue=[origin]
    const prev=new Map<number,number>([[origin,-1]])
    let goal=-1
    for(let j=0;j<queue.length && j<3000;j++) {
      const at=queue[j]
      if(existing.has(at)) { goal=at; break }
      const neighbors=[at+SIZE,at-1,at+1,at-SIZE]
      if(j>0 && hash(at,origin)%2) neighbors.reverse()
      for(const next of neighbors) {
        if(prev.has(next)||isWater(w.terrain[next])||w.terrain[next]===Terrain.Mountain) continue
        if(j===0&&next===at-SIZE) continue
        prev.set(next,at)
        queue.push(next)
      }
    }
    const path:Point[]=[]
    for(let i=goal;i!==-1;i=prev.get(i)!) {
      existing.add(i)
      path.push({x:(i%SIZE)*TILE+8,y:Math.floor(i/SIZE)*TILE+8})
    }
    for(let j=0;j<path.length-1;j++) {
      const a=path[j], b=path[j+1], c=path[j-1]??a, d=path[j+2]??b
      for(let i=0;i<6;i++) {
        const t=i/6
        const x=(a.x*2+b.x+c.x)*(1-t)/4+(b.x*2+a.x+d.x)*t/4
        const y=(a.y*2+b.y+c.y)*(1-t)/4+(b.y*2+a.y+d.y)*t/4
        const envelope=Math.min(1,(j+t)*.4,(path.length-j-t-1)*.4)
        result.push({
          x:Math.round(x+Math.sin(y/27)*5*envelope),
          y:Math.round(y+Math.cos(x/22)*5*envelope),
        })
      }
    }
  }
  return result
}

function drawBridge(p:Brush,x:number,y:number,w:number) {
  const edge='#58382b'
  p.box(x,y+4,w,17,'#19587873')
  p.box(x,y,w,17,edge)
  for(let i=0;i<w;i+=5){
    const j=Math.min(4,w-i)
    p.box(x+i,y+1,j,15,'#ae6a3d')
    p.box(x+i,y+2,j,12,['#df9850','#dc974e','#e9a85c'][i%3])
    p.box(x+i,y+2,1,12,'#ffc87a')
    p.box(x+i+2,y+3+hash(x,i)%5,1,4,'#c58245')
  }
  for(const dy of [-5,9]) {
    p.box(x,y+dy,w,4,edge)
    p.box(x,y+dy+1,w,2,'#a95c32')
    p.box(x,y+dy+1,w,1,'#ffc578')
    for(let i=0;i<w;i+=16){
      p.box(x+i,y+dy-2,6,10,edge)
      p.box(x+i+1,y+dy-1,4,8,'#ac6035')
      p.box(x+i+1,y+dy-1,4,3,'#ffca79')
      p.box(x+i+2,y+dy,2,1,'#db9248')
    }
  }
}

export class Landscape {
  private readonly terrain:Uint8Array
  private readonly moisture=new Float32Array(SIZE*SIZE)
  private readonly crossing:Crossing[]
  private paths:Point[]=[]
  readonly cleared=new Uint8Array(SIZE*SIZE)
  private readonly cache=new Map<number,HTMLCanvasElement>()
  private overview?:HTMLCanvasElement

  constructor(world:World){
    this.terrain=world.terrain
    this.crossing=bridges(world.terrain)
    this.extend(world)
    for(const {start,end,y} of this.crossing) {
      for(const x of [start-1,end+1]) {
        this.cleared[y*SIZE+x]=1
        this.cleared[(y+1)*SIZE+x]=1
      }
    }
    for(let i=0;i<this.terrain.length;i++) {
      let wet=0
      for(const delta of [-1,1,-SIZE,SIZE]) {
        if(isWater(this.terrain[i+delta])) wet++
      }
      this.moisture[i]=isWater(this.terrain[i]) ? .58+wet*.105 : .105*wet
    }
  }

  // Houses are append-only within one run. Preserve untouched terrain chunks
  // when a resident builds, including all chunks outside the active viewport.
  extend(world:World) {
    const previous=this.paths.length
    this.paths=trails(world,this.crossing)
    this.overview=undefined
    for(let i=previous;i<this.paths.length;i++) {
      const {x,y}=this.paths[i]
      this.cleared[(y>>4)*SIZE+(x>>4)]=1
      for(let cy=Math.floor((y-10)/PX);cy<=Math.floor((y+10)/PX);cy++) {
        for(let cx=Math.floor((x-10)/PX);cx<=Math.floor((x+10)/PX);cx++) {
          this.cache.delete(cy*SIZE+cx)
        }
      }
    }
  }

  draw(ctx:CanvasRenderingContext2D,x:number,y:number,width:number,height:number,detail:boolean){
    if(!detail) {
      if(!this.overview) this.overview=this.atlas()
      ctx.drawImage(this.overview,0,0,SIZE*TILE,SIZE*TILE)
      return
    }
    for(let j=Math.floor(y/PX);j*PX<y+height;j++) {
      for(let i=Math.floor(x/PX);i*PX<x+width;i++) {
        if(i<0||j<0||i*CHUNK>=SIZE||j*CHUNK>=SIZE) continue
        const key=j*SIZE+i
        let chunk=this.cache.get(key)
        if(!chunk) {
          chunk=this.chunk(i*PX,j*PX)
          if(this.cache.size>=128) this.cache.delete(this.cache.keys().next().value!)
          this.cache.set(key,chunk)
        }
        ctx.drawImage(chunk,i*PX,j*PX)
      }
    }
  }

  private atlas(){
    const g=surface(SIZE*6,SIZE*6)
    const p=new Brush(g)
    const palette=['#266b9d','#a4d459','#68a846','#39b2d4','#a3b871','#f7dd98','#ac703f']
    for(let i=0;i<this.terrain.length;i++) {
      const x=(i%SIZE)*6, y=Math.floor(i/SIZE)*6, t=this.terrain[i]
      const r=hash(x,y)
      let color=palette[t]
      if(t===Terrain.Sea) {
        if(this.moisture[i]<.99) color='#79dfdc'
        else {
          const coast=(98-Math.hypot(x/6-SIZE/2,y/6-SIZE/2))/8
          const v=noise(x,y,63)*.7+coast
          if(v>-.6) color='#3396c3'
          else if(v>-1.6) color='#2d85b5'
        }
      }
      p.box(x,y,6,6,color)
      if(t===Terrain.Plain) {
        if(noise(x,y,15)>.54) p.box(x,y,6,6,'#ade05d')
        p.box(x+r%5,y+r%4,2,1,'#e3ed7633')
        if(r%13===1) p.box(x+1,y+1,2,2,'#628e4033')
      }
      if(isWater(t)&&r%14===0) p.box(x,y+2,4,1,'#e3ffff52')
    }
    for (const {x,y} of this.paths) p.box(x*6/16-2,y*6/16-2,5,5,'#edcd84')
    for(let i=0;i<this.terrain.length;i++) {
      const x=(i%SIZE)*6, y=Math.floor(i/SIZE)*6,t=this.terrain[i],r=hash(x,y)
      if(this.cleared[i]) continue
      if(t===Terrain.Forest||t===Terrain.Mountain||t===Terrain.Plain&&r%83===2) {
        const sprite=t===Terrain.Mountain?'peak':r%3===0?'pine':'tree'
        g.drawImage(nature(sprite,r%12),x-4+r%3,y-10+r%2,12,14)
      }
    }
    return g.canvas
  }

  private chunk(ox:number,oy:number) {
    const g=surface(PX,PX)
    const draw=new Brush(g)
    const image=g.createImageData(PX,PX)
    const pixels=new Uint32Array(image.data.buffer)
    const path=new Uint8Array(PX*PX)
    for(const {x,y} of this.paths) {
      if(x<ox-10 || x>ox+PX+10 || y<oy-10 || y>oy+PX+10) continue
      for(let j=Math.max(0,y-oy-9);j<=Math.min(PX-1,y-oy+9);j++) {
        for(let i=Math.max(0,x-ox-9);i<=Math.min(PX-1,x-ox+9);i++) {
          const at=j*PX+i
          path[at]=Math.max(path[at],81-(i+ox-x)**2-(j+oy-y)**2)
        }
      }
    }
    const m=this.moisture
    for(let j=0;j<PX;j++) {
      const y=oy+j,v=(y-8)/TILE,ty=Math.floor(v),t=v-ty
      for(let i=0;i<PX;i++){
        const x=ox+i,u=(x-8)/TILE,tx=Math.floor(u),s=u-tx
        const at=ty*SIZE+tx
        const type=this.terrain[(y>>4)*SIZE+(x>>4)]
        const n=noise(x,y,5), grain=hash(x,y)%100/100
        const patch=noise(x,y,27)
        const wave=(n-.5)*.12+(grain-.5)*.025
        const wet=((m[at]*(1-s)+m[at+1]*s)*(1-t)+(m[at+SIZE]*(1-s)+m[at+SIZE+1]*s)*t)+wave
        let color=0
        if(type===undefined||x<8||y<8||x>SIZE*TILE-10||y>SIZE*TILE-10) color=shore+2
        else if(wet>.48) {
          const ref=noise(x>>1,y,6)
          const d=wet+ref*.09
          color= d<.535?35:d<.59?34:d<.65?33:d<.7?32:d<.79?31:d<.9?30
            :d+patch*.1>1.115?29:30
          if(type===Terrain.Sea&&color<=30) color-=2
          if(type===Terrain.River || type===Terrain.Bridge) {
            if(color===29) color=30
            if(color===30&&ref>.53) color=31
            if(color===31&&ref>.65) color=32
          }
        } else if(wet>.22 && type!==Terrain.Beach){
          color=wet>.44?22:wet>.385?23:wet>.305?24:wet>.255?36:37
        } else if(type===Terrain.Beach){
          color=wet>.43?35:wet>.32?26:wet>.24?24:patch+n>.85?25:26
        } else if(path[j*PX+i]+(n-.5)*32+grain*10>26) {
          const val=path[j*PX+i]+(n-.5)*32+grain*10
          color=val<32?17:val<48?18:val<71?19:20
          if(grain<.023) color=17
        } else {
          const shade=patch*3.6+n*.82+grain*.33
          color=type===Terrain.Forest?7+Math.floor(shade)
            :type===Terrain.Mountain?12+Math.floor(shade)
            :Math.floor(.93+shade)
        }
        pixels[j*PX+i]=colors[color]
      }
    }
    g.putImageData(image,0,0)
    for(let j=0;j<CHUNK;j++) for(let i=0;i<CHUNK;i++) {
      const gx=(ox>>4)+i,gy=(oy>>4)+j,index=gy*SIZE+gx
      const type=this.terrain[index]
      const r=hash(gx,gy)
      const x=i*TILE,y=j*TILE
      if(isWater(type)) {
        if(r%3===0) {
          draw.box(x+4,y+5,r%7+3,1,'#c6fffd77')
          draw.box(x+8,y+7,r%4+1,1,'#dafdfc66')
        }
        continue
      }
      if(type===Terrain.Beach) {
        draw.box(x+3,y+7,3,1,'#d7b46e')
        draw.box(x+5,y+8,2,1,'#ffebbf')
        continue
      }
      const onPath=path[(y+8)*PX+x+8]>26
      if(onPath) {
        if(r%3===0) {
          draw.oval(x+7,y+10,3,1,'#dbae6a')
          draw.box(x+5,y+9,5,1,'#fae6aa')
        }
        continue
      }
      for(let k=0;k<3;k++) {
        const n=hash(gx,gy,k)
        const a=x+2+n%12, b=y+2+(n>>7&11)
        if(m[index]>.15) continue
        draw.box(a,b,2,1,'#5587394d')
        draw.box(a,b-1,1,1,'#ffff8c91')
        if(n%5===1) {
          draw.box(a-1,b-2,1,2,'#68aa43')
          draw.box(a+1,b-2,1,2,'#68aa43')
          draw.box(a+2,b-3,1,2,'#68aa43')
          draw.box(a,b-3,1,2,'#e0e975')
        }
      }
      if(type===Terrain.Plain&&r%12===2) {
        for(let k=0;k<3;k++) flower(draw,x+3+k*4,y+4+hash(gx+k,gy)%9,r+k%2)
      }
      if(m[index]>=.105&&r%4===1) {
        for(let k=0;k<4;k++){
          const a=x+4+k*2,b=y+10+hash(r,k)%4,h=hash(gx,gy,k)%5+3
          draw.box(a,b-h,1,h,'#558739')
          draw.box(a+1,b-h,1,h,'#b9cb45')
          if(k%2===1) draw.box(a,b-h-3,2,3,'#9f5a32')
        }
      }
    }
    for (const b of this.crossing) {
      const x=b.start*TILE-7-ox,y=b.y*TILE-oy,w=(b.end-b.start+1)*TILE+14
      if(x+w<0||x>PX||y<-24||y>PX+12) continue
      drawBridge(draw,x,y,w)
    }
    return g.canvas
  }
}

export function decor(p:Brush,w:World,x:number,y:number,clock:number,cleared:Uint8Array) {
  const index=y*SIZE+x,r=hash(x,y)
  const resource=w.resource[index]
  const type=w.terrain[index]
  const u=x*TILE+8, v=y*TILE+8
  if(isWater(type)){
    if(type===Terrain.Bridge||r%3>0) return
    const t=(clock*.008+r%37)%37
    if(t<16) {
      const l=Math.round(Math.sin(t/16*Math.PI)*4)
      p.box(u-l,v-3,2*l,1,'#d6fff7bb')
      p.box(u+l,v-2,2,1,'#dcffff99')
      if(t>5&&t<12) p.box(u-1,v-4,1,3,'#ffffffbd')
    }
    return
  }
  let sprite:Flora|undefined
  const available=w.amount[index]>0
  if(resource===Resource.Food) sprite=available?'fruit':'bush'
  else if(resource===Resource.Stone) sprite=available?'rock':undefined
  else if(type===Terrain.Forest) {
    if(w.env.scar[index]>25 || resource===Resource.Wood&&!available) sprite='stump'
    else if(r%6!==2||resource===Resource.Wood) sprite=(hash(x>>3,y>>3)%3===1)!==(r%5===1)?'pine':'tree'
    else sprite='bush'
  } else if(type===Terrain.Mountain) sprite=r%4?'peak':'rock'
  else if(type===Terrain.Plain&&resource===Resource.None) {
    if(r%43===7) sprite='bush'
    if(r%61===18) sprite='tree'
    if(r%83===25) sprite='rock'
  }
  if(sprite) {
    if(cleared[index]) {
      if(resource===Resource.None) return
      // Keep routes legible without hiding harvestable resources.
      const plant=nature(sprite,r%12)
      p.ctx.drawImage(plant,u-19,v-20,22,26)
    } else {
      p.ctx.drawImage(nature(sprite,r%12),u-16+(r>>8&7)-3,v-34+(r>>16&7)-2)
    }
  }
}
