import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Vite inlines the dedicated worker. Embed the remaining bundle and fonts for file:// use.
const read = path => readFileSync(path,'utf8')
const notices = ['galmuri/dist/LICENSE.txt', '@fontsource/pixelify-sans/LICENSE','lucide/LICENSE']
  .map(path => path + '\n\n' + read(join('node_modules',path))).join('\n\n')
const file = (dir, url) => join('dist',dir,url)
const html = read('dist/index.html')
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)">/, (_, css) => {
    const style = read(file('.',css)).replace(/url\(["']?([./\w-]+\.woff2)["']?\)/g, (_, path) =>
      'url(data:font/woff2;base64,' + readFileSync(file('assets',path)).toString('base64') + ')')
    return '<style>' + style + '</style>'
  })
  .replace(/<script type="module"[^>]*src="([^"]+)"><\/script>/, (_, js) =>
    '<script type="module">' + read(file('.',js)).replaceAll('</script','<\\/script') + '</script>')
  .replace('</body>', () => '<!--\n' + notices.replaceAll('-->', '-- >') + '\n-->\n</body>')
if (html.includes('src="./assets/') || html.includes('href="./assets/') ||
    (html.match(/data:font\/woff2/g) ?? []).length !== 3) throw Error('Missing inline assets')
writeFileSync('dist/THIRD_PARTY_NOTICES.txt', notices)
writeFileSync('dist/Microcosm.html',html)
console.log('Created dist/Microcosm.html')
