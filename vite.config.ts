import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as { version?: string };
const appVersion = pkg.version || '0.0.0';
// Compute build date strictly in India Time (Asia/Kolkata, UTC+05:30)
const istNow = new Date(Date.now() + 330 * 60 * 1000);
const buildDate = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}-${String(istNow.getUTCDate()).padStart(2, '0')}`;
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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (
            norm.includes('/OwnerConsolePanel') ||
            norm.includes('/VendorOrgModules') ||
            norm.includes('/VendorPlanDesignerPro') ||
            norm.includes('/VendorReleaseControlsHub') ||
            norm.includes('/VendorDocumentPreviewModal') ||
            norm.includes('/vendorConsoleEngine') ||
            norm.includes('/vendorUpgradeEngine') ||
            norm.includes('/vendorSuiteEngine') ||
            norm.includes('/VendorSuite')
          ) {
            return 'vendor-console';
          }
          if (norm.includes('/src/components/retail/') || norm.includes('/RetailFlowWorkspacePanel') || norm.includes('/src/lib/retail')) {
            return 'retailflow';
          }
          if (norm.includes('node_modules/tesseract.js')) {
            return 'ocr-tesseract';
          }
          if (norm.includes('node_modules/@zxing')) {
            return 'zxing-barcode';
          }
          if (norm.includes('node_modules/jspdf')) {
            return 'pdf-export';
          }
          if (norm.includes('node_modules/firebase') || norm.includes('node_modules/@firebase')) {
            return 'firebase-sdk';
          }
          if (norm.includes('/src/components/reports/') || norm.includes('/src/lib/reports/')) {
            return 'reports-suite';
          }
          return undefined;
        }
      }
    }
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
        share_target: {
          action: '/',
          method: 'GET',
          params: {
            title: 'sharedTitle',
            text: 'sharedText',
            url: 'sharedUrl'
          }
        },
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
