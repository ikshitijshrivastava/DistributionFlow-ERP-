import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as { version?: string };
const appVersion = pkg.version || '0.0.0';
const buildDate = new Date().toISOString().slice(0, 10);
const rawSha = process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || '';
const buildId = (rawSha ? rawSha.slice(0, 7) : `b${buildDate.replace(/-/g, '').slice(2)}`).toLowerCase();
const isDemoOrPracticeBuild =
  process.env.VITE_DEMO_BUILD === 'true' ||
  process.env.VITE_PRACTICE_BUILD === 'true' ||
  process.env.NODE_ENV === 'test';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD_DATE__: JSON.stringify(buildDate),
    __APP_BUILD_ID__: JSON.stringify(buildId),
    __APP_DEMO_BUILD__: JSON.stringify(isDemoOrPracticeBuild)
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['pwa-192x192.png', 'pwa-512x512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'DistributionFlow-ERP',
        short_name: 'DistFlow-ERP',
        description: 'Commercial-Grade Indian Distribution Management ERP (GST, FEFO, SFA, Tally/SAP)',
        theme_color: '#0f172a',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    exclude: ['node_modules/**', 'dist/**', 'tests/**/*.emulator.test.ts']
  }
});
