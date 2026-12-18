export function scanTextForRealDataLeaks(text: string, options?: { ocrFuzzy?: boolean }): string[];
export function scanTextForErrorScreens(text: string): string[];
export function verifyExpectedTextPresence(
  expectedTokens: string[],
  combinedText: string
): { ok: boolean; missing: string[] };
