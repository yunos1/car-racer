import { btn, head, ui, square, slider, switcher, key, modal } from './ui'
import { save, tune, prefs, available, trackKey, ghost, loadGhost, recordLabel, seedOptions } from './save'
import {
  cars,
  clock,
  paints,
  maps,
  modes,
  weather,
  hours,
  difficulty,
  actions,
  tires,
  lessons,
  goals,
  liveryXP,
  championshipPaint,
  parts,
  descriptions,
  views,
  MODE_ACADEMY,
  MODE_FREE,
  MODE_KING,
  MODE_DUEL,
  MODE_STORM,
  MODE_CARGO,
  MODE_ESCAPE,
  MODE_STUNT,
  MODE_ITEMS,
  MODE_DRIFT,
  MODE_KNOCKOUT,
  MODE_CLOCK,
  raceModes,
  type Action,
} from './data'
import { eventVersion, legacyKey, seedLabel } from './schedule'
import { Forecast } from './weather'
import { gridCompound } from './strategy'
import { compounds, isCompound, PIT_SECONDS } from './tires'
import { folder, folderSupported } from './sync'
import { attachReplay } from './replay'
import { ring, outlook, tireSummary } from './strategyUI'
import { icon } from './icons'
import { route, swatch, profile } from './map'
import { names } from './events'
import { Course, surfaces } from './course'
import type { Race } from './race'
import { routeDistance, thresholds } from './competition'
import { calendar, standings, points, awarded } from './league'
import { achievements } from './achievements'
export const unlock = (xp: number) =>
  prefs.demo || save.xp >= xp || (xp === Infinity && save.championships > 0)
const dot = (i: number) => `<i class="dot" style="background:${swatch(i)}"></i>${surfaces[i].name}`
const xpLabel = (n: number) => (unlock(n) ? '' : ' · ' + n + ' XP')
export function choose(
  label: string,
  id: string,
  list: string[],
  value: number,
  locks: number[] = [],
  ids?: number[],
) {
  return `<label>${label}<select aria-label="${label}" data-id="${id}">${list
    .map((s, i) => {
      const v = ids?.[i] ?? i,
        need = locks[i] || 0
      return `<option value="${v}" ${v === value ? 'selected' : ''} ${unlock(need) ? '' : 'disabled'}>${s}${xpLabel(need)}</option>`
    })
    .join('')}</select></label>`
}
const toggle = (label: string, id: string, value: boolean) =>
  `<label>${label}<input type="checkbox" role="switch" data-id="${id}" ${value ? 'checked' : ''}></label>`
const row = (items: string[], i: number, prefix: string) =>
  `<div class="tabs">${items.map((s, j) => btn(prefix + j, s, '', i === j ? 'selected' : '')).join('')}</div>`
const mapSelect = () =>
  choose(
    '调校场地',
    'map',
    maps.map((m) => m.name),
    save.map,
  )
