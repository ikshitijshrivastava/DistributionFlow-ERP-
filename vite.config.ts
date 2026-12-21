import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as { version?: string };
const appVersion = pkg.version || '0.0.0';
const istNow = new Date(Date.now() + 330 * 60 * 1000);
const buildDate = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}-${String(istNow.getUTCDate()).padStart(2, '0')}`;
const rawSha = process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || '';
const buildId = (rawSha ? rawSha.slice(0, 7) : `b${buildDate.replace(/-/g, '').slice(2)}`).toLowerCase();
const isDemoOrPracticeBuild =
  process.env.VITE_DEMO_BUILD === 'true' ||
  process.env.VITE_PRACTICE_BUILD === 'true' ||
  process.env.NODE_ENV === 'test';
const rawProductMode = (process.env.VITE_PRODUCT_MODE || 'suite').trim().toLowerCase();
const productBuildMode: 'suite' | 'distributionflow' | 'retailflow' =
  rawProductMode === 'retailflow' || rawProductMode === 'distributionflow' ? rawProductMode : 'suite';
const isRetailFlowSite = productBuildMode === 'retailflow';
const retailFlowPublicUrl = (process.env.VITE_RETAILFLOW_SITE_URL || 'https://retailflow-erp.pages.dev').replace(/\/+$/, '');

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD_DATE__: JSON.stringify(buildDate),
    __APP_BUILD_ID__: JSON.stringify(buildId),
    __APP_DEMO_BUILD__: JSON.stringify(isDemoOrPracticeBuild),
    __PRODUCT_BUILD_MODE__: JSON.stringify(productBuildMode)
  },
  build: {
    rollupOptions: {
      output: {
        // Phase 58 & 61: Pin tiny boot-shared modules BEFORE vendor-console so Vite 8 / Rolldown never pulls
        // boot dependencies into vendor-console, and let dynamic import() split jspdf/tesseract/zxing/fflate naturally!
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (
            norm.includes('node_modules/react/') ||
            norm.includes('node_modules/react-dom/') ||
            norm.includes('node_modules/scheduler/')
          ) {
            return 'react-core';
          }
          if (norm.includes('node_modules/lucide-react/')) {
            return 'ui-icons';
          }
          if (
            norm.endsWith('/package.json') ||
            norm.includes('/src/lib/appVersion.ts') ||
            norm.includes('/src/lib/istDate.ts') ||
            norm.includes('/src/lib/vendorUrlGuard.ts') ||
            norm.includes('/src/lib/errorLogEngine.ts') ||
            norm.includes('/src/lib/bootCacheEngine.ts') ||
            norm.includes('/src/lib/productBuildMode.ts') ||
            norm.includes('/src/lib/siteConfig.ts') ||
            norm.includes('/src/lib/demoUrlLight.ts') ||
            norm.includes('/src/lib/swUpdateManager.ts')
          ) {
            return 'boot-core';
          }
          if (norm.includes('@firebase/firestore') || norm.includes('firebase/firestore')) {
            return 'firebase-firestore';
          }
          if (norm.includes('node_modules/firebase') || norm.includes('node_modules/@firebase')) {
            return 'firebase-auth';
          }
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
          return undefined;
        }
      }
    }
  },
  plugins: [
    react(),
    {
      name: 'product-site-branding-and-routing',
      transformIndexHtml(html) {
        if (!isRetailFlowSite) return html;
        return html
          .replace(/<title>.*?<\/title>/, '<title>RetailFlow — Fast Offline-First Indian Retail POS</title>')
          .replace(/content="#0f172a"/g, 'content="#047857"')
          .replace(/href="\/pwa-192x192\.png"/g, 'href="/retailflow-192x192.png"')
          .replace(/href="\/apple-touch-icon\.png"/g, 'href="/retailflow-apple-touch-icon.png"');
      },
      closeBundle() {
        const distDir = resolve(__dirname, 'dist');
        if (!existsSync(distDir)) return;
        // Phase 61: RetailFlow site hosts pay.html & shop.html; DistributionFlow-only build redirects them to RetailFlow site!
        if (productBuildMode === 'distributionflow') {
          for (const fname of ['pay.html', 'shop.html']) {
            const p = resolve(distDir, fname);
            if (existsSync(p)) rmSync(p, { force: true });
          }
          writeFileSync(
            resolve(distDir, '_redirects'),
            `/pay.html ${retailFlowPublicUrl}/pay.html 301\n/shop.html ${retailFlowPublicUrl}/shop.html 301\n/* /index.html 200\n`,
            'utf-8'
          );
        } else {
          writeFileSync(resolve(distDir, '_redirects'), '/* /index.html 200\n', 'utf-8');
        }
      }
    },
    VitePWA({
      registerType: 'prompt',
      includeAssets: isRetailFlowSite
        ? ['retailflow-192x192.png', 'retailflow-512x512.png', 'retailflow-apple-touch-icon.png', 'retailflow-logo.svg']
        : ['pwa-192x192.png', 'pwa-512x512.png', 'apple-touch-icon.png'],
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{html,css,ico,png,svg,webmanifest}'],
        globIgnores: ['**/tesseract*', '**/jspdf*', '**/vendor-console*', '**/zxing*', '**/html2canvas*'],
        runtimeCaching: [
          {
            urlPattern: ({ request }) =>
              request.destination === 'script' ||
              request.destination === 'style' ||
              request.destination === 'font' ||
              request.destination === 'image',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: isRetailFlowSite ? 'retailflow-assets-swr-v61' : 'distflow-assets-swr-v61',
              expiration: { maxEntries: 120, maxAgeSeconds: 30 * 24 * 60 * 60 }
            }
          }
        ]
      },
      manifest: isRetailFlowSite
        ? {
            id: '/retailflow-pos',
            name: 'RetailFlow',
            short_name: 'RetailFlow',
            description: 'Fast Offline-First Indian Retail POS, Billing, UPI QR & Shop Stock App',
            theme_color: '#047857',
            background_color: '#ecfdf5',
            display: 'standalone',
            orientation: 'any',
            start_url: '/?source=retailflow_pwa',
            scope: '/',
            share_target: {
              action: '/',
              method: 'GET',
              params: { title: 'sharedTitle', text: 'sharedText', url: 'sharedUrl' }
            },
            icons: [
              { src: '/retailflow-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
              { src: '/retailflow-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
            ]
          }
        : {
            id: '/distributionflow-erp',
            name: 'DistributionFlow-ERP',
            short_name: 'DistFlow-ERP',
            description: 'Commercial-Grade Indian Distribution Management ERP (GST, FEFO, SFA, Tally/SAP)',
            theme_color: '#0f172a',
            background_color: '#f8fafc',
            display: 'standalone',
            orientation: 'any',
            start_url: '/?source=distflow_pwa',
            scope: '/',
            share_target: {
              action: '/',
              method: 'GET',
              params: { title: 'sharedTitle', text: 'sharedText', url: 'sharedUrl' }
            },
            icons: [
              { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
              { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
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
