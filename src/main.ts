import './style.css'
import './panels.css'
import { Renderer } from './render'
import { Course } from './course'
import { beginSeason, calendar, restoreSeason } from './league'
import type { Race } from './race'
import { Input } from './input'
import { dt } from './motion'
import {
  commit,
  exportProfile,
  importProfile,
  selectSeed,
  prefs,
  save,
  tune,
  available,
  normalize,
} from './save'
import {
  cars,
  wrap,
  defaults,
  defaultTune,
  maps,
  clamp,
  MODE_ACADEMY,
  MODE_FREE,
  type Action,
} from './data'
import { folder } from './sync'
import { reservedKey } from './profile'
import { Sound } from './audio'
import { ui, home } from './ui'
import { hud, updateHud } from './hud'
import { pitMenu } from './strategyUI'
import * as M from './menus'
const loader = document.querySelector('#load')!
const progress = loader.querySelector('progress')!
progress.value = 39
let RaceClass: typeof Race | undefined
let starting = false
async function initialize() {
  const engine = await import('./engine')
  RaceClass = await engine.initialize()
}
// The self-contained edition already has the bytes and supports immediate
// keyboard starts. The web menu and garage require no physics download.
if (location.protocol === 'file:') await initialize()
progress.value = 72
restoreSeason()
normalize()
const display = new Renderer(),
  sound = new Sound()
let screen = 'home',
  race: Race | undefined,
  tele = false,
  acc = 0,
  last = 0,
  stamp = 0
let garageTab = 0,
  settingsTab = 0,
  compare = save.car === 0 ? 1 : 0,
  lesson = 0,
  waiting: Action | undefined
let pitFromPause = false
let lastCue = -Infinity
let previous = 'home',
  fromGarage = 'home',
  drag = false,
  lastX = 0,
  lastY = 0
