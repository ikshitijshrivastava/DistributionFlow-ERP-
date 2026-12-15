import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildCsvReport, sanitizeCsvCell } from '../src/lib/principalBiEngine';
import { isValidPodSignatureDataUrl, MAX_POD_SIGNATURE_BYTES } from '../src/lib/sfaDeliveryEngine';

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Phase 21 Security Hardening: CSV Injection, POD Signature URI, Headers, Link Safety & Rules', () => {
  it('neutralizes CSV/Excel formula injection payloads while preserving negative numbers and standalone dashes', () => {
    expect(sanitizeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1:A5)')).toBe("'@SUM(A1:A5)");
    expect(sanitizeCsvCell('\t=1+1')).toBe("'\t=1+1");
    // Genuine numbers and standalone dash placeholders remain intact
    expect(sanitizeCsvCell(-500)).toBe('-500');
    expect(sanitizeCsvCell(14800.5)).toBe('14800.5');
    expect(sanitizeCsvCell('-')).toBe('-');

    const csv = buildCsvReport(['Party', 'Amount'], [['=HYPERLINK("http://evil.com")', -250]]);
    expect(csv).toContain("'=HYPERLINK(");
    expect(csv).toContain(',-250');
  });

  it('validates POD signature data URIs strictly (allows base64 PNG/JPEG; blocks remote URLs, SVG/JS & oversized blobs)', () => {
    expect(isValidPodSignatureDataUrl(undefined)).toBe(true);
    expect(isValidPodSignatureDataUrl('')).toBe(true);
    expect(isValidPodSignatureDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB')).toBe(true);
    expect(isValidPodSignatureDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);

    // Malicious / invalid URIs rejected
    expect(isValidPodSignatureDataUrl('https://evil.com/tracker.png')).toBe(false);
    expect(isValidPodSignatureDataUrl('javascript:alert(1)')).toBe(false);
    expect(isValidPodSignatureDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(
      isValidPodSignatureDataUrl('data:image/png;base64,' + 'A'.repeat(MAX_POD_SIGNATURE_BYTES + 10))
    ).toBe(false);
  });

  it('ships Cloudflare Pages security headers (public/_headers) and enforces rel="noopener noreferrer" on all target="_blank" links', () => {
    const headersTxt = readFileSync(resolve(process.cwd(), 'public/_headers'), 'utf-8');
    expect(headersTxt).toContain('X-Content-Type-Options: nosniff');
    expect(headersTxt).toContain('X-Frame-Options: DENY');
    expect(headersTxt).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headersTxt).toContain('Strict-Transport-Security:');

    const tsxFiles = collectTsxFiles(resolve(process.cwd(), 'src'));
    for (const fp of tsxFiles) {
      const src = readFileSync(fp, 'utf-8');
      const matches = src.match(/target="_blank"[^>]{0,140}/g) ?? [];
      for (const m of matches) {
        expect(m).toContain('noopener');
        expect(m).toContain('noreferrer');
      }
    }
  });

  it('verifies all Phase 21 security guards in firestore.rules and atomic runTransaction redemption in storageService.ts', () => {
    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain('function isPublicSignupEnabled()');
    expect(rulesText).toContain('function validTrialExpiryMs(expiryMs)');
    expect(rulesText).toContain('function validLicenseExpiryExtension(keyCode, existingData, nextExpiryMs)');
    expect(rulesText).toContain('function validPodSignature(data)');
    expect(rulesText).toContain('request.resource.data.lastInvoiceSeq == resource.data.lastInvoiceSeq + 1');
    expect(rulesText).toContain("resource.data.status != 'RECEIVED'");
    expect(rulesText).toContain('match /payment_idempotency/{idemKey}');

    const storageText = readFileSync(resolve(process.cwd(), 'src/lib/storageService.ts'), 'utf-8');
    expect(storageText).toContain('createGstInvoiceAtomicInFirestore');
    expect(storageText).toContain('receiveGrnAtomicInFirestore');
    expect(storageText).toContain('createCreditNoteAtomicInFirestore');
    expect(storageText).toContain('recordPaymentAtomicInFirestore');
    expect(storageText).toContain('reconcilePendingReceiptAtomicInFirestore');
  });
});
