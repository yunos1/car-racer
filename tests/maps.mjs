import { launch } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const software = process.argv.includes('--software')
const fallback = process.argv.includes('--no-worker') || process.argv.includes('fallback')
const browser = await launch(software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : undefined)
const file = process.argv.slice(2).find(arg => arg.endsWith('.html')) || 'dist/驭境巡航.html'
try {
  const page = await browser.newPage({ viewport: software ? { width: 960, height: 540 } : { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.context().setOffline(true)
  await page.addInitScript(fallback => {
    Date.now = () => 14439
    window.fields = 0
    window.jobs = 0
    // Exercise both the embedded blob worker and the incremental fallback.
    window.Worker = class extends Worker {
      constructor(...args) {
        if (fallback) throw new DOMException('Workers disabled', 'SecurityError')
        super(...args)
        this.addEventListener('message', e => {
          if (e.data.shore instanceof Uint8Array && e.data.positions instanceof Float32Array)
            window.fields++
        })
      }
      postMessage(...args) {
        window.jobs++
        return super.postMessage(...args)
      }
    }
  }, fallback)
  await page.goto(pathToFileURL(file).href)
  await page.waitForSelector('nav')
  const stats = await page.evaluate(async () => {
    const click = id => document.querySelector('[data-action="' + id + '"]').click()
    const frames = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))
    const gl = document.querySelector('#world').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    const samples = []
    const laps = []
    const pixels = new Uint8Array(4)
    const ready = async () => {
      await frames()
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      if (gl.isContextLost() || !pixels[3]) throw Error('Invalid rendering context')
      return performance.now()
    }
    await ready()
    click('brief')
    await frames()
    // Starting mid-build must remain cancellable. A superseded reverse
    // preview must never navigate to a race after returning to the menu.
    click('map3')
    const direction = document.querySelector('[data-id=reverse]')
    direction.value = '1'
    direction.dispatchEvent(new Event('input', { bubbles: true }))
    click('race')
    const pending = document.querySelector('[data-action=race]')?.disabled
    if (pending) {
      // Cancel after yielding one task. A software-rendered frame can take
      // longer than the whole build and the back button is gone by then.
      await new Promise(resolve => setTimeout(resolve, 0))
      click('back')
      for (let i = 0; i < 8; i++) await frames()
      if (!document.querySelector('nav')) throw Error('Stale launch')
    } else {
      click('pause')
      click('home')
    }
    click('brief')
    const reset = document.querySelector('[data-id=reverse]')
    reset.value = '0'
    reset.dispatchEvent(new Event('input', { bubbles: true }))
    click('map0')
    const names = new Set()
    const previews = new Map()
    for (let i = 0; i < 15; i++) {
      const start = performance.now()
      click('mapNext')
      const title = document.querySelector('.mapname h2').textContent
      names.add(title)
      const canvas = document.querySelector('.plan')
      if (!canvas || !document.querySelector('.relief canvas')) throw Error('Missing diagrams')
      if (!previews.has(title)) previews.set(title, canvas)
      const menu = performance.now()
      samples.push({ js: menu - start, frame: (await frames()) - start })
    }
    for (const [id, wait] of [[1, 0], [1, 0], [2, 1500], [3, 1500], [4, 1500], [0, 0]]) {
      click('map' + id)
      const title = document.querySelector('.mapname h2').textContent
      const started = performance.now()
      let worst = 0, prev = started
      while (prev - started < wait) {
        const now = await frames()
        worst = Math.max(worst, now - prev)
        prev = now
      }
      const start = performance.now()
      click('race')
      const sync = performance.now() - start
      while (!document.querySelector('.speed')) {
        if (performance.now() - start > 10000) throw Error('Race never started')
        await frames()
      }
      const shown = await ready()
      click('pause')
      if (!document.querySelector('.modal').innerText.includes(title)) throw Error('Wrong course')
      click('home')
      const home = await ready()
      laps.push({ id, wait, sync: Math.round(sync), start: Math.round(shown - start),
        home: Math.round(home - shown), worst: Math.round(worst) })
      click('brief')
      await frames()
    }
    const median = key => +samples.map(row => row[key]).sort((a, b) => a - b)[7].toFixed(1)
    click('map0')
    const reused = previews.get(document.querySelector('.mapname h2').textContent) === document.querySelector('.plan')
    const fields = window.fields
    // Switch again after an actual worker request, while the first launch
    // is pending. The superseded job must not start the old race.
    const before = window.jobs
    click('map3')
    click('race')
    const end = performance.now() + 500
    while (before === window.jobs && performance.now() < end &&
           document.querySelector('[data-action=race]')?.disabled) {
      await new Promise(resolve => setTimeout(resolve, 1))
      if (before === 0) break
    }
    if (document.querySelector('.plan')) {
      click('map4')
      const title = document.querySelector('.mapname h2').textContent
      click('race')
      while (!document.querySelector('.speed')) {
        if (performance.now() > end + 10000) throw Error('Replacement launch stalled')
        await frames()
      }
      await ready()
      click('pause')
      if (!document.querySelector('.modal').innerText.includes(title)) throw Error('Stale map')
    } else if (before > 0) throw Error('First job launched too soon')
    return { renderer, pending, reused, fields, maps: names.size, js: median('js'),
      frame: median('frame'), worstSelection: Math.round(Math.max(...samples.map(row => row.frame))), laps }
  })
  console.log('Map selection median and first rendered frame (ms)', stats)
  assert.equal(stats.maps, 5)
  if (!process.argv.includes('--baseline')) {
    assert.equal(stats.pending, true)
    assert.equal(stats.reused, true)
    if (fallback) assert.equal(stats.fields, 0)
    else assert(stats.fields >= 4, 'Expected four different maps from the offline worker')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
