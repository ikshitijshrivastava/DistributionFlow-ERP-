import { describe, it, expect } from 'vitest';
import { formatINR, getIndianFinancialYear, isValidGSTIN, isValidIndianMobile } from '../src/lib/indianFormat';

describe('Indian Market Compliance Helpers', () => {
  it('formats INR using Indian lakh/crore grouping', () => {
    expect(formatINR(123456.78)).toContain('1,23,456.78');
  });

  it('computes Apr-Mar Indian Financial Year accurately', () => {
    expect(getIndianFinancialYear(new Date('2026-04-01'))).toBe('FY 2026-27');
    expect(getIndianFinancialYear(new Date('2027-03-31'))).toBe('FY 2026-27');
    expect(getIndianFinancialYear(new Date('2026-03-31'))).toBe('FY 2025-26');
  });

  it('validates Indian GSTIN format and state code', () => {
    expect(isValidGSTIN('29AABCU9603R1ZM')).toBe(true);
    expect(isValidGSTIN('99AABCU9603R1ZM')).toBe(false); // Invalid state code 99
    expect(isValidGSTIN('INVALID')).toBe(false);
  });

  it('validates 10-digit Indian mobile numbers', () => {
    expect(isValidIndianMobile('9845123456')).toBe(true);
    expect(isValidIndianMobile('+91 98451-23456')).toBe(true);
    expect(isValidIndianMobile('1234567890')).toBe(false);
  });
});
