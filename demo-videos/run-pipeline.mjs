import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildOutputBasename,
  DEFAULT_BASE_URL,
  DEFAULT_FORMAT_IDS,
  DEFAULT_PREVIEW_PORT,
  FORMATS,
  LANGUAGES,
  MAX_RETRIES,
  OUTPUT_DIR,
  REPO_ROOT,
  TMP_DIR
} from './lib/config.mjs';
import { ALL_SCENES, ALL_SUITE_SCENES, RETAILFLOW_SCENES } from './scenes/index.mjs';
import { buildAlignedBodyAudioTrack, synthesizeCueTracks } from './lib/ttsEngine.mjs';
import { buildSrtContent, renderTitleCardPng, writeSrtFile } from './lib/srtAndCaption.mjs';
import { createCueController } from './lib/browserHelpers.mjs';
import { assembleFinalDemoVideo } from './lib/videoAssembler.mjs';
import { writeAdaptivePlayerHtml } from './lib/adaptivePlayer.mjs';
import { runVideoQualityChecks } from './lib/qaValidator.mjs';

function parseFilterList(envVal, allValues) {
  if (!envVal || !envVal.trim()) return allValues;
  const wanted = new Set(
    envVal
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return allValues.filter((v) => wanted.has(v));
}

async function waitForServerReady(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Preview server did not become ready at ${url} within ${timeoutMs}ms`);
}

function startLocalPreviewServer() {
  if (process.env.DEMO_BASE_URL) {
    return null;
  }
  const distDir = path.join(REPO_ROOT, 'dist');
  if (process.env.SKIP_BUILD !== '1' || !fs.existsSync(distDir)) {
    console.log('[demo:videos] Building production app bundle (`npm run build`)...');
    execFileSync('npm', ['run', 'build'], { cwd: REPO_ROOT, stdio: 'inherit' });
  }
  console.log(`[demo:videos] Starting local Vite preview server on port ${DEFAULT_PREVIEW_PORT}...`);
  const child = spawn(
    'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(DEFAULT_PREVIEW_PORT), '--strictPort'],
    { cwd: REPO_ROOT, stdio: 'ignore', detached: true }
  );
  child.unref();
  return child;
}

function stopLocalPreviewServer(child) {
  if (!child || !child.pid) return;
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already stopped
    }
  }
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function formatBytesMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildMarkdownReportTable(results) {
  const lines = [
    '# DistributionFlow-ERP — Automated Demo Video QA Report',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '| Scene | Language | Format | File | Size | Length | A/V Drift | TTS Engine / Voice | Status | Attempts | Notes |',
    '|---|---|---|---|---:|---:|---:|---|---|---:|---|'
  ];

  for (const r of results) {
    lines.push(
      `| ${r.sceneId} (${r.slug}) | ${r.langCode} | ${r.formatId} | \`${r.fileName}\` | ${r.sizeLabel} | ${r.durationSec.toFixed(1)}s | ${(r.avDriftSec ?? 0).toFixed(2)}s | ${r.voiceUsed || 'n/a'} | **${r.passed ? 'PASS' : 'FAIL'}** | ${r.attempts} | ${r.notes} |`
    );
  }

  const passedCount = results.filter((r) => r.passed).length;
  lines.push('');
  lines.push(`**Summary:** ${passedCount} / ${results.length} videos passed all automated quality checks.`);
  return lines.join('\n') + '\n';
}