const apply = () => {
  document.documentElement.style.setProperty('--scale', String(prefs.scale * 0.01))
  display.canvas.style.filter = 'brightness(' + prefs.brightness + '%)'
  document.body.classList.toggle('reduce', prefs.reduce)
  sound.volume()
  if (race) {
    race.v.sensitivity = prefs.sensitivity * 0.01
    race.v.manual = prefs.manual
  }
}
function free() {
  if (!race) return
  race.v.dispose()
  race = undefined
  normalize()
  display.build(new Course())
  display.rig.last = -1
}
async function startEngine() {
  if (starting) return
  starting = true
  const status = document.createElement('div')
  status.className = 'pad-status'
  status.setAttribute('role', 'status')
  status.textContent = '正在加载物理引擎…'
  document.body.append(status)
  ui.inert = true
  try {
    await initialize()
    status.remove()
  } catch {
    status.textContent = '物理引擎加载失败，请检查网络并刷新页面'
    window.setTimeout(() => status.remove(), 4500)
    return
  } finally {
    starting = false
    ui.inert = false
  }
  show('race')
}
function show(name: string) {
  if (name === 'race' && !RaceClass) {
    void startEngine()
    return
  }
  const was = screen
  if (name === 'garage' && was !== name) fromGarage = was
  if (name === 'settings' && was !== name) {
    previous = was
    settingsTab = 0
  }
  if (!['race', 'pause', 'settings', 'photo', 'result', 'strategy'].includes(name)) free()
  screen = name
  waiting = undefined
  if (name === 'home') {
    if (!display.land) display.build(new Course())
    home()
  } else if (name === 'garage') M.garage(garageTab, compare)
  else if (name === 'brief') {
    if (save.mode === MODE_ACADEMY) save.mode = 0
    M.brief()
  } else if (name === 'board') {
    if (save.mode === MODE_FREE || save.mode === MODE_ACADEMY) save.mode = 0
    M.board()
  } else if (name === 'achievements') M.achievementBoard()
  else if (name === 'league') M.league()
  else if (name === 'academy') M.academy()
  else if (name === 'settings') M.settings(settingsTab, waiting, !!race)
  else if (name === 'race') {
    const stage = was === 'league' ? save.season?.results.length : race?.stage
    const school = was === 'academy' || race?.mode === MODE_ACADEMY
    const Race = RaceClass!
    race?.v.dispose()
    if (school) {
      const restore = {
        mode: save.mode,
        map: save.map,
        car: save.car,
        weather: save.weather,
        reverse: save.reverse,
      }
      Object.assign(save, { mode: MODE_ACADEMY, map: 0, car: 0, weather: 0, reverse: false })
      race = new Race(lesson)
      race.v.tune = defaultTune(cars[0])
      race.v.manual = false
      Object.assign(save, restore)
    } else {
      race = new Race(0, race?.seed, stage)
    }
    acc = 0
    lastCue = -Infinity
    stamp = -100
    last = -1
    display.build(race.road, race)
    display.rig.last = -1
    hud()
    updateHud(race, tele)
  } else if (name === 'pause' && race) M.pause(race)
  else if (name === 'strategy' && race) {
    pitFromPause = was === 'pause'
    pitMenu(race)
  } else if (name === 'photo' && race) M.photo(race.road.weather)
  else if (name === 'result' && race) {
    race.settle()
    M.result(race)
  }
  commit()
}
function mapChange(id: number) {
  save.map = wrap(id, maps.length)
  save.weather = maps[save.map].weathers[0]
  save.hour = maps[save.map].hour
  normalize()
  display.car()
  show(screen)
}
function refreshProfile() {
  restoreSeason()
  compare = save.car === 0 ? 1 : 0
  display.build(new Course())
  apply()
  show('settings')
}
async function syncFolder(action: string) {
  ui.inert = true
  let message = ''
  try {
    if (action === 'folderChoose') message = await folder.choose()
    else if (action === 'folderPush') message = await folder.push()
    else if (action === 'folderPull') {
      message = await folder.pull()
      refreshProfile()
    } else {
      folder.disconnect()
      message = '同步文件夹已断开。'
    }
  } catch (error) {
    message = error instanceof DOMException && error.name === 'AbortError'
      ? '已取消。' : '无法读写同步文件夹，请检查权限和可用空间。'
  } finally {
    ui.inert = false
  }
  M.settings(settingsTab)
  ui.querySelector('.profile-status')!.textContent = message
}
function action(id: string) {
  if (id === 'seasonStart') {
    if (!save.season || save.season.results.length === calendar.length) beginSeason()
    show('race')
  } else if (id === 'sound') {
    prefs.mute = !prefs.mute
    sound.volume()
    home()
  } else if (id === 'expand') {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => {})
  } else if (screen === 'strategy' && race && (id.startsWith('fit') || id === 'cancelPit')) {
    race.strategy.queue(id === 'cancelPit' ? undefined : +id.slice(3))
    action('back')
  } else if (id === 'back') {
    if (screen === 'strategy') {
      if (pitFromPause) show('pause')
      else action('resume')
    } else if (screen === 'settings') show(previous)
    else if (screen === 'garage') show(fromGarage === 'brief' ? 'brief' : 'home')
    else if (screen === 'photo' || screen === 'pause') action('resume')
    else show('home')
  } else if (id === 'resume' && race) {
    screen = 'race'
    hud()
    updateHud(race, tele)
    last = -1
  } else if (id === 'finish' && race) {
    race.end = true
    show('result')
  } else if (id === 'snap' && race) {
    display.draw(0, last * 0.001, race, acc / dt, false, true)
    const a = document.createElement('a')
    a.download = '驭境巡航-' + Date.now() + '.png'
    a.href = display.canvas.toDataURL('image/png')
    a.click()
  } else if (id.startsWith('folder') && screen === 'settings' && !race && settingsTab === 4) {
    void syncFolder(id)
    return
  } else if (id === 'exportSave') {
    const a = document.createElement('a')
    a.download = '驭境巡航-存档-' + new Date().toISOString().slice(0, 10) + '.json'
    a.href = URL.createObjectURL(new Blob([exportProfile()], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 0)
  } else if (id === 'importSave' && !race) {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      const data = await file.text().catch(() => undefined)
      if (screen !== 'settings' || race) return
      const ok = importProfile(data)
      if (ok) refreshProfile()
      const status = ui.querySelector<HTMLElement>('.profile-status')
      if (status) status.textContent = ok ? '存档已导入并校验' : '导入失败，请检查格式和存储空间。当前进度已保留'
    }
    input.click()
  } else if (id === 'prev' || id === 'next' || id.startsWith('car')) {
    if (id.startsWith('car')) save.car = +id.slice(3)
    else
      do {
        save.car = wrap(save.car + (id === 'next' ? 1 : -1), cars.length)
      } while (!available(save.car))
    if (compare === save.car) compare = (save.car + 1) % cars.length
    normalize()
    display.car()
    show(screen)
  } else if (id.startsWith('map'))
    mapChange(id === 'mapPrev' ? save.map - 1 : id === 'mapNext' ? save.map + 1 : +id.slice(3))
  else if (id.startsWith('tab')) {
    garageTab = +id.slice(3)
    show('garage')
  } else if (id.startsWith('paint')) {
    tune().paint = +id.slice(5)
    display.car()
    show('garage')
  } else if (id === 'factory') {
    const t = tune(),
      { paint, sticker, light, rim } = t
    Object.assign(t, defaultTune(cars[save.car]), { paint, sticker, light, rim })
    display.car()
    show('garage')
  } else if (id.startsWith('lesson')) {
    lesson = +id.slice(6)
    show('race')
  } else if (id.startsWith('settingsTab')) {
    settingsTab = +id.slice(11)
    show('settings')
  } else if (id.startsWith('bind-')) {
    waiting = id.slice(5) as Action
    M.settings(settingsTab, waiting, !!race)
  } else if (id === 'resetKeys') {
    prefs.keys = { ...defaults }
    show('settings')
  } else show(id)
  commit()
}
ui.onclick = (e) => {
  const b = (e.target as HTMLElement).closest('button')
  if (b) {
    sound.start()
    sound.tap()
    action(b.dataset.action!)
  }
}
ui.oninput = (e) => {
  const el = e.target as HTMLInputElement,
    id = el.dataset.id!
  if (!id) return
  const value =
    el.type === 'checkbox' ? el.checked : id === 'reverse' ? !!Number(el.value) : +el.value
  if (id === 'eventSeed') {
    selectSeed(+el.value)
    show(screen)
    return
  }
  if (id === 'leagueLevel') {
    save.leagueLevel = Number(value)
    commit()
    return
  }
  if (id === 'map') {
    mapChange(+el.value)
    return
  }
  if (id === 'compare') {
    compare = +el.value
    show('garage')
    return
  }
  if (id.startsWith('t.')) {
    Object.assign(tune(), { [id.slice(2)]: value })
    if (['t.sticker', 't.rim', 't.light', 't.tire'].includes(id)) display.car()
  } else if (id.startsWith('p.')) {
    Object.assign(prefs, { [id.slice(2)]: value })
    if (id === 'p.demo') {
      normalize()
      display.car()
      show('settings')
    }
    if (id === 'p.quality' || id === 'p.adaptive') {
      // Recreate visual resources only. Keep the live road, events and physics.
      display.build(race?.road ?? new Course(), race)
    }
    apply()
  } else Object.assign(save, { [id]: value })
  if (el.nextElementSibling?.tagName === 'OUTPUT') el.nextElementSibling.textContent = el.value
  if (screen === 'photo' && el.tagName === 'SELECT') el.blur()
  if (screen === 'brief' || screen === 'board' || screen === 'league') show(screen)
  if (screen === 'photo' && race && id === 'weather') {
    race.strategy.photo(+el.value)
  }
  commit()
}
function press(a: Action) {
  if (ui.inert) return
  if (screen === 'race' && race) {
    if (a === 'pause') show('pause')
    if (a === 'cam') {
      prefs.view = wrap(prefs.view + 1, 5)
      commit()
    }
    if (a === 'reset' && race.countdown <= 0) {
      race.reset()
      display.rig.last = -1
    }
    if (a === 'tele') tele = !tele
    if (a === 'flow') race.activate()
    if (a === 'item') race.rules.powers?.use()
    if (a === 'service' && race.mode !== MODE_ACADEMY) show('strategy')
    if (a === 'manual' && !race.v.electric) {
      prefs.manual = race.v.manual = !race.v.manual
      race.say(prefs.manual ? '手动换挡' : '自动换挡')
      commit()
    }
    if (race.v.manual && (a === 'up' || a === 'down')) race.v.change(a === 'up' ? 1 : -1)
    if (a === 'photo' && race.mode === MODE_FREE) show('photo')
  } else if (screen === 'strategy') {
    if (a === 'pause' || a === 'reset') action('back')
    else if (a === 'service') (document.activeElement as HTMLButtonElement)?.click()
    else if (['left', 'right', 'gas', 'brake', 'up', 'down'].includes(a)) {
      const list = Array.from(ui.querySelectorAll<HTMLButtonElement>('button:enabled'))
      const index = list.indexOf(document.activeElement as HTMLButtonElement)
      const step = ['left', 'gas', 'down'].includes(a) ? -1 : 1
      list[wrap(index + step, list.length)].focus()
    }
  } else if (screen === 'pause' && a === 'service' && race?.mode !== MODE_ACADEMY) {
    show('strategy')
  } else if (screen === 'home') {
    if (a === 'left' || a === 'right') action(a === 'left' ? 'prev' : 'next')
    if (a === 'gas' || a === 'brake') {
      const list = [...ui.querySelectorAll('nav button')] as HTMLButtonElement[]
      const index = list.indexOf(document.activeElement as HTMLButtonElement)
      list[
        index < 0
          ? a === 'gas'
            ? list.length - 1
            : 0
          : wrap(index + (a === 'gas' ? -1 : 1), list.length)
      ].focus()
    }
  } else if (a === 'pause' || (screen === 'photo' && a === 'photo')) action('back')
}
window.addEventListener(
  'keydown',
  (e) => {
    if (ui.inert || e.metaKey || e.ctrlKey || e.altKey || reservedKey(e.code)) return
    sound.start()
    if (waiting) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat || !e.code) return
      const other = (Object.keys(defaults) as Action[]).find((a) => prefs.keys[a] === e.code)
      if (other) prefs.keys[other] = prefs.keys[waiting]
      prefs.keys[waiting] = e.code
      waiting = undefined
      show('settings')
      return
    }
    if (screen === 'strategy' && /^Digit[1-5]$/.test(e.code)) {
      e.preventDefault()
      if (!e.repeat)
        ui.querySelector<HTMLButtonElement>(
          '[data-action="fit' + (+e.code.slice(-1) - 1) + '"]',
        )?.click()
      return
    }
    if (e.code === 'Escape' && screen !== 'race' && screen !== 'home') {
      e.preventDefault()
      action('back')
      return
    }
    if (screen === 'photo' && e.code === 'Enter' && document.activeElement === document.body) {
      e.preventDefault()
      action('snap')
      return
    }
    if ((e.code === 'Equal' || e.code === 'Minus') && screen === 'photo') {
      display.rig.distance = clamp(
        display.rig.distance + (e.code === 'Equal' ? -0.45 : 0.45),
        3.7,
        14,
      )
    }
    if (
      e.code === 'Enter' &&
      document.activeElement === document.body &&
      !e.repeat &&
      screen !== 'race'
    ) {
      if (screen === 'home') show('brief')
      else if (screen === 'brief') show('race')
      else if (screen === 'pause') action('resume')
      else if (screen === 'league') action('seasonStart')
      else if (screen === 'result') show(race?.stage !== undefined ? 'league' : 'race')
    }
  },
  true,
)
const padStatus = document.createElement('div')
padStatus.className = 'pad-status'
padStatus.setAttribute('role', 'status')
document.body.append(padStatus)
let padTimer = 0
const input = new Input(press, (connected) => {
  padStatus.textContent = connected ? '手柄已连接' : '手柄已断开，可继续使用键盘'
  clearTimeout(padTimer)
  padTimer = window.setTimeout(() => (padStatus.textContent = ''), 2400)
  if (!connected && screen === 'race') show('pause')
})
window.addEventListener('blur', () => {
  if (screen === 'race') show('pause')
})
window.addEventListener('pointerdown', (e) => {
  if (
    (screen === 'garage' || screen === 'photo') &&
    !(e.target as Element).closest('button,.panel,select,input,.photobar')
  ) {
    drag = true
    lastX = e.clientX
    lastY = e.clientY
  }
})
window.addEventListener('pointerup', () => (drag = false))
window.addEventListener('pointermove', (e) => {
  if (!drag) return
  const dx = e.clientX - lastX,
    dy = e.clientY - lastY
  if (screen === 'garage') display.rotation -= dx * 0.008
  if (screen === 'photo') {
    display.rig.photoYaw -= dx * 0.008
    display.rig.photoY = clamp(display.rig.photoY + dy * 0.006, 0.01, 1.46)
  }
  lastX = e.clientX
  lastY = e.clientY
})
window.addEventListener('wheel', (e) => {
  if (screen === 'photo')
    display.rig.distance = clamp(display.rig.distance + e.deltaY * 0.012, 3.7, 14)
})
function frame(ms: number) {
  const delta = last < 0 ? 0 : clamp((ms - last) * 0.001, 0, 0.25)
  last = ms
  const controls = input.read()

  if (race && screen === 'race') {
    if (race.countdown <= 0 && !document.hidden) display.adapt(delta)
    acc += delta
    while (acc + 1e-10 >= dt) {
      race.tick(controls)
      acc = Math.max(0, acc - dt)
    }
    if (race.events.announcedAt > lastCue) {
      lastCue = race.events.announcedAt
      if (prefs.cues && !prefs.mute) sound.tap(740, 0.19, 0.15)
    }
    if (ms - stamp > 47) {
      updateHud(race, tele)
      stamp = ms
    }
    if (race.end) {
      sound.tap(880, 0.3)
      show('result')
    }
  }
  if (screen === 'photo') {
    display.rig.photoYaw += controls.steer * delta * 1.4
    display.rig.photoY = clamp(
      display.rig.photoY + (controls.gas - controls.brake) * delta,
      0.01,
      1.46,
    )
  }
  sound.update(screen === 'race' && !race?.strategy.pit.active ? race?.v : undefined)
  display.draw(delta, ms * 0.001, race, acc / dt, screen === 'garage', screen === 'photo')
  requestAnimationFrame(frame)
}
apply()
show('home')
progress.value = 100
requestAnimationFrame((ms) => {
  frame(ms)
  loader.remove()
})
