import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEMO_VIDEOS_ROOT = path.resolve(__dirname, '..');
export const REPO_ROOT = path.resolve(DEMO_VIDEOS_ROOT, '..');
export const OUTPUT_DIR = path.join(DEMO_VIDEOS_ROOT, 'output');
export const TMP_DIR = path.join(DEMO_VIDEOS_ROOT, 'tmp');

export const MAX_DURATION_SEC = 30.0;
export const INTRO_DURATION_SEC = 2.0;
export const OUTRO_DURATION_SEC = 2.0;
export const XFADE_DURATION_SEC = 0.35;      // Smooth visual crossfade into & out of app body
export const MAX_BODY_DURATION_SEC = 25.5;   // 2.0 + 25.5 + 2.0 = 29.5s (<= 30.0s hard cap)
export const CUE_AUDIO_LEAD_SEC = 0.12;      // Natural 120ms visual lead-in before voice begins
export const CUE_PAUSE_SEC = 0.45;           // Calm breathing pause between narrated steps
export const FINAL_CUE_HOLD_SEC = 0.75;      // Comfortable hold on final screen before End Card
export const AUDIO_SAMPLE_RATE = 48000;      // Broadcast-grade 48kHz stereo AAC @ 192kbps
export const AUDIO_BITRATE = '192k';
export const VIDEO_CRF = '17';               // Visually lossless crisp UI text & Devanagari matras
export const MAX_RETRIES = 3;
export const FRAME_EXTRACT_INTERVAL_SEC = 2;

export const DEFAULT_PREVIEW_PORT = Number(process.env.DEMO_PREVIEW_PORT || 4173);
export const DEFAULT_BASE_URL = process.env.DEMO_BASE_URL || `http://127.0.0.1:${DEFAULT_PREVIEW_PORT}`;

/**
 * Larger, translucent glass touch-pointer styling so viewers easily follow every action
 * without the pointer ever obscuring button text or numbers underneath.
 */
export const POINTER_STYLE = {
  phoneDiameterPx: 40,
  desktopDiameterPx: 48,
  centerDotPx: 8,
  fillRgba: 'rgba(79, 70, 229, 0.18)',
  pressedFillRgba: 'rgba(79, 70, 229, 0.30)',
  ringRgba: 'rgba(79, 70, 229, 0.55)',
  haloRgba: 'rgba(255, 255, 255, 0.48)',
  centerDotRgba: 'rgba(79, 70, 229, 0.42)',
  restingOpacity: 0.92
};

/**
 * Universal broadcast-standard device formats:
 * - `9x16`: True Full HD 1080x1920 Portrait (phones, vertical tablets, Reels/Shorts/WhatsApp Status)
 *           Captures crisp 390x844 @ 2x DPR mobile UI framed over a soft ambient blurred backdrop (zero black bars).
 * - `16x9`: True Full HD 1920x1080 Landscape (tablets landscape, laptops, desktops, rotated phones, YouTube)
 *           Captures crisp 1280x720 @ 1.5x DPR = pixel-exact 1920x1080 full-bleed (zero bars, zero scaling).
 * - `1x1`:  Optional Universal Square 1080x1080 (mixed portrait/landscape social feeds; enabled via FORMATS=9x16,16x9,1x1).
 */
export const FORMATS = {
  '9x16': {
    id: '9x16',
    width: 450,
    height: 800,
    captureWidth: 450,
    captureHeight: 800,
    outputWidth: 1080,
    outputHeight: 1920,
    aspectRatio: '9/16',
    deviceScaleFactor: 1,
    isPhone: true,
    adaptiveAmbientFill: false,
    label: 'Phone & Portrait Tablet (1080x1920 Full-Bleed 9:16)'
  },
  '16x9': {
    id: '16x9',
    width: 1440,
    height: 810,
    captureWidth: 1440,
    captureHeight: 810,
    outputWidth: 1920,
    outputHeight: 1080,
    aspectRatio: '16/9',
    deviceScaleFactor: 1,
    isPhone: false,
    adaptiveAmbientFill: false,
    label: 'Tablet & Laptop Landscape (1920x1080 Full-Bleed 16:9)'
  },
  '1x1': {
    id: '1x1',
    width: 640,
    height: 640,
    captureWidth: 640,
    captureHeight: 640,
    outputWidth: 1080,
    outputHeight: 1080,
    aspectRatio: '1/1',
    deviceScaleFactor: 1,
    isPhone: true,
    adaptiveAmbientFill: false,
    label: 'Universal Square Feed (1080x1080 Full-Bleed 1:1)'
  }
};

