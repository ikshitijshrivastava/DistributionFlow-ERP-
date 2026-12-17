import fs from 'node:fs';
import { INTRO_DURATION_SEC, OUTRO_DURATION_SEC } from './config.mjs';

export function formatSrtTimestamp(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000);
  const normSec = millis === 1000 ? seconds + 1 : seconds;
  const normMs = millis === 1000 ? 0 : millis;
  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(minutes).padStart(2, '0') +
    ':' +
    String(normSec).padStart(2, '0') +
    ',' +
    String(normMs).padStart(3, '0')
  );
}

/**
 * Generates an SRT subtitle file covering:
 * - Cue 1: 2s Intro logo card
 * - Cues 2..N: Exact measured `[startSec, endSec]` per-cue timeline (scaled by `timelineScale` if body was clamped)
 * - Final Cue: 2s End card tagline
 */
export function buildSrtContent({
  sceneTitle,
  cues,
  bodyDurationSec,
  endCardHeadline,
  cueTimeline = null,
  timelineScale = 1.0
}) {
  const entries = [];
  entries.push({
    start: 0.0,
    end: INTRO_DURATION_SEC,
    text: `DistributionFlow-ERP — ${sceneTitle}`
  });

  const safeBody = Math.max(4.0, Number(bodyDurationSec) || 18.0);
  const scale = Number.isFinite(timelineScale) && timelineScale > 0 ? timelineScale : 1.0;

  if (Array.isArray(cueTimeline) && cueTimeline.length > 0) {
    cueTimeline.forEach((slot, idx) => {
      const start = INTRO_DURATION_SEC + Math.max(0, slot.startSec * scale);
      const rawEnd = INTRO_DURATION_SEC + Math.min(safeBody, slot.endSec * scale);
      const end = idx === cueTimeline.length - 1 ? INTRO_DURATION_SEC + safeBody : Math.max(start + 0.4, rawEnd);
      entries.push({
        start,
        end,
        text: slot.caption || cues[idx]?.caption || cues[idx]?.text || ''
      });
    });
  } else {
    const totalHints = cues.reduce((sum, c) => sum + Math.max(1, Number(c.durationHintSec) || 4), 0);
    let cursor = INTRO_DURATION_SEC;

    cues.forEach((cue, idx) => {
      const share = (Math.max(1, Number(cue.durationHintSec) || 4) / totalHints) * safeBody;
      const end = idx === cues.length - 1 ? INTRO_DURATION_SEC + safeBody : cursor + share;
      entries.push({
        start: cursor,
        end: Math.max(cursor + 0.5, end),
        text: cue.caption || cue.text
      });
      cursor = end;
    });
  }

  const outroStart = INTRO_DURATION_SEC + safeBody;
  entries.push({
    start: outroStart,
    end: outroStart + OUTRO_DURATION_SEC,
    text: endCardHeadline
  });

  return (
    entries
      .map(
        (e, i) =>
          `${i + 1}\n${formatSrtTimestamp(e.start)} --> ${formatSrtTimestamp(e.end)}\n${e.text.trim()}\n`
      )
      .join('\n') + '\n'
  );
}

export function parseSrtCueCount(srtText) {
  const blocks = String(srtText || '')
    .trim()
    .split(/\n\s*\n/)
    .filter((b) => /\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/.test(b));
  return blocks.length;
}

/**
 * Renders crisp 2-second Intro Logo Card & End Card PNGs via Playwright Chromium so
 * Devanagari Hindi & English fonts render with HarfBuzz shaping accuracy.
 */
export async function renderTitleCardPng(browser, { width, height, deviceScaleFactor = 1, kind, title, subtitle, badge, outputPngPath }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor });
  const page = await context.newPage();
  const isPhone = width < 700;

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: ${width}px;
      height: ${height}px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'Noto Sans Devanagari', 'Noto Sans', system-ui, -apple-system, sans-serif;
      background: ${
        kind === 'intro'
          ? 'linear-gradient(145deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%)'
          : 'linear-gradient(145deg, #064e3b 0%, #0f172a 60%, #1e1b4b 100%)'
      };
      color: #ffffff;
      padding: ${isPhone ? '32px 24px' : '48px 72px'};
      text-align: center;
    }
    .card {
      width: 100%;
      max-width: ${isPhone ? '342px' : '920px'};
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: ${isPhone ? '20px' : '24px'};
    }
    .logo-box {
      width: ${isPhone ? '84px' : '96px'};
      height: ${isPhone ? '84px' : '96px'};
      border-radius: 24px;
      background: linear-gradient(135deg, #6366f1, #10b981);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: ${isPhone ? '36px' : '42px'};
      font-weight: 900;
      letter-spacing: -1px;
      box-shadow: 0 20px 45px rgba(0, 0, 0, 0.35);
    }
    .brand {
      font-size: ${isPhone ? '22px' : '28px'};
      font-weight: 800;
      letter-spacing: 0.4px;
      color: #c7d2fe;
    }
    .badge {
      display: inline-block;
      padding: 8px 18px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.25);
      font-size: 16px;
      font-weight: 700;
      color: #fde68a;
    }
    .headline {
      font-size: ${isPhone ? '28px' : '44px'};
      font-weight: 900;
      line-height: 1.3;
      color: #ffffff;
    }
    .subline {
      font-size: ${isPhone ? '17px' : '21px'};
      font-weight: 500;
      line-height: 1.45;
      color: #cbd5e1;
      max-width: 760px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo-box">DF</div>
    <div class="brand">DistributionFlow-ERP</div>
    ${badge ? `<div class="badge">${badge}</div>` : ''}
    <div class="headline">${title}</div>
    <div class="subline">${subtitle}</div>
  </div>
</body>
</html>`;

  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: outputPngPath, type: 'png' });
  await context.close();
  return outputPngPath;
}

export function writeSrtFile(filePath, content) {
  fs.writeFileSync(filePath, content, 'utf-8');
}
