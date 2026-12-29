import { clamp, type Action, defaults } from './data'
import { prefs } from './save'
import { dt } from './motion'
export type Controls = {
  gas: number
  brake: number
  steer: number
  hand: boolean
  analog?: boolean
  nitro?: boolean
}
const aliases: Record<string, Action> = {
  ArrowUp: 'gas',
  ArrowDown: 'brake',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}
const actions = Object.keys(defaults) as Action[]
const bindings: Record<number, Action> = {
  1: 'reset', 11: 'service', 12: 'item', 2: 'flow', 3: 'cam',
  4: 'down', 5: 'up', 9: 'pause', 8: 'tele',
}
export class Input {
  keys = new Set<string>()
  last: boolean[] = []
  pad?: Gamepad
  private focused = true
  private pressed?: { code: string; at: number; direction: number }
  private tapTicks = 0
  clearSteering() {
    this.pressed = undefined
    this.tapTicks = 0
  }
  // A quick tap may start and finish between two renders. Replay only its
  // measured duration (at most 100 ms), never an entire slow frame.
  forTick(controls: Controls): Controls {
    this.pressed = undefined
    if (!this.tapTicks) return controls
    if (controls.steer) {
      this.tapTicks = 0
      return controls
    }
    const steer = Math.sign(this.tapTicks)
    this.tapTicks -= steer
    return { ...controls, steer }
  }
  private resetPad() {
    this.last = []
    this.pad = undefined
  }
  constructor(
    public action: (a: Action, e?: KeyboardEvent) => void,
    private onPad?: (connected: boolean) => void,
  ) {
    window.addEventListener('keydown', (e) => {
      if (
        !this.focused ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.defaultPrevented
      )
        return
      if (e.repeat) return
      const a = this.lookup(e.code)
      if (a) {
        e.preventDefault()
        this.keys.add(e.code)
        if (a === 'left' || a === 'right') {
          this.tapTicks = 0
          this.pressed = { code: e.code, at: e.timeStamp, direction: a === 'right' ? 1 : -1 }
        }
        this.action(a, e)
      }
    })
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code)
      if (this.pressed?.code === e.code) {
        const ticks = Math.round((e.timeStamp - this.pressed.at) / (1000 * dt))
        this.tapTicks = this.pressed.direction * clamp(ticks, 1, 12)
        this.pressed = undefined
      }
    })
    window.addEventListener('blur', () => {
      this.focused = false
      this.keys.clear()
      this.clearSteering()
      this.resetPad()
    })
    window.addEventListener('focus', () => {
      this.focused = true
    })
    window.addEventListener('gamepaddisconnected', (event) => {
      if (this.pad && (!event.gamepad || this.pad.index === event.gamepad.index)) {
        this.resetPad()
        this.onPad?.(false)
      }
    })
  }
  lookup(code: string) {
    return actions.find((a) => prefs.keys[a] === code) ?? aliases[code]
  }
  read(): Controls {
    const down = (a: Action) => {
      if (this.keys.has(prefs.keys[a])) return true
      for (const code of this.keys) if (aliases[code] === a && this.lookup(code) === a) return true
      return false
    }
    if (!this.focused) return { gas: 0, brake: 0, steer: 0, hand: false }
    let pad: Gamepad | undefined
    try {
      pad = navigator.getGamepads?.().find((g): g is Gamepad => !!g && g.connected !== false)
    } catch {
      // Gamepad access may be unavailable in an embedded browser.
    }
    if (!pad || !this.pad || pad.index !== this.pad.index || pad.id !== this.pad.id) {
      if (pad || this.pad) this.onPad?.(!!pad)
      if (this.pad || this.last.length) this.resetPad()
    }
    this.pad = pad
    const b = (i: number) => pad?.buttons[i]?.value || 0
    const x = pad?.axes[0] || 0
    if (pad)
      for (const k in bindings) {
        if (b(+k) > 0.5 && !this.last[+k]) this.action(bindings[k])
        this.last[+k] = b(+k) > 0.5
      }
    const left = down('left'), right = down('right')
    const analog = !left && !right && Math.abs(x) > 0.07
    return {
      nitro: down('nitro') || b(10) > 0.5,
      gas: Math.max(+down('gas'), b(7)),
      brake: Math.max(+down('brake'), b(6)),
      steer: analog ? Math.sign(x) * clamp((Math.abs(x) - 0.07) / 0.93) : +right - +left,
      hand: down('hand') || b(0) > 0.5,
      analog,
    }
  }
}
