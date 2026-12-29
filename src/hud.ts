import {
  clock,
  clamp,
  goals,
  lessons,
  modes,
  views,
  MODE_ACADEMY,
  MODE_FREE,
  MODE_KING,
  MODE_CLOCK,
  MODE_KNOCKOUT,
  MODE_DRIFT,
  MODE_STUNT,
  MODE_ESCAPE,
  MODE_DUEL,
  MODE_STORM,
  MODE_CARGO,
} from './data'
import { strategyHud } from './strategyUI'
import { rallyTimes } from './league'
import { names } from './events'
import { pathName } from './routes'
import { surfaces } from './course'
import { ui, square, key } from './ui'
import { prefs } from './save'
import { route, swatch } from './map'
import type { Race } from './race'
const elements = new Map<string, HTMLElement>()
const markup = new Map<string, string>()
function find(q: string) {
  let el = elements.get(q)
  if (!el) {
    el = ui.querySelector<HTMLElement>(q)!
    elements.set(q, el)
  }
  return el
}
function html(q: string, value: string) {
  // Compare generated markup, since browsers normalise style and SVG attributes.
  if (markup.get(q) === value) return
  markup.set(q, value)
  find(q).innerHTML = value
}
function label(q: string, value: string) {
  const el = find(q)
  if (el.textContent !== value) el.textContent = value
}

