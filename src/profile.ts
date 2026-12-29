import {
  cars, maps, defaultTune, settings, defaults, hours, views, raceModes, weather,
  type Action, type Tune, type Settings,
} from './data'
import { eventNames, eventVersion, isSeed, type Result, type Recording, type Change } from './schedule'
import { compounds } from './tires'

export type Standing = { order: number[]; dnf: boolean }
export type Season = { level: number; results: Standing[]; seeds?: (number | null)[] }

export function validSeason(season?: Season) {
  return (
    !!season &&
    [0, 1, 2].includes(season.level) &&
    Array.isArray(season.results) &&
    season.results.length <= maps.length &&
    season.results.every(
      (r) =>
        r &&
        typeof r.dnf === 'boolean' &&
        Array.isArray(r.order) &&
        r.order.length === 4 &&
        [0, 1, 2, 3].every((id) => r.order.includes(id)),
    )
  )
}

export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
const integer = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
const amount = (n: unknown) => integer(n, 0, Number.MAX_SAFE_INTEGER) ? n : 0
const range = (n: unknown, min: number, max: number, fallback: number) =>
  integer(n, min, max) ? n : fallback
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const validText = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 50 && !/[<>&"']/.test(s)

export const reservedKey = (code: string) =>
  /^(?:Meta|Alt|Control|OS)(Left|Right)$|^F(?:[1-9]|1[0-9]|2[0-4])$|^(?:Tab|CapsLock|ContextMenu|PrintScreen|Unidentified)$/.test(code)

function preferences(raw: unknown): Settings {
  const source = object(raw) ? raw : {}
  const p = { ...settings, keys: { ...defaults } }
  for (const id of Object.keys(settings) as (keyof Settings)[]) {
    if (typeof settings[id] === 'boolean' && typeof source[id] === 'boolean')
      Object.assign(p, { [id]: source[id] })
  }
  const ranges = {
    quality: [0, 2], view: [0, views.length - 1], volume: [0, 100], brightness: [65, 135],
    cockpit: [55, 75], chase: [55, 85], shake: [0, 100], motion: [0, 100],
    sensitivity: [50, 155], scale: [80, 120],
  }
  for (const id of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const [min, max] = ranges[id]
    p[id] = range(source[id], min, max, settings[id])
  }
  // Keep existing assignments first. In particular, old profiles may use B
  // or F for something else before the item and strategy actions existed.
  const keys = object(source.keys) ? source.keys : {}
  const occupied = new Set<string>()
  const missing: Action[] = []
  for (const id of Object.keys(defaults) as Action[]) {
    const code = keys[id]
    if (typeof code === 'string' && /^[A-Za-z0-9]{1,28}$/.test(code) &&
        !reservedKey(code) && !occupied.has(code)) {
      occupied.add(code)
      p.keys[id] = code
    } else missing.push(id)
  }
  for (const id of missing) {
    const code = [defaults[id], ...'GVHJKNLUIOXYABCDEFMPQRSTWZ'.split('').map(s => 'Key' + s)]
      .find(code => !occupied.has(code) && (code === defaults[id] || !Object.values(defaults).includes(code))) ??
      Object.values(defaults).find(code => !occupied.has(code))!
    occupied.add(code)
    p.keys[id] = code
  }
  return p
}

function configs(raw: unknown) {
  const result: Record<string, Tune> = {}
  const bounds = {
    tire: [0, 4], height: [-5, 9], spring: [0, 100], damping: [0, 100], brake: [46, 76],
    ratio: [83, 121], aero: [0, 100], abs: [0, 2], tcs: [0, 2], esc: [0, 2],
    paint: [0, 8], sticker: [0, 2], rim: [0, 2], light: [0, 2],
  }
  if (object(raw)) for (const [key, value] of Object.entries(raw)) {
    if (!/^\d+-\d+$/.test(key) || !object(value)) continue
    const [car, map] = key.split('-').map(Number)
    if (!cars[car] || !maps[map]) continue
    const t = defaultTune(cars[car])
    for (const id of Object.keys(t) as (keyof Tune)[]) {
      const [min, max] = bounds[id]
      t[id] = range(value[id], min, max, t[id])
    }
    result[key] = t
  }
  return result
}

export const compareResults = (a: Result, b: Result) =>
  (b.score ?? 0) - (a.score ?? 0) || a.time - b.time
const legacy = /^\d+\.[01]\.\d+\.\d+\.[012]$/
const versioned = /^(\d+\.[01]\.\d+\.\d+\.[012]\.[0-3]\.v(\d+))\.(\d+)$/
function leaderboard(raw: unknown) {
  const board: Record<string, Result[]> = {}
  if (object(raw)) for (const [key, entries] of Object.entries(raw)) {
    const match = key.match(versioned)
    if ((!match && !legacy.test(key)) || !Array.isArray(entries)) continue
    const list: Result[] = []
    for (const row of entries) {
      if (!object(row) || !validText(row.name) || !validText(row.medal) ||
          !finite(row.time) || row.time < 0 ||
          (row.score !== undefined && !finite(row.score))) continue
      if (match && (!isSeed(row.seed) || row.seed !== +match[3] || row.eventVersion !== +match[2])) continue
      list.push({
        name: row.name, time: row.time, medal: row.medal, score: row.score,
        ...(match ? { seed: +match[3], eventVersion: +match[2] } : {}),
      })
    }
    if (list.length) board[key] = list.sort(compareResults).slice(0, 10)
  }
  return board
}

// Construct an independent, complete profile. Never spread an untrusted
// object into live settings or delete fields from the running game.
export function decodeProfile(raw: Record<string, unknown>) {
  const map = range(raw.map, 0, maps.length - 1, 0)
  const xp = amount(raw.xp)
  const prefs = preferences(raw.prefs)
  const car = range(raw.car, 0, cars.length - 1, 0)
  const achievements: Record<string, number> = {}
  if (object(raw.achievements)) for (const [key, date] of Object.entries(raw.achievements))
    if (/^[a-z][a-z0-9_]{0,48}$/.test(key) && amount(date)) achievements[key] = amount(date)
  const seeds: Record<string, number> = {}
  if (object(raw.seeds)) for (const [key, seed] of Object.entries(raw.seeds))
    if (versioned.test(key + '.0') && isSeed(seed)) seeds[key] = seed
  let season: Season | undefined
  if (validSeason(raw.season as Season)) {
    const s = raw.season as Season
    season = {
      level: s.level,
      results: s.results.map(({ order, dnf }) => ({ order: [...order], dnf })),
      seeds: maps.map((_, i) => s.seeds?.[i]).map(seed => isSeed(seed) ? seed : null),
    }
  }
  return {
    xp, map, car: prefs.demo || xp >= cars[car].xp ? car : 0,
    mode: typeof raw.mode === 'number' && raceModes.includes(raw.mode) ? raw.mode : 0,
    reverse: raw.reverse === true,
    hour: range(raw.hour, 0, hours.length - 1, maps[map].hour),
    weather: typeof raw.weather === 'number' && maps[map].weathers.includes(raw.weather)
      ? raw.weather : maps[map].weathers[0],
    compound: range(raw.compound, -1, compounds.length - 1, -1),
    leagueCompound: range(raw.leagueCompound, -1, compounds.length - 1, -1),
    level: range(raw.level, 0, 2, 1), lessons: range(raw.lessons, 0, 7, 0),
    configs: configs(raw.configs), board: leaderboard(raw.board), achievements,
    nemesisWins: amount(raw.nemesisWins),
    leagueLevel: integer(raw.leagueLevel, 0, 2) ? raw.leagueLevel : undefined,
    season, seasons: amount(raw.seasons),
    trophies: maps.map((_, i) => Array.isArray(raw.trophies) ? amount(raw.trophies[i]) : 0),
    championships: amount(raw.championships), seasonBest: amount(raw.seasonBest),
    seeds, prefs,
  }
}

export type Profile = ReturnType<typeof decodeProfile>
function timeline(values: unknown, count: number, time: number): values is Change[] {
  return Array.isArray(values) && values.length > 0 && values[0]?.time === 0 &&
    values.every((e, i) => object(e) && integer(e.id, 0, count - 1) && finite(e.distance) &&
      finite(e.time) && e.time <= time && (!i || e.time >= values[i - 1].time))
}
export function validRecording(value: unknown, key: string, best?: Result): value is Recording {
  if (!best || !object(value) || value.key !== key || value.eventVersion !== best.eventVersion ||
      !integer(value.eventVersion, 1, eventVersion) ||
      !isSeed(value.seed) || value.seed !== best.seed || value.time !== best.time ||
      !integer(value.car, 0, cars.length - 1) || cars[value.car].name !== best.name) return false
  const { frames, events, sectors, eventTimes, clip } = value
  if (eventTimes !== undefined && (!Array.isArray(eventTimes) || !Array.isArray(events) ||
      eventTimes.length !== events.length || !eventTimes.every(e =>
        object(e) && finite(e.start) && finite(e.end) && e.start >= 0 && e.end >= e.start &&
        e.end <= best.time))) return false
  if (clip !== undefined && (!Array.isArray(clip) || clip.length !== 2 || !Array.isArray(frames) ||
      !integer(clip[0], 0, frames.length - 2) || !integer(clip[1], clip[0] + 1, frames.length - 1))) return false
  return Array.isArray(frames) && frames.length >= 2 && frames.length <= 18000 &&
    frames.every(f => Array.isArray(f) && f.length === 6 && f.every(n => integer(n, -1e7, 1e7))) &&
    Array.isArray(sectors) && sectors.length <= 3 &&
    sectors.every((s, i) => finite(s) && s >= 0 && s <= best.time && (!i || s >= sectors[i-1])) &&
    Array.isArray(events) && events.length > 0 && events.length <= 3 &&
    events.every(e => object(e) && typeof e.id === 'string' && Object.hasOwn(eventNames, e.id) &&
      finite(e.start) && finite(e.end) && e.end >= e.start && finite(e.side) &&
      Array.isArray(e.patches) && e.patches.length <= 2 &&
      e.patches.every(p => object(p) && p.type === e.id && [p.s,p.d,p.half,p.radius].every(finite))) &&
    timeline(value.weather, weather.length, best.time) && timeline(value.tires, compounds.length, best.time)
}

