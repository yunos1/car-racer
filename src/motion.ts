import { angle, lerp } from './data'

export const dt = 1 / 120
export type Pose = { x: number; y: number; z: number; h: number; pitch: number; roll: number }
export function interpolate(a: Pose, b: Pose, f: number): Pose {
  return {
    x: lerp(a.x, b.x, f),
    z: lerp(a.z, b.z, f),
    y: lerp(a.y, b.y, f),
    h: a.h + angle(b.h - a.h) * f,
    pitch: lerp(a.pitch, b.pitch, f),
    roll: lerp(a.roll, b.roll, f),
  }
}
