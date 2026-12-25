import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const b2bDir = resolve(process.cwd(), 'src/components/b2b');
const files = readdirSync(b2bDir).filter((f) => f.endsWith('.tsx')).sort();

const violations = [];
const auditedFiles = [];

const WRITE_FN_PATTERN = /\b(saveB2b\w+|commitB2b\w+|acceptB2b\w+|deleteB2b\w+)\s*\(/g;
const FIRE_AND_FORGET_PATTERN = /void\s+import\([^)]*storageB2bCommerceService[^)]*\)\.then\(/g;
const THEN_MUTATION_PATTERN = /\.then\(\(\w+\)\s*=>\s*[\s\S]{0,80}?(?:saveB2b|commitB2b|acceptB2b|deleteB2b)/g;

for (const fn of files) {
  const full = join(b2bDir, fn);
  const src = readFileSync(full, 'utf-8');
  const lines = src.split('\n');
  let writeCalls = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FIRE_AND_FORGET_PATTERN.test(line)) {
      // Allow read-only onSnapshot subscriptions; forbid any mutation calls inside void import().then()
      const block = lines.slice(i, Math.min(lines.length, i + 12)).join('\n');
      if (WRITE_FN_PATTERN.test(block)) {
        violations.push({
          file: `src/components/b2b/${fn}`,
          line: i + 1,
          rule: 'NO_FIRE_AND_FORGET_LIVE_WRITE',
          snippet: line.trim()
        });
      }
    }
    FIRE_AND_FORGET_PATTERN.lastIndex = 0;
    WRITE_FN_PATTERN.lastIndex = 0;
  }

  let m;
  while ((m = THEN_MUTATION_PATTERN.exec(src)) !== null) {
    const ln = src.slice(0, m.index).split('\n').length;
    violations.push({
      file: `src/components/b2b/${fn}`,
      line: ln,
      rule: 'NO_UNWRAPPED_THEN_MUTATION',
      snippet: m[0].slice(0, 80).replace(/\s+/g, ' ')
    });
  }
  THEN_MUTATION_PATTERN.lastIndex = 0;

  while ((m = WRITE_FN_PATTERN.exec(src)) !== null) {
    writeCalls += 1;
    const ln = src.slice(0, m.index).split('\n').length;
    const surrounding = lines.slice(Math.max(0, ln - 14), Math.min(lines.length, ln + 2)).join('\n');
    if (!surrounding.includes('executeStrictB2bCloudWrite') && !surrounding.includes('runCloudWrite')) {
      violations.push({
        file: `src/components/b2b/${fn}`,
        line: ln,
        rule: 'MUST_USE_CENTRALISED_CLOUD_GUARD',
        snippet: lines[ln - 1]?.trim() || m[0]
      });
    }
  }
  WRITE_FN_PATTERN.lastIndex = 0;

  auditedFiles.push({ file: `src/components/b2b/${fn}`, writeCalls });
}


const svcPath = resolve(process.cwd(), 'src/lib/storageB2bCommerceService.ts');
const svcLines = readFileSync(svcPath, 'utf-8').split('\n');
let inTx = false;
let txDepth = 0;
let sawWrite = false;
for (let i = 0; i < svcLines.length; i++) {
  const rawLine = svcLines[i];
  const line = rawLine.split('//')[0];
  if (line.includes('runTransaction') && line.includes('=>')) {
    inTx = true;
    txDepth = (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
    sawWrite = false;
    continue;
  }
  if (inTx) {
    txDepth += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
    if (/\btx\.(set|update|delete)\s*\(/.test(line)) sawWrite = true;
    if (/\btx\.get\s*\(/.test(line) && sawWrite) {
      violations.push({
        file: 'src/lib/storageB2bCommerceService.ts',
        line: i + 1,
        rule: 'FIRESTORE_TX_READS_BEFORE_WRITES',
        snippet: rawLine.trim()
      });
    }
    if (txDepth <= 0) inTx = false;
  }
}


// Phase 86: Ensure NO onSnapshot listener in storageB2bCommerceService.ts swallows errors with an empty `() => {}` callback!
const svcFull = readFileSync(svcPath, 'utf-8');
for (const m of svcFull.matchAll(/onSnapshot\([\s\S]*?\);/g)) {
  if (m[0].includes('() => {}')) {
    const lineNum = svcFull.slice(0, m.index).split('\n').length;
    violations.push({
      file: 'src/lib/storageB2bCommerceService.ts',
      line: lineNum,
      rule: 'NO_EMPTY_SNAPSHOT_ERROR_CALLBACK',
      snippet: m[0].slice(0, 100).replace(/\s+/g, ' ')
    });
  }
}

const report = {
  schema: 'PHASE82_B2B_CLOUD_WRITE_STATIC_AUDIT',
  checkedAtIso: new Date().toISOString(),
  filesAudited: auditedFiles.length,
  totalCloudWriteCallsites: auditedFiles.reduce((s, f) => s + f.writeCalls, 0),
  violationCount: violations.length,
  passed: violations.length === 0,
  auditedFiles,
  violations
};

writeFileSync('b2b-cloud-write-audit.json', JSON.stringify(report, null, 2) + '\n', 'utf-8');

if (!report.passed) {
  console.error('::error::B2B LIVE Cloud-Write Static Audit FAILED! Found bypassed or fire-and-forget writes:');
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line} [${v.rule}]: ${v.snippet}`);
  }
  process.exit(1);
}

console.log(
  `[PASS] B2B Cloud-Write Static Audit: ${report.filesAudited} files, ${report.totalCloudWriteCallsites} cloud write callsites — 0 fire-and-forget or bypassed LIVE writes.`
);
