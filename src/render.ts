import { LakeReflection } from './reflection'
import { FrameBudget } from './performance'
import { Exposure } from './post'
import * as T from 'three'
import { dispose, environment, box, lit } from './art'
import { Rig } from './camera'
import { Course } from './course'
import type { Landscape } from './landscape'
import { Venues } from './venues'
import { Model } from './model'
import { save, prefs, tune } from './save'
import { Effects, Interior, Particles } from './effects'
import type { Race } from './race'
import { cars, defaultTune, MODE_ACADEMY, MODE_ESCAPE, type Tune } from './data'
import { interpolate } from './motion'
export class Renderer {
  canvas = document.querySelector<HTMLCanvasElement>('#world')!
  renderer = new T.WebGLRenderer({
    canvas: this.canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  scene = new T.Scene()
  post = new Exposure()
  reflection = new LakeReflection()
  private budget = new FrameBudget()
  private software = false
  private compact = false
  private venues = new Venues(land => this.preload(land))
  private staging = new T.WebGLRenderTarget(2, 2)
  private particles?: Particles
  private warmed = false
  private modelKey = ''
  private lastShadow = 0
  dirty = true
  beams = new T.SpotLight(0xfff4d8, 0, 56, 0.54, 0.64, 1.04)
  rig = new Rig()
  model!: Model
  land!: Landscape
  interior?: Interior
  field: Model[] = []
  ghost?: Model
  effects?: Effects
  rotation = 0
  // A local reflection probe is baked once at each venue/light change. It is
  // never updated inside the six cube passes, and never captures the cars.
  probe = new T.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  probeCamera = new T.CubeCamera(0.2, 1500, this.probe)
  skyFallback = environment()
  probeKey = ''
  capture(hour: number) {
    // Weather is already blended by Landscape.light. Don't render six extra
    // views of the circuit when a forecast front passes during a lap.
    const key = [this.land.road.id, hour, this.land.quality].join('-')
    if (key === this.probeKey) return
    this.probeKey = key
    this.scene.environment = this.compact ? null : this.skyFallback
    // Neither the cube probe nor the first photo under new lighting may
    // sample a lake image captured under the previous sky.
    this.reflection.previous = undefined
    this.land.sea.material.uniforms.reflected.value = 0
    if (this.land.quality < 2 || this.budget.level > 0) return
    const oldSky = this.land.sky.position.clone()
    this.probeCamera.position.copy(this.model.group.position)
    this.probeCamera.position.y += 1.16
    this.land.sky.position.copy(this.probeCamera.position)
    const hidden = this.scene.children.filter((o) => o.visible && o !== this.land.group)
    for (const o of hidden) o.visible = false
    this.probeCamera.update(this.renderer, this.scene)
    for (const o of hidden) o.visible = true
    this.land.sky.position.copy(oldSky)
    this.scene.environment = this.probe.texture
  }
  constructor() {
    const gl = this.renderer.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    this.software = !!info && /swiftshader|llvmpipe|software|basic render/i.test(
      gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
    )
    this.scene.add(this.beams, this.beams.target)
    this.scene.environment = this.skyFallback
    this.scene.fog = new T.FogExp2(0xe3f2fa, 0.003)
    this.resize()
    addEventListener('resize', () => this.resize())
  }
  resize() {
    this.dirty = true
    const maxRatio = this.compact
      ? Math.min(0.7, Math.sqrt((640 * 360) / Math.max(1, innerWidth * innerHeight)))
      : Math.min([0.7, 1, 1.6][prefs.quality], [1.6, 0.85, 0.65][this.budget.level])
    const ratio = Math.min(devicePixelRatio, maxRatio)
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio)
    if (this.canvas.width !== Math.floor(innerWidth * ratio) ||
        this.canvas.height !== Math.floor(innerHeight * ratio))
      this.renderer.setSize(innerWidth, innerHeight, false)
    this.rig.cam.aspect = innerWidth / innerHeight
    this.rig.cam.updateProjectionMatrix()
  }
  adapt(delta: number) {
    if (!this.compact && prefs.adaptive && prefs.quality > 0 && this.budget.sample(delta))
      this.detail()
  }
  private detail() {
    const level = this.compact ? 2 : this.budget.level
    this.lastShadow = -Infinity
    this.resize()
    this.reflection.detail = level
    this.reflection.previous = undefined
    this.reflection.target.setSize(level ? 320 : 512, level ? 180 : 288)
    const { sun, group } = this.land
    const shadow = sun.shadow
    const size = (prefs.quality === 2 ? 2048 : 1024) / (level ? 2 : 1)
    sun.castShadow = this.renderer.shadowMap.enabled = prefs.quality > 0 && level < 2
    if (shadow.mapSize.x !== size || !sun.castShadow) {
      shadow.dispose()
      shadow.map = null
      shadow.mapSize.setScalar(size)
    }
    group.traverse(mesh => {
      if (mesh instanceof T.InstancedMesh && mesh.userData.detailCounts)
        mesh.count = mesh.userData.detailCounts[level]
    })
  }
  private *preload(land: Landscape) {
    // Canvas uploads, mipmaps and frustum bounds can stall the entire first
    // frame if all of them are left until the lights go green.
    const textures = new Set<T.Texture>([land.sea.material.uniforms.depthAtlas.value])
    const meshes: T.Mesh[] = []
    land.group.traverse(o => {
      if (!(o instanceof T.Mesh)) return
      meshes.push(o)
      for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
        if (material.map) textures.add(material.map)
        if (material.emissiveMap) textures.add(material.emissiveMap)
      }
    })
    for (const tex of textures) {
      this.renderer.initTexture(tex)
      yield
    }
    for (const mesh of meshes) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      if (mesh instanceof T.InstancedMesh) mesh.computeBoundingSphere()
      yield
    }
    // Upload vertex buffers without drawing the scene. Three visits mesh
    // buffers before filtering invisible materials. A full offscreen render
    // here would compile another set of shaders and stall menu navigation.
    if (!land.compact) {
      const materials = new Set<T.Material>()
      for (const { material } of meshes)
        for (const m of Array.isArray(material) ? material : [material])
          if (m.visible) materials.add(m)
      const previous = this.renderer.getRenderTarget()
      try {
        for (const m of materials) m.visible = false
        this.renderer.setRenderTarget(this.staging)
        this.renderer.render(land.group, this.rig.cam)
      } finally {
        for (const m of materials) m.visible = true
        this.renderer.setRenderTarget(previous)
      }
    }
    this.renderer.getContext().flush()
  }
  preview(course?: Course) {
    if (!course) this.venues.cancel()
    else {
      this.venues.preview(course, this.compact ? 0 : prefs.quality, this.compact)
      if (!this.warmed) {
        // Submit the race-only shaders in the menu and retain the materials.
        this.renderer.compile(this.particlePool().group, this.rig.cam, this.scene)
        this.renderer.getContext().flush()
        this.warmed = true
      }
    }
  }
  private particlePool() {
    const low = prefs.quality === 0
    if (this.particles && this.particles.low !== low) {
      dispose(this.particles.group)
      this.particles = undefined
      this.warmed = false
    }
    return this.particles ??= new Particles(low)
  }
  waitForTrack(start: () => void) {
    return this.venues.wait(start)
  }
  build(course: Course, race?: Race) {
    this.field.forEach((m) => dispose(m.group))
    this.field = []
    if (this.ghost) {
      dispose(this.ghost.group)
      this.ghost = undefined
    }
    if (this.effects) {
      this.particles?.group.removeFromParent()
      dispose(this.effects.group)
      this.effects = undefined
    }
    this.compact = this.software && prefs.adaptive
    document.body.classList.toggle('software', this.compact)
    const quality = this.compact ? 0 : prefs.quality
    const next = this.venues.take(course, quality, this.compact)
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    if (this.land !== next) {
      if (this.land?.quality !== next.quality) this.warmed = false
      this.land?.group.removeFromParent()
      this.reflection.previous = undefined
      this.probeKey = ''
      this.land = next
      this.scene.add(next.group)
    }
    if (!prefs.adaptive) this.budget = new FrameBudget()
    this.detail()
    this.car(race?.v.car, race?.v.tune)
    if (!race) return
    this.effects = new Effects(race, this.particlePool())
    this.scene.add(this.effects.group)
    for (const rival of race.lineup) {
      const c = cars[rival.car]
      const model = new Model(c, defaultTune(c), 'traffic', this.compact)
      if (race.mode === MODE_ESCAPE) {
        for (const sign of [-1, 1])
          box(
            model.body,
            lit(sign < 0 ? 0xff443c : 0x438cff),
            sign * 0.29,
            c.roof + 0.07,
            0,
            0.54,
            0.12,
            0.25,
          )
      }
      this.field.push(model)
      this.scene.add(model.group)
    }
    if (race.ghostData.length) {
      const car = cars[race.ghostRun?.car ?? save.car]
      this.ghost = new Model(car, defaultTune(car), 'ghost')
      const paint = new T.MeshBasicMaterial({
        color: 0x86f1ff,
        transparent: true,
        opacity: 0.21,
        depthWrite: false,
      })
      this.ghost.group.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.material.map?.dispose()
          o.material.dispose()
          o.material = paint
        }
      })
      this.scene.add(this.ghost.group)
    }
  }
  car(car = cars[save.car], setup: Tune = tune()) {
    const key = [car.name, setup.paint, setup.rim, setup.sticker, setup.light,
      prefs.quality, this.compact].join('/')
    this.dirty = true
    if (this.modelKey === key) return
    this.modelKey = key
    this.interior?.dispose()
    this.interior = undefined
    if (this.model) dispose(this.model.group)
    this.model = new Model(car, setup, 'player', this.compact)
    this.scene.add(this.model.group)
  }
  draw(dt: number, time: number, race?: Race, f = 0, garage = false, photo = false) {
    const refresh = this.dirty
    this.dirty = false
    const v = race?.v
    const { model: m, scene, rig, land } = this
    const cam = rig.cam
    const view = v && !photo ? prefs.view : 2
    m.body.visible = view > 1
    m.inside.visible = view === 0
    m.hood.visible = view === 1
    m.wheels.forEach((w) => (w.visible = view > 1))
    if (v) {
      const pose = interpolate(v.prev, v.pose, f)
      rig.follow(v, pose, dt, photo)
      m.place(view < 2 ? rig.cabin : pose, v)
    } else {
      const y = land.road.at(0).y + 0.011
      m.place({ x: 0, z: 0, h: 0, y, pitch: 0, roll: 0 })
      rig.showcase(y, garage, garage ? this.rotation : 0)
    }
    const tunnel = !!v && v.road.inTunnel(v.point.s, v.point.path)
    land.light(
      scene,
      race?.mode === MODE_ACADEMY ? 1 : race ? race.hour : 2,
      time,
      cam.position.y,
      tunnel,
    )
    // Keep the shadow texels aligned while the car moves along the road.
    const target = land.sun.target.position.copy(m.group.position)
    const step = 108 / land.sun.shadow.mapSize.x
    target
      .multiplyScalar(1 / step)
      .round()
      .multiplyScalar(step)
    land.sun.position.normalize().multiplyScalar(128).add(target)
    land.sky.position.copy(cam.position)
    this.capture(race?.mode === MODE_ACADEMY ? 1 : race ? race.hour : 2)
    if (race) {
      this.field.forEach((m, i) => {
        const ai = race.lineup[i]
        if (!race.rivals.includes(ai)) {
          m.group.visible = false
          return
        }
        const fwd = ai.s - race.progress
        const distance = Math.hypot(ai.pose.x - v!.pose.x, ai.pose.z - v!.pose.z)
        m.group.visible =
          distance < (land.quality === 0 ? 95 : 240) && !(view <= 1 && Math.abs(fwd) < 3)
        if (!m.group.visible) return
        m.place(ai.pose)
        m.wheels.forEach((_, j) =>
          m.spinWheel(j, ai.s / (m.car.name === 'Dune T6' ? 0.414 : 0.346)),
        )
      })
      if (this.ghost) {
        const pose = race.ghostPose
        this.ghost.group.visible =
          !!pose && Math.hypot(pose.x - race.v.pose.x, pose.z - race.v.pose.z) > 2.5
        if (pose) this.ghost.place(pose)
      }
      this.effects?.update(dt, cam)
      if (view === 0) {
        this.interior ??= new Interior(m)
        this.interior.render(this.renderer, scene, race, rig.cabin, dt)
      }
    }
    if (
      v &&
      (tunnel ||
        v.depth > 0.15 ||
        v.road.blackout ||
        v.road.fog > 0.45 ||
        v.road.sky > 0.65 ||
        v.road.dusk > 0.55 ||
        (race?.hour === 3 && race?.mode !== MODE_ACADEMY))
    ) {
      const p = view < 2 ? rig.cabin : v.pose
      this.beams.intensity = tunnel && v.road.blackout ? 470 : v.depth > 0.15 ? 97 : 59
      this.beams.color.set([0xf5fcff, 0xffde8d, 0x95edff][v.tune.light])
      this.beams.position.set(
        p.x + Math.sin(p.h) * 2.29,
        p.y + 0.78 + p.pitch * 2.29,
        p.z - Math.cos(p.h) * 2.29,
      )
      this.beams.target.position.set(
        p.x + Math.sin(p.h) * 18,
        p.y + p.pitch * 18 - 1.72,
        p.z - Math.cos(p.h) * 18,
      )
    } else this.beams.intensity = 0
    this.reflection.update(this.renderer, scene, cam, land, tunnel)
    const interval = this.budget.level ? 1 / 20 : prefs.quality === 1 ? 1 / 30 : 0
    if (land.sun.castShadow && (refresh || photo || !dt || time - this.lastShadow >= interval)) {
      this.renderer.shadowMap.needsUpdate = true
      this.lastShadow = time
    }
    this.post.draw(this.renderer, scene, cam, photo ? 0 : v?.speed || 0)
  }
}
