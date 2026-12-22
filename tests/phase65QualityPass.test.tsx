import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { tUi, UI_TEXT_DICTIONARY } from '../src/lib/i18n';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';

const IGNORE_WORDS = new Set([
  'RetailFlow', 'DistributionFlow', 'DistributionFlow-ERP', 'WhatsApp', 'GST', 'GSTIN',
  'MRP', 'UPI', 'PDF', 'CSV', 'JSON', 'OCR', 'PIN', 'POS', 'QR', 'SKU', 'HSN', 'INR',
  'COD', 'FIFO', 'FEFO', 'Tally', 'SAP', 'Firebase', 'Spark', 'Excel', 'HTML', 'IST',
  'EN', 'VIP', 'Bulk', 'Cash', 'Card', 'Bank', 'NEFT', 'IMPS', 'Cheque', 'OK', 'ID',
  'HSR', 'B2B', 'SaaS', 'MRR', 'ARR', 'SLA', 'CRM', 'URL', 'API', 'HID', 'USB', 'Bluetooth',
  '58mm', '80mm', '360°', 'A', 'A+', 'A++', 'v', 'R', 'W', 'CGST', 'SGST', 'IGST', 'ITC',
  'GSTR-1', 'GSTR-3B', 'E-Way', 'POD', 'GRN', 'PO', 'SO', 'SAC', 'SMS', 'OTP', 'IMEI',
  'KYC', 'PII', '30s', '28s', '60s', '90s', 'BETA', 'ACTIVE', 'TRIAL', 'STABLE',
  'EARLY_ACCESS', 'PASS', 'FAIL', 'NEEDS_FIX', 'NOT_RUN'
]);

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkTsFiles(full));
    else if (name.endsWith('.ts') || name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function collectRetailAndVendorTsxFiles(rootDir: string): string[] {
  const files: string[] = [
    resolve(rootDir, 'src/RetailFlowCashierApp.tsx'),
    resolve(rootDir, 'src/components/RetailFlowWorkspacePanel.tsx'),
    resolve(rootDir, 'src/components/OwnerConsolePanel.tsx')
  ];
  const compDir = resolve(rootDir, 'src/components');
  for (const f of readdirSync(compDir)) {
    if (f.startsWith('Vendor') && f.endsWith('.tsx')) {
      files.push(join(compDir, f));
    }
  }
  const retailDir = resolve(rootDir, 'src/components/retail');
  for (const f of readdirSync(retailDir)) {
    if (f.endsWith('.tsx')) {
      files.push(join(retailDir, f));
    }
  }
  return files.sort();
}

function findHardcodedEnglishJsxNodes(src: string): string[] {
  const hits: string[] = [];
  const parts = src.split(/(\{\s*\/\*[\s\S]*?\*\/\s*\})/g);
  for (let idx = 0; idx < parts.length; idx++) {
    if (idx % 2 === 1) continue;
    const part = parts[idx];
    const re = />([^<>{}]+)</g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(part)) !== null) {
      const pos = m.index;
      if (pos > 0 && part[pos - 1] === '=') continue;
      const lineStart = part.lastIndexOf('\n', pos) + 1;
      const prefix = part.slice(lineStart, pos);
      if (/^\s*(?:import|export\s+(?:type|interface)|interface|type)\b/.test(prefix)) continue;

      const raw = m[1].trim();
      if (!raw || /[\u0900-\u097F]/.test(raw)) continue;
      if (/&&|\|\||===|!==|=>|;|return |const |let |typeof |^\)\s*:|\?\s*\($/.test(raw)) continue;

      const unesc = raw
        .replace(/&amp;/g, '&')
        .replace(/&apos;/g, "'")
        .replace(/&ldquo;|&rdquo;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      const words = unesc.match(/[A-Za-z][A-Za-z0-9'-]{2,}/g) ?? [];
      const realWords = words.filter((w) => !IGNORE_WORDS.has(w) && !/^[A-Z0-9_-]{2,6}$/.test(w));
      if (realWords.length > 0) {
        hits.push(raw);
      }
    }
  }
  return hits;
}

describe('Phase 65 Quality Pass: Complete RetailFlow & Vendor i18n Guard, <=1,200-Line Modular Files, Dead-Code Cleanup & Architecture Guide', () => {
  const root = process.cwd();

  it('1. FAILS if ANY hardcoded English JSX UI text appears in any RetailFlow or Vendor screen', () => {
    const targetFiles = collectRetailAndVendorTsxFiles(root);
    expect(targetFiles.length).toBeGreaterThanOrEqual(40);

    const violations: Array<{ file: string; texts: string[] }> = [];
    for (const fullPath of targetFiles) {
      const content = readFileSync(fullPath, 'utf-8');
      const found = findHardcodedEnglishJsxNodes(content);
      if (found.length > 0) {
        violations.push({ file: relative(root, fullPath), texts: found });
      }
    }
    expect(violations).toEqual([]);
  });

  it('2. Verifies every entry in UI_TEXT_DICTIONARY has English + natural Devanagari Hinglish (strictly zero Roman Hindi)', () => {
    const keys = Object.keys(UI_TEXT_DICTIONARY);
    expect(keys.length).toBeGreaterThanOrEqual(300);

    for (const k of keys) {
      const en = tUi('en', k);
      const hi = tUi('hinglish', k);
      expect(en.trim().length).toBeGreaterThan(0);
      expect(hasDevanagariScript(hi)).toBe(true);
      expect(hasRomanHindiWords(hi)).toBe(false);
    }
  });

  it('3. Enforces <= 1,200 lines across EVERY source file in src/ (zero monoliths)', () => {
    const allSrc = walkTsFiles(resolve(root, 'src'));
    const tooLong: Array<{ file: string; lines: number }> = [];
    for (const fp of allSrc) {
      const lineCount = readFileSync(fp, 'utf-8').split('\n').length;
      if (lineCount > 1200) {
        tooLong.push({ file: relative(root, fp), lines: lineCount });
      }
    }
    expect(tooLong).toEqual([]);
  });

  it('4. Verifies zero active references to dead legacy modules, zero phase-named files in src/, and README has Architecture Overview', () => {
    const allSrcFiles = walkTsFiles(resolve(root, 'src'));
    const deadModuleRefs: string[] = [];
    for (const fp of allSrcFiles) {
      const rel = relative(root, fp).replace(/\\/g, '/');
      if (rel === 'src/components/SaasSuperAdminPanel.tsx' || rel === 'src/hooks/useFormAutoSave.ts') {
        continue;
      }
      const txt = readFileSync(fp, 'utf-8');
      if (/\b(?:SaasSuperAdminPanel|useFormAutoSave)\b/.test(txt)) {
        deadModuleRefs.push(rel);
      }
    }
    expect(deadModuleRefs).toEqual([]);

    const phaseNamedInSrc = allSrcFiles
      .map((f) => relative(root, f))
      .filter((rel) => /phase\d+/i.test(rel));
    expect(phaseNamedInSrc).toEqual([]);

    const readme = readFileSync(resolve(root, 'README.md'), 'utf-8');
    expect(readme).toContain('## Architecture Overview');
    expect(readme).toContain('uiTextDictionary.ts');
  });
});
