import { createServer } from 'vite'
import { launch, screenshotPath } from './launch.mjs'
import assert from 'node:assert/strict'

const server = await createServer({ server: { host: '127.0.0.1', port: 4298 }, logLevel: 'error' })
// Serve the fixture on the same local origin as Vite's modules and HMR.
server.middlewares.use('/test-scenery', (_request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end('<!doctype html><html lang="zh"><meta charset="utf-8"><body><canvas id="world"></canvas><div id="ui"></div></body></html>')
})
await server.listen()
const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().replace(/token=[^'&\s]+/g, 'token=[redacted]').slice(0, 450))
})
try {
  // Use production classes on a test-only page. No debug controls are shipped.
  await page.goto(server.resolvedUrls.local[0] + 'test-scenery')
  await page.evaluate(async () => {
    await Promise.all([import('/src/style.css'), import('/src/panels.css')])
    const { Race } = await import('/src/race.ts'),
      { Renderer } = await import('/src/render.ts')
    const { names, plan } = await import('/src/events.ts')
    const { save, prefs } = await import('/src/save.ts')
    const { hud, updateHud } = await import('/src/hud.ts')
    const renderer = new Renderer()
    let race
    const casters = (model) => {
      const meshes = []
      model.group.traverseVisible((o) => {
        if (o.isMesh && o.castShadow) meshes.push(o)
      })
      return meshes
    }
    // Hold the camera, simulation and wave clock still. A shadow texture alone
    // does not tell us whether the car actually casts a shadow on the road.
    window.checkLighting = () => {
      const gl = renderer.renderer.getContext()
      const draw = () => renderer.draw(0, 1.2, race, 0.9)
      const frame = () => {
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
        const pixels = new Uint8Array(w * h * 4)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const reflection = () => {
        const target = renderer.reflection.target
        const pixels = new Uint8Array(target.width * target.height * 4)
        renderer.renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels)
        let sum = 0
        for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
        return Math.round(sum / (target.width * target.height * 3))
      }
      const hulls = casters(renderer.model)
      draw()
      const shaded = frame()
      for (const mesh of hulls) mesh.castShadow = false
      draw()
      const clear = frame()
      let darker = 0
      for (let i = 0; i < clear.length; i += 4)
        if (clear[i + 1] - shaded[i + 1] > 5) darker++
      for (const mesh of hulls) mesh.castShadow = true
      // Start an ordinary four-frame reflection interval, then change the
      // lighting as a photographer would just before saving a photo.
      renderer.reflection.previous = undefined
      draw()
      const day = reflection()
      save.hour = 3
      draw()
      const night = reflection()
      // Project rays from both sides of each off-centre showcase view onto
      // the water. In mirror space only the horizontal axis should reverse.
      let error = 0
      for (const garage of [false, true]) {
        renderer.draw(0, 1.2, undefined, 0, garage)
        const cam = renderer.rig.cam
        for (const x of [-0.85, 0.85]) {
          const ray = cam.position.clone().set(x, -0.8, 0.5).unproject(cam).sub(cam.position)
          const p = cam.position.clone().addScaledVector(ray, -cam.position.y / ray.y)
          p.applyMatrix4(renderer.land.sea.material.uniforms.reflectVP.value)
          error = Math.max(error, Math.abs(p.x + x), Math.abs(p.y + 0.8))
        }
      }
      return { darker, day, night, error }
    }
    window.checkAdaptive = () => {
      const before = [race.time, race.seed, race.progress]
      const states = []
      const measure = (n, dt) => {
        for (let i = 0; i < n; i++) renderer.adapt(dt)
        renderer.draw(0, 1.2, race, 0.9)
        states.push({
          shadow: renderer.land.sun.shadow.map?.width ?? 0,
          reflection: renderer.land.sea.material.uniforms.reflected.value
            ? renderer.reflection.target.width : 0,
          sprouts: renderer.land.group.getObjectByName('Needles and leaf clusters').count,
        })
      }
      measure(0, 0)
      measure(100, 1 / 25)
      measure(100, 1 / 25)
      measure(1500, 1 / 60)
      return { states, before, after: [race.time, race.seed, race.progress], quality: prefs.quality }
    }
    window.sceneCase = async ({
      map = 0,
      reverse = false,
      mode = 0,
      path = 'main',
      fraction = 0,
      incident,
      view = 2,
      hour = 1,
      quality = 1,
      weather = 0,
      ghost = false,
    }) => {
      Object.assign(save, { map, mode, reverse, car: 0, hour, weather })
      prefs.view = view
      prefs.quality = quality
      renderer.resize()
      race = new Race(0, 1)
      const r = race.road
      let s = fraction * r.length
      if (incident) {
        let selected
        for (let seed = 31; seed < 800000 && !selected; seed += 7201)
          selected = plan(race, seed).find((e) => e.id === incident)
        if (!selected) throw Error('Missing event ' + incident)
        race.events.list = [selected]
        if (!fraction) s = selected.start + 4
      } else race.events.list = []
      race.countdown = 0
      race.progress = s
      race.time = 10
      race.v.reset(s, r.lane(s, path), 15)
      for (let i = 0; i < 8; i++) race.tick({ gas: 0.2, brake: 0, hand: false, steer: 0 })
      if (incident === 'rain') r.sky = 0.94
      if (incident === 'sunset') r.dusk = 1
      if (ghost) race.ghostData = Array(105).fill([0, 300, -1200, 0, 0, 0])
      // Exercise full manual quality even when Chromium uses software WebGL.
      prefs.adaptive = false
      renderer.build(r, race)
      prefs.adaptive = true
      renderer.rig.last = -1
      hud()
      for (let i = 0; i < 8; i++) renderer.draw(0.016, 1 + i * 0.016, race, 0.9)
      updateHud(race, false)
      await new Promise(requestAnimationFrame)
      const gl = renderer.renderer.getContext()
      renderer.draw(0, 1.2, race, 0.9)
      const pixels = new Uint8Array(4 * gl.drawingBufferWidth * gl.drawingBufferHeight)
      gl.readPixels(
        0,
        0,
        gl.drawingBufferWidth,
        gl.drawingBufferHeight,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      )
      const rgb = [0, 0, 0],
        bins = new Set()
      let count = 0
      for (let i = 0; i < pixels.length; i += 128) {
        for (let j = 0; j < 3; j++) rgb[j] += pixels[i + j]
        bins.add((pixels[i] >> 4) * 256 + (pixels[i + 1] >> 4) * 16 + (pixels[i + 2] >> 4))
        count++
      }
      const visible = Array.from(
        document.querySelectorAll('.race-events,.navigation,.timing,.weather-hud,.navbox,.flow,.dash,.pacenote'),
      )
        .map((el) => [el.className, el.getBoundingClientRect()])
        .filter(([, b]) => b.width * b.height)
      const overlaps = []
      for (const [i, [name, b]] of visible.entries()) {
        for (const [name2, q] of visible.slice(i + 1)) {
          if (
            Math.min(b.right, q.right) > Math.max(b.left, q.left) + 1 &&
            Math.min(b.bottom, q.bottom) > Math.max(b.top, q.top) + 1
          )
            overlaps.push(name + ' / ' + name2)
        }
      }
      return {
        rgb: rgb.map((n) => Math.round(n / count)),
        bins: bins.size,
        depth: race.v.depth,
        beams: renderer.beams.intensity,
        reflection: renderer.land.sea.material.uniforms.reflected.value,
        shadow: !!renderer.land.sun.shadow.map,
        playerShadow: casters(renderer.model).length > 0,
        ghostShadow: renderer.ghost && casters(renderer.ghost).length > 0,
        sunAlignment: renderer.land.sun.position.clone().sub(renderer.land.sun.target.position)
          .normalize().dot(renderer.land.sea.material.uniforms.sun.value),
        branches: renderer.land.group.getObjectByName('Needles and leaf clusters').count,
        mountains: renderer.land.group.getObjectByName('Ridgelines and glacial basins').geometry
          .attributes.position.count,
        path: race.v.point.path,
        gate: renderer.land.gate.visible,
        overlaps,
        hint: document.querySelector('.race-events').innerText,
        event:
          !incident || document.querySelector('.race-events').innerText.includes(names[incident]),
      }
    }
  })
  const run = async (name, options) => {
    const result = await page.evaluate((o) => window.sceneCase(o), options)
    await page.screenshot({ path: screenshotPath(name), quality: 92 })
    console.log(
      name,
      result.rgb,
      result.bins,
      result.overlaps,
      result.path,
      result.depth.toFixed(1),
    )
    assert(result.event)
    if (options.incident === 'pool') assert.match(result.hint, /局部积水 · 减速并保持直线/)
    assert(result.bins > 20)
    assert.equal(result.playerShadow, options.quality !== 0)
    if (options.ghost) assert.equal(result.ghostShadow, false)
    assert(result.sunAlignment > 0.99999)
    assert.deepEqual(result.overlaps, [])
    return result
  }
  const snow = await run('alpine', { map: 1, fraction: 0.026, hour: 1, quality: 2 })
  assert(snow.branches > 1000 && snow.mountains > 100000 && snow.shadow && snow.reflection)
  const adaptive = await page.evaluate(() => window.checkAdaptive())
  console.log('adaptive passes', adaptive.states)
  assert.deepEqual(adaptive.before, adaptive.after)
  assert.equal(adaptive.quality, 2)
  assert.deepEqual(adaptive.states.map(s => [s.shadow, s.reflection]),
    [[2048,512], [1024,320], [0,0], [2048,512]])
  assert(adaptive.states[2].sprouts < adaptive.states[0].sprouts)
  assert.deepEqual(adaptive.states[0], adaptive.states[3])
  await run('snow-forest', { map: 1, fraction: 0.837, hour: 2, weather: 3 })
  await run('forest', { map: 3, fraction: 0.02 })
  await run('canyon', { map: 2, fraction: 0.29 })
  await run('glacial-lake', { map: 1, fraction: 0.464, path: 'ridge', hour: 1 })
  await run('lake', { map: 4, fraction: 0.66, path: 'ridge', hour: 2 })
  const low = await run('economy', { map: 1, quality: 0 })
  assert(!low.shadow && !low.reflection && low.mountains < snow.mountains)
  await run('sunlight', { mode: 4, map: 4, fraction: 0.015, hour: 2, ghost: true })
  const lighting = await page.evaluate(() => window.checkLighting())
  console.log('vehicle shadow and reflection change', lighting)
  assert(lighting.darker > 100)
  assert(lighting.day > lighting.night * 1.5)
  assert(lighting.error < 0.0001)
  await run('storm-grid', { mode: 2, fraction: 0.309, weather: 5 })
  await run('wet-ridge', { mode: 2, fraction: 0.653, path: 'ridge', weather: 7 })
  await run('dense-fog', { mode: 3, fraction: 0.23, weather: 8 })
  await run('junction', { fraction: 0.047 })
  await run('descent', { path: 'dive', fraction: 0.118 })
  const underwater = await run('submerged', { path: 'dive', fraction: 0.175 })
  assert(underwater.rgb[2] > underwater.rgb[0] * 1.15 && underwater.beams && underwater.depth > 6)
  assert(!underwater.reflection)
  await run('ice-lake', { map: 1, fraction: 0.488, view: 0 })
  await run('ridge', { map: 3, fraction: 0.715, path: 'ridge' })
  await run('coast-crest', { fraction: 0.533 })
  await run('near-chase', { map: 0, view: 2, fraction: 0.031 })
  await run('high-chase', { map: 1, view: 4, fraction: 0.045 })
  await run('far-chase', { map: 0, view: 3, fraction: 0.102 })
  await run('cabin-stable', { map: 0, view: 0, fraction: 0.031 })
  await run('hood-stable', { map: 0, view: 1, fraction: 0.031 })
  await run('salt', { map: 4, reverse: true, fraction: 0.284, hour: 3 })
  const lit = await run('tunnel', { fraction: 0.422 })
  const dark = await run('outage', { fraction: 0.422, incident: 'outage' })
  assert(dark.beams > lit.beams && dark.rgb[0] < lit.rgb[0])
  assert(!lit.reflection && !dark.reflection)
  const gate = await run('shortcut', { incident: 'shortcut', fraction: 0.325 })
  assert(!gate.gate)
  for (const incident of [
    'safety',
    'yellow',
    'virtual',
    'pool',
    'debris',
    'repair',
    'sprint',
    'sunset',
    'rain',
    'wind',
    'charge',
    'clean',
    'bounty',
    'double',
  ]) {
    await run(incident, { mode: 2, incident })
  }
  await page.setViewportSize({ width: 720, height: 420 })
  await run('small', { mode: 5, incident: 'virtual' })
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.log(errors)
  await browser.close()
  await server.close()
}