export function hud() {
  elements.clear()
  markup.clear()
  ui.innerHTML = `<div id="hud"><div class="windshield"></div><div class="race-left"><div class="timing"><small></small><strong></strong><small></small></div><button class="strategy-hud" aria-label="天气与轮胎策略" data-action="strategy"></button></div><div class="race-events"></div><div class="center"></div>
 <div class="dash"><div class="status"></div><div class="speed"><div class="rpm"><div></div></div><b></b> <small>KM/H</small> <i></i><div class="indicators"></div></div></div>
 <div class="navbox"><div class="navigation"></div><canvas width="342" height="294"></canvas><div class="surface"></div></div>
 <div class="flow"></div><div class="pacenote"></div><pre></pre>${square('pause', 'pause', '暂停')}<div class="notice" role="status" aria-atomic="true"></div></div>`
}
let lastMap = 0
export function updateHud(r: Race, tele: boolean) {
  const { v, road, mode } = r,
    t = v.tune,
    k = prefs.keys
  const current = v.surface,
    next = road.upcoming(v.point.s, v.point.d)
  const extra =
    mode === MODE_DUEL
      ? '三局两胜'
      : mode === MODE_STORM
        ? '生存距离'
        : mode === MODE_CLOCK || mode === MODE_KNOCKOUT
          ? r.rules.score + ' m'
          : mode === MODE_DRIFT || mode === MODE_STUNT
            ? '单圈'
            : mode === 1
              ? Math.ceil(Math.max(0, r.finish - r.progress)) + ' m'
              : mode === MODE_FREE
                ? '打卡 ' + r.visits.size + ' / 3'
                : mode === MODE_KING
                  ? '目标 ' + r.targetName
                  : mode === MODE_ACADEMY
                    ? lessons[r.lesson]
                    : '圈 ' + r.lap + ' / ' + r.laps
  const metric =
    mode === MODE_STORM
      ? r.rules.score + ' m'
      : mode === MODE_CARGO
        ? r.rules.score.toFixed(1) + '%'
        : mode === MODE_CLOCK
          ? r.rules.remaining.toFixed(1) + ' s'
          : mode === MODE_DRIFT || mode === MODE_STUNT
            ? r.rules.score + ' 分'
            : clock(r.elapsed)
  const lastSector = r.sectors.length - 1
  const reference = r.ghostRun?.sectors[lastSector]
  const delta = reference === undefined ? undefined : r.sectors[lastSector] - reference
  const comparison = delta === undefined ? '' :
    '　幽灵 ' + (delta > 0 ? '+' : '') + delta.toFixed(2) + ' s'
  const pit = r.strategy.pit
  html('.strategy-hud', strategyHud(r))
  find('.strategy-hud').hidden = mode === MODE_ACADEMY
  label('.timing small:first-child',
    (r.stage === undefined ? '' : '第 ' + (r.stage + 1) + ' 站 · ') + modes[mode] + '　·　' + extra)
  label('.timing strong', String(metric))
  label('.timing small:last-child',
    (r.rivals.length && mode !== MODE_ESCAPE && mode !== MODE_STUNT
      ? 'P' + r.place + ' / ' + (r.rivals.length + 1) + '　' : '') +
    (mode >= 4 ? r.strategy.current : '分段 ' + Math.min(3, (r.sectors.length % 3) + 1) + ' / 3') +
    (r.penalty && mode !== MODE_CLOCK ? '　+' + r.penalty + ' s' : '') + comparison)
  label('.center', pit.active ? '换胎 ' + pit.remaining.toFixed(1)
    : r.countdown > 0 ? String(Math.ceil(r.countdown)) : r.time < 0.68 ? '出发' : '')
  const rpm = Math.round(clamp(v.rpm / v.car.red) * 100)
  const bar = find('.rpm div').style
  bar.width = rpm + '%'
  bar.background = rpm > 89 ? '#fc3528' : 'var(--orange)'
  label('.speed b', String(pit.active ? 0 : Math.round(v.kph)))
  label('.speed i', String(v.gear || 'R'))
  label('.indicators', (v.manual && !v.electric ? 'MT' : 'AT') + '　' +
    (v.electric ? (v.gas * v.car.hp * 0.735).toFixed(0) + ' kW' : Math.round(v.rpm) + ' RPM') +
    '　' + views[prefs.view])
  html('.status', ['ABS', 'TCS', 'ESC'].map((s, i) =>
    '<span style="color:' + ([t.abs, t.tcs, t.esc][i] ? '#82ecda' : '#8692a0') + '">' + s + '</span>',
  ).join('　'))
  html(
    '.surface',
    `<i class="dot" style="background:${swatch(current)}"></i>${surfaces[current].name}${next.m ? '　' + next.m + 'm → <i class="dot" style="background:' + swatch(next.next) + '"></i>' + surfaces[next.next].name : ''}`,
  )
  const now = performance.now()
  if (now - lastMap > 100 || !find('canvas').dataset.ready) {
    route(find('canvas') as HTMLCanvasElement, road, r)
    find('canvas').dataset.ready = '1'
    lastMap = now
  }
  const energy =
    mode === 3
      ? `<div class="fuel">${v.electric ? '电量' : '燃料'}　${r.energy.toFixed(1)}%　${v.draft > 0.1 ? '跟车减阻' : v.electric && v.gas < 0.1 && v.speed > 3 ? '动能回收' : ''}<div class="line"><div style="width:${r.energy}%;background:#79e5d9"></div></div></div>`
      : ''
  html(
    '.flow',
    energy +
      (mode === MODE_ACADEMY
        ? ''
        : '<div class="nitro">' +
          key(k.nitro.replace('ShiftLeft', 'Shift')) +
          ' 氮气 ' +
          Math.floor(r.nitro) +
          '%' +
          (r.events.active('charge') ? ' ×2' : '') +
          (v.nitro ? ' 加速中' : '') +
          '<div class="line"><div style="width:' +
          Math.floor(r.nitro) +
          '%"></div></div></div>') +
      (prefs.rhythm
        ? `${key(k.flow)} 行云节奏　${r.boost ? r.boost.toFixed(1) + ' s' : Math.floor(r.flow) + '%'}<div class="line"><div style="width:${Math.floor(r.boost ? r.boost * 12.5 : r.flow)}%"></div></div>`
        : ''),
  )
  let pace = ''
  if (mode === 1 || r.boost) {
    const note = r.direction
    pace = `${note.label}　${note.grade > 0 ? '↗' : '↘'} ${Math.abs(note.grade)}%　${note.pace < v.speed * 1.1 ? '提前制动' : '保持节奏'}`
  }
  const currentS = v.point.s,
    path = v.point.path
  const split = road.junctions.find(
    (j) => j.start - currentS <= 105 && j.start >= currentS && (j.type !== 'cut' || road.cutOpen),
  )
  let hint = ''
  if (split) {
    const main = split.type === 'ridge' ? '水底主线' : '主线',
      branch = split.type === 'cut' && road.id === 1 ? '捷径 36 km/h' : pathName[split.type]
    const lines = split.side < 0 ? [branch, main] : [main, branch]
    hint = '← ' + lines[0] + '　/　' + lines[1] + ' →　' + Math.ceil(split.start - currentS) + ' m'
  } else if (path !== 'main') {
    const part = road.section(currentS)!
    hint = pathName[path] + '　·　' + Math.ceil(part.j.end - currentS) + ' m 后汇流'
  }
  const grade = Math.round(v.point.grade * Math.cos(v.pose.h - v.point.h) * 100)
  const elevation =
    v.depth > 0.1 ? '水深 ' + v.depth.toFixed(1) + ' m' : '海拔 ' + Math.round(v.point.y) + ' m'
  html(
    '.navigation',
    mode === MODE_ACADEMY
      ? ''
      : '<span>' +
          elevation +
          '　' +
          (grade > 0 ? '↗ +' : grade < 0 ? '↘ ' : '') +
          grade +
          '%</span>' +
          (hint ? '<strong>' + hint + '</strong>' : ''),
  )
  const live = r.events.list.filter((e) => e.phase === 'live')
  const nextEvent = r.events.next
  const cards = live.map(
    (e) =>
      '<div class="' +
      e.id +
      '"><b>' +
      names[e.id] +
      '</b><span>' +
      r.events.hint(e) +
      '</span></div>',
  )
  if (nextEvent && nextEvent.start - r.progress <= (cards.length ? 85 : 150))
    cards.push(
      '<div class="soon"><b>' +
        names[nextEvent.id] +
        '</b><span>前方 ' +
        Math.ceil(nextEvent.start - r.progress) +
        ' m</span></div>',
    )
  if (r.stage !== undefined && r.mode === 1)
    cards.unshift(
      '<div><b>联赛目标时间</b><span>' +
        rallyTimes(r)
          .sort((a, b) => a - b)
          .map((time, i) => 'P' + (i + 1) + '　' + clock(time))
          .join('<br>') +
        '</span></div>',
    )
  const nextItem = r.road.trackItems
    .map((item) => ({ item, distance: (item.s - v.point.s + r.road.length) % r.road.length }))
    .filter((x) => x.distance > 1)
    .sort((a, b) => a.distance - b.distance)[0]
  if (nextItem && nextItem.distance < 115)
    cards.push(
      '<div class="track-item"><b>' +
        (nextItem.item.kind === 'boost' ? '加速带' : '弹跳台') +
        '</b><span>前方 ' +
        Math.ceil(nextItem.distance) +
        ' m</span></div>',
    )
  html(
    '.race-events',
    cards.join('') +
      (r.shield
        ? '<small>维修防护 ×1</small>'
        : r.damage
          ? '<small>动力损失 ' + Math.round(r.damage * 100) + '%</small>'
          : ''),
  )
  if (mode === MODE_KING)
    pace = `追击目标：${r.targetName}　${r.isTarget ? '保持领先' : '距目标 ' + Math.ceil(r.targetGap) + ' m'}`
  if (mode === MODE_ACADEMY)
    pace = `${goals[r.lesson]}<br>${Math.floor(r.progress)} m　·　峰值 ${Math.round(r.peak)} km/h`
  pace = r.rules.hint || pace
  if (
    Math.abs(v.forward) > 3 &&
    Math.cos(v.pose.h - v.point.h) * Math.sign(v.forward) < -0.35 &&
    mode !== MODE_FREE
  )
    pace = '方向相反　' + key(k.reset) + ' 重置'
  find('.pacenote').classList.toggle('urgent', r.rules.alert)
  html('.pacenote', pace)
  const caption = prefs.captions && r.time - r.events.announcedAt < 2.5
    ? '赛道动态 · ' + r.events.announcement : ''
  label('.notice', r.notice || caption)
  label('pre', tele
    ? `${v.car.name}   ${pit.active ? 0 : Math.round(v.kph)} km/h   ${v.gear || 'R'}   ${Math.round(v.rpm)} rpm
油门 ${(100 * v.gas).toFixed()}%　刹车 ${(100 * v.brake).toFixed()}%　转向 ${(v.steerAngle * 57.3).toFixed(1)}°
纵向 ${(v.ax / 9.81).toFixed(2)} G   横向 ${(v.ay / 9.81).toFixed(2)} G
${surfaces[current].name}　湿度 ${(v.moisture * 100).toFixed()}%　风 ${road.wind.toFixed(1)} m/s
${v.tires.spec.name}　磨损 ${(v.tires.wear * 100).toFixed(1)}%　抓地系数 ${(v.wheels.reduce((s, w) => s + w.grip, 0) / 4).toFixed(2)}
轮位  载荷 N   滑移率  侧偏角  行程 mm
${v.wheels.map((w, i) => ['左前', '右前', '左后', '右后'][i] + ' ' + w.load.toFixed().padStart(6) + ' ' + (w.slip * 100).toFixed(1).padStart(6) + '% ' + (w.alpha * 57.3).toFixed(1).padStart(5) + '° ' + (w.compression * 1000).toFixed().padStart(5)).join('\n')}`
    : '')
  const rain = find('.windshield')
  const mist =
    v.depth > 1 || road.inTunnel(v.point.s, path)
      ? ''
      : road.sky > 0.08
        ? 'rain'
        : [2, 3, 6].includes(current)
          ? 'soil'
          : ''
  rain.className = 'windshield ' + (prefs.view === 0 ? mist : '')
  rain.style.opacity = String(
    prefs.reduce ? 0 : mist === 'rain' ? road.sky * 0.55 : clamp(v.speed / 45) * 0.35,
  )
}
