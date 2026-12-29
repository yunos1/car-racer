import { MODE_ACADEMY } from './data'
import type { Race } from './race'
import type { Front } from './weather'

const percent = (x: number) => Math.round(x * 100) + '%'
const glyphs = [
  'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  'M6 15a4 4 0 0 1 0-8 6 6 0 0 1 12 1 3.5 3.5 0 0 1 0 7H6m3 3-1 3m8-3-1 3',
  'M3 8h12m-8 4h14M2 16h14',
  'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3',
  'M3 7h12a2 2 0 1 0-2-2M1 12h18a2 2 0 1 0-2-2M4 17h10a2 2 0 1 1-2 2',
  'M6 13a4 4 0 0 1 0-8 6 6 0 0 1 12 1 3.5 3.5 0 0 1 0 7H6m1 3-2 5m8-5-2 5m8-5-2 5',
  'M6 18a4.5 4.5 0 0 1 0-9 6 6 0 0 1 12 1 4 4 0 0 1 0 8H6',
  'M12 2C9 7 6 10 6 13a6 6 0 0 0 12 0C18 10 15 7 12 2M2 22h20',
  'M3 6h15M6 10h15M2 14h16M6 18h15',
]
const symbol = (id: number) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" style="color:${id === 0 ? '#ffd073' : [1, 5, 7].includes(id) ? '#79dbff' : '#cfdeef'}"><path d="${glyphs[id]}"/></svg>`
const when = (at: number, mode: number) => Math.ceil(at) + (mode === 1 ? ' m' : ' 秒')
export function outlook(current: Front, changes: Front[], mode: number) {
  return `<div class="outlook" aria-label="天气预报">${[current, ...changes]
    .map(
      (f, i) =>
        `<div>${symbol(f.id)}<span>${f.label}<small>${i ? '+' + when(f.at, mode) : '当前'}</small></span></div>`,
    )
    .join('')}</div>`
}

export function weatherHud(r: Race) {
  if (r.mode === MODE_ACADEMY) return ''
  const { v, road, conditions } = r
  const next = conditions.upcoming[0]
  const onLine =
    v.wheels[0].ground <= 1 &&
    v.wheels[1].ground <= 1 &&
    !road.inTunnel(v.point.s, v.point.path) &&
    road.wet - (v.wheels[0].water + v.wheels[1].water) * 0.5 > 0.09 &&
    v.speed > 1
  const forecast = next ? when(next.at, r.mode) + '后 ' + next.label : '天气稳定'
  return `<div class="conditions">${symbol(road.currentWeather)}<b>${conditions.current}</b>
    <span>${onLine ? '干线' : '路面'} ${percent(v.moisture)}</span></div>
    <div class="coming">${forecast}</div>`
}