export const DEFAULT_FORMAT_IDS = ['9x16', '16x9'];

export const LANGUAGES = {
  EN: {
    code: 'EN',
    urlLang: 'en',
    label: 'English',
    edgeVoice: 'en-IN-NeerjaNeural',
    edgeRate: '-8%',
    espeakVoice: 'en-in',
    espeakSpeed: '132',
    subtitleLang: 'eng',
    tesseractLang: 'eng',
    endCardHeadline: 'Bill first. Fix later. Stay in control.',
    endCardSubline: 'DistributionFlow-ERP • Free-Tier Indian Distribution App'
  },
  HI: {
    code: 'HI',
    urlLang: 'hinglish',
    label: 'Hinglish',
    edgeVoice: 'hi-IN-SwaraNeural',
    edgeRate: '-7%',
    espeakVoice: 'hi',
    espeakSpeed: '132',
    subtitleLang: 'hin',
    tesseractLang: 'eng+hin',
    endCardHeadline: 'पहले bill बनाइए, बाद में सब ठीक कीजिए।',
    endCardSubline: 'DistributionFlow-ERP • आसान Indian Distribution App'
  }
};

export function buildOutputBasename(sceneId, slug, langCode, formatId) {
  return `${sceneId}_${slug}_${langCode}_${formatId}`;
}

export const ALLOWED_DEMO_EMAILS = new Set([
  'demo@apexfmcg.in',
  'supply@hch.in',
  'orders@kaverifoods.in',
  'dispatch@deccanhome.in',
  'billing@sahyadrico.in',
  'distributor_owner@demo-practice.distributionflow.in',
  'owner_accountant@demo-practice.distributionflow.in',
  'sales_rep@demo-practice.distributionflow.in',
  'delivery_exec@demo-practice.distributionflow.in',
  'retailer@demo-practice.distributionflow.in',
  'founder@distributionflow.in',
  'support@distributionflow.in',
  'sales@distributionflow.in',
  'finance@distributionflow.in',
  'commercial@distributionflow.in',
  'owner@sharmadistributors.in',
  'billing@sharmadistributors.in',
  'distributor_owner@sharmadistributors.in',
  'admin@kaveriagencies.in',
  'name@company.in'
]);

export const ALLOWED_DEMO_GSTINS = new Set([
  '29AABCU9603R1ZM',
  '29AABCU9603R1ZJ',
  '27AAACH1234A1Z5',
  '27AAACH1111A1Z5',
  '29AABCK5678B1Z2',
  '29AABCK4411M1Z3',
  '29AABCD9012C1Z8',
  '29AABCD2222B1Z9',
  '33AABCS3456D1Z1',
  '33AABCH5555K1Z8',
  '29AAACL1001A1Z5',
  '29AAACA1002B1Z3',
  '29AAACB1003C1Z1',
  '29AAACN1004D1Z9',
  '29AAACG1005E1Z7',
  '29AAACK1007G1Z3',
  '29AAACM1009I1Z9',
  '29AAACR1010J1Z7',
  '29AAACC1011K1Z5',
  '29AAACD1014N1Z9',
  '29AABCS1234F1Z2',
  '29AABCA1234F1Z2',
  '29AABCF1234R1Z5'
]);

export const ALLOWED_DEMO_PHONES = new Set([
  '9845000000', '9845000001', '9845000002', '9845000003', '9845000004',
  '9820100001', '9845200002', '9845300003', '9840400004',
  '9845011001', '9845011002', '9845011003', '9845011004', '9845011005',
  '9845011006', '9845011007', '9845011008', '9845011009', '9845011010',
  '9845011011', '9845011012', '9845011013', '9845011014', '9845011015',
  '9845099001', '9845011223', '9845001122', '9845099887', '9845112233',
  '9845123456', '9845778899', '9880112233', '9820112233', '9840099112',
  '9701445566', '9900112244', '9900223344', '9999999999'
]);

export const FORBIDDEN_ERROR_PATTERNS = [
  /something went wrong/i,
  /cannot read properties of/i,
  /uncaught typeerror/i,
  /referenceerror:/i,
  /404\s*not\s*found/i,
  /application error/i,
  /failed to fetch/i
];
