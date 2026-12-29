import { clock, weather } from './data'
import { names } from './events'
import { compounds } from './tires'
import { save, storeGhost } from './save'
import { Course } from './course'
import { route } from './map'
import type { Recording, Change } from './schedule'

// The timeline operates on 10 Hz sample indices. Editing the playback
// range never alters a timed lap, the pose samples or the event schedule.
export function attachReplay(root: HTMLElement, run: Recording) {
  const panel = root.closest('details')!
  const last = run.frames.length - 1
  let [start, end] = run.clip ?? [0, last]
  let index = start
  let road: Course | undefined
  let frame: number | undefined
  let origin = 0
  const events = run.eventTimes?.map((e, i) =>
    e.start * 10 <= last ? '<button data-jump="' + Math.round(e.start * 10) + '">' +
      names[run.events[i].id] + '</button>' : '').join('') ?? ''
  root.innerHTML = `<canvas width="640" height="315" aria-label="幽灵车辆的赛道位置"></canvas>
    <input aria-label="回放进度" type="range" min="0" max="${last}" value="${index}">
    <output></output>
    <div class="row"><button data-edit="play">播放</button><button data-edit="start">设起点</button>
    <button data-edit="end">设终点</button><button data-edit="reset">整圈</button>
    <button data-edit="save">保存片段</button></div>
    <div class="row">${events}</div><span role="status"></span>`
  const canvas = root.querySelector('canvas')!
  const seek = root.querySelector('input')!
  const output = root.querySelector('output')!
  const play = root.querySelector<HTMLButtonElement>('[data-edit="play"]')!
  const status = root.querySelector('span')!
  const at = (list: Change[]) => {
    let i = 0
    while (list[i + 1]?.time <= index / 10) i++
    return list[i].id
  }
  function draw() {
    road ??= new Course(save.map, save.reverse, save.weather)
    seek.value = String(index)
    const f = run.frames[index]
    route(canvas, road, undefined, 0, { x: f[0] / 100, z: f[2] / 100, h: f[3] / 1000 })
    const active = run.eventTimes?.flatMap((event, i) =>
      index >= Math.round(event.start * 10) && index <= Math.round(event.end * 10)
        ? [names[run.events[i].id]] : []) ?? []
    output.textContent = [clock(index / 10), weather[at(run.weather)],
      compounds[at(run.tires)].name, ...active].join(' · ')
    seek.setAttribute('aria-valuetext', output.textContent)
  }
  function range() {
    status.textContent = '片段 ' + clock(start / 10) + ' – ' + clock(end / 10)
  }
  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    play.textContent = '播放'
  }
  function tick(ms: number) {
    if (frame === undefined) return
    if (!root.isConnected || !panel.open) return stop()
    const next = Math.min(end, Math.max(start, Math.floor((ms - origin) / 100)))
    if (next !== index) {
      index = next
      draw()
    }
    if (index === end) return stop()
    frame = requestAnimationFrame(tick)
  }
  panel.ontoggle = () => {
    if (!panel.open) return stop()
    range()
    draw()
  }
  seek.oninput = () => {
    stop()
    index = Number(seek.value)
    draw()
  }
  root.onclick = event => {
    event.stopPropagation()
    const button = (event.target as Element).closest('button')
    if (!button) return
    const playing = frame !== undefined
    stop()
    if (button.dataset.jump) index = Number(button.dataset.jump)
    switch (button.dataset.edit) {
      case 'play':
        if (playing) return
        if (index < start || index >= end) index = start
        origin = performance.now() - index * 100
        play.textContent = '暂停'
        frame = requestAnimationFrame(tick)
        break
      case 'start':
        start = Math.min(index, last - 1)
        end = Math.max(start + 1, end)
        break
      case 'end':
        end = Math.max(index, 1)
        start = Math.min(start, end - 1)
        break
      case 'reset':
        start = index = 0
        end = last
        break
      case 'save':
        status.textContent = storeGhost({ ...run, clip: [start, end] })
          ? '已保存 ' + clock(start / 10) + ' – ' + clock(end / 10) : '保存失败，请检查可用空间'
        return
    }
    range()
    draw()
  }
}
