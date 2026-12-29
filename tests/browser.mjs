import { pathToFileURL } from 'node:url'
import { launch, screenshotPath } from './launch.mjs'
import { preview } from 'vite'
import assert from 'node:assert/strict'
if (process.argv.includes('benchmark')) {
  await import('./benchmark.mjs')
  process.exit(0)
}
if (process.argv.includes('modes')) {
  await import('./modes.mjs')
  process.exit(0)
}
if (process.argv.includes('scenery')) {
  await import('./scenery.mjs')
  process.exit(0)
}
const server = await preview({ preview: { port: 4297, host: '127.0.0.1' } })
const b = await launch()
const page = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
page.setDefaultTimeout(16000)
const errors = [],
  external = [],
  base = server.resolvedUrls.local[0]
const physics = []
page.on('request', request => {
  if (request.url().includes('/assets/physics-')) physics.push(request.url())
})
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('PAGE ERROR', e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.log(m.text().slice(0, 400))
  }
})
await page.route('**/*', (route) => {
  if (route.request().url().startsWith(base)) return route.continue()
  external.push(route.request().url())
  return route.abort()
})
const shot = async (name) => {
  await page.waitForTimeout(340)
  await page.screenshot({ path: screenshotPath(name), quality: 91 })
}
const click = (id) => page.click('[data-action="' + id + '"]')
const key = (k) => page.keyboard.press(k)
const field = (id) => page.locator('[data-id="' + id + '"]')
const select = (id, v) => field(id).selectOption(String(v))
const content = () => page.locator('#ui').innerText()
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('cruise-horizon.v1')))
const ready = () =>
  page.waitForFunction(() => document.querySelector('.center')?.textContent === '', null, {
    timeout: 36000,
  })
