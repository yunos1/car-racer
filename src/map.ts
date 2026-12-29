import { Course, surfaces } from './course'
import { prefs } from './save'
import { pitMarkers } from './strategy'
import type { Race } from './race'
import { lookouts, routeDistance } from './competition'
import { supplies } from './powerups'
import { checkpoints } from './challenges'
import { MODE_FREE, MODE_KING, MODE_CLOCK, MODE_ITEMS, MODE_ESCAPE } from './data'
export const swatch = (id: number) =>
  prefs.colors
    ? [
        '#f0f0f0',
        '#47c4ff',
        '#f89933',
        '#ffd73b',
        '#ffffff',
        '#9c83ff',
        '#df6998',
        '#09e7d8',
        '#87a2b7',
        '#dcac91',
        '#f5cb8c',
        '#f4dfb7',
        '#13edff',
        '#507cff',
      ][id]
    : surfaces[id].color
// Only the moving markers need the full map refresh rate. Redraw the road
// on a gate/obstacle change, and periodically while wheel tracks are drying.
type BaseMap = {
  road: Course
  canvas: HTMLCanvasElement
  colors: boolean
  open: boolean
  patches: Course['patches']
  wet: number
  updated: number
  X: (x: number) => number
  Z: (z: number) => number
}
const baseMaps = new WeakMap<HTMLCanvasElement, BaseMap>()
export function route(
  canvas: HTMLCanvasElement,
  road: Course,
  race?: Race,
  previewMode = 0,
  replay?: { x: number; z: number; h: number },
) {
  let c = canvas.getContext('2d')!,
    w = canvas.width,
    h = canvas.height
  c.clearRect(0, 0, w, h)
  const now = performance.now()
  const base = race && baseMaps.get(canvas)
  const reusable = base && base.road === road && base.open === road.cutOpen &&
    base.colors === prefs.colors && base.patches === road.patches &&
    base.canvas.width === w && base.canvas.height === h &&
    (!road.wet && !base.wet || now - base.updated < 500)
  let X: BaseMap['X'], Z: BaseMap['Z']
  if (reusable) {
    X = base.X
    Z = base.Z
    c.drawImage(base.canvas, 0, 0)
  } else {
    const x = road.points.map(p => p.x), z = road.points.map(p => p.z)
    const x0 = Math.min(...x), z0 = Math.min(...z)
    const a = Math.max(...x) - x0, b = Math.max(...z) - z0
    const scale = Math.min((w - 60) / a, (h - 54) / b)
    X = x => (x - x0 - a / 2) * scale + w / 2
    Z = z => (z - z0 - b / 2) * scale + h / 2
    if (race) {
      const layer = base?.canvas ?? document.createElement('canvas')
      layer.width = w
      layer.height = h
      baseMaps.set(canvas, { road, canvas: layer, open: road.cutOpen, colors: prefs.colors,
        patches: road.patches, wet: road.wet, updated: now, X, Z })
      c = layer.getContext('2d')!
    }
  }
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const mode = race?.mode ?? previewMode
  const limit = mode === 1 ? 0.84 * road.length : road.length
  const segment = (
    s: number,
    t: number,
    offset: (s: number) => number,
    color: string,
    weight: number,
  ) => {
    const p = road.at(s, offset(s)),
      q = road.at(t, offset(t))
    c.lineWidth = weight
    c.strokeStyle = color
    c.beginPath()
    c.moveTo(X(p.x), Z(p.z))
    c.lineTo(X(q.x), Z(q.z))
    c.stroke()
  }
  const main = () => 0
  if (!reusable) for (const outline of [true, false]) {
    for (let s = 0; s < limit; s += road.step * 3) {
      const t = Math.min(s + road.step * 3, limit)
      segment(s, t, main, outline ? '#071225' : swatch(road.ground(s)), outline ? 13 : race ? 6 : 8)
    }
    for (const j of road.junctions) {
      const closed = j.type === 'cut' && !road.cutOpen
      const offset = (s: number) => road.lane(s, j.type)
      for (let s = j.start - 36; s < Math.min(j.end + 36, limit); s += 4) {
        if (closed && Math.floor((s - j.start + 36) / 10) % 2) continue
        const color =
          j.type === 'ridge'
            ? '#ffbe57'
            : j.type === 'cut'
              ? closed
                ? '#92a7b6'
                : '#b5ff69'
              : '#40e5ff'
        segment(
          s,
          Math.min(s + 4, limit),
          offset,
          outline ? '#071225' : color,
          outline ? 9 : closed ? 2.5 : 5,
        )
      }
    }
  }
  if (race && !reusable) {
    const layer = c.canvas
    c = canvas.getContext('2d')!
    c.drawImage(layer, 0, 0)
  }
  if (race)
    for (const e of race.events.list) {
      if (e.phase === 'done' || e.start - race.progress > road.length) continue
      if (e.id === 'yellow' || e.id === 'sprint') {
        for (let s = e.start; s < e.end; s += 5)
          segment(s, s + 5, main, e.id === 'yellow' ? '#ffcc33' : '#54acff', 7)
      }
      for (const p of e.patches) dot(p.s, e.id === 'repair' ? '#62ffad' : '#f3662b', 5, p.d)
    }
  function dot(s: number, color: string, size: number, d = 0) {
    const p = road.at(s, d)
    c.fillStyle = color
    c.strokeStyle = '#081526'
    c.lineWidth = 3
    c.beginPath()
    c.arc(X(p.x), Z(p.z), size, 0, Math.PI * 2)
    c.fill()
    c.stroke()
  }
  dot(0, '#ffffff', 9)
  if (mode === 1) dot(road.length * 0.84, '#ffa032', 10)
  if (mode === MODE_FREE)
    lookouts.forEach((u, i) =>
      dot(road.length * u, race?.visits.has(i) ? '#8fddbb' : '#ffd540', 10),
    )
  if (mode === MODE_CLOCK)
    (race?.rules.gates ?? checkpoints(road)).forEach((s, i, list) => {
      const next = (race?.rules.passed ?? 0) % list.length === i
      dot(s, next ? '#ffdf75' : '#71f4b5', next ? 9 : 5)
    })
  if (mode === MODE_ITEMS) for (const u of supplies) dot(u * road.length, '#db8dff', 7)
  const gates = pitMarkers(mode, road.length, routeDistance(road.length, mode))
  if (gates.length) {
    c.save()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'bold 15px Arial'
    for (const s of gates) {
      const p = road.at(s)
      dot(s, '#a879ff', 11)
      c.fillStyle = '#fff'
      c.fillText('P', X(p.x), Z(p.z) + 1)
    }
    c.restore()
  }
  const pose = race?.v.pose ?? replay
  if (!pose) return
  if (race) for (const [i, rival] of race.rivals.entries())
    dot(
      rival.s,
      race.mode === MODE_ESCAPE || (race.mode === MODE_KING && i === race.target)
        ? '#ff5b4a'
        : '#ffde56',
      7,
      rival.d,
    )
  c.save()
  c.translate(X(pose.x), Z(pose.z))
  c.rotate(pose.h)
  c.beginPath()
  c.moveTo(0, -18)
  c.lineTo(12, 13)
  c.lineTo(0, 8)
  c.lineTo(-12, 13)
  c.closePath()
  c.fillStyle = '#ff5c26'
  c.strokeStyle = '#fff'
  c.lineWidth = 3
  c.fill()
  c.stroke()
  c.restore()
  if (race?.mode === MODE_KING) {
    c.beginPath()
    c.arc(
      X(race.target < 0 ? pose.x : race.rivals[race.target].pose.x),
      Z(race.target < 0 ? pose.z : race.rivals[race.target].pose.z),
      14,
      0,
      Math.PI * 2,
    )
    c.strokeStyle = '#ff5b4a'
    c.lineWidth = 3
    c.stroke()
  }
}

export function profile(canvas: HTMLCanvasElement, road: Course, mode: number) {
  const c = canvas.getContext('2d')!,
    w = canvas.width,
    h = canvas.height
  const limit = road.length * (mode === 1 ? 0.84 : 1)
  const heights = road.points.map((p) => p.y)
  const low = Math.min(...heights, -10),
    high = Math.max(...heights)
  const y = (alt: number) => h - 6 - ((alt - low) / (high - low)) * (h - 12)
  const x = (s: number) => (s / limit) * w
  c.fillStyle = '#19a5bb3b'
  c.fillRect(0, y(0), w, h)
  c.lineWidth = 2.5
  c.strokeStyle = '#eef4fc'
  c.beginPath()
  for (let s = 0; s <= limit; s += road.step) c.lineTo(x(s), y(road.at(s).y))
  c.stroke()
  for (const j of road.junctions) {
    if (j.type === 'cut') continue
    c.beginPath()
    for (let s = j.start; s <= Math.min(limit, j.end); s += road.step) {
      c.lineTo(x(s), y(road.at(s, road.lane(s, j.type), j.type).y))
    }
    c.strokeStyle = j.type === 'dive' ? '#40e5ff' : '#ffbe57'
    c.stroke()
  }
}
