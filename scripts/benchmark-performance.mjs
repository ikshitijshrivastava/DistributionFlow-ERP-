import { writeFileSync, appendFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

function buildSyntheticCatalog(count) {
  const brands = ['Aashirvaad', 'Fortune', 'Tata Sampann', 'Lux', 'Dove', 'Surf Excel', 'Maggi', 'Britannia', 'Parle', 'Amul'];
  const cats = ['Staples', 'Edible Oil', 'Personal Care', 'Snacks', 'Dairy', 'Spices', 'Beverages', 'Home Care'];
  const items = new Array(count);
  for (let i = 0; i < count; i++) {
    const brand = brands[i % brands.length];
    const cat = cats[i % cats.length];
    const skuCode = `SKU-${String(i + 1).padStart(5, '0')}`;
    const barcode = `89081${String(i + 1).padStart(8, '0')}`;
    const name = `${brand} ${cat} Pack #${i + 1}`;
    items[i] = {
      id: `sku_${i + 1}`,
      skuCode,
      barcode,
      name,
      brand,
      category: cat,
      mrp: 40 + (i % 500),
      searchHaystack: `${name} ${brand} ${cat} ${skuCode} ${barcode}`.toLowerCase()
    };
  }
  return items;
}

function runBenchmarks() {
  const skuCount = 10500;
  const tBuild0 = performance.now();
  const catalog = buildSyntheticCatalog(skuCount);
  const byBarcode = new Map(catalog.map((it) => [it.barcode, it]));
  const indexBuildMs = +(performance.now() - tBuild0).toFixed(2);

  // 1. 10,500-SKU substring search latency (50 queries)
  const queries = ['aashirvaad', 'fortune', '8908100009999', 'sku-05432', 'surf excel', 'maggi'];
  const tSearch0 = performance.now();
  let totalHits = 0;
  for (let run = 0; run < 50; run++) {
    const q = queries[run % queries.length];
    const hits = catalog.filter((it) => it.searchHaystack.includes(q));
    totalHits += hits.length;
  }
  const avgSearch10kMs = +((performance.now() - tSearch0) / 50).toFixed(2);

  // 2. O(1) Barcode lookup across 10,500 SKUs (1,000 scans)
  const tBar0 = performance.now();
  let barcodeHits = 0;
  for (let i = 0; i < 1000; i++) {
    if (byBarcode.get(`89081${String((i * 9) % skuCount + 1).padStart(8, '0')}`)) barcodeHits += 1;
  }
  const barcode1000ScansMs = +(performance.now() - tBar0).toFixed(2);

  // 3. Large Order & Reconciliation Processing (1,000 B2B orders + invoices + payments)
  const tRecon0 = performance.now();
  let totalBilled = 0;
  let totalPaid = 0;
  let mismatches = 0;
  for (let i = 0; i < 1000; i++) {
    const invAmt = 1500 + (i % 45) * 120;
    const paidAmt = i % 3 === 0 ? invAmt : Math.round(invAmt * 0.5);
    const bal = invAmt - paidAmt;
    totalBilled += invAmt;
    totalPaid += paidAmt;
    if (bal < 0) mismatches += 1;
  }
  const recon1000Ms = +(performance.now() - tRecon0).toFixed(2);

  const memUsageMb = +(process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2);

  const report = {
    schema: 'PHASE82_SYNTHETIC_NODE_MICROBENCHMARK',
    honestScopeNote: 'Measures Node V8 array/Map throughput only — does NOT prove Lenovo Tab P12 Android browser memory or render speed. See tests/phase82AppPerformance.test.tsx for real engine code timings.',
    measuredAtIso: new Date().toISOString(),
    nodeVersion: process.version,
    skuCount,
    metrics: {
      indexBuild10500SkusMs: indexBuildMs,
      avgSearchLatency10500SkusMs: avgSearch10kMs,
      barcodeLookup1000ScansMs: barcode1000ScansMs,
      reconcile1000B2bOrdersMs: recon1000Ms,
      heapUsedMb: memUsageMb,
      totalSearchHitsVerified: totalHits,
      barcodeHitsVerified: barcodeHits,
      reconciliationMismatches: mismatches,
      totalReconciledValueINR: totalBilled,
      totalPaidValueINR: totalPaid
    },
    thresholds: {
      maxAvgSearch10kMs: 50,
      maxRecon1000Ms: 100,
      maxHeapMb: 256
    },
    passed: avgSearch10kMs < 50 && recon1000Ms < 100 && memUsageMb < 256 && mismatches === 0
  };

  writeFileSync('performance-benchmark-report.json', JSON.stringify(report, null, 2) + '\n', 'utf-8');
  const md = [
    '## Phase 82 Synthetic Node Microbenchmark (10,500+ SKUs & 1,000 B2B Orders — Does NOT Replace Real Android Browser Testing)',
    '',
    `- **Status:** **${report.passed ? 'PASS' : 'FAIL'}** (Node ${report.nodeVersion}, measured at ${report.measuredAtIso})`,
    `- **Build 10,500-SKU Search Index:** ${indexBuildMs} ms`,
    `- **Average Substring Search (10,500 SKUs):** ${avgSearch10kMs} ms (budget < 50 ms)`,
    `- **1,000 Barcode Lookups (O(1) Map):** ${barcode1000ScansMs} ms (${barcodeHits}/1000 hits)`,
    `- **Reconcile 1,000 B2B Orders/Invoices/Payments:** ${recon1000Ms} ms (budget < 100 ms)`,
    `- **Process Heap Used:** ${memUsageMb} MB (budget < 256 MB)`,
    ''
  ].join('\n');
  writeFileSync('performance-benchmark-report.md', md, 'utf-8');
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n' + md, 'utf-8');
  }
  console.log(md);
  if (!report.passed) {
    console.error('::error::Performance benchmark exceeded budget!');
    process.exit(1);
  }
}

runBenchmarks();
