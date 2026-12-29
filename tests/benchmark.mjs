import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const software = process.argv.includes('software')
const viewport = software ? { width: 960, height: 540 } : { width: 1920, height: 1080 }
const samples = software ? 48 : 180
const args = ['--enable-unsafe-swiftshader']
if (software) args.push('--use-angle=swiftshader')
const browser = await chromium.launch({ args })
try {
  for (const quality of [0, 1, 2]) {
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.context().setOffline(true)
    await page.addInitScript(quality => {
      Date.now = () => 14439
      localStorage.setItem('cruise-horizon.v1', JSON.stringify({
        configs: {}, board: {}, prefs: { quality, adaptive: false, motion: 0 },
      }))
    }, quality)
    await page.goto(pathToFileURL('dist/驭境巡航.html').href)
    await page.waitForSelector('nav', { timeout: 90000 })
    await page.evaluate(() => {
      document.querySelector('[data-action="brief"]').click()
      document.querySelector('[data-action="race"]').click()
    })
    await page.waitForFunction(() => document.querySelector('.center')?.textContent === '', null,
      { timeout: 90000 })
    await page.keyboard.down('w')
    const result = await page.evaluate(async samples => {
      const gl = document.querySelector('#world').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'hidden'
      const durations = []
      let last
      for (let i = -12; i < samples; i++) {
        const ms = await new Promise(requestAnimationFrame)
        if (i >= 0) durations.push(ms - last)
        last = ms
      }
      durations.sort((a, b) => a - b)
      return {
        renderer, size: [gl.drawingBufferWidth, gl.drawingBufferHeight], samples,
        fps: +(1000 * samples / durations.reduce((a, b) => a + b)).toFixed(1),
        p50: +durations[Math.floor(samples * 0.5)].toFixed(1),
        p95: +durations[Math.floor(samples * 0.95)].toFixed(1),
        lost: gl.isContextLost(),
      }
    }, samples)
    console.log(['low', 'medium', 'high'][quality], JSON.stringify(result))
    assert(result.fps > 0 && result.p95 >= result.p50 && !result.lost)
    if (software) assert.match(result.renderer, /swiftshader/i)
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}
