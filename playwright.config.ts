import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const port = 4178;
export default defineConfig({
  testDir: './test/browser',
  workers: 1,
  reporter: 'list',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL || undefined } },
    { name: 'firefox', grep: /@core/, use: { browserName: 'firefox' } },
    { name: 'webkit', grep: /@core/, use: { browserName: 'webkit' } },
  ],
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run seed && npm start',
    url: 'http://127.0.0.1:' + port + '/api/catalog',
    env: {
      DATABASE_PATH: join(tmpdir(), 'afterhours-playwright-' + randomUUID() + '.sqlite'),
      NODE_ENV: 'test',
      ENABLE_REVIEWER_LOGIN: '1',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'local-playwright-secret-not-for-production',
      ADMIN_EMAIL: 'admin@afterhours.test',
      ADMIN_PASSWORD: 'afterhours-admin',
    },
    timeout: 20000,
  },
});
