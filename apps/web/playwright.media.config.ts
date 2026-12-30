import { defineConfig } from '@playwright/test';
import real from './playwright.real.config';

/**
 * Takes the README's pictures and film from the real app (media/README.md).
 * Not a test suite: CI doesn't run it.
 */
export default defineConfig({
  ...real,
  testDir: './media',
  testMatch: '*.capture.ts',
  retries: 0,
  timeout: 600_000,
  // The app on its dev server, the API and the stand-in GitHub (not the single-site build)
  webServer: Array.isArray(real.webServer) ? real.webServer.slice(0, 3) : real.webServer,
});
