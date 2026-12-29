import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import { statSync } from 'node:fs'
import assert from 'node:assert/strict'

const file = process.argv.slice(2).find(p => p.endsWith('.html')) || 'dist/驭境巡航.html'
const software = process.argv.includes('--software')
const browser = await launch(software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : undefined)
try {
  console.log('bytes', statSync(file).size)
  for (let run = 1; run <= 3; run++) {
    const page = await browser.newPage({ viewport: software ? { width: 960, height: 540 } : { width: 1920, height: 1080 } })
    await page.context().setOffline(true)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => {
      Date.now = () => 14439
      const frames = []
      window.requestAnimationFrame = f => frames.push(f)
      window.advance = time => frames.splice(0).forEach(f => f(time))
    })
    await page.goto(pathToFileURL(file).href)
    await page.waitForFunction(() => document.querySelector('nav'), null, { polling: 10 })
    const results = await page.evaluate(() => {
      const gl = document.querySelector('#world').getContext('webgl2')
      const pixels = new Uint8Array(4)
      const draw = time => {
        window.advance(time)
        gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        if (gl.isContextLost() || !pixels[3]) throw Error('Invalid rendering context')
      }
      const click = id => document.querySelector('[data-action="' + id + '"]').click()
      draw(100)
      const menu = performance.now()
      click('brief')
      const start = performance.now()
      click('race')
      draw(200)
      const race = performance.now()
      click('pause')
      click('race')
      draw(300)
      const retry = performance.now()
      return {
        menu: Math.round(menu), start: Math.round(race - start), retry: Math.round(retry - race),
        hud: !!document.querySelector('.speed')
      }
    })
    assert(results.hud)
    assert.deepEqual(errors, [])
    console.log(run, 'ms', results)
    await page.close()
  }
} finally {
  await browser.close()
}
