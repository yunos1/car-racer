import { launch, screenshotPath } from './launch.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const b = await launch()
const errors = []
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
page.setDefaultTimeout(30000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (req) => {
  if (/^https?:/.test(req.url())) errors.push(req.url())
})
const shot = async (label) => page.screenshot({ path: screenshotPath('17-' + label), quality: 90 })
const ui = () => page.locator('#ui').innerText()
const button = (id) => page.locator('[data-action="' + id + '"]')
const click = (id) => button(id).evaluate((el) => el.click())
const select = (id, value) =>
  page.locator('[data-id="' + id + '"]').evaluate((el, v) => {
    el.value = String(v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('cruise-horizon.v1')))
const advance = (n) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      window.frameQueue.splice(0).forEach((cb) => cb(window.ms))
      window.ms += 250
      if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0))
    }
  }, n)
const ready = async () => {
  await page.waitForFunction(
    () => document.querySelector('nav') && window.frameQueue.length > 0,
    null,
    { polling: 100 },
  )
  await advance(2)
}
const overlap = async () =>
  page.evaluate(() => {
    const rect = (s) => document.querySelector(s)?.getBoundingClientRect()
    return [
      ['.top', '.brand'],
      ['nav', 'footer'],
      ['.timing', '.pacenote'],
      ['.strategy-hud', '.navigation'],
      ['.strategy-hud', '.navbox'],
      ['.strategy-hud', '.pacenote'],
      ['.navbox', '.flow'],
      ['.flow', '.dash'],
    ].filter(([a, b]) => {
      const x = rect(a),
        y = rect(b)
      return (
        x &&
        y &&
        Math.min(x.right, y.right) > Math.max(x.left, y.left) &&
        Math.min(x.bottom, y.bottom) > Math.max(x.top, y.top)
      )
    })
  })
