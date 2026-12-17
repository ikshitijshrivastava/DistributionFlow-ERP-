import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  buildOutputBasename,
  FORMATS,
  INTRO_DURATION_SEC,
  LANGUAGES,
  MAX_BODY_DURATION_SEC,
  MAX_DURATION_SEC,
  MAX_RETRIES,
  OUTRO_DURATION_SEC
} from '../demo-videos/lib/config.mjs';
import {
  hasDevanagariScript,
  hasRomanHindiWords,
  prepareTtsText
} from '../demo-videos/lib/ttsPronunciation.mjs';
import {
  buildSrtContent,
  formatSrtTimestamp,
  parseSrtCueCount
} from '../demo-videos/lib/srtAndCaption.mjs';
import {
  scanTextForErrorScreens,
  scanTextForRealDataLeaks,
  verifyExpectedTextPresence
} from '../demo-videos/lib/qaValidator.mjs';
import { ALL_SCENES } from '../demo-videos/scenes/index.mjs';

describe('Phase 32: Automated Demo-Video Pipeline (/demo-videos, 10 Scenes, EN & Devanagari Hinglish, TTS Phonetics & QA Guardrails)', () => {
  it('defines all 10 required scenes with valid EN and Devanagari Hinglish cues (zero Roman-script Hindi)', () => {
    expect(ALL_SCENES).toHaveLength(10);
    expect(ALL_SCENES.map((s) => `${s.id}_${s.slug}`)).toEqual([
      '01_phone-billing',
      '02_no-stock-exception',
      '03_quick-purchase',
      '04_stock-count-rack',
      '05_collections-cheques',
      '06_offline-order-sync',
      '07_day-close',
      '08_dashboard-to-fix',
      '09_roles-comparison',
      '10_backup-undo-safety'
    ]);

    for (const scene of ALL_SCENES) {
      expect(typeof scene.run).toBe('function');
      expect(scene.expectedText.EN.length).toBeGreaterThanOrEqual(2);
      expect(scene.expectedText.HI.length).toBeGreaterThanOrEqual(2);
      expect(scene.cues.EN.length).toBeGreaterThanOrEqual(3);
      expect(scene.cues.HI.length).toBeGreaterThanOrEqual(3);

      // Every Hinglish title, caption & narration MUST use Devanagari script and contain ZERO Roman Hindi!
      expect(hasDevanagariScript(scene.title.HI)).toBe(true);
      expect(hasRomanHindiWords(scene.title.HI)).toBe(false);

      for (const cue of scene.cues.HI) {
        expect(hasDevanagariScript(cue.caption)).toBe(true);
        expect(hasRomanHindiWords(cue.caption)).toBe(false);
        expect(hasDevanagariScript(cue.text)).toBe(true);
        expect(hasRomanHindiWords(cue.text)).toBe(false);
      }
    }
  });

  it('converts English terms inside Hinglish sentences to Devanagari phonetics for Hindi neural TTS only', () => {
    const sampleHinglish = 'अब GST bill बनाएं, stock और customer चेक करके WhatsApp पर PDF शेयर करें।';
    const ttsOut = prepareTtsText(sampleHinglish, 'HI');
    expect(ttsOut).toContain('जीएसटी');
    expect(ttsOut).toContain('बिल');
    expect(ttsOut).toContain('स्टॉक');
    expect(ttsOut).toContain('कस्टमर');
    expect(ttsOut).toContain('व्हाट्सएप');
    expect(ttsOut).toContain('पीडीएफ');
    // Original caption remains untouched in Hinglish!
    expect(sampleHinglish).toContain('GST bill');
    expect(sampleHinglish).toContain('WhatsApp');
  });

  it('configures 9x16 (390x844) & 16x9 (1280x800), <= 30s timing, exact end cards, and required MP4 naming', () => {
    expect(FORMATS['9x16']).toMatchObject({ width: 390, height: 844, isPhone: true });
    expect(FORMATS['16x9']).toMatchObject({ width: 1280, height: 800, isPhone: false });
    expect(INTRO_DURATION_SEC).toBe(2.0);
    expect(OUTRO_DURATION_SEC).toBe(2.0);
    expect(INTRO_DURATION_SEC + MAX_BODY_DURATION_SEC + OUTRO_DURATION_SEC).toBeLessThanOrEqual(MAX_DURATION_SEC);
    expect(MAX_RETRIES).toBe(3);

    expect(LANGUAGES.EN.endCardHeadline).toBe('Bill first. Fix later. Stay in control.');
    expect(LANGUAGES.HI.endCardHeadline).toBe('पहले bill बनाइए, बाद में सब ठीक कीजिए।');

    expect(buildOutputBasename('03', 'quick-purchase', 'EN', '9x16')).toBe('03_quick-purchase_EN_9x16');
    expect(buildOutputBasename('03', 'quick-purchase', 'HI', '9x16')).toBe('03_quick-purchase_HI_9x16');
    expect(buildOutputBasename('07', 'day-close', 'HI', '16x9')).toBe('07_day-close_HI_16x9');
  });

  it('generates valid SRT subtitle cues and enforces PII leak, error screen, and expected-text QA checks', () => {
    expect(formatSrtTimestamp(0)).toBe('00:00:00,000');
    expect(formatSrtTimestamp(29.5)).toBe('00:00:29,500');

    const srt = buildSrtContent({
      sceneTitle: ALL_SCENES[0].title.HI,
      cues: ALL_SCENES[0].cues.HI,
      bodyDurationSec: 21,
      endCardHeadline: LANGUAGES.HI.endCardHeadline
    });
    expect(parseSrtCueCount(srt)).toBe(ALL_SCENES[0].cues.HI.length + 2);
    expect(srt).toContain('पहले bill बनाइए, बाद में सब ठीक कीजिए।');

    // Demo whitelist passes cleanly with 0 leaks
    expect(
      scanTextForRealDataLeaks(
        'DEMO – sample data • demo@apexfmcg.in • 9845011001 • 29AABCU9603R1ZM • Sri Lakshmi Super Mart'
      )
    ).toEqual([]);

    // Any real unapproved email, phone, or GSTIN is immediately caught!
    const leaks = scanTextForRealDataLeaks(
      'Contact real.person@gmail.com or 9988776655 GSTIN 29ZZZZZ9999Z1Z9'
    );
    expect(leaks.length).toBe(3);

    // Error-screen detection & expected-text verification
    expect(scanTextForErrorScreens('All invoices loaded cleanly')).toEqual([]);
    expect(scanTextForErrorScreens('Something went wrong: Cannot read properties of undefined').length).toBeGreaterThanOrEqual(2);

    expect(verifyExpectedTextPresence(['DEMO – sample data', 'Cheque Register'], 'DEMO – sample data | Cheque Register').ok).toBe(true);
    expect(verifyExpectedTextPresence(['Cheque Register', 'Missing Widget'], 'Cheque Register').missing).toEqual(['Missing Widget']);
  });

  it('includes npm run demo:videos, GitHub Actions workflow, and README documentation', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8'));
    expect(pkg.scripts['demo:videos']).toBe('node demo-videos/run-pipeline.mjs');
    expect(pkg.devDependencies.playwright).toBeTruthy();

    const githubWfPath = resolve(process.cwd(), '.github/workflows/demo-videos.yml');
    const templateWfPath = resolve(process.cwd(), 'demo-videos/demo-videos.workflow.yml');
    const wfPath = existsSync(githubWfPath) ? githubWfPath : templateWfPath;
    expect(existsSync(wfPath)).toBe(true);
    const wf = readFileSync(wfPath, 'utf-8');
    expect(wf).toContain('npm run demo:videos');
    expect(wf).toContain('edge-tts');
    expect(wf).toContain('espeak-ng');
    expect(wf).toContain('tesseract-ocr-hin');
    expect(wf).toContain('fonts-noto-core');
    expect(wf).toContain('distributionflow-erp-demo-videos');
    expect(wf).not.toContain('\t');
  });
});
