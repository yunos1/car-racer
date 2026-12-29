import { clamp, lerp, wrap } from './data'

// One metre across, one road segment along. Lateral position is relative to
// the original spine, so a cut, a bridge and the main road cannot share ruts.
// Store water removed by traffic, separate from the ambient water balance.
export class WaterFilm {
  readonly width = 112
  readonly cleared: Float32Array
  private active = new Set<number>()
  private elapsed = 0
  private refill = 0
  revision = 0
  constructor(
    public rows: number,
    public step: number,
  ) {
    this.cleared = new Float32Array(this.width * rows)
  }
  update(wet: number, rain: number, dt: number) {
    if (!this.active.size) return
    this.elapsed += dt
    this.refill += dt * (0.001 + 0.072 * rain)
    if (this.elapsed < 0.2 && wet > 0) return
    for (const i of this.active) {
      const amount = Math.min(wet, this.cleared[i] - this.refill)
      this.cleared[i] = amount > 0 ? amount : 0
      if (amount <= 0) this.active.delete(i)
    }
    this.elapsed = this.refill = 0
    this.revision++
  }
  private drain(index: number, amount: number, wet: number) {
    if (amount <= 0) return
    this.cleared[index] = Math.min(wet, this.cleared[index] + amount)
    this.active.add(index)
  }
  // Bilinear deposition and sampling, including across the finish line.
  // Travel is measured in metres, so stopped cars never dry the road.
  sample(s: number, d: number, wet: number, travel = 0) {
    if (!wet) return 0
    const x = clamp(d + this.width / 2, 0, this.width - 1.001)
    const y = wrap(s / this.step, this.rows)
    const row = Math.floor(y)
    const a = row * this.width + Math.floor(x)
    const b = (a + this.width) % this.cleared.length
    const u = x - Math.floor(x),
      v = y - row,
      grid = this.cleared
    const dry = lerp(lerp(grid[a], grid[a + 1], u), lerp(grid[b], grid[b + 1], u), v)
    if (travel > 0) {
      const amount = (0.115 * travel) / this.step
      this.drain(a, amount * (1 - u) * (1 - v), wet)
      this.drain(a + 1, amount * u * (1 - v), wet)
      this.drain(b, amount * (1 - u) * v, wet)
      this.drain(b + 1, amount * u * v, wet)
    }
    return Math.max(0, wet - dry)
  }
}
