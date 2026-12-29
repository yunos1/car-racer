import * as T from 'three'
import { add, batch, batchSteps, box, canvasTex, sharedTexture, cyl, lit, mat, tau, tileScenery, V } from './art'
import { Course } from './course'
import { clamp, rng } from './data'
import { rockGeometry } from './biome'
import type { HeightField } from './heightfield'
import { buildRoad } from './roadMesh'
import { terrain, waterSurface } from './water'

export function skyDome(compact = false) {
  return new T.Mesh(
    new T.SphereGeometry(1190, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new T.Color() },
        horizon: { value: new T.Color() },
        sun: { value: new V() },
        sunset: { value: 0 },
        night: { value: 0 },
        rain: { value: 0 },
        clock: { value: 0 },
      },
      vertexShader: `varying vec3 direction;
  void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 direction;
   uniform vec3 zenith,horizon,sun;
   uniform float sunset,night,rain,clock;
   float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
   float noise(vec2 p){
    vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
   }
   float fbm(vec2 p){
    float a=.55,f=0.;
    for(int i=0;i<${compact ? 2 : 5};i++){f+=a*noise(p);p=p*2.11+37.75;a*=.49;}
    return f;
   }
   void main(){
    vec3 d=normalize(direction);float h=max(d.y,0.),dist=length(d-sun);
    vec3 col=mix(horizon,zenith,pow(min(1.,h*1.8),.68));
    vec2 p=d.xz/(h+.065)*vec2(.75,1.6)+clock*.002;
    float n=fbm(p+fbm(p*1.8)*.76);
    float f=smoothstep(.45,.72,n)*smoothstep(.008,.14,h);
    vec3 cloud=mix(vec3(.92,.94,.97),vec3(1.,.65,.44),sunset);
    col=mix(col,cloud*(1.-night*.9),f*(.64-night*.5));
    col+=vec3(1.,.59,.22)*exp(-dist*4.)*(.21+sunset*.75)*(1.-night);
    col+=mix(vec3(1.,.86,.62),vec3(.34,.6,.94),night)*(.47*exp(-dist*14.)+1.8*(1.-smoothstep(.009,.012,dist)));
    col+=night*step(.9986,hash(floor(d.xy*680.)))*smoothstep(.05,.38,h)*.73;
    col=mix(col,vec3(.35,.425,.51)*(.66+n*.44)*(1.-night*.78),rain*.86);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
   }`,
    }),
  )
}
const roadTexture = sharedTexture(() => {
  return canvasTex(512, 512, (c) => {
    const random = rng(563)
    const img = c.createImageData(512, 512)
    for (let y = 0; y < 512; y++)
      for (let x = 0; x < 512; x++) {
        const v =
          169 +
          random() * 65 +
          (random() > 0.976 ? 36 : 0) +
          Math.sin(x * 0.15) * 4 +
          Math.sin(x * 0.82) * 3 -
          29 * Math.pow(Math.sin(((x + 15) * Math.PI) / 128), 8)
        const i = (y * 512 + x) * 4
        img.data.set([v, v, v, 255], i)
      }
    c.putImageData(img, 0, 0)
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = 'rgba(0,0,0,.115)'
      c.fillRect(random() * 512, random() * 512, 1, random() * 14)
    }
  })
})
const causticTexture = sharedTexture(() => canvasTex(256, 256, (c) => {
  c.fillStyle = '#000'
  c.fillRect(0, 0, 256, 256)
  const pixels = c.getImageData(0, 0, 256, 256)
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const a = (x * tau) / 256,
        b = (y * tau) / 256
      const u =
        Math.sin(a * 3 + Math.sin(b * 2) + Math.sin(a + b)) +
        Math.cos(b * 4 + Math.cos(a * 3 - b))
      const t = Math.max(0, 1 - Math.abs(u) * 3.5) ** 2
      const index = 4 * (y * 256 + x)
      pixels.data[index + 1] = t * 231
      pixels.data[index + 2] = t * 250
    }
  c.putImageData(pixels, 0, 0)
}))
const pavement = [
  0x494b4e, 0x35444c, 0x9a806a, 0xc39667, 0xd9e5ed, 0x64717c, 0x573f2f, 0x426166, 0x797670,
  0x84654a, 0x997652, 0xd9d5c8, 0x446669, 0x277eaa,
]
export class Landscape {
  group = new T.Group()
  sky: ReturnType<typeof skyDome>
  ambient = new T.HemisphereLight(0xfffaff, 0x9da4b0, 1.78)
  sun = new T.DirectionalLight(0xffebd4, 2.29)
  sea!: ReturnType<typeof waterSurface>
  gate = new T.Group()
  tunnelLights = lit(0xffedd1)
  roadMats: T.MeshStandardMaterial[] = []
  // Tiny lettering and the water surface itself add no useful detail to
  // a 512px lake reflection. Leave them out of that pass only.
  skipReflection: T.Material[] = []
  private filmMap!: T.DataTexture
  private filmRevision = -1
  private filmWet = -1
  lamps = lit(0xffefd9)
  blades: T.Group[] = []
  constructor(
    public road: Course,
    public quality: number,
    public compact = false,
  ) {
    this.sky = skyDome(compact)
    const root = this.group
    root.add(this.sky, this.sun, this.sun.target, this.ambient)
    this.sun.castShadow = quality > 0
    const shadow = this.sun.shadow
    shadow.mapSize.setScalar(quality === 2 ? 2048 : 1024)
    shadow.normalBias = 0.055
    shadow.bias = -0.00028
    shadow.radius = 2
    Object.assign(shadow.camera, { left: -54, right: 54, top: 54, bottom: -54, near: 2, far: 260 })
    shadow.camera.updateProjectionMatrix()
    // Let the depth buffer reject expensive cloud noise behind solid scenery.
    this.sky.renderOrder = 2
  }
  *generate(): Generator<void | 'field', void, HeightField | undefined> {
    yield* this.ground()
    yield* this.signs()
    const field = yield 'field'
    yield* this.coast(field)
    if (this.compact) yield* tileScenery(this.group)
    this.skipReflection.push(this.roadMats[7], this.roadMats[12])
    this.group.traverse((o) => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshBasicMaterial && o.material.map)
        this.skipReflection.push(o.material)
      if (
        o instanceof T.Mesh &&
        o.material instanceof T.MeshStandardMaterial &&
        !(o instanceof T.InstancedMesh)
      ) {
        o.receiveShadow = true
        if (o.parent?.name === 'Landmarks') o.castShadow = true
      }
    })
  }
  private *ground() {
    const { road: r, group } = this
    const tex = roadTexture()
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    const film = (this.filmMap = new T.DataTexture(
      new Uint8Array(r.film.cleared.length),
      r.film.width,
      r.n,
      T.RedFormat,
    ))
    film.wrapT = T.RepeatWrapping
    film.magFilter = film.minFilter = T.LinearFilter
    film.channel = 1
    this.roadMats = pavement.map((color, i) => {
      const m = mat(color, i === 7 ? 0.55 : 0.05, i === 7 ? 0.17 : i === 5 ? 0.12 : 0.87)
      m.map = tex
      if (i !== 7 && i !== 12) {
        m.roughnessMap = film
        m.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            `
            float film = texture2D(roughnessMap, vRoughnessMapUv).r;
            float roughnessFactor = mix(roughness, 0.155, film);
            diffuseColor.rgb *= mix(vec3(1.), vec3(0.43, 0.56, 0.69), film);
          `,
          )
        }
      }
      return m
    })
    // Two crossing, luminous wave fronts on the submerged pavement.
    const caustics = causticTexture()
    caustics.wrapS = caustics.wrapT = T.RepeatWrapping
    const bed = this.roadMats[12]
    bed.emissiveMap = caustics
    bed.emissive.set(0x44bac9)
    bed.emissiveIntensity = 0.26
    yield* buildRoad(group, r, this.roadMats, this.lamps, this.gate, this.tunnelLights)
  }
  private *coast(field?: HeightField) {
    const { group, road: r } = this,
      random = rng(7753)
    const decor = new T.Group()
    this.sea = waterSurface(r.id)
    group.add(decor, this.sea)
    this.sea.material.uniforms.depthAtlas.value = yield* terrain(group, r, this.quality, this.compact, field)
    decor.name = 'Landmarks'
    if (r.id !== 0) return
    const rocks = [mat(0x54534f), mat(0x62615b), mat(0x767166)]
    const white = mat(0xd5d4ca),
      red = mat(0xa74330),
      dark = mat(0x232a2c)
    const island = (x: number, z: number, size: number) => {
      for (let i = 0; i < 17; i++) {
        const rock = add(
          decor,
          rockGeometry(i * 7),
          rocks[i % 3],
          x + (random() - 0.5) * size * 1.6,
          -1,
          z + (random() - 0.5) * size * 1.6,
        )
        rock.scale.set(size * 0.64, 3 + random() * size * 0.285, size * 0.54)
        rock.rotation.y = random() * tau
      }
    }
    island(-49, -64, 22)
    const tower = (x: number, z: number) => {
      for (let i = 0; i < 5; i++)
        cyl(decor, i % 2 ? red : white, x, 5 + i * 3, z, 2.31 - i * 0.19, 2.5 - i * 0.19, 3.02)
      cyl(decor, dark, x, 18.52, z, 2.33, 2.21, 0.34)
      cyl(decor, this.lamps, x, 19.63, z, 1.22, 1.22, 2.07)
      cyl(decor, red, x, 21.4, z, 0.1, 1.86, 1.57)
      cyl(decor, dark, x, 22.62, z, 0.06, 0.06, 1.6)
      for (let i = 0; i < 12; i++)
        cyl(
          decor,
          dark,
          x + Math.cos((i * tau) / 12) * 1.27,
          19.64,
          z + Math.sin((i * tau) / 12) * 1.27,
          0.057,
          0.057,
          2.11,
          6,
        )
      box(decor, white, x - 4, 5.9, z + 1, 6, 4, 4)
      box(decor, red, x - 4, 8, z + 1, 6.5, 0.6, 4.5)
    }
    tower(-49, -64)
    for (let i = 0; i < 5; i++) {
      yield
      const x = -142 - i * 33,
        z = -29 + i * 34,
        h = 26 + random() * 19
      island(x, z, 13)
      cyl(decor, white, x, h / 2, z, 0.44, 1.04, h)
      const rotor = new T.Group()
      rotor.position.set(x, h, z + 1.36)
      rotor.rotation.y = 1.13
      for (let j = 0; j < 3; j++) {
        const a = (j * tau) / 3
        const blade = cyl(rotor, white, Math.sin(a) * 9, Math.cos(a) * 9, 0, 0.066, 0.74, 18, 6)
        blade.rotation.z = -a
      }
      batch(rotor)
      group.add(rotor)
      this.blades.push(rotor)
    }
    yield* batchSteps(decor)
  }
  private *signs() {
    const r = this.road,
      group = new T.Group()
    this.group.add(group)
    const dark = mat(0x192333),
      orange = lit(0xff6527),
      white = lit(0xf7f6ed),
      mint = lit(0x33f4fa)
    const boards = [
      'START   /   CRUISE HORIZON',
      '01    /    SECTOR',
      '02    /    SECTOR',
      'FINISH    /    RALLY',
    ]
    const locations = [0, r.length / 3, (r.length * 2) / 3, r.length * 0.84]
    for (let j = 0; j < locations.length; j++) {
      if (j === 3) continue
      if (r.section(locations[j]) && j > 0) continue
      const s = locations[j],
        p = r.at(s)
      const map = canvasTex(1024, 96, (c) => {
        c.fillStyle = '#162132'
        c.fillRect(0, 0, 1024, 96)
        c.fillStyle = '#ff6527'
        for (let i = 0; i < 3; i++)
          for (const edge of [0, 847]) {
            c.beginPath()
            c.moveTo(edge + i * 48, 96)
            c.lineTo(edge + i * 48 + 60, 0)
            c.lineTo(edge + i * 48 + 90, 0)
            c.lineTo(edge + i * 48 + 30, 96)
            c.fill()
          }
        c.font = 'italic 900 47px Arial'
        c.fillStyle = 'white'
        c.textAlign = 'center'
        c.fillText(boards[j], 512, 65)
      })
      for (const side of [-1, 1]) {
        const pt = r.at(s, side * (r.width + 2.35))
        box(group, dark, pt.x, p.y + 2.82, pt.z, 0.36, 5.78, 0.36)
        box(group, orange, pt.x, p.y + 2.3, pt.z, 0.39, 0.51, 0.39)
      }
      const gantry = add(
        group,
        new T.BoxGeometry(2 * r.width + 5, 1.41, 0.29),
        new T.MeshBasicMaterial({ map }),
        p.x,
        p.y + 6,
        p.z,
      )
      gantry.rotation.y = -p.h
    }
    for (let s = 6; s < r.length; s += 12) {
      if ((s - 6) % 384 === 0) yield
      const p = r.at(s),
        turn = Math.sin(r.at(s + 21).h - p.h)
      for (const side of [-1, 1]) {
        if (r.section(s)?.j.side === side || p.y < 0 || r.inTunnel(s, 'main')) continue
        const q = r.at(s, side * (r.width + 2.12), 'main')
        box(group, dark, q.x, q.y + 0.79, q.z, 0.115, 1.65, 0.115)
        box(group, r.id === 4 ? mint : orange, q.x, q.y + 1.51, q.z, 0.135, 0.4, 0.135)
        if (turn * side < -0.256) {
          const panel = box(group, dark, q.x, q.y + 1.46, q.z, 1.39, 1.23, 0.105)
          panel.rotation.y = -p.h + 0.42 * side
          for (const j of [-1, 1]) {
            const beam = box(group, white, q.x, q.y + 1.46 + 0.205 * j, q.z, 0.765, 0.195, 0.134)
            beam.rotation.set(0, panel.rotation.y, j * side * 0.61, 'YXZ')
          }
        }
      }
    }
    yield* batchSteps(group)
  }
  attach(road: Course) {
    this.road = road
    // A restart can have the same revision and a different set of dry lines.
    this.filmRevision = -1
  }
  // One small single-channel map for the whole circuit. No mesh rebuilds
  // and no upload at all while the road is dry.
  private updateFilm() {
    const { film, wet, width } = this.road
    if (this.filmRevision === film.revision && Math.abs(this.filmWet - wet) < 0.005) return
    this.filmRevision = film.revision
    this.filmWet = wet
    const data = this.filmMap.image.data as Uint8Array
    for (let row = 0; row < film.rows; row++) {
      const shelter = this.road.exposure(row * film.step, 0)
      for (let col = 0; col < film.width; col++) {
        const i = row * film.width + col
        const exposure = Math.abs(col - film.width / 2) <= width + 2 ? shelter : 1
        data[i] = Math.round(255 * Math.max(0, wet - film.cleared[i]) * exposure)
      }
    }
    this.filmMap.needsUpdate = true
  }
  light(scene: T.Scene, hour: number, now: number, cameraY = 10, tunnel = false) {
    const night = hour === 3,
      evening = hour === 2 || !hour,
      wet = this.road.cloud
    this.lamps.color.set(this.road.id === 4 ? 0x46edff : 0xffedb3)
    const u = this.sky.material.uniforms
    u.zenith.value.set([0x567d9c, 0x356b98, 0x506986, 0x071324][hour])
    u.horizon.value.set([0xf1d9c2, 0xc4d4df, 0xefc7a7, 0x253751][hour])
    u.sun.value.set(-0.47, night ? 0.52 : evening ? 0.29 : 1.08, -0.89).normalize()
    u.sunset.value = evening ? 1 : 0
    u.night.value = +night
    u.rain.value = wet
    u.clock.value = now
    this.sun.color.set(night ? 0xb0c7ff : evening ? 0xffd7a4 : 0xfff6e6)
    this.sun.intensity = (night ? 0.65 : 2.48) * (1 - wet * 0.73)
    this.ambient.intensity = night ? 0.57 : 1.15 - wet * 0.24
    scene.environmentIntensity = night ? 0.39 : 0.76 - wet * 0.24
    const fog = scene.fog as T.FogExp2
    fog.color.copy(u.horizon.value).lerp(new T.Color(0x9aadb8), wet * 0.76)
    fog.density = 0.00165 + this.road.fog * 0.011
    for (const [i, b] of this.blades.entries()) b.rotation.z = now * 0.39 + i
    this.gate.visible = !this.road.cutOpen
    const water = clamp((0.2 - cameraY) / 1.3),
      dusk = this.road.dusk
    const outage = this.road.blackout
    this.tunnelLights.color.set(outage ? 0x10161f : 0xfff0cd)
    if (dusk > 0) {
      u.sunset.value = Math.max(dusk, u.sunset.value)
      u.sun.value.lerp(new V(0.9, 0.12, -0.32), dusk).normalize()
      u.horizon.value.lerp(new T.Color(0xff9252), dusk)
      u.zenith.value.lerp(new T.Color(0x42366e), dusk)
      this.sun.color.lerp(new T.Color(0xff853d), dusk)
      this.sun.intensity *= 1 - 0.56 * dusk
      this.ambient.intensity *= 1 - 0.42 * dusk
      fog.density += dusk * 0.004
      fog.color.lerp(u.horizon.value, dusk)
    }
    // The sky disc, specular highlights and moving shadows share a direction.
    this.sun.position.copy(u.sun.value)
    if (water > 0) {
      fog.color.lerp(new T.Color(0x08697b), water)
      fog.density += water * 0.036
      u.horizon.value.lerp(fog.color, water)
      u.zenith.value.lerp(fog.color, water)
      this.sun.color.lerp(new T.Color(0x64f4ff), water)
      this.ambient.color.lerpColors(new T.Color(0xfffaff), new T.Color(0x77e8ff), water)
      this.ambient.intensity += 0.57 * water
      scene.environmentIntensity *= 1 - water * 0.65
    } else this.ambient.color.set(0xfffaff)
    if (tunnel) {
      this.sun.intensity = outage ? 0.012 : 0.26
      this.ambient.intensity = outage ? 0.13 : 1.52
      scene.environmentIntensity = outage ? 0.045 : 0.34
      fog.color.set(outage ? 0x050a13 : 0x617588)
      fog.density = outage ? 0.018 : 0.005
    }
    const uniforms = this.sea.material.uniforms
    uniforms.time.value = now
    this.roadMats[12].emissiveMap!.offset.set(now * 0.058, now * 0.024)
    uniforms.light.value = night ? 0.36 : 1 - wet * 0.32
    uniforms.sky.value.copy(u.horizon.value)
    uniforms.sun.value.copy(u.sun.value)
    this.updateFilm()
    this.roadMats[1].roughness = 0.53
    this.roadMats[4].color.set(0xe2f0ff).lerp(new T.Color(0xffffff), this.road.snow)
    this.roadMats[7].roughness = 0.24 - this.road.wet * 0.18
  }
}
