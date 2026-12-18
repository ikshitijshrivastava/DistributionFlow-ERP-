import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  buildOutputBasename,
  CUE_PAUSE_SEC,
  FINAL_CUE_HOLD_SEC,
  AUDIO_BITRATE,
  AUDIO_SAMPLE_RATE,
  DEFAULT_FORMAT_IDS,
  FORMATS,
  INTRO_DURATION_SEC,
  POINTER_STYLE,
  LANGUAGES,
  VIDEO_CRF,
  XFADE_DURATION_SEC,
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
  isDeadGreyRgbBuffer,
  scanTextForErrorScreens,
  scanTextForRealDataLeaks,
  verifyExpectedTextPresence
} from '../demo-videos/lib/qaValidator.mjs';
import { ALL_SCENES } from '../demo-videos/scenes/index.mjs';
import { buildAdaptivePlayerHtml, pickAdaptiveVideoFormat } from '../demo-videos/lib/adaptivePlayer.mjs';

describe('Phase 32.1: Per-Cue Synced Demo-Video Pipeline (10 Scenes, Calm Speed, Natural Pronunciation, Exact A/V Alignment & QA)', () => {
  it('defines all 10 scenes with lockstep runCue sync, valid EN cues, and Devanagari Hinglish cues (zero Roman Hindi)', () => {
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

      // Verify the scene script source uses cueCtrl.runCue(...) for locked A/V timing
      const sceneFile = resolve(process.cwd(), 'demo-videos/scenes', `${scene.id}_${scene.slug}.mjs`);
      const sceneSrc = readFileSync(sceneFile, 'utf-8');
      expect(sceneSrc).toContain('cueCtrl.markBodyStart()');
      expect(sceneSrc).toContain('cueCtrl.runCue(0');

      // Every Hinglish title, caption & narration uses Devanagari script and ZERO Roman Hindi
      expect(hasDevanagariScript(scene.title.HI)).toBe(true);
      expect(hasRomanHindiWords(scene.title.HI)).toBe(false);

      for (const cue of scene.cues.HI) {
        expect(hasDevanagariScript(cue.caption)).toBe(true);
        expect(hasRomanHindiWords(cue.caption)).toBe(false);
        expect(hasDevanagariScript(cue.text)).toBe(true);
        expect(hasRomanHindiWords(cue.text)).toBe(false);
      }

      // No awkward spaced acronyms inside English neural narration
      for (const cue of scene.cues.EN) {
        expect(cue.text).not.toMatch(/\bG S T\b|\bU P I\b|\bP D F\b|\bH S N\b|\bI D\b/);
      }
    }
  });

  it('keeps English acronyms natural for neural TTS, spaces them only for espeak-ng, and uses Devanagari phonetics for Hinglish', () => {
    const enSample = 'With DistributionFlow-ERP, review GST, tap UPI, and download PDF.';
    const enNeural = prepareTtsText(enSample, 'EN', 'edge-tts');
    expect(enNeural).toContain('DistributionFlow ERP');
    expect(enNeural).toContain('GST');
    expect(enNeural).toContain('UPI');
    expect(enNeural).toContain('PDF');
    expect(enNeural).not.toContain('G S T');

    const enEspeak = prepareTtsText(enSample, 'EN', 'espeak-ng');
    expect(enEspeak).toContain('G S T');
    expect(enEspeak).toContain('U P I');
    expect(enEspeak).toContain('P D F');

    const hiSample = 'अब GST bill बनाएं, stock और customer चेक करके WhatsApp पर PDF शेयर करें।';
    const hiTts = prepareTtsText(hiSample, 'HI', 'edge-tts');
    expect(hiTts).toContain('जीएसटी');
    expect(hiTts).toContain('बिल');
    expect(hiTts).toContain('स्टॉक');
    expect(hiTts).toContain('कस्टमर');
    expect(hiTts).toContain('व्हाट्सएप');
    expect(hiTts).toContain('पीडीएफ');
    // Original caption remains untouched in Hinglish
    expect(hiSample).toContain('GST bill');
    expect(hiSample).toContain('WhatsApp');
  });

  it('uses calmer speech rates, breath pauses, 9x16 & 16x9 specs, <= 30s timing, and exact end cards', () => {
    expect(DEFAULT_FORMAT_IDS).toEqual(['9x16', '16x9']);
    expect(FORMATS['9x16']).toMatchObject({
      width: 450,
      height: 800,
      captureWidth: 450,
      captureHeight: 800,
      outputWidth: 1080,
      outputHeight: 1920,
      aspectRatio: '9/16',
      deviceScaleFactor: 1,
      isPhone: true,
      adaptiveAmbientFill: false
    });
    expect(FORMATS['16x9']).toMatchObject({
      width: 1440,
      height: 810,
      captureWidth: 1440,
      captureHeight: 810,
      outputWidth: 1920,
      outputHeight: 1080,
      aspectRatio: '16/9',
      deviceScaleFactor: 1,
      isPhone: false,
      adaptiveAmbientFill: false
    });
    // Guard against Playwright recordVideo grey-border bug: capture dimensions MUST match 1x viewport!
    for (const fmt of Object.values(FORMATS)) {
      expect(fmt.deviceScaleFactor).toBe(1);
      expect(fmt.captureWidth).toBe(fmt.width);
      expect(fmt.captureHeight).toBe(fmt.height);
    }
    expect(FORMATS['1x1']).toMatchObject({
      outputWidth: 1080,
      outputHeight: 1080,
      aspectRatio: '1/1'
    });
    expect(AUDIO_SAMPLE_RATE).toBe(48000);
    expect(AUDIO_BITRATE).toBe('192k');
    expect(VIDEO_CRF).toBe('17');
    expect(XFADE_DURATION_SEC).toBeCloseTo(0.35, 2);
    expect(INTRO_DURATION_SEC).toBe(2.0);
    expect(OUTRO_DURATION_SEC).toBe(2.0);
    expect(INTRO_DURATION_SEC + MAX_BODY_DURATION_SEC + OUTRO_DURATION_SEC).toBeLessThanOrEqual(MAX_DURATION_SEC);
    expect(CUE_PAUSE_SEC).toBeGreaterThanOrEqual(0.4);
    expect(FINAL_CUE_HOLD_SEC).toBeGreaterThanOrEqual(0.5);
    expect(MAX_RETRIES).toBe(3);

    // Calm slower speaking rates (negative percentage vs previous rushed positive rates)
    expect(LANGUAGES.EN.edgeRate.startsWith('-')).toBe(true);
    expect(LANGUAGES.HI.edgeRate.startsWith('-')).toBe(true);
    expect(LANGUAGES.EN.subtitleLang).toBe('eng');
    expect(LANGUAGES.HI.subtitleLang).toBe('hin');

    expect(LANGUAGES.EN.endCardHeadline).toBe('Bill first. Fix later. Stay in control.');
    expect(LANGUAGES.HI.endCardHeadline).toBe('पहले bill बनाइए, बाद में सब ठीक कीजिए।');
    expect(buildOutputBasename('03', 'quick-purchase', 'EN', '9x16')).toBe('03_quick-purchase_EN_9x16');
    expect(buildOutputBasename('03', 'quick-purchase', 'HI', '9x16')).toBe('03_quick-purchase_HI_9x16');
  });

  it('builds exact timeline-locked SRT cues (with uniform scale support) and enforces A/V + PII QA checks', () => {
    expect(formatSrtTimestamp(0)).toBe('00:00:00,000');
    expect(formatSrtTimestamp(29.5)).toBe('00:00:29,500');

    const exactTimeline = [
      { index: 0, caption: 'Cue A', startSec: 0, endSec: 5.0, audioStartSec: 0, audioDurSec: 4.5 },
      { index: 1, caption: 'Cue B', startSec: 5.0, endSec: 12.0, audioStartSec: 5.0, audioDurSec: 6.4 },
      { index: 2, caption: 'Cue C', startSec: 12.0, endSec: 18.0, audioStartSec: 12.0, audioDurSec: 5.2 }
    ];
    const srt = buildSrtContent({
      sceneTitle: '3-Step Billing',
      cues: ALL_SCENES[0].cues.EN.slice(0, 3),
      bodyDurationSec: 18.0,
      endCardHeadline: LANGUAGES.EN.endCardHeadline,
      cueTimeline: exactTimeline,
      timelineScale: 1.0
    });
    expect(parseSrtCueCount(srt)).toBe(5); // intro + 3 body + outro
    expect(srt).toContain('00:00:02,000 --> 00:00:07,000');
    expect(srt).toContain('00:00:07,000 --> 00:00:14,000');
    expect(srt).toContain('00:00:20,000 --> 00:00:22,000');

    // Also test scaled clamp
    const scaledSrt = buildSrtContent({
      sceneTitle: '3-Step Billing',
      cues: ALL_SCENES[0].cues.EN.slice(0, 3),
      bodyDurationSec: 9.0,
      endCardHeadline: LANGUAGES.EN.endCardHeadline,
      cueTimeline: exactTimeline,
      timelineScale: 0.5
    });
    expect(scaledSrt).toContain('00:00:02,000 --> 00:00:04,500');

    // PII leak guard
    expect(
      scanTextForRealDataLeaks(
        'DEMO – sample data • demo@apexfmcg.in • 9845011001 • 29AABCU9603R1ZM • Sri Lakshmi Super Mart'
      )
    ).toEqual([]);
    expect(scanTextForRealDataLeaks('Contact real.person@gmail.com or 9988776655 GSTIN 29ZZZZZ9999Z1Z9')).toHaveLength(3);

    // Exact regression guard: Tesseract OCR misreading 8 -> 3 on whitelisted `9845011004` -> `9345011004`
    // MUST still fail on exact DOM/SRT text, but pass in OCR-fuzzy mode while real leaks still fail!
    expect(scanTextForRealDataLeaks('Customer phone 9345011004', { ocrFuzzy: false })).toEqual(['Unapproved phone: 9345011004']);
    expect(scanTextForRealDataLeaks('Customer phone 9345011004', { ocrFuzzy: true })).toEqual([]);
    expect(scanTextForRealDataLeaks('Barcode split 8901234560 001', { ocrFuzzy: true })).toEqual([]);
    expect(scanTextForRealDataLeaks('Leak 9988776655 real.person@gmail.com 29ZZZZZ9999Z1Z9', { ocrFuzzy: true })).toHaveLength(3);

    expect(scanTextForErrorScreens('All invoices loaded cleanly')).toEqual([]);
    expect(scanTextForErrorScreens('Something went wrong: Cannot read properties of undefined').length).toBeGreaterThanOrEqual(2);
    expect(verifyExpectedTextPresence(['DEMO – sample data', 'Cheque Register'], 'DEMO – sample data | Cheque Register').ok).toBe(true);
  });

  it('wires filter_complex concat, per-cue audio mixing, ?billMode=step zero-flash, status-banner hide, and workflow files', () => {
    const assemblerSrc = readFileSync(resolve(process.cwd(), 'demo-videos/lib/videoAssembler.mjs'), 'utf-8');
    expect(assemblerSrc).toContain('xfade=transition=fade');
    expect(assemblerSrc).toContain('concat=n=3:v=0:a=1');
    expect(assemblerSrc).toContain('aevalsrc=');
    expect(assemblerSrc).toContain('tpad=stop_mode=clone');
    expect(assemblerSrc).not.toContain("'-f', 'concat'");

    const ttsSrc = readFileSync(resolve(process.cwd(), 'demo-videos/lib/ttsEngine.mjs'), 'utf-8');
    expect(ttsSrc).toContain('synthesizeCueTracks');
    expect(ttsSrc).toContain('buildAlignedBodyAudioTrack');
    expect(ttsSrc).toContain('normalize=0');

    const gstSrc = readFileSync(resolve(process.cwd(), 'src/components/GstBillingPanel.tsx'), 'utf-8');
    expect(gstSrc).toContain("get('billMode')");

    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('data-recording-hide="true"');
    expect(appSrc).toContain('data-testid="sticky-top-shell"');
    const ribbonSrc = readFileSync(resolve(process.cwd(), 'src/components/DemoSampleRibbon.tsx'), 'utf-8');
    expect(ribbonSrc).not.toContain('top-[56px]');

    // Dead-grey-border QA detector catches solid unrendered Playwright grey slabs, passes bright app UI!
    const deadGreySlab = new Uint8Array(16 * 16 * 3).fill(118);
    expect(isDeadGreyRgbBuffer(deadGreySlab)).toBe(true);
    const cleanLightUi = new Uint8Array(16 * 16 * 3).fill(248);
    expect(isDeadGreyRgbBuffer(cleanLightUi)).toBe(false);

    const githubWfPath = resolve(process.cwd(), '.github/workflows/demo-videos.yml');
    const templateWfPath = resolve(process.cwd(), 'demo-videos/demo-videos.workflow.yml');
    const wfPath = existsSync(githubWfPath) ? githubWfPath : templateWfPath;
    expect(existsSync(wfPath)).toBe(true);
    const wf = readFileSync(wfPath, 'utf-8');
    expect(wf).toContain('npm run demo:videos');
    expect(wf).toContain('edge-tts');
    expect(wf).toContain('espeak-ng');
    expect(wf).toContain('distributionflow-erp-demo-videos');
    expect(wf).not.toContain('\t');
  });

  it('uses larger transparent glass pointers and auto-adapts video playback across phones, tablets, laptops, portrait & landscape', () => {
    // 1. Larger & transparent pointer configuration
    expect(POINTER_STYLE.phoneDiameterPx).toBeGreaterThanOrEqual(38);
    expect(POINTER_STYLE.desktopDiameterPx).toBeGreaterThanOrEqual(46);
    expect(POINTER_STYLE.fillRgba).toContain('0.18');
    expect(POINTER_STYLE.ringRgba).toContain('0.55');

    const overlaySrc = readFileSync(resolve(process.cwd(), 'src/components/RecordingModeOverlay.tsx'), 'utf-8');
    expect(overlaySrc).toContain('h-16 w-16');
    expect(overlaySrc).toContain('bg-indigo-500/15');
    expect(overlaySrc).toContain('border-indigo-500/50');

    const helpersSrc = readFileSync(resolve(process.cwd(), 'demo-videos/lib/browserHelpers.mjs'), 'utf-8');
    expect(helpersSrc).toContain('demo-transparent-pointer');
    expect(helpersSrc).toContain('POINTER_STYLE');

    // 2. Adaptive ambient blurred fill & BT.709 color tagging in videoAssembler
    const assemblerSrc = readFileSync(resolve(process.cwd(), 'demo-videos/lib/videoAssembler.mjs'), 'utf-8');
    expect(assemblerSrc).toContain('buildAdaptiveBodyFilter');
    expect(assemblerSrc).toContain('boxblur=26:4');
    expect(assemblerSrc).toContain('bt709');

    // 3. Auto-adapting format selection across all device shapes
    expect(pickAdaptiveVideoFormat({ width: 390, height: 844 })).toBe('9x16');     // Phone portrait
    expect(pickAdaptiveVideoFormat({ width: 844, height: 390 })).toBe('16x9');     // Phone landscape
    expect(pickAdaptiveVideoFormat({ width: 800, height: 1280 })).toBe('9x16');    // Tablet portrait
    expect(pickAdaptiveVideoFormat({ width: 1280, height: 800 })).toBe('16x9');    // Lenovo Tab P12 landscape
    expect(pickAdaptiveVideoFormat({ width: 1440, height: 900 })).toBe('16x9');    // Laptop
    expect(pickAdaptiveVideoFormat({ width: 900, height: 900, availableFormats: ['9x16', '16x9', '1x1'] })).toBe('1x1');

    // 4. Generated adaptive HTML5 player supports orientationchange, resize & seamless timestamp resume
    const html = buildAdaptivePlayerHtml([
      { id: '01', slug: 'phone-billing', titleEN: '3-Step Billing', titleHI: '3-Step बिलिंग' }
    ]);
    expect(html).toContain('orientationchange');
    expect(html).toContain('object-fit: contain');
    expect(html).toContain('videoEl.currentTime = resumeAt');
    expect(existsSync(resolve(process.cwd(), 'public/demo-player.html'))).toBe(true);
  });
});
