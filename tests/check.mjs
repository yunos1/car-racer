import { launch } from './launch.mjs'
const b = await launch()
const page = await b.newPage()
console.log('WebGL2', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))
await b.close()
