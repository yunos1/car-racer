import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const screenshotPath = (name) => join(tmpdir(), 'ch-' + name + '.jpg')
export function launch(args = ['--enable-unsafe-swiftshader']) {
  const fallback = process.platform === 'win32' && !existsSync(chromium.executablePath())
  return chromium.launch({ args, channel: process.env.BROWSER_CHANNEL || (fallback ? 'chrome' : undefined) })
}
