import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const installedChrome = process.platform === 'win32' &&
  existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:4198',
    viewport: { width: 1440, height: 900 },
    channel: process.env.PW_CHANNEL || (installedChrome ? 'chrome' : undefined),
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4198 --strictPort',
    url: 'http://127.0.0.1:4198',
    reuseExistingServer: false,
  },
})
