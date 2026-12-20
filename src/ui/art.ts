import { person } from '../map/people.ts'

// Every glyph is an original low-resolution sprite rendered without interpolation.
const palette: Record<string, string> = {
  k:'#422c27', b:'#90522d', o:'#ed983f', y:'#ffce48', l:'#ffe995', w:'#fffbee',
  g:'#2e6a43', a:'#6ba338', m:'#afd43c', t:'#2f9d99', u:'#2475a6', c:'#53c3e4', f:'#aff0f4',
  d:'#ac3a2a', r:'#e74937', p:'#ff9072', s:'#79534b', n:'#9c9891', q:'#d2cec5', v:'#8274cc',
}
const dog = [
  '..k..........k..','.kok........kok.','.kobk......kbok.','.kppbkkkkkkbppk.',
  '.kopboooooobpok.','.kboooowwoooobk.','.koowwowwowwook.','kbookkowwokkoobk',
  'kbookkowwokkoobk','kbboowwwwwwoobbk','.kbwwwkkkkwwwbk.','.kbwwwwkkwwwwbk.',
  '..kkwwkwwkwwkk..','....kkwppwkk....','......kkkk......',
]
const pixels = {
  dog,
  pet:[...dog.slice(0,14),'...kdrryyrrdk...','....kkkyykkk....','.......kk.......'],
  bear: [
    '..kkkk......kkkk..','.kbbbbkkkkkkbbbbk.','kboobbooooobbboobk','kboobbbbbbbbbboobk',
    '.kbbbbbbbbbbbbbbk.','.kbbbbbbbbbbbbbbk.','.kbbwwbbbbbwwbbbk.','kbbbkkbbbbbkkbbbbk',
    'kbbbkkboooobkkbbsk','kbbbbooyyyyoobbbsk','kbbbooykkkkyoobbsk','.ksbboyykkyyobssk.',
    '.kssboyyyyyyobssk.','..kkssboooobsskk..','....kkkkkkkkkk....',
  ],
  island: [
    '..........kk...........', '.........kmak..........', '......kkkmmmak.........',
    '.....kmmmmaaaakk.......', '....kmmmaaaagmakk......', '...kmaaaaaagaaaak......',
    '...kaaaggggaagaagk.....', '...kgggbkggggggggk.....', '....kkkboakkkkkkk..kk..',
    '......kbok........kyok.', '....kkkbbkk..kkk..kkk..', '...kmmmgammkkmmakk.....',
    '..kmmmmaaaaaaaaaaak....', '.kaaaagggggagggggggk...', '..kggbobkkbobbbobkk....',
    'uu.kbbokbbbbbobbbk.uu..', 'uccfkkbbboobbbkkfcffuu.',
    '.ucccfkkkkkkkffcccuu...', '...uuccccccccccuuu.....','......uuuuuuuuu........',
  ],
  heart: [
    '..kkk..kkk..','.krrrkkrrrk.','krwpprrrrrrk','krwprrrrrrrk','krrrrrrrrrdk',
    'krrrrrrrrrdk','.krrrrrrrdk.','..krrrrrdk..','...krrrdk...','....krdk....','.....kk.....',
  ],
  food: [
    '......k..kkk','.....kbkkmak','......kgaak.','..kkkkkkkk..','.kprrrdrrrk.','krwprrrrrrrk',
    'krwrrrrrrrrk','krrrrrrrrrdk','krrrrrrrrrdk','.krrrrrrddk.','.kdrrdrdddk.','..kkk.kkkk..',
  ],
  water: [
    '.....kk.....','.....kf.....','....kfck....','...kfccck...','..kfccccck..','..kfccccck..',
    '.kfwcccccck.','.kcwcccccck.','.kcccccccuk.','..kccccuuk..','...kuuuuk...','....kkkk....',
  ],
  moon: [
    '.....kkk....','...kkylk....','..kylwk.....','.kyllk....y.','.kylk....yly','kyylk.....y.',
    'kyyyk.......','koyyyk.....k','.koyyykkkkyk','.koyyyyyyyk.','..kkooyykk..','....kkkk....',
  ],
  wood: [
    '.......kkk..','......kbbok.','.....kbooobk','....kbooobbk','...kbooobkbk','..kkkkobkbkk',
    '.klyykkkbkk.','klooboobkk..','kybybkbbk...','kyobykkk....','.kyykk......','..kk........',
  ],
  stone: [
    '....kkkk....','...kwwqqk...','..kwwqqqqk..','.kwqqnnnnk..','.kqqnnnnsnk.','kqqnnnnnsnnk',
    'kqnnnnnsnnsk','knnnnnnsnsk.','.kssnnsskk..','..kkkkkk....',
  ],
  sun: [
    '.......b.......','......byb......','..b...byb...b..','..byb..b..byb..','...b.bbdbb.b...',
    '....bylllyb....','.bb.bywlyyb.bb.','byybyyyyyyybyyb','.bb.byyyyob.bb.','....boyyoob....',
    '...b.bbbbb.b...','..byb..b..byb..','..b...byb...b..','......byb......','.......b.......',
  ],
  cloud: [
    '.....kkkkk.....','....kwwwwwk....','...kwwwwwwwk...','..kwwwwwwwwk...','.kkwwwwwwwwwkk.',
    'kwwwwwwwwwwwwuk','kwwwwwwwwwwwuuk','kqqwwwwwqqquuuk','.kkkkkkkkkkkkk.',
  ],
  leaf: [
    '........kkkk','.....kkkmmak','...kkmllmmak','..kmlmmmmaak','.kmmmmmggakk','.kmmmaggaak.',
    'kmmaggaaagk.','kmaagaaagk..','kggaagggk...','.kgkkkkk....','kk..........',
  ],
  house: [
    '.....kk.....','....kppk.kk.','...kprrrkbk.','..kprrrrdrk.','.kprrrrrddk.','kprrrrrrdddk',
    'kkkkkkkkkkkk','.kyllyyyokk.','.kylkkolokk.','.kylkbolokk.','.kookbbbook.','.kkkkkkkkkk.',
  ],
}

export type Glyph = keyof typeof pixels
export function sprite(key: Glyph, size = 20) {
  const rows = pixels[key]
  const width = Math.max(...rows.map(row => row.length))
  const height = rows.length
  let paths = ''
  for (const [char, color] of Object.entries(palette)) {
    let d = ''
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === char) d += `M${x} ${y}h1v1h-1z`
    })
    if (d) paths += `<path fill="${color}" d="${d}"/>`
  }
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${paths}</svg>`
}

const cache = new Map<number, string>()
export function portrait(id: number) {
  if (!cache.has(id)) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 22
    canvas.getContext('2d')!.drawImage(person(id, 'explore', 0), -1, 0)
    cache.set(id, canvas.toDataURL())
  }
  return `<img class="portrait" alt="" src="${cache.get(id)}">`
}
