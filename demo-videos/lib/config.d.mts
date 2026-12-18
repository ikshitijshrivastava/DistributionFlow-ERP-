export const DEMO_VIDEOS_ROOT: string;
export const REPO_ROOT: string;
export const OUTPUT_DIR: string;
export const TMP_DIR: string;
export const MAX_DURATION_SEC: number;
export const INTRO_DURATION_SEC: number;
export const OUTRO_DURATION_SEC: number;
export const XFADE_DURATION_SEC: number;
export const MAX_BODY_DURATION_SEC: number;
export const CUE_AUDIO_LEAD_SEC: number;
export const CUE_PAUSE_SEC: number;
export const FINAL_CUE_HOLD_SEC: number;
export const AUDIO_SAMPLE_RATE: number;
export const AUDIO_BITRATE: string;
export const VIDEO_CRF: string;
export const MAX_RETRIES: number;
export const FRAME_EXTRACT_INTERVAL_SEC: number;
export const DEFAULT_PREVIEW_PORT: number;
export const DEFAULT_BASE_URL: string;

export interface PointerStyleConfig {
  phoneDiameterPx: number;
  desktopDiameterPx: number;
  centerDotPx: number;
  fillRgba: string;
  pressedFillRgba: string;
  ringRgba: string;
  haloRgba: string;
  centerDotRgba: string;
  restingOpacity: number;
}

export const POINTER_STYLE: PointerStyleConfig;

export interface FormatSpec {
  id: '9x16' | '16x9' | '1x1';
  width: number;
  height: number;
  captureWidth: number;
  captureHeight: number;
  outputWidth: number;
  outputHeight: number;
  aspectRatio: string;
  deviceScaleFactor: number;
  isPhone: boolean;
  adaptiveAmbientFill: boolean;
  label: string;
}

export interface LanguageSpec {
  code: 'EN' | 'HI';
  urlLang: 'en' | 'hinglish';
  label: string;
  edgeVoice: string;
  edgeRate: string;
  espeakVoice: string;
  espeakSpeed: string;
  subtitleLang: string;
  tesseractLang: string;
  endCardHeadline: string;
  endCardSubline: string;
}

export const FORMATS: Record<'9x16' | '16x9' | '1x1', FormatSpec>;
export const DEFAULT_FORMAT_IDS: Array<'9x16' | '16x9'>;
export const LANGUAGES: Record<'EN' | 'HI', LanguageSpec>;
export function buildOutputBasename(sceneId: string, slug: string, langCode: string, formatId: string): string;
export const ALLOWED_DEMO_EMAILS: Set<string>;
export const ALLOWED_DEMO_GSTINS: Set<string>;
export const ALLOWED_DEMO_PHONES: Set<string>;
export const FORBIDDEN_ERROR_PATTERNS: RegExp[];
