import { MODE_KING, MODE_KNOCKOUT, maps } from './data'
import { save } from './save'
import type { Race } from './race'

export const calendar = [2, 1, MODE_KNOCKOUT, 3, MODE_KING]
export const entrants = ['你', '逐浪', '岚峰', '流火']
export const points = [10, 6, 4, 2]
import { validSeason, type Standing } from './profile'
export { validSeason, type Standing, type Season } from './profile'

export function restoreSeason() {
  if (![0, 1, 2].includes(save.leagueLevel ?? -1)) save.leagueLevel = undefined
  if (!validSeason(save.season)) save.season = undefined
  if (!Array.isArray(save.trophies) || save.trophies.length !== calendar.length)
    save.trophies = calendar.map(() => 0)
}
export function beginSeason() {
  if (!save.season || save.season.results.length === calendar.length)
    save.season = { level: save.leagueLevel ?? save.level, results: [] }
}
export function setup(i: number) {
  const m = maps[i]
  return {
    map: i,
    mode: calendar[i],
    weather: m.weathers[0],
    reverse: false,
    hour: m.hour,
    level: save.season!.level,
  }
}
export function awarded(result: Standing, id: number) {
  return !id && result.dnf ? 0 : points[result.order.indexOf(id)]
}
export function standings(results: Standing[]) {
  const drivers = entrants.map((name, id) => ({
    id,
    name,
    points: results.reduce((n, r) => n + awarded(r, id), 0),
    wins: results.filter((r) => r.order[0] === id).length,
  }))
  const last = results.at(-1)
  return drivers.sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      (last ? last.order.indexOf(a.id) - last.order.indexOf(b.id) : a.id - b.id),
  )
}
export function rallyTimes(r: Race) {
  return [1.16, 0.98, 1.08].map((factor) => r.pace[0] * factor)
}
function classify(r: Race): Standing {
  if (r.mode === 1) {
    // Rally is a solo stage. Compare against three target times instead of
    // adding traffic, with a different specialist leading this stage.
    const times = [r.elapsed, ...rallyTimes(r)]
    return { order: [0, 1, 2, 3].sort((a, b) => times[a] - times[b]), dnf: false }
  }
  const order = [...r.rivals].sort((a, b) => b.s - a.s).map((ai) => r.lineup.indexOf(ai) + 1)
  const dnf = !!r.failure && r.mode === 3
  order.splice(dnf ? order.length : r.place - 1, 0, 0)
  for (const car of [...r.rules.eliminated].reverse())
    order.push(r.lineup.findIndex((ai) => ai.car === car) + 1)
  return { order, dnf }
}
export function scoreStage(r: Race) {
  const season = save.season
  if (
    !season ||
    !r.end ||
    r.stage !== season.results.length ||
    r.mode !== calendar[r.stage] ||
    r.road.id !== r.stage
  )
    return
  const result = classify(r)
  season.results.push(result)
  const place = result.order.indexOf(0) + 1
  const rank = standings(season.results).findIndex((driver) => driver.id === 0) + 1
  const complete = season.results.length === calendar.length
  const reward = complete ? [600, 350, 200, 100][rank - 1] : 0
  if (place === 1) save.trophies[r.stage] = (save.trophies[r.stage] || 0) + 1
  if (complete) {
    save.seasons++
    if (rank === 1) save.championships++
    save.seasonBest = Math.max(
      save.seasonBest,
      standings(season.results).find((d) => d.id === 0)!.points,
    )
  }
  return { place, rank, reward, complete, points: awarded(result, 0) }
}
