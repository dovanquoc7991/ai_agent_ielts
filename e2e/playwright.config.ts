import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  use: { channel: 'msedge', baseURL: 'http://localhost:5173' },
});
