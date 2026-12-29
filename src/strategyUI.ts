import { cars, MODE_ACADEMY } from './data'
import { prefs } from './save'
import { btn, key, modal, ui } from './ui'
import { compounds, PIT_SECONDS } from './tires'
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
export const ring = (id: number) =>
  `<i class="compound" style="--tire:${compounds[id].color}">${compounds[id].code}</i>`

export function outlook(current: Front, changes: Front[], mode: number) {
  return `<div class="outlook" aria-label="天气预报">${[current, ...changes]
    .map(
      (f, i) =>
        `<div>${symbol(f.id)}<span>${f.label}<small>${i ? '+' + when(f.at, mode) : '当前'}</small></span></div>`,
    )
    .join('')}</div>`
}

export function pitLabel(r: Race) {
  const { pit, next } = r.strategy
  if (pit.active) return '换胎中 · ' + pit.remaining.toFixed(1) + ' 秒'
  if (pit.waitingGreen) return '绿旗后换胎'
  return Number.isFinite(next) ? '换胎点 ' + Math.ceil(next) + ' m' : '已过最后换胎点'
}

export function strategyHud(r: Race) {
  if (r.mode === MODE_ACADEMY) return ''
  const { v, road, strategy } = r,
    { pit } = strategy,
    t = v.tires
  const next = strategy.upcoming[0]
  const onLine =
    v.wheels[0].ground <= 1 &&
    v.wheels[1].ground <= 1 &&
    !road.inTunnel(v.point.s, v.point.path) &&
    road.wet - (v.wheels[0].water + v.wheels[1].water) * 0.5 > 0.09 &&
    v.speed > 1
  const forecast = next ? when(next.at, r.mode) + '后 ' + next.label : '天气稳定'
  const pending = pit.queued !== undefined ? ' → ' + compounds[pit.queued].name : ''
  const warning = t.wear > 0.73 || t.grip(v.moisture, v.speed, v.surface) < 0.72
  return `<div class="conditions">${symbol(road.currentWeather)}<b>${strategy.current}</b>
    <span>${onLine ? '干线' : '路面'} ${percent(v.moisture)}</span></div>
    <div class="coming">${forecast}</div>
    <div class="stint${warning ? ' caution' : ''}">${ring(t.compound)}<b>${t.spec.name}</b>磨损 ${percent(t.wear)}${pending}</div>
    <div class="wear"><i style="width:${percent(t.wear)};background:${warning ? '#ff8f58' : t.spec.color}"></i></div>
    <div class="pit-label">${key(prefs.keys.service)} ${pitLabel(r)}</div>`
}

export function tireSummary(r: Race) {
  if (r.mode === MODE_ACADEMY) return ''
  const { pit } = r.strategy
  return `<div class="summary race-stints"><div><b>${r.v.tires.spec.name} · 磨损 ${percent(r.v.tires.wear)}</b><span>换胎 ${pit.stops} 次 · ${pit.stops * PIT_SECONDS} 秒</span></div>${r.rivals
    .map(
      (ai) =>
        `<div>${cars[ai.car].name}<span>${ai.tires.spec.name} · ${percent(ai.tires.wear)} · ${ai.pit.active ? '换胎中' : ai.pit.stops + ' 停'}</span></div>`,
    )
    .join('')}</div>`
}

export function pitMenu(r: Race) {
  const { strategy, v, road, mode } = r
  const { pit, next } = strategy
  const advice = strategy.advice()
  const canChange = !pit.active && (Number.isFinite(next) || pit.waitingGreen)
  const tip = canChange
    ? '预计下段湿度 ' +
      percent(advice.wet) +
      ' → ' +
      percent(advice.later) +
      '　·　' +
      (advice.change ? '建议换' + compounds[advice.id].name : '建议继续使用当前轮胎')
    : '当前轮胎 · ' + v.tires.spec.name
  const current = { id: road.currentWeather, at: 0, label: strategy.current }
  modal(
    '轮胎策略',
    `<div class="pit-meta"><span>${pitLabel(r)}</span>每次 ${PIT_SECONDS} 秒 · 比赛已暂停</div>
    ${outlook(current, strategy.upcoming, mode)}
    <div class="pit-current">${ring(v.tires.compound)}<b>${v.tires.spec.name}</b>
      磨损 ${percent(v.tires.wear)}　·　路面湿度 ${percent(v.moisture)}</div>
    <div class="pit-tip">${tip}</div>
    <div class="tires-list">${compounds
      .map(
        (c, i) =>
          `<button data-action="fit${i}" ${canChange ? '' : 'disabled'} class="${pit.queued === i ? 'selected' : ''}">${key(String(i + 1))}${ring(i)}<b>${c.name}</b><small>${c.hint}</small><em>${pit.queued === i ? '已预约' : advice.change && advice.id === i && canChange ? '推荐' : ''}</em></button>`,
      )
      .join('')}</div>
    <p>按 1–5 预约新胎，Esc 返回。到达下一检查点后自动换装，对手继续比赛。限速时顺延至绿旗。</p>
    <div class="row">${pit.queued !== undefined && !pit.active ? btn('cancelPit', '取消预约') : ''}${btn('back', '返回', 'back')}</div>`,
  )
  const panel = ui.querySelector('.panel')!
  panel.classList.add('pit-panel')
  const initial = pit.queued ?? (advice.change ? advice.id : v.tires.compound)
  panel
    .querySelector<HTMLButtonElement>(
      canChange ? '[data-action="fit' + initial + '"]' : '[data-action="back"]',
    )!
    .focus()
}
