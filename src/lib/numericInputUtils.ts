/**
 * Sanitizes user keystrokes for Indian ERP numeric fields (Android/Tablet/Desktop):
 * - Strips odd non-numeric characters (spaces, currency symbols, letters)
 * - Strips accidental leading zeros (e.g., "0499" -> "499", "007" -> "7")
 * - Preserves empty string "" while typing so backspacing never traps a "0"
 * - Preserves decimal values like "0.5" or "499.50" when allowDecimal is true
 */
export function sanitizeNumericString(raw: string, allowDecimal: boolean = false): string {
  if (!raw) return '';
  let cleaned = allowDecimal
    ? raw.replace(/[^0-9.]/g, '')
    : raw.replace(/[^0-9]/g, '');

  if (allowDecimal) {
    const firstDot = cleaned.indexOf('.');
    if (firstDot !== -1) {
      cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
    }
    if (cleaned.startsWith('.')) {
      cleaned = '0' + cleaned;
    }
  }

  if (!cleaned) return '';

  if (allowDecimal && cleaned.includes('.')) {
    const [intPart, decPart] = cleaned.split('.');
    const strippedInt = intPart.replace(/^0+(?=\d)/, '') || '0';
    return `${strippedInt}.${decPart}`;
  }

  return cleaned.replace(/^0+(?=\d)/, '');
}

export function parseSanitizedNumber(raw: string, min: number = 0, max?: number): number {
  const n = Number(raw);
  if (!raw || Number.isNaN(n)) return min;
  const clampedMin = Math.max(min, n);
  return typeof max === 'number' ? Math.min(max, clampedMin) : clampedMin;
}
