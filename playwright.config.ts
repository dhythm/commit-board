import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:3101';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  use: { baseURL },
  webServer: {
    command: 'npm run start',
    env: { PORT: '3101', PGLITE_DATA_DIR: './.pglite-e2e' },
    url: baseURL,
    reuseExistingServer: false,
  },
});