async function layout(name) {
  const boxes = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.panel,.layout,.help,.lineup,nav,.brand,.navbox,.dash,.flow,.timing',
      ),
    ].map((el) => {
      const r = el.getBoundingClientRect()
      return [
        el.className,
        ...[r.left, r.top, r.right, r.bottom, el.scrollHeight - el.clientHeight].map(Math.round),
      ]
    }),
  )
  console.log(name, JSON.stringify(boxes))
}
try {
  if (process.argv.includes('file')) {
    const offline = await b.newPage({ viewport: { width: 1280, height: 720 } })
    offline.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('file error', e.message)
    })
    offline.on('request', (req) => {
      if (req.url().startsWith('http')) external.push(req.url())
    })
    await offline.context().setOffline(true)
    await offline.goto(pathToFileURL('dist/驭境巡航.html').href)
    await offline.waitForSelector('nav', { timeout: 16000 })
    await offline.keyboard.press('Enter')
    await offline.waitForSelector('.plan')
    await offline.keyboard.press('Enter')
    await offline.waitForSelector('.speed')
    await offline.keyboard.down('w')
    await offline.waitForFunction(
      () => Number(document.querySelector('.speed b')?.textContent) > 32,
      null,
      { timeout: 20000 },
    )
    await offline.keyboard.up('w')
    console.log('single HTML file offline OK', await offline.locator('.speed').innerText())
    await offline.close()
  }
  await page.goto(base)
  await page.waitForSelector('nav')
  await shot('home')
  await layout('home')
  await click('garage')
  await click('next')
  await shot('garage')
  await layout('garage')
  await click('prev')
  await click('brief')
  await shot('brief')
  await layout('brief')
  assert.equal(physics.length, 0, 'the home screen, garage and brief should not load Rapier')
  await click('race')
  await ready()
  assert.equal(physics.length, 0, 'starting a race should not fetch a physics binary')
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('.speed b')?.textContent) > 23)
  assert.equal((await stored()).prefs.captions, false)
  assert.equal((await stored()).prefs.sensitivity, 115)
  assert.doesNotMatch(await page.locator('.status').innerText(), /打滑/)
  await key('m')
  assert.equal(await page.locator('.notice').textContent(), '')
  await key('m')
  await key('t')
  await shot('chase')
  await layout('chase')
  await key('c')
  await key('c')
  await key('c')
  await page.waitForTimeout(510)
  await shot('cabin')
  await page.keyboard.up('w')
  assert((await content()).includes('驾驶舱'))
  await key('c')
  await page.waitForTimeout(450)
  await shot('hood')
  assert((await content()).includes('轮位'))
  await key('Escape')
  const paused = await page.locator('.modal').innerText()
  await click('settings')
  await field('p.adaptive').uncheck()
  for (const [quality, shadow] of [[0, 0], [2, 2048], [1, 1024]]) {
    // Observe render passes in the production build without exposing game state.
    const sizes = await page.evaluate(async quality => {
      const gl = document.querySelector('#world').getContext('webgl2')
      const viewport = gl.viewport, sizes = new Set()
      gl.viewport = (x, y, w, h) => {
        sizes.add(w + 'x' + h)
        viewport.call(gl, x, y, w, h)
      }
      try {
        const field = document.querySelector('[data-id="p.quality"]')
        field.value = String(quality)
        field.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise(requestAnimationFrame)
        return Array.from(sizes)
      } finally {
        delete gl.viewport
      }
    }, quality)
    console.log('paused quality', quality, sizes)
    assert.equal(sizes.includes('512x288'), !!quality)
    for (const w of [1024, 2048]) assert.equal(sizes.includes(w + 'x' + w), w === shadow)
    assert.equal((await stored()).prefs.quality, quality)
  }
  await field('p.adaptive').check()
  await click('back')
  assert.equal(await page.locator('.modal').innerText(), paused)
  await click('resume')
  assert(Number(await page.locator('.speed b').innerText()) > 0)
  await key('Escape')
  await click('home')
  console.log('keyboard, cockpit and resume OK')
  if (!process.argv.includes('quick')) {
    await click('settings')
    await click('settingsTab3')
    await field('p.demo').check()
    await click('settingsTab2')
    await click('bind-tele')
    await key('y')
    await click('settingsTab1')
    assert(await field('p.levelHorizon').isChecked())
    await field('p.levelHorizon').uncheck()
    assert.equal((await stored()).prefs.levelHorizon, false)
    await field('p.levelHorizon').check()
    await select('p.view', 2)
    await click('settingsTab0')
    await field('p.motion').fill('45')
    await field('p.volume').fill('63')
    await shot('settings')
    await click('back')
    await click('garage')
    for (let i = 0; i < 6; i++) {
      await click('car' + i)
      assert.equal((await stored()).car, i)
      if (process.argv.includes('models')) {
        await shot('rear-' + i)
        await page.mouse.move(680, 440)
        await page.mouse.down()
        await page.mouse.move(511, 440, { steps: 6 })
        await page.mouse.up()
        await shot('front-' + i)
        await page.mouse.down()
        await page.mouse.move(680, 440, { steps: 6 })
        await page.mouse.up()
      }
    }
    await click('tab1')
    await click('paint4')
    await select('t.sticker', 1)
    await select('t.rim', 2)
    await click('tab2')
    await field('t.height').fill('4')
    assert.equal(await field('t.tire').count(), 0)
    await layout('tuning')
    await click('tab3')
    await select('t.esc', 0)
    await page.reload()
    await page.waitForSelector('nav')
    const data = await stored(),
      t = data.configs['5-0']
    assert.equal(data.prefs.keys.tele, 'KeyY')
    assert.equal(data.prefs.volume, 63)
    assert.equal(data.prefs.demo, true)
    assert.equal(data.prefs.levelHorizon, true)
    assert.deepEqual([t.paint, t.height, t.sticker, t.rim, t.esc], [4, 4, 1, 2, 0])
    assert(!('tire' in t))
    console.log('reload, profiles, custom key OK')
    await click('brief')
    for (const [id, mode, car] of [
      [0, 0, 5],
      [1, 1, 1],
      [2, 2, 2],
      [3, 3, 3],
      [4, 4, 4],
      [5, 5, 0],
    ]) {
      await click('map' + (id === 5 ? 4 : id))
      await select('mode', mode)
      await select('reverse', 1)
      let i = (await stored()).car
      while (i !== car) {
        await click('next')
        i = (await stored()).car
      }
      await click('race')
      await page.waitForSelector('#hud')
      await shot('map' + id)
      assert(
        (await content()).includes(
          ['计时挑战', '地形拉力', '分岔巡回', '能量耐力', '自由探索', '王者追击赛'][mode],
        ),
      )
      if (mode === 5) assert((await content()).includes('追击目标'))
      await key('y')
      if (mode === 4) {
        await key('p')
        await select('hour', 2)
        await select('weather', 5)
        await shot('photo')
        const file = page.waitForEvent('download')
        await click('snap')
        assert((await file).suggestedFilename().endsWith('.png'))
        await click('resume')
        await key('Escape')
        await click('finish')
        assert((await content()).includes('风景收集'))
      } else await key('Escape')
      await click('home')
      if (id < 5) await click('brief')
      console.log('race', id, mode, car, 'OK')
    }
    await click('academy')
    await click('lesson0')
    await ready()
    await page.keyboard.down('w')
    await page.waitForFunction(
      () => parseFloat(document.querySelector('.pacenote')?.innerText.split('\n').at(-1)) >= 68,
    )
    await page.keyboard.up('w')
    await page.keyboard.down('s')
    await page.waitForSelector('.modal', { timeout: 8000 })
    await page.keyboard.up('s')
    console.log('academy', await content())
    assert((await content()).includes('课程通过'))
    await shot('result')
    await click('home')
    await click('board')
    await shot('board')
    await click('home')
    await page.setViewportSize({ width: 1920, height: 1080 })
    await click('brief')
    await click('map0')
    await select('mode', 0)
    await click('race')
    await ready()
    await page.keyboard.down('w')
    await page.waitForFunction(() => Number(document.querySelector('.speed b')?.textContent) > 35)
    const timing = await page.evaluate(async () => {
      const d = []
      let last = performance.now()
      for (let i = 0; i < 150; i++) {
        await new Promise(requestAnimationFrame)
        const t = performance.now()
        d.push(t - last)
        last = t
      }
      const gl = document.querySelector('#world').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return [
        (1000 * d.length) / d.reduce((a, b) => a + b),
        ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'hidden',
        gl.drawingBufferWidth,
        gl.drawingBufferHeight,
      ]
    })
    await page.keyboard.up('w')
    console.log('1080p medium sample', timing)
    await key('Escape')
    await click('home')
    await click('settings')
    await click('settingsTab3')
    await field('p.demo').uncheck()
    await click('back')
    assert.equal((await stored()).car, 0)
    const noGL = await b.newPage()
    await noGL.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null
    })
    await noGL.goto(base)
    assert.match(await noGL.locator('body').innerText(), /WebGL 2/)
    await noGL.close()
    console.log('WebGL2 fallback and demo reset OK')
  }
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  console.log('Offline resources and console OK')
} catch (e) {
  console.log('screen at failure:', (await content()).slice(0, 600))
  await shot('failure')
  throw e
} finally {
  await b.close()
  server.httpServer.close()
}
