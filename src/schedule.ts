import type { Patch } from './course'
import type { EventId, Incident } from './events'

// Bump this when the planner, terrain or forecast changes incompatibly.
export const eventVersion = 1
export type Conditions = {
  map: number
  reverse: boolean
  mode: number
  weather: number
  level: number
  hour: number
}
export const legacyKey = (c: Conditions) =>
  [c.map, +c.reverse, c.mode, c.weather, c.level].join('.')
export const conditionsKey = (c: Conditions) => legacyKey(c) + '.' + c.hour + '.v' + eventVersion
export const rankedKey = (c: Conditions, seed: number) => conditionsKey(c) + '.' + seed
export const seedLabel = (seed: number) => '#' + seed.toString(16).padStart(8, '0')
export const isSeed = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff
export const freshSeed = () => Date.now() >>> 0

export type Result = {
  name: string
  time: number
  medal: string
  score?: number
  seed?: number
  eventVersion?: number
}
type ScheduledEvent = {
  id: EventId
  start: number
  end: number
  side: number
  patches: Patch[]
}
export type Change = { time: number; distance: number; id: number }
export type Recording = {
  key: string
  eventVersion: number
  seed: number
  car: number
  time: number
  frames: number[][]
  events: ScheduledEvent[]
  weather: Change[]
  tires: Change[]
  sectors: number[]
}
export const schedule = (list: Incident[]): ScheduledEvent[] =>
  list.map(({ id, start, end, side, patches }) => ({ id, start, end, side, patches }))

