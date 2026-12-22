import { dialectColor,type Concept } from '../engine/culture.ts'
import type { Point, World } from '../engine/types.ts'

interface Marker extends Point {id:number}
interface Voice extends Marker {word:number;active:boolean}

// Use the interpolated screen anchors from the renderer. Keep resident hit
// boxes intact and hide overlapping labels, retaining each dialect marker.
export function voices(g:CanvasRenderingContext2D,w:World,markers:Marker[],selected:number|null,
  concept:Concept|null,dpr:number,scale:number){
  const people=markers.filter(m=>m.id>0&&w.residents[m.id-1].health)
  const byId=new Map(people.map(m=>[m.id,m]))
  const list:Voice[]=[]
  const seen=new Set<number>()
  const put=(id:number,word:number)=>{
    const m=byId.get(id)
    if(!m||seen.has(id))return
    seen.add(id)
    list.push({...m,word,active:id===selected})
  }
  if(concept){
    for(const m of people){
      const s=w.culture.speakers[m.id-1].lexicon.find(v=>v.concept===concept)
      if(s)put(m.id,s.word)
    }
  }else{
    const events=w.culture.events
    for(let i=events.length-1;i>=0;i--){
      const e=events[i]
      if(w.tick-e.tick>16)break
      if(e.word!==null)put(e.kind==='miss'?e.actors[1]:e.actors[0],e.word)
    }
  }
  g.save()
  g.setTransform(dpr,0,0,dpr,0,0)
  g.textAlign='center'
  g.textBaseline='middle'
  const narrow=g.canvas.width/dpr<640
  g.font=(narrow?'12':'14')+'px Galmuri11, sans-serif'
  const ink='#3b2b20'
  const draw=(x:number,y:number,b:number,h:number,c:string)=>{
    g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),b,h)
  }
  const anchors:Point[]=[]
  const r=narrow?20:24
  list.sort((a,b)=>Number(b.active)-Number(a.active))
  for(const v of list){
    const color=dialectColor(v.word)
    const x=Math.round(v.x),y=Math.round(v.y-(scale<.7?7:scale*19))
    if(concept){
      draw(x-6,y-4,12,9,ink)
      draw(x-5,y-3,10,7,'#fffae8')
      draw(x-4,y-2,8,5,color)
    }
    if(scale<.65&&!v.active)continue
    const top=y-(v.active?36:28)
    if(top<2||x<r||x>g.canvas.width/dpr-r||anchors.length>=(narrow?6:12)||
      anchors.some(a=>Math.abs(a.x-x)<2*r+4&&Math.abs(a.y-top)<30))continue
    anchors.push({x,y:top})
    draw(x-r+2,top,2*r-4,23,ink)
    draw(x-r,top+2,2*r,19,ink)
    draw(x-r+2,top+2,2*r-4,19,v.active?'#ffe287':'#fff8df')
    draw(x-r+2,top+2,4,19,color)
    if(!concept){
      draw(x-4,top+22,9,3,ink)
      draw(x-2,top+25,5,2,ink)
      draw(x-2,top+21,5,2,v.active?'#ffe287':'#fff8df')
    }
    g.fillStyle=ink
    g.fillText(w.culture.words[v.word-1].form,x+2,top+12)
  }
  g.restore()
}
