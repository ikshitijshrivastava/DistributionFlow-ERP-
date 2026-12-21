import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const assetsDir = path.join(distDir, 'assets');
const mode = (process.env.VITE_PRODUCT_MODE || 'suite').trim().toLowerCase();
const budgetKb = mode === 'retailflow' ? 200 : 250;

if (!fs.existsSync(assetsDir)) {
  console.log('dist/assets not found; skipping bundle size report.');
  process.exit(0);
}

const files = fs
  .readdirSync(assetsDir)
  .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
  .map((name) => {
    const full = path.join(assetsDir, name);
    const buf = fs.readFileSync(full);
    const gzipBytes = zlib.gzipSync(buf, { level: 9 }).length;
    return {
      name,
      rawBytes: buf.length,
      gzipBytes,
      content: name.endsWith('.js') ? buf.toString('utf8') : ''
    };
  })
  .sort((a, b) => b.gzipBytes - a.gzipBytes);

const byName = new Map(files.map((f) => [f.name, f]));
const kb = (b) => `${(b / 1024).toFixed(1)} KB`;

const indexHtmlPath = path.join(distDir, 'index.html');
const indexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
const initialJsNames = new Set();
for (const m of indexHtml.matchAll(/assets\/([^"'\s>]+\.js)/g)) {
  if (byName.has(m[1])) initialJsNames.add(m[1]);
}
const entryJs = files.find((f) => f.name.startsWith('index-') && f.name.endsWith('.js'));
if (entryJs) initialJsNames.add(entryJs.name);

const initialJsFiles = Array.from(initialJsNames).map((n) => byName.get(n)).filter(Boolean);
const initialJsRawBytes = initialJsFiles.reduce((s, f) => s + f.rawBytes, 0);
const initialJsGzipBytes = initialJsFiles.reduce((s, f) => s + f.gzipBytes, 0);
const initialJsGzipKb = initialJsGzipBytes / 1024;
const withinBudget = initialJsGzipKb <= budgetKb;

const vendorChunks = files.filter((f) => f.name.includes('vendor-console') || f.name.includes('OwnerConsolePanel'));
const entryHasVendorConsole = initialJsFiles.some(
  (f) => f.content.includes('Parent Company Vendor Console') || f.content.includes('VendorPlanDesignerPro')
);
const forbiddenInInitial = initialJsFiles.filter(
  (f) =>
    f.name.includes('vendor-console') ||
    f.name.includes('OwnerConsolePanel') ||
    f.name.toLowerCase().includes('jspdf') ||
    f.name.includes('pdf-export') ||
    f.name.toLowerCase().includes('tesseract') ||
    f.name.toLowerCase().includes('zxing') ||
    f.name.includes('firebase-firestore')
);

// Phase 62: Verify Product Isolation (RetailFlow build excludes DistributionFlow; DistributionFlow excludes RetailFlow!)
const leakedCrossProductChunks =
  mode === 'retailflow'
    ? files.filter((f) =>
        ['GstBillingPanel', 'SfaDeliveryPanel', 'StepBillingWizard', 'PrincipalBiPanel', 'OwnerConsolePanel'].some((k) =>
          f.name.includes(k)
        )
      )
    : mode === 'distributionflow'
      ? files.filter((f) =>
          ['RetailFlowWorkspacePanel', 'RetailPosCounterPanel', 'RetailDayClosePanel', 'RetailFlowCashierApp'].some((k) =>
            f.name.includes(k)
          )
        )
      : [];

// Read Offline Cashier Pre-Cache Manifest emitted by vite.config.ts
const offlineManifestPath = path.join(distDir, 'offline-cashier-manifest.json');
const offlineManifest = fs.existsSync(offlineManifestPath)
  ? JSON.parse(fs.readFileSync(offlineManifestPath, 'utf8'))
  : null;

const lines = [
  `# DistributionFlow-ERP Production Bundle, Offline Cache & Isolation Report (${mode})`,
  '',
  `- **Build Mode:** \`${mode}\``,
  `- **Initial JS Loaded at Boot (${initialJsFiles.length} file(s)):** **${kb(initialJsGzipBytes)} gzipped** (${kb(initialJsRawBytes)} raw) — Budget: **≤ ${budgetKb}.0 KB gzipped** -> **${withinBudget ? 'PASS' : 'FAILED'}**`,
  `- **Initial JS Files:** ${initialJsFiles.map((f) => `\`${f.name}\` (${kb(f.gzipBytes)} gz)`).join(', ')}`,
  `- **Total JS/CSS Chunks:** ${files.length} (Total **${kb(files.reduce((s, f) => s + f.gzipBytes, 0))} gz** / ${kb(files.reduce((s, f) => s + f.rawBytes, 0))} raw across all routes)`,
  `- **Offline Cashier Pre-Cache:** ${offlineManifest ? `**${offlineManifest.assetCount} file(s)** — **${kb(offlineManifest.totalGzipBytes)} gzipped** (${kb(offlineManifest.totalRawBytes)} raw)` : 'Not generated'}`,
  `- **Product-Mode Code Isolation:** ${leakedCrossProductChunks.length === 0 ? 'PASS (0 cross-product chunks leaked)' : `FAILED (${leakedCrossProductChunks.map((f) => f.name).join(', ')})`}`,
  `- **Lazy Vendor Console Chunk(s):** ${vendorChunks.length > 0 ? vendorChunks.map((v) => `${v.name} (${kb(v.gzipBytes)} gz)`).join(', ') : 'Excluded / separate lazy chunk'}`,
  `- **Heavy Lazy Libraries Excluded From Initial Boot:** ${forbiddenInInitial.length === 0 && !entryHasVendorConsole ? 'PASS (0 vendor/PDF/OCR/barcode/Firestore code in initial boot)' : 'FAILED'}`,
  '',
  '| Chunk | Raw Size | Gzipped Size | Loaded At Boot? |',
  '| --- | ---: | ---: | :---: |',
  ...files.slice(0, 25).map((f) => `| \`${f.name}\` | ${kb(f.rawBytes)} | ${kb(f.gzipBytes)} | ${initialJsNames.has(f.name) ? 'YES' : 'Lazy'} |`)
];

const report = lines.join('\n') + '\n';
const outName = mode === 'suite' ? 'bundle-size-report.md' : `bundle-size-report-${mode}.md`;
fs.writeFileSync(path.join(root, outName), report, 'utf8');
console.log(report);

if (entryHasVendorConsole || forbiddenInInitial.length > 0) {
  console.error('ERROR: Heavy lazy module or Vendor Console leaked into the initial boot bundle!');
  process.exit(1);
}
if (leakedCrossProductChunks.length > 0) {
  console.error(`ERROR: Cross-product chunks leaked into ${mode} build: ${leakedCrossProductChunks.map((f) => f.name).join(', ')}`);
  process.exit(1);
}
if (!withinBudget) {
  console.error(`ERROR: Initial JS (${initialJsGzipKb.toFixed(1)} KB gzipped) exceeded ${mode} budget (${budgetKb} KB gzipped)!`);
  process.exit(1);
}
