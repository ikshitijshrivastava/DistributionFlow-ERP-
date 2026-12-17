import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_DEMO_EMAILS,
  ALLOWED_DEMO_GSTINS,
  ALLOWED_DEMO_PHONES,
  FORBIDDEN_ERROR_PATTERNS,
  FRAME_EXTRACT_INTERVAL_SEC,
  LANGUAGES,
  MAX_DURATION_SEC
} from './config.mjs';
import { parseSrtCueCount } from './srtAndCaption.mjs';

function commandExists(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure PII / Real-Data Leak Scanner:
 * Flags any email, 10-digit Indian mobile number, or 15-char Indian GSTIN not in the deterministic demo whitelist.
 */
export function scanTextForRealDataLeaks(text) {
  const content = String(text || '');
  const leaks = [];

  const emailMatches = content.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
  for (const em of emailMatches) {
    const clean = em.toLowerCase();
    // Skip demo UPI handles (e.g. apexfmcg@okhdfcbank has no TLD dot) — regex already requires a dot
    if (!ALLOWED_DEMO_EMAILS.has(clean)) {
      leaks.push(`Unapproved email: ${em}`);
    }
  }

  const gstinMatches = content.match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b/g) ?? [];
  for (const g of gstinMatches) {
    if (!ALLOWED_DEMO_GSTINS.has(g)) {
      leaks.push(`Unapproved GSTIN: ${g}`);
    }
  }

  const phoneMatches = content.match(/(?<!\d)[6-9]\d{9}(?!\d)/g) ?? [];
  for (const ph of phoneMatches) {
    if (!ALLOWED_DEMO_PHONES.has(ph)) {
      leaks.push(`Unapproved phone: ${ph}`);
    }
  }

  return Array.from(new Set(leaks));
}

export function scanTextForErrorScreens(text) {
  const content = String(text || '');
  const hits = [];
  for (const pat of FORBIDDEN_ERROR_PATTERNS) {
    if (pat.test(content)) {
      hits.push(pat.source);
    }
  }
  return hits;
}

export function verifyExpectedTextPresence(expectedTokens, combinedText) {
  const hay = String(combinedText || '').toLowerCase();
  const missing = [];
  for (const token of expectedTokens) {
    if (!hay.includes(String(token).toLowerCase())) {
      missing.push(token);
    }
  }
  return { ok: missing.length === 0, missing };
}

/**
 * Extracts frames every 2 seconds (`fps=0.5`) and optionally runs Tesseract OCR across them.
 */
export function extractFramesAndOcr({ mp4Path, framesDir, langCode }) {
  fs.mkdirSync(framesDir, { recursive: true });
  for (const existing of fs.readdirSync(framesDir)) {
    fs.unlinkSync(path.join(framesDir, existing));
  }

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', mp4Path,
      '-vf', `fps=1/${FRAME_EXTRACT_INTERVAL_SEC}`,
      path.join(framesDir, 'frame_%03d.png')
    ],
    { stdio: 'pipe', timeout: 60000 }
  );

  const frameFiles = fs
    .readdirSync(framesDir)
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => path.join(framesDir, f));

  let ocrText = '';
  const hasTesseract = commandExists('tesseract');
  if (hasTesseract && frameFiles.length > 0) {
    // Sample up to 4 evenly-spaced frames from the 2-second extraction for fast, reliable OCR (< 10s total)
    const sampleIndices = Array.from(
      new Set([
        Math.min(1, frameFiles.length - 1),
        Math.floor(frameFiles.length * 0.35),
        Math.floor(frameFiles.length * 0.65),
        Math.max(0, frameFiles.length - 2)
      ])
    );
    const tessLang = LANGUAGES[langCode]?.tesseractLang || 'eng';
    for (const idx of sampleIndices) {
      const fpath = frameFiles[idx];
      try {
        const out = execFileSync('tesseract', [fpath, 'stdout', '-l', tessLang, '--psm', '6'], {
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
          timeout: 8000
        });
        ocrText += '\n' + out;
      } catch {
        try {
          const outEng = execFileSync('tesseract', [fpath, 'stdout', '-l', 'eng', '--psm', '6'], {
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 8000
          });
          ocrText += '\n' + outEng;
        } catch {
          // ignore individual frame OCR timeout
        }
      }
    }
  }

  return { frameCount: frameFiles.length, hasTesseract, ocrText };
}

