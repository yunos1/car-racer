import { clamp, type Action, defaults } from './data'
import { prefs } from './save'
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
export class Input {
  keys = new Set<string>()
  last: boolean[] = []
  pad?: Gamepad
  private focused = true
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
        this.action(a, e)
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => {
      this.focused = false
      this.keys.clear()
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
    return (Object.keys(defaults) as Action[]).find((a) => prefs.keys[a] === code) ?? aliases[code]
  }
  read(): Controls {
    const down = (a: Action) => [...this.keys].some((key) => this.lookup(key) === a)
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
    const bindings: Record<number, Action> = {
      1: 'reset',
      11: 'service',
      12: 'item',
      2: 'flow',
      3: 'cam',
      4: 'down',
      5: 'up',
      9: 'pause',
      8: 'tele',
    }
    if (pad)
      for (const k in bindings) {
        if (b(+k) > 0.5 && !this.last[+k]) this.action(bindings[k])
        this.last[+k] = b(+k) > 0.5
      }
    return {
      nitro: down('nitro') || b(10) > 0.5,
      gas: Math.max(+down('gas'), b(7)),
      brake: Math.max(+down('brake'), b(6)),
      steer: clamp(
        +down('right') - +down('left') + Math.sign(x) * Math.max(0, (Math.abs(x) - 0.07) / 0.93),
        -1,
        1,
      ),
      hand: down('hand') || b(0) > 0.5,
      analog: Math.abs(x) > 0.07,
    }
  }
}
