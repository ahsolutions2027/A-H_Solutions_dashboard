import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.ts/,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3001', channel: 'chrome' },
  workers: 1,
});
