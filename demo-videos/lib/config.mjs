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
export const MAX_BODY_DURATION_SEC = 25.5; // 2.0s intro + 25.5s body + 2.0s outro = 29.5s (<= 30.0s hard limit)
export const CUE_PAUSE_SEC = 0.45;         // Calm breathing gap between narrated steps
export const FINAL_CUE_HOLD_SEC = 0.65;    // Gentle hold on final screen before 2s End Card
export const MAX_RETRIES = 3;
export const FRAME_EXTRACT_INTERVAL_SEC = 2;

export const DEFAULT_PREVIEW_PORT = Number(process.env.DEMO_PREVIEW_PORT || 4173);
export const DEFAULT_BASE_URL = process.env.DEMO_BASE_URL || `http://127.0.0.1:${DEFAULT_PREVIEW_PORT}`;

export const FORMATS = {
  '9x16': {
    id: '9x16',
    width: 390,
    height: 844,
    isPhone: true,
    label: 'Phone Portrait (390x844)'
  },
  '16x9': {
    id: '16x9',
    width: 1280,
    height: 800,
    isPhone: false,
    label: 'Tablet Landscape (1280x800)'
  }
};

export const LANGUAGES = {
  EN: {
    code: 'EN',
    urlLang: 'en',
    label: 'English',
    edgeVoice: 'en-IN-NeerjaNeural',
    edgeRate: '-6%',        // Slightly slower & clearer than default for easy viewing
    espeakVoice: 'en-in',
    espeakSpeed: '138',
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
    edgeRate: '-5%',        // Calm natural Hindi + English mixed narration pace
    espeakVoice: 'hi',
    espeakSpeed: '138',
    subtitleLang: 'hin',
    tesseractLang: 'eng+hin',
    endCardHeadline: 'पहले bill बनाइए, बाद में सब ठीक कीजिए।',
    endCardSubline: 'DistributionFlow-ERP • आसान Indian Distribution App'
  }
};

export function buildOutputBasename(sceneId, slug, langCode, formatId) {
  return `${sceneId}_${slug}_${langCode}_${formatId}`;
}

/**
 * Approved deterministic demo data ONLY — any email, 10-digit mobile, or 15-char GSTIN
 * outside this whitelist triggers an automatic QA PII-leak failure!
 */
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
  'founder@distributionflow.in'
]);

export const ALLOWED_DEMO_GSTINS = new Set([
  '29AABCU9603R1ZM',
  '27AAACH1234A1Z5',
  '29AABCK5678B1Z2',
  '29AABCD9012C1Z8',
  '33AABCS3456D1Z1',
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
  '29AABCS1234F1Z2'
]);

export const ALLOWED_DEMO_PHONES = new Set([
  '9845000001', '9820100001', '9845200002', '9845300003', '9840400004',
  '9845011001', '9845011002', '9845011003', '9845011004', '9845011005',
  '9845011006', '9845011007', '9845011008', '9845011009', '9845011010',
  '9845011011', '9845011012', '9845011013', '9845011014', '9845011015',
  '9845099001', '9999999999', '9845123456'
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
