import { pathToFileURL } from 'node:url'
import { launch, screenshotPath } from './launch.mjs'
import assert from 'node:assert/strict'

const software = process.argv.includes('--software')
const browser = await launch(software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : undefined)
try {
  const page = await browser.newPage({ viewport: software ? { width: 960, height: 540 } : { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    Date.now = () => 14439
    localStorage.setItem('cruise-horizon.v1', JSON.stringify({
      configs: {}, board: {}, prefs: { mute: true },
    }))
  })
  await page.goto(pathToFileURL(process.argv.slice(2).find(p => p.endsWith('.html')) || 'dist/驭境巡航.html').href)
  await page.waitForSelector('nav', { timeout: 60000 })
  await page.evaluate(() => {
    document.querySelector('[data-action="brief"]').click()
    document.querySelector('[data-action="race"]').click()
  })
  await page.waitForFunction(() => document.querySelector('.center')?.textContent === '', null,
    { timeout: 120000 })
  await page.keyboard.down('w')
  const result = await page.evaluate(async samples => {
    const gl = document.querySelector('#world').getContext('webgl2')
    const frame = () => new Promise(requestAnimationFrame)
    let prev = await frame()
    const durations = []
    let triangles = 0, draws = 0
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const fn = gl[name]
      gl[name] = function (...args) {
        triangles += (name.includes('Arrays') ? args[2] : args[1]) *
          (name.endsWith('Instanced') ? args.at(-1) : 1) / 3
        draws++
        return fn.apply(this, args)
      }
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
    for (let i = 0; i < samples; i++) {
      const ms = await frame()
      durations.push(ms - prev)
      prev = ms
    }
    durations.sort((a, b) => a - b)
    return {
      renderer, samples, size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      fps: +(1000 * durations.length / durations.reduce((a, b) => a + b)).toFixed(1),
      p50: +durations[Math.floor(samples * 0.5)].toFixed(1), p95: +durations[Math.floor(samples * 0.95)].toFixed(1),
      triangles: Math.round(triangles / durations.length), draws: Math.round(draws / durations.length),
      lost: gl.isContextLost()
    }
  }, software ? 32 : 180)
  console.log(result)
  await page.screenshot({ path: screenshotPath('handling'), quality: 90 })
  assert(result.fps > 0 && result.p95 >= result.p50 && !result.lost)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
