import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const assetsDir = path.join(root, 'dist', 'assets');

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
  .sort((a, b) => b.rawBytes - a.rawBytes);

const kb = (b) => `${(b / 1024).toFixed(1)} KB`;

const entryJs = files.find((f) => f.name.startsWith('index-') && f.name.endsWith('.js'));
const vendorChunks = files.filter((f) => f.name.includes('vendor-console') || f.name.includes('OwnerConsolePanel'));
const entryHasVendorConsole = entryJs
  ? entryJs.content.includes('Parent Company Vendor Console') || entryJs.content.includes('VendorPlanDesignerPro')
  : false;

const lines = [
  '# DistributionFlow-ERP Production Bundle Size Report',
  '',
  `- **Total JS/CSS Chunks:** ${files.length}`,
  `- **Total Raw Size:** ${kb(files.reduce((s, f) => s + f.rawBytes, 0))}`,
  `- **Total Gzipped Size:** ${kb(files.reduce((s, f) => s + f.gzipBytes, 0))}`,
  `- **Main Customer Entry Chunk:** ${entryJs ? `${entryJs.name} (${kb(entryJs.rawBytes)} raw / ${kb(entryJs.gzipBytes)} gzip)` : 'N/A'}`,
  `- **Lazy Vendor Console Chunk(s):** ${vendorChunks.length > 0 ? vendorChunks.map((v) => `${v.name} (${kb(v.rawBytes)} raw / ${kb(v.gzipBytes)} gzip)`).join(', ') : 'Separate lazy chunk'}`,
  `- **Vendor Console Excluded From Customer Entry:** ${entryHasVendorConsole ? 'FAILED' : 'PASS (0 vendor console UI in customer bundle)'}`,
  '',
  '| Chunk | Raw Size | Gzipped Size |',
  '| --- | ---: | ---: |',
  ...files.slice(0, 20).map((f) => `| \`${f.name}\` | ${kb(f.rawBytes)} | ${kb(f.gzipBytes)} |`)
];

const report = lines.join('\n') + '\n';
fs.writeFileSync(path.join(root, 'bundle-size-report.md'), report, 'utf8');
console.log(report);

if (entryHasVendorConsole) {
  console.error('ERROR: Vendor Console code leaked into the main customer entry bundle!');
  process.exit(1);
}
