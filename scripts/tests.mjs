import { spawnSync } from 'node:child_process'
for (const name of [
  'performance',
  'handling',
  'camera',
  'stability',
  'input',
  'profiles',
  'fairness',
  'balance',
  'weather',
  'drive',
  'incidents',
  'terrain',
  'events',
  'dynamics',
  'coverage',
  'checks',
  'items',
  'challenges',
  'league',
]) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'tests/' + name + '.ts'], {
    stdio: 'inherit',
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