async function runSingleVideo(browser, { scene, langCode, formatId, ttsCache }) {
  const format = FORMATS[formatId];
  const langCfg = LANGUAGES[langCode];
  const basename = buildOutputBasename(scene.id, scene.slug, langCode, formatId);
  const workSubdir = path.join(TMP_DIR, basename);
  fs.mkdirSync(workSubdir, { recursive: true });

  const finalMp4Path = path.join(OUTPUT_DIR, `${basename}.mp4`);
  const finalSrtPath = path.join(OUTPUT_DIR, `${basename}.srt`);
  const introPngPath = path.join(workSubdir, `${basename}_intro.png`);
  const outroPngPath = path.join(workSubdir, `${basename}_outro.png`);
  const framesDir = path.join(workSubdir, 'frames');

  // 1. Synthesize PER-CUE Voice-Over once per (scene, lang) & reuse across 9x16 and 16x9
  const ttsKey = `${scene.id}_${langCode}`;
  let ttsPack = ttsCache.get(ttsKey);
  if (!ttsPack) {
    ttsPack = synthesizeCueTracks({
      cues: scene.cues[langCode],
      langCode,
      outDir: TMP_DIR,
      basenamePrefix: `${scene.id}_${scene.slug}_${langCode}`
    });
    ttsCache.set(ttsKey, ttsPack);
    console.log(
      `  [tts] ${ttsKey} -> ${ttsPack.engineUsed} (${ttsPack.voiceUsed}, ${ttsPack.cues.length} cues, ${ttsPack.totalAudioDurSec.toFixed(1)}s speech, tempo=${ttsPack.tempoApplied}x)`
    );
  }

  const outW = format.outputWidth || format.width;
  const outH = format.outputHeight || format.height;
  const capW = format.captureWidth || outW;
  const capH = format.captureHeight || outH;

  // 2. Render 2s Intro Logo Card & 2s End Card PNGs at exact broadcast output dimensions
  await renderTitleCardPng(browser, {
    width: outW,
    height: outH,
    deviceScaleFactor: 1,
    kind: 'intro',
    badge: `${langCfg.label} • ${format.id}`,
    title: scene.title[langCode],
    subtitle: 'DEMO – sample data',
    outputPngPath: introPngPath
  });

  await renderTitleCardPng(browser, {
    width: outW,
    height: outH,
    deviceScaleFactor: 1,
    kind: 'outro',
    badge: 'DistributionFlow-ERP',
    title: langCfg.endCardHeadline,
    subtitle: langCfg.endCardSubline,
    outputPngPath: outroPngPath
  });

  let lastResult = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const rawVideoDir = path.join(workSubdir, `attempt-${attempt}`);
    fs.mkdirSync(rawVideoDir, { recursive: true });

    const pageErrors = [];
    const checkpoints = [];

    const context = await browser.newContext({
      viewport: { width: format.width, height: format.height },
      deviceScaleFactor: format.deviceScaleFactor || 1,
      recordVideo: {
        dir: rawVideoDir,
        size: { width: capW, height: capH }
      },
      acceptDownloads: true
    });

    const recordingStartMs = Date.now();
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const cueCtrl = createCueController({
      page,
      cues: scene.cues[langCode],
      ttsCues: ttsPack.cues,
      checkpoints
    });

    try {
      await withTimeout(
        scene.run({ page, langCode, format, checkpoints, cueCtrl }),
        60000,
        `Scene ${basename} attempt ${attempt}`
      );
    } catch (err) {
      pageErrors.push(err instanceof Error ? err.message : String(err));
    }

    const bodyStartOffsetSec = Math.max(0, (cueCtrl.getBodyStartMs() - recordingStartMs) / 1000);
    const recordedBodyDurSec = Math.max(4.0, (Date.now() - cueCtrl.getBodyStartMs()) / 1000);
    const cueTimeline = cueCtrl.getTimeline();

    const videoHandle = page.video();
    await context.close();
    const rawWebmPath = videoHandle ? await videoHandle.path() : null;

    if (!rawWebmPath || !fs.existsSync(rawWebmPath)) {
      lastResult = {
        sceneId: scene.id,
        slug: scene.slug,
        langCode,
        formatId,
        fileName: `${basename}.mp4`,
        sizeBytes: 0,
        sizeLabel: '0.00 MB',
        durationSec: 0,
        avDriftSec: 0,
        voiceUsed: `${ttsPack.engineUsed} (${ttsPack.voiceUsed})`,
        passed: false,
        attempts: attempt,
        notes: 'Playwright did not produce a raw recording file.'
      };
      continue;
    }

    // 3. Build aligned multi-cue WAV body audio locked to the EXACT measured cue start timestamps!
    const alignedBodyWavPath = path.join(workSubdir, `${basename}_a${attempt}_body_audio.wav`);
    buildAlignedBodyAudioTrack({
      cueTracks: ttsPack.cues,
      cueTimeline,
      totalBodyDurSec: recordedBodyDurSec,
      outWavPath: alignedBodyWavPath
    });

    // Write initial SRT matching the exact recorded timeline
    const initialSrt = buildSrtContent({
      sceneTitle: scene.title[langCode],
      cues: scene.cues[langCode],
      bodyDurationSec: recordedBodyDurSec,
      endCardHeadline: langCfg.endCardHeadline,
      cueTimeline,
      timelineScale: 1.0
    });
    writeSrtFile(finalSrtPath, initialSrt);

    // 4. Assemble exact 2s intro + synced body + exact 2s end card (filter_complex concat!)
    const assembled = assembleFinalDemoVideo({
      introPngPath,
      outroPngPath,
      rawWebmPath,
      alignedBodyWavPath,
      bodyStartOffsetSec,
      recordedBodyDurSec,
      srtPath: finalSrtPath,
      langCode,
      width: outW,
      height: outH,
      adaptiveAmbientFill: Boolean(format.adaptiveAmbientFill),
      tmpDir: workSubdir,
      basename: `${basename}_a${attempt}`,
      finalMp4Path
    });

    // Re-write standalone SRT scaled identically if uniform clamp ran
    const exactSrt = buildSrtContent({
      sceneTitle: scene.title[langCode],
      cues: scene.cues[langCode],
      bodyDurationSec: assembled.bodyDurationSec,
      endCardHeadline: langCfg.endCardHeadline,
      cueTimeline,
      timelineScale: assembled.timelineScale
    });
    writeSrtFile(finalSrtPath, exactSrt);

    // Re-mux if uniform clamp changed SRT timestamps
    if (assembled.timelineScale < 0.999) {
      const remuxedPath = path.join(workSubdir, `${basename}_a${attempt}_remux.mp4`);
      const subLangTag = langCfg.subtitleLang || 'eng';
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-i', finalMp4Path,
          '-i', finalSrtPath,
          '-map', '0:v:0',
          '-map', '0:a:0',
          '-map', '1:0',
          '-c:v', 'copy',
          '-c:a', 'copy',
          '-c:s', 'mov_text',
          '-metadata:s:s:0', `language=${subLangTag}`,
          '-movflags', '+faststart',
          remuxedPath
        ],
        { stdio: 'pipe', timeout: 30000 }
      );
      fs.renameSync(remuxedPath, finalMp4Path);
    }

    const qa = runVideoQualityChecks({
      mp4Path: finalMp4Path,
      srtPath: finalSrtPath,
      framesDir,
      langCode,
      expectedText: scene.expectedText[langCode],
      domCheckpoints: checkpoints,
      pageErrors
    });

    lastResult = {
      sceneId: scene.id,
      slug: scene.slug,
      langCode,
      formatId,
      fileName: `${basename}.mp4`,
      sizeBytes: assembled.finalSizeBytes,
      sizeLabel: formatBytesMB(assembled.finalSizeBytes),
      resolution: `${outW}x${outH}`,
      durationSec: qa.durationSec || assembled.finalDurationSec,
      avDriftSec: qa.avDriftSec ?? 0,
      voiceUsed: `${ttsPack.engineUsed} (${ttsPack.voiceUsed})`,
      passed: qa.passed,
      attempts: attempt,
      notes: qa.passed
        ? `OK (per-cue synced, scale=${assembled.timelineScale.toFixed(2)}, ${qa.frameCount} frames checked)`
        : qa.failures.join('; ')
    };

    if (qa.passed) {
      console.log(`  [PASS] ${basename}.mp4 (${lastResult.durationSec.toFixed(1)}s, drift=${lastResult.avDriftSec.toFixed(2)}s, ${lastResult.sizeLabel}, attempt ${attempt})`);
      return lastResult;
    }

    console.warn(`  [RETRY ${attempt}/${MAX_RETRIES}] ${basename}.mp4 failed QA: ${lastResult.notes}`);
  }

  return lastResult;
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const productFilter = (process.env.PRODUCT || 'all').trim().toLowerCase();
  const scenePool = productFilter === 'retailflow'
    ? RETAILFLOW_SCENES
    : productFilter === 'distributionflow'
      ? ALL_SCENES
      : ALL_SUITE_SCENES;
  const selectedSceneIds = parseFilterList(
    process.env.SCENES,
    scenePool.map((s) => s.id)
  );
  const selectedLangs = parseFilterList(process.env.LANGS, Object.keys(LANGUAGES));
  const selectedFormats = parseFilterList(process.env.FORMATS, process.env.FORMATS ? Object.keys(FORMATS) : DEFAULT_FORMAT_IDS);
  const scenesToRun = scenePool.filter((s) => selectedSceneIds.includes(s.id));
  const totalJobs = scenesToRun.length * selectedLangs.length * selectedFormats.length;

  console.log(
    `[demo:videos] Running ${scenesToRun.length} scene(s) x ${selectedLangs.length} lang(s) x ${selectedFormats.length} format(s) = ${totalJobs} video(s)`
  );

  const previewChild = startLocalPreviewServer();
  let browser = null;
  const results = [];
  const ttsCache = new Map();
  let doneCount = 0;

  try {
    await waitForServerReady(DEFAULT_BASE_URL);
    const { chromium } = await import('playwright');
    browser = await chromium.launch({ headless: true });

    for (const scene of scenesToRun) {
      for (const langCode of selectedLangs) {
        for (const formatId of selectedFormats) {
          doneCount += 1;
          console.log(`[demo:videos] (${doneCount}/${totalJobs}) Recording Scene ${scene.id} (${scene.slug}) | ${langCode} | ${formatId}...`);
          const res = await runSingleVideo(browser, { scene, langCode, formatId, ttsCache });
          results.push(res);
        }
      }
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    stopLocalPreviewServer(previewChild);
  }

  writeAdaptivePlayerHtml(path.join(OUTPUT_DIR, 'demo-player.html'), scenePool);
  const reportJsonPath = path.join(OUTPUT_DIR, 'video-qa-report.json');
  const reportMdPath = path.join(OUTPUT_DIR, 'video-qa-report.md');
  fs.writeFileSync(reportJsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2), 'utf-8');
  const md = buildMarkdownReportTable(results);
  fs.writeFileSync(reportMdPath, md, 'utf-8');

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${md}\n`, 'utf-8');
  }

  console.log('\n' + md);

  const failed = results.filter((r) => !r.passed);
  if (failed.length > 0) {
    console.error(`[demo:videos] ${failed.length} video(s) failed QA after ${MAX_RETRIES} retries.`);
    process.exit(1);
  }
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[demo:videos] Fatal pipeline error:', err);
    process.exit(1);
  });
}
