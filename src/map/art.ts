// Pixel art uses an independent, coordinate-based source of variation.
// Cameras and visual effects never advance the simulation's random stream.
export function hash(x: number, y: number, salt = 0) {
  let n = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(y, 0x71245787) ^ Math.imul(salt, 0x347a949b)
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return (n ^ n >>> 16) >>> 0
}

export function surface(w: number, h: number) {
  const image = document.createElement('canvas')
  image.width = w
  image.height = h
  return image.getContext('2d')!
}

// Most sprites are painted once, then blitted at integer positions.
export class Brush {
  readonly ctx: CanvasRenderingContext2D
  constructor(ctx: CanvasRenderingContext2D) { this.ctx = ctx }
  box(x: number, y: number, w: number, h: number, color: string) {
    this.ctx.fillStyle = color
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  oval(x: number, y: number, rx: number, ry: number, color: string) {
    for (let i = -ry; i <= ry; i++) {
      const span = Math.floor((rx + 0.35) * Math.sqrt(1 - (i / (ry + 0.4)) ** 2))
      this.box(x - span, y + i, span * 2 + 1, 1, color)
    }
  }
  shadow(x: number, y: number, rx: number, ry: number) {
    this.oval(x + 1, y, rx, ry, '#1b423e52')
  }
}

const bark = '#4c3b31'
const crowns = [
  ['#215544','#266747','#36874d','#5fa83c','#8dcf43','#c7e766'],
  ['#24513d','#28663e','#589338','#78b339','#a6d53d','#d6ec6a'],
  ['#154942','#1c6247','#218052','#40a24c','#75c944','#acd951'],
  ['#295139','#44783c','#639437','#93bb39','#cdde46','#faee7d'],
]

function trunk(p: Brush, x: number, y: number) {
  p.box(x-3,y-10,6,11,bark)
  p.box(x-4,y-1,8,2,bark)
  p.box(x-2,y-7,3,7,'#925736')
  p.box(x-1,y-6,1,4,'#c78248')
  p.box(x,y-3,1,4,bark)
  p.box(x-4,y,2,1,'#689136')
}

function tree(p: Brush, n: number) {
  const [edge, low, mid, leaf, sun, tip] = crowns[n%4]
  const x = 16, y = 34
  p.shadow(x, y-1, 10, 3)
  trunk(p,x,y)
  const lobes = [[0,-11,9,6],[5,-14,6,6],[-6,-13,6,6],[-2,-17,6,5],[4,-20,6,6],[-5,-21,6,6],[0,-25,6,5]]
  for (let k=0;k<lobes.length;k++) {
    const [a,b,rx,ry] = lobes[k]
    const cx = x + a + hash(n,k)%3 - 1, cy = y + b + hash(k,n)%3 - 1
    p.oval(cx,cy,rx,ry,edge)
    p.oval(cx,cy-1,rx-1,ry-1,low)
    p.oval(cx-1,cy-2,rx-2,ry-2,k < 2 ? low : mid)
    for (let i=0;i<9;i++) {
      const r = hash(k*30+i,n)
      const u = cx + r%9 - 5, v = cy + r%5 - 5
      const c = v < y-21 || u < x-4 ? leaf : mid
      p.oval(u,v,2,1,c)
      p.box(u+2,v+1,1,1,c)
      if (v < y-23 || (u < x && v < cy-2)) {
        p.box(u-1,v-1,3,1,sun)
        p.box(u-2,v,2,1,sun)
        if (r%3) p.box(u-1,v-2,2,1,tip)
      }
      if (r%2) p.box(u+2,v+3,1,1,mid)
    }
    p.box(cx+rx-2,cy+1,3,2,low)
  }
}

function pine(p: Brush, n: number) {
  const [edge, low, mid, leaf, sun] = n%2
    ? ['#1a4141','#175545','#217455','#459856','#88bc4e']
    : ['#1d4742','#216646','#307f46','#62a842','#a2cc45']
  p.shadow(16,33,8,3)
  trunk(p,16,34)
  for (let j=0;j<4;j++) {
    const top = 17-j*5-(n%3), radius=10-j*2
    for(let i=0;i<=10;i++) {
      const width=Math.floor(radius*i/10)
      p.box(16-width,top+i,2*width+1,1,edge)
      if(width<1) continue
      p.box(17-width,top+i,2*width-1,1,i===10?edge:low)
      if (i<9) p.box(17-width,top+i,width+i%2,1,mid)
      if (i<8) p.box(17-width,top+i,Math.max(1,width/2),1,leaf)
      if(i>2&&i<8) p.box(16-width,top+i,2,1,sun)
    }
    for(let i=-radius+2;i<radius;i+=3) {
      const v=top+9-hash(i,j,n)%3
      p.box(16+i,v,2,3,i<0?mid:low)
      p.box(17+i,v-1,1,2,i<0?leaf:mid)
    }
  }
}

function bush(p: Brush, n: number, ripe: boolean) {
  const [edge, low, mid, leaf, sun] = crowns[n%3]
  p.shadow(15,33,7,2)
  for (let i=0;i<3;i++) {
    const x=11+i*4, y=i===1?27:30
    p.oval(x,y,4,3,edge)
    p.oval(x,y-1,3,2,low)
    p.oval(x-1,y-2,2,2,mid)
    p.box(x-2,y-3,4,2,leaf)
    p.box(x-1,y-4,2,1,sun)
    if (ripe) {
      const u=x+n%2-1
      p.box(u,y-2,3,3,'#8d3036')
      p.box(u,y-2,2,2,n%2?'#ff472e':'#eb395b')
      p.box(u,y-2,1,1,'#ffe697')
    }
  }
}

function rock(p: Brush, n: number, peak: boolean) {
  p.shadow(16,33,peak?14:8,3)
  const radius=peak?11+n%4:4+n%3
  const height=peak?radius+6+n%9:radius+3
  const top = 33-height
  const stone=['#444c52','#636875','#858699','#a8a9aa','#d4d2bb','#efe7c9']
  for(let y=0;y<=height;y++) {
    const f=y/height,cut=hash(y>>2,n)%2
    const w = Math.round(radius*(.13+.87*Math.sin(1.45*f)))-cut
    const cx=16+Math.floor((n%9-4)*(1-f))
    p.box(cx-w,top+y,w*2+1,1,stone[0])
    if(y>0&&y<height) {
      p.box(cx-w+1,top+y,w*2-1,1,stone[1])
      const r=hash(n,Math.floor(y/3))
      p.box(cx-w+1,top+y,w+Math.floor(w*(r%4)/8),1,stone[2])
      p.box(cx-w+1,top+y,Math.max(1,w-1),1,stone[3])
      if (y<height*0.7) p.box(cx-w+1,top+y,Math.floor(w*0.5)+1,1,stone[4])
      if (y<height*0.26) p.box(cx-w+1,top+y,w,1,stone[5])
      if (peak) {
        if(y<height*.28&&height>23) {
          p.box(cx-w+1,top+y,w,1,'#fffeea')
          p.box(cx+1,top+y,w-1,1,'#c3c8d5')
        }
        if(f>.27&&f<.7) p.box(cx+Math.floor(w*.6),top+y,1+cut,1,stone[2])
        if(f>.47) p.box(cx-Math.floor(w/3),top+y,1+cut,1,stone[2])
        if(f>.65) {
          p.box(cx-w+2,top+y,2,1,stone[3])
          p.box(cx-w+4,top+y,2,1,stone[2])
          p.box(cx+w-3,top+y,2,1,stone[0])
        }
      }
    }
  }
  if(peak) {
    p.oval(20,32,4,2,'#62676b')
    p.oval(19,31,3,1,'#a3a7a2')
    p.oval(10,31,4,2,'#797e7b')
    p.oval(9,30,3,1,'#b5b6a7')
  }
  p.oval(11,33,4,1,'#627d48')
  p.oval(15+n%4,33,2,1,stone[1])
  p.box(14+n%4,32,3,1,stone[4])
}

const spriteCache = new Map<string, HTMLCanvasElement>()
export type Flora = 'tree'|'pine'|'bush'|'fruit'|'rock'|'peak'|'stump'

export function nature(type: Flora, n: number) {
  const key=type+n
  const cached=spriteCache.get(key)
  if (cached) return cached
  const p=new Brush(surface(32,38))
  switch(type) {
    case 'tree': tree(p,n); break
    case 'pine': pine(p,n); break
    case 'fruit': case 'bush': bush(p,n,type==='fruit'); break
    case 'peak': case 'rock': rock(p,n,type==='peak'); break
    case 'stump':
      p.shadow(16,33,6,2)
      p.box(12,30,8,4,bark)
      p.oval(16,30,4,2,bark)
      p.oval(16,30,3,1,'#c49a65')
      p.box(14,30,3,1,'#895f3c')
  }
  spriteCache.set(key,p.ctx.canvas)
  return p.ctx.canvas
}


// A gable-fronted timber cottage, 64x56 with its doorway at (32,48).
export function cottage(n: number) {
  const key='house'+n
  const cached=spriteCache.get(key)
  if(cached) return cached
  const p=new Brush(surface(64,56))
  const [dark, low, mid, sun, tip]=[
    ['#703333','#a63d2d','#d8502d','#f77636','#ffa94b'],
    ['#6f3a2b','#a44723','#d76e25','#f59432','#ffc453'],
    ['#753337','#a33632','#c74632','#eb6039','#fc9343'],
    ['#54392c','#974521','#be5325','#e87634','#ffb44c']
  ][n%4]
  const line='#4e312b', wood='#925132', timber='#703c2d', gold='#ffca6d'
  p.shadow(33,45,26,5)
  for(let i=0;i<4;i++) {
    const x = 4+16*i
    p.box(x,38,10,2,timber)
    p.box(x,38,10,1,'#c08a4b')
    for(let j=0;j<2;j++) {
      p.box(x+j*6,35,4,9,line)
      p.box(x+j*6,36,3,7,'#ae693d')
      p.box(x+j*6,35,3,2,'#edb974')
    }
  }
  p.box(12,23,40,23,line)
  p.box(13,24,38,20,'#ebb66c')
  p.box(14,28,34,13,'#ffe3a0')
  p.box(12,42,40,4,timber)
  for(let i=0;i<6;i++){
    p.box(13+i*6,42,5,3,'#937969')
    p.box(13+i*6,42,5,1,'#c0a38a')
  }
  for(const x of [13,24,38,48]) {
    p.box(x,23,3,19,timber)
    p.box(x,24,1,17,'#c87a3d')
  }
  p.box(13,28,38,3,'#b06a3b')
  for(const x of [17,41]){
    p.box(x-1,31,8,9,timber)
    p.box(x,32,6,7,'#487681')
    p.box(x,32,6,2,'#293f54')
    p.box(x,35,6,1,gold)
    p.box(x+2,32,1,7,gold)
    p.box(x,37,2,2,'#95d6da')
    p.box(x+3,37,3,2,'#95d6da')
    p.box(x-2,39,10,2,wood)
  }
  // Chimney
  p.box(40,2,8,15,line)
  p.box(41,3,6,12,'#996055')
  p.box(41,3,3,10,'#d68f63')
  p.box(39,1,10,4,line)
  p.box(40,1,8,2,'#fabe83')
  // Shingles and fascia
  p.box(8,24,48,5,line)
  p.box(10,27,44,1,wood)
  for(let j=0;j<18;j++){
    const d=Math.floor(j/3)
    p.box(13-d,7+j,38+2*d,2,line)
    p.box(14-d,7+j,36+2*d,1,j%4===1?low:mid)
    for (let i=0;i<7;i++){
      const x=15+i*6-(j>>2)%2*3
      if(x<14-d||x>=50+d) continue
      const h=hash(i,j>>2,n)
      p.box(x,7+j,1,1,j%4?low:mid)
      if(j%4===2) p.box(x+1,7+j,4,1,sun)
      if(j%4===3&&h%3) p.box(x+1,7+j,2,1,sun)
    }
  }
  p.box(12,6,40,4,dark)
  p.box(13,6,38,3,sun)
  p.box(13,6,38,1,tip)
  for(let i=0;i<7;i++) p.box(14+i*6,7,1,2,mid)
  // Central gable and round attic window
  for(let j=0;j<16;j++) {
    p.box(32-j,12+j,1+2*j,3,line)
    if(j>3) p.box(36-j,12+j,2*j-7,3,'#ffdb92')
    for(const x of [32-j,32+j]){
      p.box(x-1,11+j,3,4,dark)
      p.box(x-1,11+j,3,2,j%3?sun:mid)
      p.box(x-1,11+j,2,1,tip)
    }
  }
  p.box(22,28,21,2,timber)
  p.box(31,16,3,13,timber)
  p.oval(32,23,4,4,line)
  p.oval(32,23,3,3,'#497487')
  p.box(32,20,1,7,gold)
  p.box(29,23,7,1,gold)
  // Front door and doorstep
  p.box(27,31,11,15,line)
  p.box(28,32,9,13,wood)
  for (const x of [28,31,34]) p.box(x,33,2,12,'#c8793f')
  p.box(28,36,9,1,timber)
  p.box(28,42,9,1,timber)
  p.box(35,39,2,2,gold)
  p.box(25,45,15,4,line)
  p.box(25,45,15,1,'#efd3a2')
  p.box(26,46,13,2,'#b79174')
  for(const x of [13,49]){
    p.oval(x,45,5,2,'#396131')
    p.oval(x,43,4,2,'#599334')
    p.oval(x-1,42,3,1,'#91c438')
    for (let i=0;i<3;i++) {
      p.box(x-3+i*3,42+(i%2)*2,2,2,i===1?'#ffe487':'#ff7770')
      p.box(x-3+i*3,42+(i%2)*2,1,1,'#fff5ce')
    }
  }
  spriteCache.set(key,p.ctx.canvas)
  return p.ctx.canvas
}
