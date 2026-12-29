import {
  settings,
  cars,
  defaultTune,
  parts,
  liveryXP,
  maps,
  raceModes,
  clock,
  MODE_DRIFT,
  MODE_CLOCK,
  MODE_KNOCKOUT,
  MODE_STUNT,
  MODE_ITEMS,
  MODE_CARGO,
  MODE_STORM,
  MODE_DUEL,
  MODE_ESCAPE,
  championshipPaint,
  type Tune,
} from './data'
import {
  compareResults, decodeProfile, object, validRecording, type Profile,
} from './profile'
import {
  conditionsKey, eventVersion, freshSeed, rankedKey, type Recording, type Result,
} from './schedule'

export type RecordTime = Result
export type ProfileEnvelope = {
  format: 'cruise-horizon-profile'
  version: 2
  exportedAt: string
  save: Profile
  ghosts: Record<string, Recording>
}
export function recordLabel(mode: number, result: Pick<RecordTime, 'score' | 'time'>) {
  if (mode === MODE_ESCAPE) return (result.score ? '甩脱' : '冲线') + ' · ' + clock(result.time)
  if (mode === MODE_CARGO) return result.score + '% · ' + clock(result.time)
  if (mode === MODE_DUEL) return '2 : ' + (2 - (result.score ?? 0)) + ' · ' + clock(result.time)
  if (mode === MODE_ITEMS) return 'P' + (5 - (result.score ?? 0)) + ' · ' + clock(result.time)
  if (mode === MODE_DRIFT || mode === MODE_STUNT) return result.score + ' 分'
  if (mode === MODE_CLOCK || mode === MODE_KNOCKOUT || mode === MODE_STORM)
    return result.score + ' m'
  return clock(result.time)
}
const slot = 'cruise-horizon.v1'
const backup = slot + '.backup'
const ghostSlot = (key: string) => slot + '.ghost.terrain.' + key
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
function full() {
  if (typeof document !== 'undefined') document.body.dataset.full = '1'
}
function complete(raw: unknown): raw is Record<string, unknown> {
  return object(raw) && object(raw.configs) && object(raw.board)
}
function load() {
  const primary = read(slot)
  if (complete(primary)) return decodeProfile(primary)
  const fallback = read(backup)
  if (complete(fallback)) return decodeProfile(fallback)
  return decodeProfile(object(primary) ? primary : {})
}
export const save = load()
export const prefs = save.prefs

