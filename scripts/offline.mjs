import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
const read = (p) => readFile(p, 'utf8')
const { output } = await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    target: 'es2022',
    write: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/main.ts',
      output: { format: 'es', inlineDynamicImports: true },
    },
  },
})
const css = output.find((asset) => asset.fileName.endsWith('.css')).source
const js = output.find((asset) => asset.type === 'chunk').code
const favicon = 'data:image/svg+xml;base64,' + (await readFile('public/mark.svg')).toString('base64')
const notices = await read('THIRD_PARTY.txt')
const html = (await read('index.html'))
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    /else import\(.*?\)\.catch/g,
    () => 'else (async()=>{\n' + js.replaceAll('</script', '<\\/script') + '\n})().catch',
  )
  .replaceAll('./mark.svg', favicon)
  .replace(
    '</body>',
    () =>
      '<template id="licenses">' +
      notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template></body>',
  )
if (html.includes('src/main.ts') || !html.includes('id="licenses"') || !js.length || !css.length) throw Error('Incomplete standalone build')
await writeFile('dist/驭境巡航.html', html)
await writeFile('dist/THIRD_PARTY.txt', notices)
console.log('Offline edition built · dist/驭境巡航.html')
