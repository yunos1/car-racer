import { prefs } from './save'
import { clamp } from './data'
import { surfaces } from './course'
import type { Vehicle } from './vehicle'
export class Sound {
  ctx?: AudioContext
  master!: GainNode
  engine: OscillatorNode[] = []
  tones: GainNode[] = []
  noises: { amp: GainNode; filter: BiquadFilterNode }[] = []
  shift = 0
  ground = -1
  thud = 0
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    if (!window.AudioContext) return
    const c = (this.ctx = new AudioContext())
    this.master = c.createGain()
    this.master.gain.value = 0
    const limiter = c.createDynamicsCompressor()
    this.master.connect(limiter)
    limiter.connect(c.destination)
    for (let i = 0; i < 4; i++) {
      const osc = c.createOscillator(),
        amp = c.createGain()
      osc.type = i === 0 ? 'triangle' : 'sine'
      amp.gain.value = 0
      osc.connect(amp)
      amp.connect(this.master)
      osc.start()
      this.engine.push(osc)
      this.tones.push(amp)
    }
    const buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    for (let i = 0; i < 4; i++) {
      const src = c.createBufferSource(),
        filter = c.createBiquadFilter(),
        amp = c.createGain()
      src.buffer = buf
      src.loop = true
      filter.type = i === 0 ? 'lowpass' : 'bandpass'
      src.connect(filter)
      filter.connect(amp)
      amp.gain.value = 0
      amp.connect(this.master)
      src.start(0, i * 0.53)
      this.noises.push({ amp, filter })
    }
    this.volume()
  }
  volume() {
    if (this.ctx)
      this.master.gain.setTargetAtTime(
        prefs.mute ? 0 : prefs.volume * 0.007,
        this.ctx.currentTime,
        0.028,
      )
  }
  tap(freq = 610, duration = 0.065, vol = 0.12) {
    const c = this.ctx
    if (!c) return
    const osc = c.createOscillator(),
      amp = c.createGain(),
      t = c.currentTime
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, t)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.57, t + duration)
    amp.gain.setValueAtTime(vol, t)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(amp)
    amp.connect(this.master)
    osc.start(t)
    osc.stop(t + duration)
  }
  update(v?: Vehicle) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const fade = (p: AudioParam, value: number, seconds = 0.052) =>
      p.setTargetAtTime(value, t, seconds)
    if (!v) {
      if (this.ground !== -1) {
        for (const a of this.tones) fade(a.gain, 0)
        for (const n of this.noises) fade(n.amp.gain, 0)
        this.ground = -1
      }
      return
    }
    const s = v.surface,
      mat = surfaces[s],
      speed = clamp(v.speed / 35),
      load = v.gas * (v.shift > 0 ? 0.33 : 1)
    const slip = clamp(
      Math.max(...v.wheels.map((w) => Math.abs(w.slip) * 1.7 + Math.abs(w.alpha) * 2)) - 0.15,
    )
    for (let i = 0; i < this.engine.length; i++) {
      const f = v.electric ? 110 + v.rpm * 0.047 : (v.rpm / 60) * (v.car.mass > 1800 ? 1.57 : 2)
      fade(this.engine[i].frequency, f * [1, 2.01, 3.02, 0.51][i], 0.032)
      fade(
        this.tones[i].gain,
        [0.24, 0.076, 0.04, 0.068][i] * (0.27 + load) * (v.electric ? 0.36 * speed : 1),
      )
    }
    const immersed = v.depth > 1
    const amps = [
      speed * (immersed ? 0.085 : 0.21) + (v.nitro ? 0.16 : 0),
      (0.09 + mat.roll * 1.7) * speed + slip * 0.24,
      v.road.sky * 0.147 + mat.water * speed * 1.6,
      slip * speed * 0.22,
    ]
    this.noises.forEach(({ amp, filter }, i) => {
      fade(
        filter.frequency,
        [230 + speed * 520, mat.noise * (0.8 + speed * 0.44), immersed ? 370 : 4100, 1670][i],
      )
      fade(amp.gain, amps[i])
    })
    if (v.gear !== this.shift && !v.electric) this.tap(121, 0.09, 0.11)
    if ([7, 12, 13].includes(s) && s !== this.ground) this.tap(236, 0.3, 0.23)
    if ((v.impact || Math.abs(v.wheels[0].vel) > 0.27) && t > this.thud) {
      this.tap(95, 0.16, 0.16)
      this.thud = t + 0.19
    }
    this.shift = v.gear
    this.ground = s
  }
}