function persist(next: Profile) {
  const data = JSON.stringify(next)
  const old = localStorage.getItem(slot)
  if (old === data) return
  // The profile is atomic. A failed quota write must not displace the
  // previous save. A recovery copy is optional when space is limited.
  localStorage.setItem(slot, data)
  if (old) {
    try {
      if (complete(JSON.parse(old))) localStorage.setItem(backup, old)
    } catch {
      // Preserve the previous working backup on corruption or quota errors.
    }
  }
}
export function commit() {
  try {
    persist(save)
    return true
  } catch {
    full()
    return false
  }
}
export function exportProfile() {
  const ghosts: Record<string, Recording> = {}
  for (const key of Object.keys(save.board)) {
    if (save.board[key][0]?.eventVersion !== eventVersion || key.split('.')[2] !== '0') continue
    const replay = loadGhost(key)
    if (replay) ghosts[key] = replay
  }
  const envelope: ProfileEnvelope = {
    format: 'cruise-horizon-profile', version: 2, exportedAt: new Date().toISOString(),
    save, ghosts,
  }
  return JSON.stringify(envelope)
}
export function importProfile(input: unknown) {
  const previous = new Map<string, string | null>()
  try {
    const value: unknown = typeof input === 'string' ? JSON.parse(input) : input
    if (!object(value)) return false
    const wrapped = 'save' in value || 'format' in value || 'version' in value
    if (wrapped && (value.format !== 'cruise-horizon-profile' ||
        (value.version !== 1 && value.version !== 2))) return false
    const raw = wrapped ? value.save : value
    if (!complete(raw) || (raw.xp !== undefined &&
        (typeof raw.xp !== 'number' || !Number.isSafeInteger(raw.xp) || raw.xp < 0))) return false
    const next = decodeProfile(raw)
    const ghosts = value.version === 2 ? value.ghosts : {}
    if (!object(ghosts)) return false
    for (const [key, recording] of Object.entries(ghosts)) {
      if (key.split('.')[2] !== '0' || !validRecording(recording, key, next.board[key]?.[0]))
        return false
    }
    // Validate everything before the first write. Roll back satellite
    // records if storage fills up before the main profile can be committed.
    for (const [key, recording] of Object.entries(ghosts)) {
      const name = ghostSlot(key)
      previous.set(name, localStorage.getItem(name))
      localStorage.setItem(name, JSON.stringify(recording))
    }
    persist(next)
    Object.assign(prefs, next.prefs)
    Object.assign(save, next, { prefs })
    normalize()
    return true
  } catch (error) {
    for (const [name, old] of previous) {
      try {
        if (old === null) localStorage.removeItem(name)
        else localStorage.setItem(name, old)
      } catch {
        full()
      }
    }
    if (!(error instanceof SyntaxError)) full()
    return false
  }
}
export function eventSeed() {
  return (save.seeds[conditionsKey(save)] ??= freshSeed())
}
export function selectSeed(seed: number) {
  const current = eventSeed()
  let next = seed === -1 ? freshSeed() : seed
  if (seed === -1 && next === current) next = (current + 1) >>> 0
  save.seeds[conditionsKey(save)] = next >>> 0
}
export function seedOptions() {
  const prefix = conditionsKey(save) + '.'
  const seeds = new Set([eventSeed()])
  for (const key of Object.keys(save.board)) {
    if (key.startsWith(prefix)) seeds.add(+key.slice(prefix.length))
  }
  return [...seeds]
}
export const trackKey = (seed = eventSeed()) => rankedKey(save, seed)
export function submit(result: Result, key = trackKey(), seed = eventSeed()) {
  const list = (save.board[key] ??= [])
  const entry = { ...result, seed, eventVersion }
  list.push(entry)
  list.sort(compareResults)
  list.splice(10)
  return list[0] === entry
}
export function loadGhost(key = trackKey()) {
  const data = read(ghostSlot(key))
  return validRecording(data, key, save.board[key]?.[0]) ? data : undefined
}
export function storeGhost(data: Recording) {
  if (!validRecording(data, data.key, save.board[data.key]?.[0])) return false
  try {
    localStorage.setItem(ghostSlot(data.key), JSON.stringify(data))
    return true
  } catch {
    full()
    return false
  }
}
export const ghost = () => loadGhost()?.frames ?? []
export const available = (i: number) => prefs.demo || save.xp >= cars[i].xp
export function tune(i = save.car, map = save.map) {
  return (save.configs[i + '-' + map] ??= defaultTune(cars[i]))
}
export function normalize() {
  if (!maps[save.map]) save.map = 0
  if (!raceModes.includes(save.mode)) save.mode = 0
  if (!(save.level >= 0 && save.level < 3)) save.level = 1
  for (const a of Object.keys(settings.keys) as (keyof typeof settings.keys)[]) {
    if (!/^[A-Za-z0-9]{1,28}$/.test(prefs.keys[a])) prefs.keys[a] = settings.keys[a]
  }
  if (!maps[save.map].weathers.includes(save.weather)) save.weather = maps[save.map].weathers[0]
  if (!cars[save.car] || !available(save.car)) save.car = 0
  normalizeTune(tune())
}
export function normalizeTune(t: Tune) {
  if (prefs.demo) return t
  const gates = {
    paint: liveryXP,
    tire: parts,
    rim: [0, 120, 320],
    light: [0, 120, 250],
    sticker: [0, 100, 260],
  }
  for (const k of Object.keys(gates) as (keyof typeof gates)[]) {
    if (k === 'paint' && save.championships && t.paint === championshipPaint) continue
    if (gates[k][t[k]] == null || gates[k][t[k]] > save.xp) t[k] = defaultTune(cars[save.car])[k]
  }
  return t
}
