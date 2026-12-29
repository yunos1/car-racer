import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await b.newPage()
console.log('WebGL2', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))
await b.close()