try {
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    // In-memory, user-selected folder. No network or real drive is used.
    window.showDirectoryPicker = async () => ({
      async getFileHandle(name, { create } = {}) {
        if (name !== 'Cruise-Horizon.json') throw Error('unexpected file')
        if (window.syncData === undefined && !create) throw new DOMException('', 'NotFoundError')
        window.syncData ??= ''
        return {
          getFile: async () => new Blob([window.syncData]),
          createWritable: async () => {
            let pending
            return {
              write: async text => { pending = text },
              close: async () => { window.syncData = pending },
              abort: async () => {},
            }
          },
        }
      },
    })
    window.frameQueue = []
    window.ms = 1000
    Date.now = () => 325807
    window.requestAnimationFrame = (f) => window.frameQueue.push(f)
  })
  await page.goto(pathToFileURL('dist/驭境巡航.html').href)
  await ready()
  assert.deepEqual(await overlap(), [])
  await shot('home')
  for (const [width, height] of [
    [1024, 576],
    [960, 540],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    assert.deepEqual(await overlap(), [], String(width))
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await click('league')
  assert.equal(await page.locator('.rounds li').count(), 5)
  assert.equal(await page.locator('.cup-scores li').count(), 4)
  await shot('cup')
  await select('leagueLevel', 0)
  await click('seasonStart')
  assert.equal((await stored()).level, 1)
  assert.equal((await stored()).season.level, 0)
  await advance(3)
  assert.match(await ui(), /第 1 站/)
  await page.keyboard.press('Escape')
  await click('race')
  assert.match(await ui(), /第 1 站/)
  await page.keyboard.press('Escape')
  await click('home')
  await click('settings')
  await click('settingsTab2')
  await click('bind-item')
  await page.keyboard.press('g')
  await click('back')
  await click('brief')
  await select('mode', 2)
  await select('weather', 6)
  await select('compound', 2)
  assert.equal((await stored()).compound, 2)
  assert.equal(await page.locator('.outlook > div').count(), 4)
  assert.match(await ui(), /暴雨/)
  await shot('forecast')
  await click('race')
  await advance(14)
  assert.match(await ui(), /硬胎/)
  const before = await page.locator('.timing').innerText()
  await page.keyboard.press('f')
  await advance(10)
  assert.equal(await page.locator('.tires-list button').count(), 5)
  assert.match(await ui(), /预计下段湿度/)
  await shot('pit')
  await page.keyboard.press('5')
  assert.equal(await page.locator('.timing').innerText(), before)
  assert.match(await ui(), /→ 全雨胎/)
  await click('strategy')
  await click('cancelPit')
  assert.doesNotMatch(await ui(), /→ 全雨胎/)
  await page.keyboard.press('Escape')
  await click('strategy')
  await click('fit3')
  await click('resume')
  assert.match(await ui(), /→ 半雨胎/)
  await page.evaluate(() => {
    window.buttons = Array.from({ length: 16 }, () => ({ value: 0 }))
    window.connected = true
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => window.connected ? [{ index: 0, id: 'pad', axes: [0], buttons: window.buttons }] : [null],
    })
  })
  const pad = async (id) => {
    for (const value of [1, 0]) {
      await page.evaluate(([id, value]) => (window.buttons[id].value = value), [id, value])
      await advance(1)
    }
  }
  await pad(11)
  assert.equal(await page.evaluate(() => document.activeElement.dataset.action), 'fit3')
  await pad(4)
  assert.equal(await page.evaluate(() => document.activeElement.dataset.action), 'fit2')
  await pad(11)
  assert.match(await ui(), /→ 硬胎/)
  await page.evaluate(() => { window.buttons[9].value = 1 })
  await advance(2)
  assert(await button('resume').count())
  await page.evaluate(() => { window.connected = false })
  await advance(1)
  assert.match(await page.locator('.pad-status').innerText(), /已断开/)
  await page.evaluate(() => { window.connected = true })
  await advance(2)
  assert.match(await page.locator('.pad-status').innerText(), /已连接/)
  assert.equal(await button('resume').count(), 0)
  await page.evaluate(() => { window.buttons[9].value = 0 })
  await advance(1)
  for (const [width, height] of [
    [720, 420],
    [960, 540],
    [1280, 720],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await advance(1)
    assert.deepEqual(await overlap(), [], String(width))
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await advance(165)
  assert.match(await page.locator('.conditions').innerText(), /阴天/)
  await advance(124)
  assert.match(await page.locator('.conditions').innerText(), /小雨/)
  await shot('weather')
  await page.keyboard.press('Escape')
  await click('home')
  await click('brief')
  await select('weather', 0)
  await select('compound', -1)
  console.log('Forecast, pause, keyboard, cancellation, simulated gamepad and compound UI OK')
  const modes = await page
    .locator('[data-id="mode"] option')
    .evaluateAll((options) => options.map((e) => [Number(e.value), e.textContent]))
  assert.equal(modes.length, 15)
  assert.equal((await stored()).prefs.keys.item, 'KeyG')
  for (const [id, name] of modes.filter(([i]) => i >= 7)) {
    await select('mode', id)
    if (id === 8) await shot('brief')
    await click('race')
    await advance(16)
    assert((await ui()).includes(name), name)
    assert.deepEqual(await overlap(), [])
    assert((await page.locator('.pacenote').innerText()).length > 0)
    if (id === 7) {
      await advance(97)
      assert.equal(await page.locator('.urgent').count(), 1)
      await shot('alert')
      await advance(24)
      assert.match(await ui(), /末位淘汰 · 第 4 名/)
      await click('race')
      assert.match(await ui(), /末位淘汰赛/)
    }
    if (id === 12) {
      await page.keyboard.down('w')
      for (let i = 0; i < 70; i++) {
        await advance(1)
        if ((await ui()).includes('G 使用')) break
      }
      await page.keyboard.up('w')
      assert.match(await ui(), /G 使用/)
      await shot('items')
      await page.keyboard.press('g')
      await advance(2)
      assert.doesNotMatch(await ui(), /G 使用/)
    }
    await page.keyboard.press('Escape')
    await click('resume')
    await page.keyboard.press('Escape')
    await click('home')
    await click('brief')
    assert.equal((await stored()).mode, id)
    console.log(name, 'OK')
  }
  await click('back')
  // Resume a season between rounds from a compatible local save. Losing the
  // elimination round must award fourth place and save exactly one result.
  await page.evaluate(() => {
    const key = 'cruise-horizon.v1',
      s = JSON.parse(localStorage.getItem(key))
    s.season.results = [
      { order: [1, 0, 2, 3], dnf: false },
      { order: [0, 1, 3, 2], dnf: false },
    ]
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await ready()
  await click('league')
  await shot('standings')
  const overflow = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.cup-grid .panel')).some(
      (el) => el.scrollWidth > el.clientWidth + 1,
    ),
  )
  assert(!overflow)
  assert.match(await ui(), /出发 · 第 3 站/)
  await click('seasonStart')
  await advance(135)
  assert.match(await ui(), /分站第 4 名/)
  const state = await stored()
  assert.equal(state.season.results.length, 3)
  assert.equal(state.mode, 15)
  await page.keyboard.press('Enter')
  assert.match(await ui(), /出发 · 第 4 站/)
  await page.reload()
  await ready()
  await click('league')
  await click('seasonStart')
  await advance(2)
  assert.match(await ui(), /第 4 站/)
  assert.match(await ui(), /能量耐力/)
  await page.keyboard.press('Escape')
  await click('home')
  await page.evaluate(() => {
    const key = 'cruise-horizon.v1'
    const s = JSON.parse(localStorage.getItem(key))
    delete s.season
    delete s.prefs.keys.item
    s.prefs.keys.tele = 'KeyB'
    s.xp = 400
    s.board['0.0.0.0.1'] = [{ time: 77, name: 'Aster S1', medal: '金牌' }]
    localStorage.setItem(key, JSON.stringify(s))
  })
  await page.reload()
  await ready()
  const legacy = await stored()
  assert.notEqual(legacy.prefs.keys.item, 'KeyB')
  assert.equal(legacy.prefs.keys.tele, 'KeyB')
  assert.equal(legacy.xp, 400)
  assert.equal(legacy.board['0.0.0.0.1'][0].time, 77)
  await click('board')
  await select('mode', 0)
  await select('map', 0)
  assert.match(await ui(), /历史成绩 · 未记录排程/)
  assert.match(await ui(), /此排程暂无成绩/)
  await click('home')
  await click('settings')
  const download = page.waitForEvent('download')
  await click('exportSave')
  const file = await download
  const path = await file.path()
  const load = async (payload, status) => {
    const chooser = page.waitForEvent('filechooser')
    await click('importSave')
    await (await chooser).setFiles(payload)
    await page.waitForFunction(text => document.querySelector('.profile-status')?.textContent.includes(text),
      status, { polling: 100 })
  }
  await load({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') }, '导入失败')
  assert.equal((await stored()).xp, 400)
  await load({ name: 'old.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ xp: 120, configs: {}, board: {}, prefs: { quality: 0 } })) },
    '已导入')
  assert.equal((await stored()).xp, 120)
  await click('back')
  await click('settings')
  await load(path, '已导入')
  assert.equal((await stored()).xp, 400)
  await page.evaluate(() => {
    const key = 'cruise-horizon.v1'
    localStorage.setItem(key + '.backup', localStorage.getItem(key))
    localStorage.setItem(key, '{')
  })
  await page.reload()
  await ready()
  assert.equal((await stored()).xp, 400)
  await click('settings')
  await click('settingsTab4')
  const folder = async (name, outcome) => {
    await click('folder' + name)
    await page.waitForFunction(text => document.querySelector('.profile-status')?.textContent.includes(text),
      outcome, { polling: 100 })
  }
  await folder('Choose', '首次写入')
  await folder('Push', '已写入')
  assert.equal(await page.evaluate(() => JSON.parse(window.syncData).save.xp), 400)
  await page.evaluate(() => {
    const file = JSON.parse(window.syncData)
    file.save.xp = 777
    window.syncData = JSON.stringify(file)
  })
  await folder('Push', '其他位置更改')
  assert.equal((await stored()).xp, 400)
  page.once('dialog', dialog => dialog.accept())
  await folder('Pull', '已读取')
  assert.equal((await stored()).xp, 777)
  await folder('Disconnect', '已断开')
  console.log('Download/import, damaged JSON, backup recovery and simulated folder conflict OK')
  assert.deepEqual(errors, [])
  console.log('9 modes, HUD, item rebinding, elimination, season restart and resume offline OK')
} finally {
  if (errors.length) console.error(errors)
  await b.close()
}
