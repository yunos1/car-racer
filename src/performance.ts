// Use sustained frame time rather than a single stall. Two slow windows
// step down, six fast ones step back up. Ignore startup and background tabs.
export class FrameBudget {
  level = 0
  private elapsed = 0
  private frames = 0
  private streak = 0
  sample(dt: number) {
    if (!(dt > 0 && dt <= 0.25)) return false
    this.frames++
    this.elapsed += dt
    if (this.elapsed < 2) return false
    const fps = this.frames / this.elapsed
    this.frames = this.elapsed = 0
    this.streak = fps < 38 ? Math.min(0, this.streak) - 1 :
      fps > 54 ? Math.max(0, this.streak) + 1 : 0
    if (this.streak <= -2 && this.level < 2) this.level++
    else if (this.streak >= 6 && this.level > 0) this.level--
    else return false
    this.streak = 0
    return true
  }
}

