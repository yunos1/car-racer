import R from '@dimforge/rapier3d-compat'
import { Race } from './race'

export async function initialize() {
  await R.init()
  return Race
}
