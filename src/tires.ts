import { clamp, lerp } from './data'

export const SOFT = 0,
  MEDIUM = 1,
  HARD = 2,
  INTER = 3,
  WET = 4
export const compounds = [
  {
    name: '软胎',
    code: 'S',
    color: '#ff746a',
    hint: '干地冲刺 · 高抓地，磨损快',
    life: 2300,
    dry: 1.095,
    damp: 0.81,
    wet: 0.47,
  },
  {
    name: '中性胎',
    code: 'M',
    color: '#ffcf51',
    hint: '干地均衡 · 适合中距离',
    life: 5300,
    dry: 1,
    damp: 0.83,
    wet: 0.52,
  },
  {
    name: '硬胎',
    code: 'H',
    color: '#eff4ff',
    hint: '长距离 · 耐磨，抓地稍低',
    life: 9400,
    dry: 0.947,
    damp: 0.79,
    wet: 0.51,
  },
  {
    name: '半雨胎',
    code: 'I',
    color: '#60e6a1',
    hint: '潮湿过渡 · 小雨与雨后',
    life: 4700,
    dry: 0.865,
    damp: 0.98,
    wet: 0.72,
  },
  {
    name: '全雨胎',
    code: 'W',
    color: '#5cbaff',
    hint: '暴雨积水 · 干地磨损很快',
    life: 5100,
    dry: 0.765,
    damp: 0.87,
    wet: 0.925,
  },
]
export const PIT_SECONDS = 3
export const isCompound = (id: number) => Number.isInteger(id) && id >= SOFT && id <= WET

// Garage tread controls the terrain response. The race compound separately
// affects rubber adhesion, water displacement and the condition of the set.
export function gripFactor(id: number, wear: number, water: number, speed: number, base = 0) {
  const c = compounds[id]
  const grip =
    water < 0.44 ? lerp(c.dry, c.damp, water / 0.44) : lerp(c.damp, c.wet, (water - 0.44) / 0.56)
  // Water crossings, ice and loose ground already have a low friction cap.
  const sensitivity =
    base === 0 || base === 10 || base === 11 ? 1 : base === 1 || base === 13 ? 0.72 : 0.48
  const aquaplane =
    clamp((water - 0.57) / 0.43) *
    clamp((speed - 15) / 25) *
    (id === WET ? 0.036 : id === INTER ? 0.105 : 0.215)
  const worn = 1 - 0.09 * wear - 0.28 * clamp((wear - 0.56) / 0.44) ** 2
  return (1 + (grip - 1) * sensitivity) * (1 - aquaplane) * worn
}

export function wearRate(id: number, water: number, base = 0) {
  const heat =
    id === WET
      ? 1 + 2.9 * clamp(1 - water / 0.66)
      : id === INTER
        ? 1 + 1.65 * clamp(1 - water / 0.34)
        : 1 - 0.23 * water
  const abrasion =
    base === 2 || base === 8
      ? 1.38
      : base === 4 || base === 5 || base === 7 || base === 12
        ? 0.72
        : 1
  return (heat * abrasion) / compounds[id].life
}

export class Tires {
  wear = 0
  constructor(public compound = MEDIUM) {}
  fit(id: number) {
    this.compound = id
    this.wear = 0
  }
  get spec() {
    return compounds[this.compound]
  }
  grip(water: number, speed: number, base: number) {
    return gripFactor(this.compound, this.wear, water, speed, base)
  }
  scrub(meters: number, water: number, base: number, stress: number) {
    this.wear = clamp(this.wear + meters * stress * wearRate(this.compound, water, base))
  }
}

// Count a stop in live race time, never as a second penalty. The checkpoint
// index only increases, even after reversing over a line or resetting the car.
export class PitStop {
  queued?: number
  waitingGreen = false
  remaining = 0
  stops = 0
  lastGate = 0
  released = 0
  get active() {
    return this.remaining > 0
  }
  enter(gate: number) {
    if (this.active || this.queued === undefined || gate < this.lastGate) return
    this.waitingGreen = false
    this.lastGate = gate
    this.remaining = PIT_SECONDS
  }
  tick(dt: number, tires: Tires) {
    this.released = Math.max(0, this.released - dt)
    if (!this.active) return false
    this.remaining -= dt
    if (this.remaining < 1e-8) {
      tires.fit(this.queued!)
      this.queued = undefined
      this.remaining = 0
      this.released = 0.75
      this.stops++
    }
    return true
  }
}

// Compare predicted time on the current set against a fresh set. Re-evaluate
// at each checkpoint. The fixed cost makes staying out worthwhile near home.
export function strategy(
  water: number[],
  meters: number,
  pace: number,
  current: Tires,
  bias = 1,
  nextGate = Infinity,
) {
  const horizon = Math.min(water.length - 1, Math.ceil(meters / pace))
  const split = Math.min(horizon, Math.ceil(nextGate / pace))
  const cost = (id: number, wear: number, start = 0, end = horizon) => {
    let seconds = 0
    for (let i = start; i < end; i++) {
      const dt = Math.min(1, meters / pace - i)
      const grip = gripFactor(id, wear, water[i], pace)
      seconds += dt / grip ** 0.63
      wear = Math.min(1, wear + dt * pace * 1.21 * bias * wearRate(id, water[i]))
    }
    return seconds
  }
  // Compare staying out, changing now, and running one more sector before
  // fitting a fresh set. This prevents fitting wets a whole sector early.
  const later =
    split < horizon
      ? PIT_SECONDS + Math.min(...compounds.map((_, id) => cost(id, 0, split)))
      : Infinity
  const stint = (id: number, wear: number) =>
    Math.min(cost(id, wear), cost(id, wear, 0, split) + later)
  const times = compounds.map((_, id) => stint(id, 0))
  const best = Math.min(...times)
  const gain = stint(current.compound, current.wear) - best - PIT_SECONDS
  return { id: times.indexOf(best), gain, change: gain > 0.32 }
}

export function startCompound(wet: number, meters: number) {
  if (wet >= 0.69) return WET
  if (wet >= 0.23) return INTER
  return meters > 4200 ? HARD : meters > 1750 ? MEDIUM : SOFT
}