export function probeStreams(mp4Path) {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp4Path],
    { encoding: 'utf-8' }
  );
  const parsed = JSON.parse(raw);
  const streams = parsed.streams ?? [];
  const durationSec = Number(parsed.format?.duration ?? 0);
  const vStream = streams.find((s) => s.codec_type === 'video');
  const aStream = streams.find((s) => s.codec_type === 'audio');
  const hasVideo = Boolean(vStream);
  const hasAudio = Boolean(aStream);
  const hasSubtitles = streams.some((s) => s.codec_type === 'subtitle');
  const videoDurationSec = Number(vStream?.duration ?? durationSec);
  const audioDurationSec = Number(aStream?.duration ?? durationSec);
  const avDriftSec = Math.abs(videoDurationSec - audioDurationSec);
  return { durationSec, videoDurationSec, audioDurationSec, avDriftSec, hasVideo, hasAudio, hasSubtitles };
}

/**
 * Full automatic QA suite run after EVERY rendered MP4 video.
 */
export function runVideoQualityChecks({
  mp4Path,
  srtPath,
  framesDir,
  langCode,
  expectedText,
  domCheckpoints,
  pageErrors
}) {
  const failures = [];

  if (!fs.existsSync(mp4Path) || fs.statSync(mp4Path).size < 10_000) {
    return { passed: false, durationSec: 0, frameCount: 0, failures: ['MP4 missing or empty'] };
  }

  // 1. Duration, Video, Audio, Embedded Subtitles
  const probe = probeStreams(mp4Path);
  if (!probe.hasVideo) failures.push('Missing video stream');
  if (!probe.hasAudio) failures.push('Missing audio stream');
  if (!probe.hasSubtitles) failures.push('Missing embedded subtitle track');
  if (!(probe.durationSec > 4.0 && probe.durationSec <= MAX_DURATION_SEC + 0.05)) {
    failures.push(`Duration out of bounds: ${probe.durationSec.toFixed(2)}s (must be <= ${MAX_DURATION_SEC}s)`);
  }
  if (Number.isFinite(probe.avDriftSec) && probe.avDriftSec > 0.6) {
    failures.push(`Audio/video length drift too large: ${probe.avDriftSec.toFixed(2)}s (must be <= 0.6s)`);
  }

  // 2. Standalone SRT check
  if (!fs.existsSync(srtPath)) {
    failures.push('Standalone .srt subtitle file missing');
  } else {
    const srtText = fs.readFileSync(srtPath, 'utf-8');
    const cueCount = parseSrtCueCount(srtText);
    if (cueCount < 3) {
      failures.push(`SRT has too few cues (${cueCount})`);
    }
    const srtLeaks = scanTextForRealDataLeaks(srtText);
    if (srtLeaks.length > 0) failures.push(`PII leak in SRT: ${srtLeaks.join(', ')}`);
  }

  // 3. No error screen / page errors
  if (pageErrors && pageErrors.length > 0) {
    failures.push(`Runtime page errors: ${pageErrors.slice(0, 2).join(' | ')}`);
  }
  const combinedDomText = (domCheckpoints || []).map((c) => c.text).join('\n');
  const errHits = scanTextForErrorScreens(combinedDomText);
  if (errHits.length > 0) {
    failures.push(`Error screen detected in DOM: ${errHits.join(', ')}`);
  }

  // 4. Extract frames every 2 seconds + OCR + Expected On-Screen Text Verification
  const { frameCount, hasTesseract, ocrText } = extractFramesAndOcr({ mp4Path, framesDir, langCode });
  if (frameCount < 3) {
    failures.push(`Expected >= 3 extracted frames (every 2s), got ${frameCount}`);
  }
  const ocrErrHits = scanTextForErrorScreens(ocrText);
  if (ocrErrHits.length > 0) {
    failures.push(`Error screen text detected via frame OCR: ${ocrErrHits.join(', ')}`);
  }

  const verificationCorpus = `${combinedDomText}\n${ocrText}`;
  const expectedCheck = verifyExpectedTextPresence(expectedText, verificationCorpus);
  if (!expectedCheck.ok) {
    failures.push(`Expected on-screen text missing: ${expectedCheck.missing.join(', ')}`);
  }

  // 5. Real-Data / PII Leak Check across DOM & OCR frames
  const piiLeaks = scanTextForRealDataLeaks(verificationCorpus);
  if (piiLeaks.length > 0) {
    failures.push(`Real-data / PII leak detected: ${piiLeaks.join(', ')}`);
  }

  return {
    passed: failures.length === 0,
    durationSec: Number(probe.durationSec.toFixed(2)),
    frameCount,
    hasTesseract,
    avDriftSec: Number((probe.avDriftSec || 0).toFixed(2)),
    hasAudio: probe.hasAudio,
    hasSubtitles: probe.hasSubtitles,
    failures
  };
}
