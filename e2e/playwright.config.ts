import { defineConfig, devices } from '@playwright/test';

/* Chained user journeys against a built copy of the site (vite preview). The app's own
   install is untouched: this folder has its own package.json. Runs in GitHub Actions on
   every push; it never deploys. */
const base = {
  baseURL: process.env.BASE || 'http://localhost:4173',
  geolocation: { latitude: -33.9249, longitude: 18.4241 },
  permissions: ['geolocation'],
  locale: 'en-ZA',
  timezoneId: 'Africa/Johannesburg',
  trace: 'retain-on-failure' as const,
  screenshot: 'only-on-failure' as const,
};
export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 3 : undefined,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'results.json' }]],
  projects: [
    { name: 'phone', use: { ...base, ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { ...base, viewport: { width: 1280, height: 900 } } },
  ],
});
