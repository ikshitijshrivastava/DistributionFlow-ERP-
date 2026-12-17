export const HINGLISH_TTS_PHONETIC_PAIRS: Array<[string, string]>;
export function prepareTtsText(text: string, langCode: 'EN' | 'HI', engineHint?: string): string;
export function hasDevanagariScript(text: string): boolean;
export function hasRomanHindiWords(text: string): boolean;
