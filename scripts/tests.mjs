import { spawnSync } from 'node:child_process'
for (const name of [
  'performance',
  'input',
  'profiles',
  'fairness',
  'balance',
  'strategy',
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
    env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.test.json' },
    stdio: 'inherit',
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
