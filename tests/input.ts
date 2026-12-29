import assert from 'node:assert/strict'
import { Input } from '../src/input'
import { reservedKey } from '../src/profile'

const win = new EventTarget()
const buttons = Array.from({ length: 16 }, () => ({ value: 0 }))
const gamepad = { buttons, index: 0, id: 'pad-a', connected: true, axes: [0.6] }
let pads: (typeof gamepad | null)[] = [null, gamepad]
let denied = false
Object.assign(globalThis, { window: win, HTMLInputElement: class {}, HTMLSelectElement: class {} })
Object.defineProperty(globalThis, 'navigator', { value: {
  getGamepads: () => {
    if (denied) throw new Error('unavailable')
    return pads
  },
}, configurable: true })
const actions: string[] = []
const changes: boolean[] = []
const input = new Input(a => actions.push(a), connected => changes.push(connected))
buttons[3].value = 1
buttons[7].value = 0.8
assert.equal(input.read().gas, 0.8)
assert(input.read().steer > 0)
assert.deepEqual(actions, ['cam'])
assert.deepEqual(changes, [true])
pads = [null]
assert.equal(input.read().gas, 0)
assert.equal(input.last.length, 0)
assert.equal(input.pad, undefined)
input.read()
pads = [gamepad]
input.read()
input.read()
assert.deepEqual(actions, ['cam', 'cam'])
assert.deepEqual(changes, [true, false, true])

// A disconnect event can arrive between two polls. Ignore a second pad's event.
const disconnect = (index: number) => win.dispatchEvent(
  Object.assign(new Event('gamepaddisconnected'), { gamepad: { index } }),
)
disconnect(2)
input.read()
assert.equal(actions.length, 2)
disconnect(0)
assert.equal(input.last.length, 0)
input.read()
assert.equal(actions.length, 3)
pads = [{ ...gamepad, id: 'pad-b' }]
input.read()
assert.equal(actions.length, 4)
input.keys.add('KeyW')
win.dispatchEvent(new Event('blur'))
assert.equal(input.keys.size, 0)
for (let i = 0; i < 3; i++) assert.equal(input.read().gas, 0)
assert.equal(actions.length, 4)
assert.equal(input.last.length, 0)
win.dispatchEvent(new Event('focus'))
input.read()
input.read()
assert.equal(actions.length, 5)
pads = [{ ...gamepad, connected: false }]
assert.equal(input.read().gas, 0)
denied = true
input.keys.add('KeyW')
assert.equal(input.read().gas, 1)
assert.equal(input.last.length, 0)
for (const code of ['MetaLeft', 'F5', 'Tab', 'ControlRight']) assert(reservedKey(code))
assert(!reservedKey('ShiftLeft'))
const send = (type: string, code: string, time: number) => {
  const e = Object.assign(new Event(type), { code })
  Object.defineProperty(e, 'timeStamp', { value: time })
  win.dispatchEvent(e)
}
send('keydown', 'ArrowLeft', 10)
send('keyup', 'ArrowLeft', 60)
const controls = input.read()
assert.deepEqual(Array.from({ length: 8 }, () => input.forTick(controls).steer),
  [-1, -1, -1, -1, -1, -1, 0, 0])
send('keydown', 'KeyD', 80)
assert.equal(input.forTick(input.read()).steer, 1)
send('keyup', 'KeyD', 120)
assert.equal(input.forTick(input.read()).steer, 0)
send('keydown', 'ArrowRight', 140)
send('keyup', 'ArrowRight', 168)
win.dispatchEvent(new Event('blur'))
win.dispatchEvent(new Event('focus'))
assert.equal(input.forTick(input.read()).steer, 0)
console.log('Gamepad unplug, held-button reconnect, device swap, blur, keyboard fallback OK')