function aids() {
  const t = tune()
  return ['abs', 'tcs', 'esc']
    .map((k, i) =>
      choose(
        ['ABS 防抱死', 'TCS 牵引控制', 'ESC 稳定控制'][i],
        't.' + k,
        ['关', '低', '高'],
        t[k as 'abs'],
      ),
    )
    .join('')
}
function radar(compare: number) {
  const labels = ['极速', '加速', '转向', '制动', '越野']
  const point = (i: number, f: number) => [
    145 + Math.sin(i * Math.PI * 0.4) * 82 * f,
    106 - Math.cos(i * Math.PI * 0.4) * 82 * f,
  ]
  const shape = (values: number[], color: string, fill: string) =>
    `<polygon stroke="${color}" fill="${fill}" stroke-width="1.75" points="${values.map((x, i) => point(i, x / 100).join(',')).join(' ')}"/>`
  return `<svg viewBox="0 0 290 213" class="radar">
 ${[25, 50, 75, 100].map((n) => shape(Array(5).fill(n), '#ffffff2a', 'none')).join('')}
 ${shape(cars[compare].stats, '#72d6f8', '#83cfff28')}${shape(cars[save.car].stats, '#ff783e', '#ff632b48')}
 ${labels
   .map((s, i) => {
     const [x, y] = point(i, 1.21)
     return `<text x="${x}" y="${y + 5}" text-anchor="middle" fill="#ecf2ff" font-size="13">${s}</text>`
   })
   .join('')}</svg>`
}
export function garage(page: number, compare: number) {
  const t = tune(),
    c = cars[save.car]
  const ranges = [
    slider('高度 · cm', 't.height', t.height, -5, 9),
    slider('弹簧刚度', 't.spring', t.spring, 0, 100),
    slider('阻尼', 't.damping', t.damping, 0, 100),
    slider('前制动力 %', 't.brake', t.brake, 46, 76),
    slider('终传比 %', 't.ratio', t.ratio, 83, 121),
    slider('下压力', 't.aero', t.aero, 0, 100),
  ]
  const sections = [
    `<div class="parameters"><span>${c.hp} <small>PS</small></span><span>${c.tq} <small>N·m</small></span><span>${c.mass} <small>kg</small></span></div>
   ${choose(
     '对比车辆',
     'compare',
     cars.map((x) => x.name),
     compare,
   )}
   ${radar(compare)}<div class="legend"><span class="accent">● ${c.name}</span><span style="color:#72d6f8">● ${cars[compare].name}</span></div>`,
    `<h4>车漆</h4><div class="paints">${paints.map((col, i) => `<button data-action="paint${i}" aria-label="${i === championshipPaint ? '冠军鎏金' : '车漆 ' + (i + 1)}" title="${i === championshipPaint ? '冠军鎏金 · 赢得五境冠军联赛解锁' : unlock(liveryXP[i]) ? '车漆 ' + (i + 1) : liveryXP[i] + ' XP 解锁'}" style="background:${col}" class="${i === t.paint ? 'picked' : ''}" ${unlock(liveryXP[i]) ? '' : 'disabled'}>${unlock(liveryXP[i]) ? '' : icon('lock')}</button>`).join('')}</div>
   ${choose('车贴', 't.sticker', ['纯色', '极昼双线', '曜石双线'], t.sticker, [0, 100, 260])}
   ${choose('轮毂', 't.rim', ['石墨十辐', '银色六辐', '琥珀八辐'], t.rim, [0, 120, 320])}
   ${choose('灯组', 't.light', ['冷白', '暖黄', '冰蓝'], t.light, [0, 120, 250])}
   <p>赛后获得经验，自动解锁新涂装与部件。<br>在「设置 → 辅助」可开启全解锁演示。</p>`,
    choose('地形胎纹', 't.tire', tires, t.tire, parts) +
      ranges.join('') +
      btn('factory', '恢复机械默认'),
    aids() +
      toggle('手动换挡', 'p.manual', prefs.manual) +
      toggle('行云节奏', 'p.rhythm', prefs.rhythm) +
      `<p>纯电车使用单速减速器。行云节奏通过改变车高与阻尼适应地形。</p>`,
  ]
  ui.innerHTML = `<div class="layer garage">${head('我的车库', 'GARAGE')}
 <div class="spinHint">${icon('wheel')} 拖动查看外观</div>
 <section class="panel controls">${switcher()}${mapSelect()}${row(['对比', '外观', '调校', '辅助'], page, 'tab')}
 <div class="stack">${sections[page]}</div>
 ${btn('brief', '赛前简报', 'flag', 'primary')}</section>
 <div class="lineup">${cars.map((car, i) => `<button class="${i === save.car ? 'selected' : ''}" data-action="car${i}" ${available(i) ? '' : 'disabled'}><i style="background:${paints[car.paint]}"></i>${car.name}<small>${available(i) ? car.drive : car.xp + ' XP'}</small></button>`).join('')}</div></div>`
}
function modeSelect(label: string) {
  const ids = raceModes.filter((id) => label === '模式' || id !== MODE_FREE)
  return choose(
    label,
    'mode',
    ids.map((id) => modes[id]),
    save.mode,
    [],
    ids,
  )
}
function objective(mode: number, dist: number) {
  if (mode === MODE_KNOCKOUT) return '冠军按行驶距离排名'
  if (mode === MODE_CLOCK) return '无限圈 · 碰撞或重置扣 3 秒'
  if (mode === MODE_CARGO)
    return '限时 ' + Math.ceil(thresholds(dist)[0] * 1.8) + ' 秒 · 金牌 ≥ 90%'
  if (mode === MODE_STORM) return '无限圈 · ' + key(prefs.keys.service) + ' 预约换胎'
  if (mode === MODE_DUEL) return '先比净胜局，再比用时'
  if (mode === MODE_ESCAPE) return '甩脱优先 · 同类按用时排名'
  if (mode === MODE_STUNT) return '金牌 2000 分 · 本局关闭 TCS / ESC'
  if (mode === MODE_ITEMS) return key(prefs.keys.item) + ' 使用道具 · 按名次排名'
  if (mode === MODE_DRIFT) return '金牌 2500 分 · 本局关闭 TCS / ESC'
  return '金牌 ' + clock(thresholds(dist)[0])
}
function gridWeather(r: Course, mode: number, field: 'compound' | 'leagueCompound' = 'compound') {
  const dist = routeDistance(r.length, mode)
  const forecast = new Forecast(mode, r.weather, r.length, r.id)
  const recommended = gridCompound(mode, r.wet, dist)
  const choice = isCompound(save[field]) ? save[field] : -1
  const fitted = choice < 0 ? recommended : choice
  return `<div class="grid-weather">
 ${outlook(forecast.fronts[0], forecast.upcoming(0), mode)}
 <div class="grid-tires">${ring(fitted)}${choose(
   '起步胎',
   field,
   ['自动 · ' + compounds[recommended].name, ...compounds.map((c) => c.name)],
   choice,
   [],
   [-1, 0, 1, 2, 3, 4],
 )}<span>${compounds[fitted].hint}</span></div>
 <div class="grid-pit">${key(prefs.keys.service)} 赛中预约换胎　·　紫色 P 点停留 ${PIT_SECONDS} 秒</div></div>`
}
function scheduleSelect(allowNew: boolean) {
  const ids = seedOptions()
  const labels = ids.map(seedLabel)
  if (allowNew) {
    ids.push(-1)
    labels.push('随机新排程')
  }
  return choose('排程 V' + eventVersion, 'eventSeed', labels, ids[0], [], ids)
}
export function brief() {
  const m = maps[save.map],
    mode = save.mode,
    r = new Course(save.map, save.reverse, save.weather)
  const ids = [...new Set(r.points.map((_, i) => r.ground(r.step * i)))]
  const dist = routeDistance(r.length, mode),
    t = tune(),
    best = mode === MODE_FREE ? undefined : save.board[trackKey()]?.[0]
  ui.innerHTML = `<div class="layer setup">${head('赛前简报', 'RACE BRIEF')}
 <div class="layout"><section class="panel track">
 <div class="eyebrow">${m.tag}　/　0${save.map + 1}</div>
 <div class="mapname">${square('mapPrev', 'left', '上一张地图')}<h2>${m.name}</h2>${square('mapNext', 'right', '下一张地图')}</div>
 <canvas class="plan" width="600" height="316"></canvas>
 <div class="relief"><canvas width="620" height="68" aria-label="路线海拔剖面"></canvas>
 <div><span>海拔 ${Math.round(Math.max(...r.points.map((p) => p.y)))} m</span><b>潜航道</b><b>高架</b><span>┄ 限时捷径</span></div></div>
 <div class="legend">${ids.map((i) => '<span>' + dot(i) + '</span>').join('')}</div>
 <p>${m.desc}</p>
 ${row(
   maps.map((m) => m.name),
   save.map,
   'map',
 )}
 </section>
 <section class="panel options">${switcher()}<div class="twocol">${modeSelect('模式')}
 ${choose('方向', 'reverse', ['正向', '反向'], +save.reverse)}
 ${choose(
   '天气',
   'weather',
   m.weathers.map((i) => weather[i]),
   save.weather,
   [],
   m.weathers,
 )}
 ${choose('时间', 'hour', hours, save.hour)}
 ${choose('难度', 'level', difficulty, save.level)}${choose('地形胎纹', 't.tire', tires, t.tire, parts)}</div>
 ${gridWeather(r, mode)}
 <p class="brief-desc">${descriptions[mode]}<br>${(dist / 1000).toFixed(2)} km　·　${mode === MODE_FREE ? '自由' : mode === MODE_DUEL ? '最多三圈' : mode === MODE_CLOCK || mode === MODE_KNOCKOUT || mode === MODE_STORM ? '每圈' : mode === 1 ? '赛段' : Math.round(dist / r.length) + ' 圈'}</p>
 <div class="raceinfo">${mode === MODE_FREE ? '随机 1–3 个事件' : scheduleSelect(true)}
 <span>${mode === MODE_STORM ? '风暴升级 · 常驻积水区' : key(prefs.keys.nitro.replace('ShiftLeft', 'Shift')) + ' 氮气加速'}</span></div>
 <div class="details">${['ABS', 'TCS', 'ESC'].map((s, i) => s + ' ' + (mode === MODE_DRIFT || mode === MODE_STUNT ? [t.abs, 0, 0] : [t.abs, t.tcs, t.esc])[i]).join('　')}　·　车高 ${t.height} cm
 <br>${mode === MODE_FREE ? '探索三个风景打卡点' : mode === MODE_KING ? '第一名成为全场追击目标　·　金牌 ' + clock(thresholds(dist)[0]) : objective(mode, dist) + '　最佳 ' + (best ? recordLabel(mode, best) : '—')}
 ${mode === 0 && prefs.ghost && ghost().length ? '　幽灵已载入' : ''}</div>
 <div class="row">${btn('garage', '调校', 'garage')}${btn('race', mode === MODE_FREE ? '出发探索' : '进入比赛', 'flag', 'primary')}</div>
 </section></div>
 <div class="help">${key(prefs.keys.gas)} 加速　${key(prefs.keys.brake)} 制动 / 倒车　${key(prefs.keys.left) + key(prefs.keys.right)} 转向　${key(prefs.keys.hand)} 手刹　${key(prefs.keys.cam)} 镜头　${key(prefs.keys.tele)} 遥测　${key(prefs.keys.reset)} 重置</div>
 </div>`
  route(ui.querySelector('canvas')!, r, undefined, mode)
  profile(ui.querySelector('.relief canvas')!, r, mode)
}
export function settings(page: number, waiting?: Action, paused = false) {
  const p = prefs
  const pages = [
    choose('画质', 'p.quality', ['低', '中', '高'], p.quality) +
      toggle('低帧率时自动降低特效', 'p.adaptive', p.adaptive) +
      slider('亮度 %', 'p.brightness', p.brightness, 65, 135) +
      slider('音量 %', 'p.volume', p.volume, 0, 100) +
      slider('界面缩放 %', 'p.scale', p.scale, 80, 120) +
      slider('动态模糊', 'p.motion', p.motion, 0, 100) +
      toggle('色盲友好路面配色', 'p.colors', p.colors) +
      toggle('减少动态效果', 'p.reduce', p.reduce) +
      toggle('赛道事件提示音', 'p.cues', p.cues) +
      toggle('详细赛事提示与字幕', 'p.captions', p.captions) +
      toggle('静音', 'p.mute', p.mute) +
      (!paused
        ? '<div class="profile-actions row">' +
          btn('exportSave', '导出存档') +
          btn('importSave', '导入存档') +
          (folderSupported() ? btn('settingsTab4', '同步文件夹') : '') +
          '</div><p class="profile-status" aria-live="polite"></p>'
        : ''),
    choose('镜头', 'p.view', views, p.view) +
      slider('驾驶舱 FOV', 'p.cockpit', p.cockpit, 55, 75) +
      slider('追尾 FOV', 'p.chase', p.chase, 55, 85) +
      slider('镜头晃动', 'p.shake', p.shake, 0, 100) +
      slider('转向灵敏度 %', 'p.sensitivity', p.sensitivity, 50, 155) +
      toggle('显示个人幽灵', 'p.ghost', p.ghost) +
      toggle('行云节奏', 'p.rhythm', p.rhythm) +
      toggle('手动换挡', 'p.manual', p.manual),
    `<div class="keybind">${(Object.keys(actions) as Action[]).map((a) => btn('bind-' + a, actions[a] + '　' + (waiting === a ? '按键…' : prefs.keys[a].replace('Key', '')), '', waiting === a ? 'selected' : '')).join('')}</div>
  <p>选择功能后按新键，重复按键将互换。Tab、系统修饰键和功能键保留。</p>${btn('resetKeys', '恢复默认键位')}`,
    `<p>${cars[save.car].name}　/　${maps[save.map].name}<br>辅助设置按车辆、地图自动保存。</p>${aids()}
  ${paused ? '' : toggle('全解锁演示 / 测试模式', 'p.demo', p.demo)}
  <p>${paused ? '返回主菜单后可切换演示模式。' : '演示模式可直接试用全部车型与部件。关闭后恢复经验解锁条件。'}</p>`,
    `<h4>同步文件夹</h4>
    <p>选择本机的云盘同步目录。游戏只读写 Cruise-Horizon.json，跨设备传输由云盘客户端负责。每次读写都由你发起。</p>
    ${btn('folderChoose', folder.connected ? '重新选择文件夹' : '选择同步文件夹')}
    ${folder.connected ? btn('folderPull', '读取到本机') + btn('folderPush', '写入同步文件') +
      btn('folderDisconnect', '断开文件夹') : ''}
    <p class="profile-status" role="status"></p>${btn('settingsTab0','返回视听设置')}`,
  ]
  ui.innerHTML = `<div class="modal"><section class="panel config"><div class="mapname"><h2>设置</h2>${square('back', 'close', '返回')}</div>${row(['视听', '驾驶', '改键', '辅助'], page, 'settingsTab')}<div class="stack">${pages[page]}</div></section></div>`
}
export function league() {
  const results = save.season?.results ?? []
  const complete = results.length === calendar.length
  const level = save.season && !complete ? save.season.level : (save.leagueLevel ?? save.level)
  const stage = complete ? 0 : results.length
  const table = standings(results)
  const champion = complete ? table[0].name : ''
  const rounds = calendar
    .map((mode, i) => {
      const result = results[i]
      const place = result?.order.indexOf(0)
      return `<li class="${!complete && stage === i ? 'current' : ''}">
      <span>0${i + 1}</span><div><b>${maps[i].name}</b>　${modes[mode]}</div>
      <strong>${result ? (result.dnf ? '未完赛' : 'P' + (place + 1)) + '　+' + awarded(result, 0) : i === stage ? '待发车' : '—'}</strong>
      <small>${save.trophies[i] ? icon('trophy') + save.trophies[i] : ''}</small></li>`
    })
    .join('')
  const scores = table
    .map(
      (d, i) =>
        `<li class="${d.id === 0 ? 'driver' : ''}"><span>${i + 1}</span><b>${d.name}</b><span>${d.wins} 胜</span><strong>${d.points} 分</strong></li>`,
    )
    .join('')
  ui.innerHTML = `<div class="layer league">${head('五境冠军联赛', 'CHAMPIONSHIP')}
    <div class="cup-grid"><section class="panel">
    <div class="cup-label">${icon('trophy')} ${complete ? '赛季冠军　' + champion : '第 ' + (save.seasons + 1) + ' 季　·　' + (save.season ? difficulty[level] : '准备发车')}</div>
    <ol class="rounds">${rounds}</ol>
    <p>每站按名次获得 ${points.join(' / ')} 分。拉力赛与三位车手的目标时间比较，耐力赛未完赛计零分。同分先比胜场，再比末站名次。</p>
    <p>夺冠 ${save.championships} 次　·　最高 ${save.seasonBest} 分　·　冠军奖励 600 XP 和鎏金车漆</p>
    </section><section class="panel">
    <h3>车手积分榜</h3><ol class="cup-scores">${scores}</ol>
    ${switcher()}
    ${!save.season || complete ? choose('新赛季难度', 'leagueLevel', difficulty, save.leagueLevel ?? save.level) : '<p>分站自动保存 · 本赛季难度 ' + difficulty[level] + '</p>'}
    <p>${maps[stage].name}　·　${descriptions[calendar[stage]]}</p>
    ${gridWeather(new Course(stage, false, maps[stage].weathers[0]), calendar[stage], 'leagueCompound')}
    ${btn('seasonStart', complete ? '开启下一赛季' : '出发 · 第 ' + (stage + 1) + ' 站', 'flag', 'primary')}</section></div></div>`
}
export function academy() {
  modal(
    '驾驶学院',
    `<p>潮汐海岸 · Aster S1 · 晴朗<br>练习时使用标准设定，不会覆盖你的调校。</p>` +
      lessons
        .map(
          (s, i) =>
            `<button class="course" data-action="lesson${i}"><b>0${i + 1}　${s} ${save.lessons & (1 << i) ? '✓' : ''}</b><small>${goals[i]}</small></button>`,
        )
        .join('') +
      btn('home', '返回主菜单'),
  )
}
function recordsTable(records: typeof save.board[string]) {
  return '<div class="records">' + (records.map((r, i) =>
    `<div><b>${String(i + 1).padStart(2, '0')}</b><span>${r.name}</span>${r.medal}　${recordLabel(save.mode, r)}</div>`
  ).join('') || '<p>此排程暂无成绩，完成比赛后可查看前十名。</p>') + '</div>'
}
function ghostSummary(run: ReturnType<typeof loadGhost>) {
  if (!run) return ''
  const events = run.events.map(e =>
    Math.round(e.start) + ' m · ' + (names[e.id] ?? '赛道事件')).join('　')
  const weatherLog = run.weather.map(e => clock(e.time) + ' ' + weather[e.id]).join('　')
  const tires = run.tires.map(e => clock(e.time) + ' ' + compounds[e.id].name).join('　')
  return `<details class="replay-log"><summary>最佳幽灵 · ${cars[run.car].name} · ${clock(run.time)}</summary>
    <div class="replay-player"></div>
    <p>赛道事件　${events}</p><p>天气　${weatherLog}</p><p>用胎　${tires}</p>
    <p>分段累计　${run.sectors.map(clock).join('　')}</p></details>`
}
export function board() {
  const select =
    choose(
      '地图',
      'map',
      maps.map((x) => x.name),
      save.map,
    ) +
    modeSelect('赛事') +
    choose('路线', 'reverse', ['正向', '反向'], +save.reverse) +
    choose('难度', 'level', difficulty, save.level) +
    choose(
      '天气',
      'weather',
      maps[save.map].weathers.map((i) => weather[i]),
      save.weather,
      [],
      maps[save.map].weathers,
    )
  const records = save.board[trackKey()] || []
  const legacy = save.board[legacyKey(save)]
  const historic = Object.entries(save.board)
    .filter(([key, rows]) => key.startsWith(legacyKey(save) + '.' + save.hour + '.v') &&
      (rows[0]?.eventVersion ?? eventVersion) < eventVersion)
    .map(([, rows]) => '<details class="replay-log"><summary>历史成绩 · V' +
      rows[0].eventVersion + ' ' + seedLabel(rows[0].seed!) + '</summary>' +
      recordsTable(rows) + '</details>').join('')
  const run = save.mode === 0 ? loadGhost() : undefined
  modal(
    '本地排行',
    `<div class="twocol">${select}${choose('时间', 'hour', hours, save.hour)}</div>` +
      scheduleSelect(false) + recordsTable(records) + ghostSummary(run) + historic +
      (legacy?.length ? '<details class="replay-log"><summary>历史成绩 · 未记录排程</summary>' +
        recordsTable(legacy) + '</details>' : '') +
      btn('brief', '挑战此项目', '', 'primary') +
      btn('home', '返回主菜单'),
  )
  ui.querySelector('.panel')!.classList.add('config')
  if (run) attachReplay(ui.querySelector('.replay-player')!, run)
}
export function achievementBoard() {
  const unlocked = save.achievements || {}
  const count = achievements.filter((achievement) => unlocked[achievement.id]).length
  modal(
    '成就图鉴',
    `<p>已完成 ${count} / ${achievements.length}　·　每项首次完成都会获得额外 XP</p>
 <div class="achievement-grid">${achievements
   .map(
     (achievement) =>
       `<div class="achievement ${unlocked[achievement.id] ? 'unlocked' : ''}"><b>${unlocked[achievement.id] ? '✓ ' : '○ '}${achievement.name}</b><span>${achievement.description}</span><em>${achievement.xp} XP</em></div>`,
   )
   .join('')}</div>` + btn('home', '返回主菜单'),
  )
  ui.querySelector('.panel')!.classList.add('config')
}
export function pause(r: Race) {
  modal(
    '暂停',
    `<p>${modes[r.mode]}　/　${maps[r.road.id].name}　/　${clock(r.elapsed)}${r.mode === MODE_ACADEMY ? '' : ' · ' + seedLabel(r.seed)}</p>` +
      (r.rules.hint ? '<p>' + descriptions[r.mode] + '<br>' + r.rules.hint + '</p>' : '') +
      (r.events.list.length
        ? '<div class="summary">' +
          r.events.list
            .map(
              (e) =>
                '<div><b>' +
                names[e.id] +
                '</b><span>' +
                (e.phase === 'done'
                  ? e.result || '已结束'
                  : e.phase === 'live'
                    ? r.events.hint(e)
                    : '前方 ' + Math.ceil(e.start - r.progress) + ' m') +
                '</span></div>',
            )
            .join('') +
          '</div>'
        : '') +
      tireSummary(r) +
      btn('resume', '继续驾驶', '', 'primary') +
      (r.mode !== MODE_ACADEMY ? btn('strategy', '轮胎策略', 'wheel') : '') +
      (r.mode === MODE_FREE
        ? btn('photo', '摄影模式', 'camera') + btn('finish', '结束探索')
        : btn('race', '重新开始')) +
      btn('settings', '设置', 'gear') +
      btn('home', '返回主菜单'),
  )
}
export function result(r: Race) {
  const awardedXP = r.xp + r.achievementXP
  const fresh = cars.filter((c) => c.xp > save.xp - awardedXP && c.xp <= save.xp)
  const unlocks = [
    ...fresh.map((c) => c.name),
    ...([90, 100, 110, 120, 180, 250, 260, 310, 320, 420, 600].some(
      (n) => n > save.xp - awardedXP && n <= save.xp,
    )
      ? ['新零件或涂装']
      : []),
  ]
  modal(
    r.failure && !r.stageResult ? '再试一次' : r.medal + '　+' + awardedXP + ' XP',
    `<p>${modes[r.mode]}　/　${r.v.car.name}${r.newBest ? '　·　个人最佳' : ''}${r.mode === MODE_ACADEMY ? '' : '<br>事件排程 V' + eventVersion + ' ' + seedLabel(r.seed)}</p>
 <h3>${(r.mode === MODE_DUEL || r.mode === MODE_ESCAPE) && r.failure ? clock(r.elapsed) : r.mode === MODE_FREE ? '打卡 ' + r.visits.size + ' / 3' : recordLabel(r.mode, { score: r.rules.score, time: r.elapsed })}${r.rivals.length && r.mode !== MODE_ITEMS && r.mode !== MODE_DUEL && r.mode !== MODE_STUNT && r.mode !== MODE_ESCAPE ? '　P' + (r.stageResult?.place ?? r.place) : ''}</h3>
 ${
   r.stageResult
     ? '<div class="cup-label">' +
       icon('trophy') +
       ' 第 ' +
       (r.stage! + 1) +
       ' 站　+' +
       r.stageResult.points +
       ' 分　·　总排名 P' +
       r.stageResult.rank +
       (r.stageResult.complete
         ? '<br>赛季奖励 +' +
           r.stageResult.reward +
           ' XP' +
           (r.stageResult.rank === 1 ? '　冠军鎏金已解锁' : '')
         : '') +
       '</div>'
     : ''
 }
 <p>${r.mode >= MODE_KNOCKOUT ? r.rules.summary + '<br>' : ''}${r.failure || r.sectors.map((s, i) => 'S' + (i + 1) + '　' + clock(s - (r.sectors[i - 1] ?? 0))).join('　 ')}
 ${r.penalty && r.mode !== MODE_CLOCK ? '<br>含碰撞、维修及重置罚时 ' + r.penalty.toFixed(1) + ' 秒' : ''}
 ${r.earnedAchievements.length ? '<br>新成就　' + r.earnedAchievements.map((a) => a.name + ' +' + a.xp + ' XP').join('、') : ''}
 ${unlocks.length ? '<br>已解锁 ' + unlocks.join('、') : ''}</p>` +
      (r.events.list.length
        ? '<div class="summary">' +
          r.events.list
            .map(
              (e) =>
                '<div><b>' +
                names[e.id] +
                '</b><span>' +
                (e.result ||
                  (e.id === 'double' && r.events.double
                    ? '末圈积分 ×2'
                    : e.phase === 'done'
                      ? '已完成'
                      : '未完成')) +
                '</span></div>',
            )
            .join('') +
          '</div>'
        : '') +
      tireSummary(r) +
      (r.mode === MODE_ACADEMY && !r.failure && r.lesson < 2
        ? btn('lesson' + (r.lesson + 1), '下一课', '', 'primary')
        : '') +
      (r.stageResult
        ? btn('league', r.stageResult.complete ? '查看赛季成绩' : '继续联赛', 'trophy', 'primary')
        : btn('race', '同排程再战', '', 'primary') +
          (r.mode === MODE_ACADEMY ? btn('academy', '课程列表') : btn('brief', '调整赛事'))) +
      btn('home', '返回主菜单'),
  )
}
export function photo(current: number) {
  ui.innerHTML = `<div class="photobar">${choose('时间', 'hour', hours, save.hour)}${choose('天气', 'weather', weather, current)}
 <span>拖动旋转 · 滚轮缩放<br>方向键调角度 · − / + 缩放</span>${btn('snap', '保存照片', 'camera', 'primary')}${btn('resume', '继续驾驶')}</div>`
}
