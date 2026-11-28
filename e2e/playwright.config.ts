import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  expect: { timeout: 15000 },
  use: { navigationTimeout: 45000, actionTimeout: 20000, channel: 'msedge', launchOptions: { args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] }, baseURL: 'http://localhost:5173' },
});
