import { MODE_DUEL, MODE_KING, MODE_ITEMS } from './data'
import { save } from './save'

export const lookouts = [0.16, 0.47, 0.79]
export const gates = [85, 123]
export const targetPace = [19, 13.8, 16, 14, 24]
export const routeDistance = (length: number, mode: number) =>
  length *
  (mode === 1
    ? 0.84
    : mode === 3 || mode === MODE_DUEL
      ? 3
      : [2, MODE_KING, MODE_ITEMS].includes(mode)
        ? 2
        : 1)
export const thresholds = (length: number, id = save.map, level = save.level) => {
  const gold = (length / targetPace[id]) * [1.23, 1, 0.87][level]
  return [gold, gold * 1.23, gold * 1.56]
}
