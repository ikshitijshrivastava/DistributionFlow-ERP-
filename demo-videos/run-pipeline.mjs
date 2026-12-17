import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildOutputBasename,
  DEFAULT_BASE_URL,
  DEFAULT_PREVIEW_PORT,
  FORMATS,
  LANGUAGES,
  MAX_RETRIES,
  OUTPUT_DIR,
  REPO_ROOT,
  TMP_DIR
} from './lib/config.mjs';
import { ALL_SCENES } from './scenes/index.mjs';
import { synthesizeVoiceover } from './lib/ttsEngine.mjs';
import { buildSrtContent, renderTitleCardPng, writeSrtFile } from './lib/srtAndCaption.mjs';
import { assembleFinalDemoVideo } from './lib/videoAssembler.mjs';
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
    return null; // Caller supplied an already-running URL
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
    { cwd: REPO_ROOT, stdio: 'pipe' }
  );
  return child;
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
    '| Scene | Language | Format | File | Size | Length | TTS Engine / Voice | Status | Attempts | Notes |',
    '|---|---|---|---|---:|---:|---|---|---:|---|'
  ];

  for (const r of results) {
    lines.push(
      `| ${r.sceneId} (${r.slug}) | ${r.langCode} | ${r.formatId} | \`${r.fileName}\` | ${r.sizeLabel} | ${r.durationSec.toFixed(1)}s | ${r.voiceUsed || 'n/a'} | **${r.passed ? 'PASS' : 'FAIL'}** | ${r.attempts} | ${r.notes} |`
    );
  }

  const passedCount = results.filter((r) => r.passed).length;
  lines.push('');
  lines.push(`**Summary:** ${passedCount} / ${results.length} videos passed all automated quality checks.`);
  return lines.join('\n') + '\n';
}

async function runSingleVideo(browser, { scene, langCode, formatId }) {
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

  // 1. Synthesize Voice-Over once per (scene, lang)
  const fullNarration = scene.cues[langCode].map((c) => c.text).join(' ');
  const tts = synthesizeVoiceover({
    narrationText: fullNarration,
    langCode,
    outDir: workSubdir,
    basename
  });

  // 2. Render 2s Intro Logo Card & 2s End Card PNGs via Chromium
  await renderTitleCardPng(browser, {
    width: format.width,
    height: format.height,
    kind: 'intro',
    badge: `${langCfg.label} • ${format.id}`,
    title: scene.title[langCode],
    subtitle: 'DEMO – sample data',
    outputPngPath: introPngPath
  });

  await renderTitleCardPng(browser, {
    width: format.width,
    height: format.height,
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
      recordVideo: {
        dir: rawVideoDir,
        size: { width: format.width, height: format.height }
      },
      acceptDownloads: true
    });

    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));

    try {
      await scene.run({ page, langCode, format, checkpoints });
    } catch (err) {
      pageErrors.push(err instanceof Error ? err.message : String(err));
    }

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
        voiceUsed: `${tts.engineUsed} (${tts.voiceUsed})`,
        passed: false,
        attempts: attempt,
        notes: 'Playwright did not produce a raw recording file.'
      };
      continue;
    }

    // Build initial SRT using estimated body duration, then refine after assembly
    const estBodySec = Math.min(25.0, Math.max(8.0, tts.durationSec));
    const srtContent = buildSrtContent({
      sceneTitle: scene.title[langCode],
      cues: scene.cues[langCode],
      bodyDurationSec: estBodySec,
      endCardHeadline: langCfg.endCardHeadline
    });
    writeSrtFile(finalSrtPath, srtContent);

    const assembled = assembleFinalDemoVideo({
      introPngPath,
      outroPngPath,
      rawWebmPath,
      voiceWavPath: tts.audioPath,
      srtPath: finalSrtPath,
      width: format.width,
      height: format.height,
      tmpDir: workSubdir,
      basename: `${basename}_a${attempt}`,
      finalMp4Path
    });

    // Re-sync standalone SRT exact timestamps to actual assembled body duration
    const exactSrt = buildSrtContent({
      sceneTitle: scene.title[langCode],
      cues: scene.cues[langCode],
      bodyDurationSec: assembled.bodyDurationSec,
      endCardHeadline: langCfg.endCardHeadline
    });
    writeSrtFile(finalSrtPath, exactSrt);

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
      durationSec: qa.durationSec || assembled.finalDurationSec,
      voiceUsed: `${tts.engineUsed} (${tts.voiceUsed})`,
      passed: qa.passed,
      attempts: attempt,
      notes: qa.passed
        ? `OK (${qa.frameCount} frames checked, audio+SRT verified)`
        : qa.failures.join('; ')
    };

    if (qa.passed) {
      console.log(`  [PASS] ${basename}.mp4 (${lastResult.durationSec.toFixed(1)}s, ${lastResult.sizeLabel}, attempt ${attempt})`);
      return lastResult;
    }

    console.warn(`  [RETRY ${attempt}/${MAX_RETRIES}] ${basename}.mp4 failed QA: ${lastResult.notes}`);
  }

  return lastResult;
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const selectedSceneIds = parseFilterList(
    process.env.SCENES,
    ALL_SCENES.map((s) => s.id)
  );
  const selectedLangs = parseFilterList(process.env.LANGS, Object.keys(LANGUAGES));
  const selectedFormats = parseFilterList(process.env.FORMATS, Object.keys(FORMATS));
  const scenesToRun = ALL_SCENES.filter((s) => selectedSceneIds.includes(s.id));

  console.log(
    `[demo:videos] Running ${scenesToRun.length} scene(s) x ${selectedLangs.length} lang(s) x ${selectedFormats.length} format(s) = ${scenesToRun.length * selectedLangs.length * selectedFormats.length} video(s)`
  );

  const previewChild = startLocalPreviewServer();
  let browser = null;
  const results = [];

  try {
    await waitForServerReady(DEFAULT_BASE_URL);
    const { chromium } = await import('playwright');
    browser = await chromium.launch({ headless: true });

    for (const scene of scenesToRun) {
      for (const langCode of selectedLangs) {
        for (const formatId of selectedFormats) {
          console.log(`[demo:videos] Recording Scene ${scene.id} (${scene.slug}) | ${langCode} | ${formatId}...`);
          const res = await runSingleVideo(browser, { scene, langCode, formatId });
          results.push(res);
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    if (previewChild) previewChild.kill('SIGTERM');
  }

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
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[demo:videos] Fatal pipeline error:', err);
    process.exit(1);
  });
}
