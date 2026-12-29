import { eventVersion } from '../src/schedule.ts'
import { recordLap, replaySeed, branchSeed } from './replay.ts'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { launch } from './launch.mjs'
const branches = process.argv.includes('branches')
const change = process.argv.includes('strategy')
const inputs = recordLap(branches, change)
const b = await launch()
try {
  const page = await b.newPage({ viewport: { width: 720, height: 420 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().setOffline(true)
  // Only the test page owns this clock. Feed ordinary keyboard events to the release HTML.
  await page.addInitScript(
    (seed) => {
      Date.now = () => seed
      window.frameQueue = []
      window.requestAnimationFrame = (f) => window.frameQueue.push(f)
    },
    branches ? branchSeed : replaySeed,
  )
  await page.goto(pathToFileURL('dist/驭境巡航.html').href)
  const result = await page.evaluate(
    async ({ inputs, change }) => {
      for (let i = 0; i < 100 && !window.frameQueue.length; i++)
        await new Promise((resolve) => setTimeout(resolve, 50))
      const frame = (ms) => window.frameQueue.splice(0).forEach((cb) => cb(ms))
      const click = (id) => document.querySelector('[data-action="' + id + '"]').click()
      frame(performance.now())
      click('brief')
      const picker = () => document.querySelector('[data-id="eventSeed"]')
      const seed = Number(picker().value)
      Date.now = () => seed + 101
      click('race')
      click('pause')
      const plan = document.querySelector('.summary').innerText
      click('race')
      click('pause')
      if (document.querySelector('.summary').innerText !== plan) throw Error('Changed restart schedule')
      click('resume')
      const press = (code) => {
        for (const type of ['keydown', 'keyup'])
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }))
      }
      if (change) {
        press('KeyF')
        press('Digit4')
      }
      const start = Math.ceil(performance.now())
      frame(start)
      let held = []
      const routes = new Set(),
        events = new Set(),
        items = new Set()
      let depth = 0,
        stopped = 0
      const weather = new Set()
      const send = (code, down) =>
        window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
      for (let i = 0; i < inputs.length + 6; i++) {
        const keys = inputs[i] || []
        held.filter((k) => !keys.includes(k)).forEach((k) => send(k, false))
        keys.filter((k) => !held.includes(k)).forEach((k) => send(k, true))
        held = keys
        frame(start + 100 * (i + 1))
        if (document.querySelector('.center')?.textContent.includes('换胎')) stopped++
        const current = document.querySelector('.conditions b')?.textContent
        if (current) weather.add(current)
        const nav = document.querySelector('.navigation')?.innerText ?? ''
        for (const name of ['潜航道', '限时捷径', '云岭高架'])
          if (nav.includes(name) && nav.includes('后汇流')) routes.add(name)
        depth = Math.max(depth, Number(nav.match(/水深 ([.0-9]+)/)?.[1] ?? 0))
        for (const label of document.querySelectorAll('.race-events .track-item b'))
          items.add(label.innerText)
        for (const label of document.querySelectorAll(
          '.race-events div:not(.soon):not(.track-item) b',
        ))
          events.add(label.innerText)
        if (i % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
        if (document.querySelector('.modal')) break
      }
      held.forEach((k) => send(k, false))
      const verdict = document.querySelector('#ui').innerText
      if (!document.querySelector('.modal')) return { verdict }
      click('home')
      click('board')
      const board = document.querySelector('#ui').innerText
      const details = document.querySelector('.replay-log')
      const log = details?.textContent
      details.open = true
      const edit = name => details.querySelector('[data-edit="' + name + '"]').click()
      const seek = details.querySelector('input')
      const scrub = index => {
        seek.value = String(index)
        seek.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const event = details.querySelector('button[data-jump]')
      event.click()
      if (!details.querySelector('output').textContent.includes(event.textContent))
        throw Error('Event jump missed its caption')
      scrub(20)
      edit('start')
      scrub(80)
      edit('end')
      edit('play')
      frame(performance.now() + 500)
      if (Number(seek.value) <= 20 || Number(seek.value) >= 80) throw Error('Clip playback failed')
      edit('play')
      edit('save')
      click('home')
      click('board')
      if (document.querySelector('.replay-player input').value !== '20') throw Error('Clip not saved')
      click('brief')
      const choose = value => {
        const menu = picker()
        menu.value = String(value)
        menu.dispatchEvent(new Event('input', { bubbles: true }))
      }
      choose(-1)
      const isolated = !document.querySelector('#ui').innerText.includes('幽灵已载入') &&
        Number(picker().value) !== seed
      choose(seed)
      const ghost = document.querySelector('#ui').innerText.includes('幽灵已载入')
      click('race')
      for (let i = 0; i < 45; i++) frame(performance.now() + 100 * i)
      return {
        verdict,
        board,
        log,
        isolated,
        ghost,
        routes: [...routes],
        events: [...events],
        items: [...items],
        depth,
        stopped,
        weather: [...weather],
      }
    },
    { inputs, change },
  )
  console.log(result.verdict, result.routes, result.ghost, result.isolated, errors)
  assert.match(result.verdict, /个人最佳/)
  assert.match(result.board, /Aster S1/)
  if (change) {
    assert.match(result.verdict, /半雨胎/)
    assert.match(result.verdict, /换胎 1 次 · 3 秒/)
    assert.equal(result.stopped, 30)
    assert.deepEqual(result.weather, ['晴天', '阴天'])
  }
  assert(result.ghost && result.isolated)
  assert.match(result.log, /天气.*阴天/)
  assert.match(result.log, /分段累计/)
  if (change) assert.match(result.log, /半雨胎/)
  assert(result.depth >= 6)
  assert.deepEqual(new Set(result.items), new Set(['加速带', '弹跳台']))
  if (branches) {
    assert.deepEqual(result.routes, ['潜航道', '限时捷径', '云岭高架'])
    assert.deepEqual(result.events, ['超级充能圈', '临时开放捷径'])
    assert.match(result.verdict, /已驶入/)
  } else assert.deepEqual(result.events, ['无碰撞挑战', '隧道停电', '临时黄旗'])
  assert.deepEqual(errors, [])
  await page.reload()
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('cruise-horizon.v1')))
  assert(stored.xp >= 180)
  const seed = branches ? branchSeed : replaySeed
  const key = '0.0.0.0.1.1.v' + eventVersion + '.' + seed
  assert.equal(stored.board[key][0].seed, seed)
  const log = await page.evaluate(key => {
    const run = JSON.parse(localStorage.getItem('cruise-horizon.v1.ghost.terrain.' + key))
    return [run.seed, run.eventVersion, run.sectors.length, run.tires.length, run.events.length, run.clip]
  }, key)
  assert.deepEqual(log, [seed, eventVersion, 3, change ? 2 : 1, branches ? 2 : 3, [20, 80]])
  console.log('One full lap · results, ghost, leaderboard and unlock persisted')
} finally {
  await b.close()
}
