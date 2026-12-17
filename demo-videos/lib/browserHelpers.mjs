import { CUE_PAUSE_SEC, DEFAULT_BASE_URL, FINAL_CUE_HOLD_SEC } from './config.mjs';

export function buildDemoUrl({ langCode, role = 'distributor_owner', extraParams = {} }) {
  const urlLang = langCode === 'HI' ? 'hinglish' : 'en';
  const params = new URLSearchParams({
    demo: '1',
    rec: '1',
    lang: urlLang,
    role,
    ...extraParams
  });
  return `${DEFAULT_BASE_URL}/?${params.toString()}`;
}

export async function humanPause(page, ms = 900) {
  await page.waitForTimeout(ms);
}

/**
 * Installs a crisp, high-contrast caption bar overlay on the page for recording.
 * Adds bottom scroll padding on the document so captions never hide primary buttons on Step Billing or Day Close.
 */
export async function installCaptionBar(page, isPhone) {
  await page.evaluate((phone) => {
    // Keep bottom action bars scrollable above the caption overlay
    if (!document.getElementById('__demo_caption_pad_style__')) {
      const style = document.createElement('style');
      style.id = '__demo_caption_pad_style__';
      style.textContent = phone
        ? 'body { padding-bottom: 132px !important; } .sticky.bottom-16 { bottom: 136px !important; }'
        : 'body { padding-bottom: 78px !important; }';
      document.head.appendChild(style);
    }

    let el = document.getElementById('__demo_caption_bar__');
    if (el) return;
    el = document.createElement('div');
    el.id = '__demo_caption_bar__';
    el.setAttribute('data-testid', 'demo-caption-bar');
    Object.assign(el.style, {
      position: 'fixed',
      left: phone ? '10px' : '50%',
      right: phone ? '10px' : 'auto',
      bottom: phone ? '70px' : '12px',
      transform: phone ? 'none' : 'translateX(-50%)',
      maxWidth: phone ? 'calc(100vw - 20px)' : '960px',
      zIndex: '9999',
      background: 'rgba(15, 23, 42, 0.94)',
      color: '#ffffff',
      border: '2px solid rgba(99, 102, 241, 0.9)',
      borderRadius: '14px',
      padding: phone ? '8px 12px' : '9px 20px',
      fontSize: phone ? '16px' : '17px',
      fontWeight: '700',
      lineHeight: '1.35',
      textAlign: 'center',
      boxShadow: '0 10px 28px rgba(0,0,0,0.35)',
      pointerEvents: 'none',
      fontFamily: "'Noto Sans Devanagari', 'Noto Sans', system-ui, sans-serif",
      display: 'none'
    });
    document.body.appendChild(el);
  }, isPhone);
}

export async function showCaption(page, text) {
  await page.evaluate((captionText) => {
    const el = document.getElementById('__demo_caption_bar__');
    if (!el) return;
    if (!captionText) {
      el.style.display = 'none';
      el.textContent = '';
      return;
    }
    el.textContent = captionText;
    el.style.display = 'block';
  }, text);
}

/**
 * Calm, deliberate human tap: smooth mouse glide -> brief hover -> click (shows tap ring!) -> post-change pause.
 */
export async function humanTap(page, selector, pauseAfterMs = 950) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  await loc.waitFor({ state: 'visible', timeout: 10000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 22 });
    await page.waitForTimeout(260);
  }
  await loc.click();
  if (pauseAfterMs > 0) {
    await page.waitForTimeout(pauseAfterMs);
  }
}

export async function humanType(page, selector, text, delayMs = 55) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  await loc.waitFor({ state: 'visible', timeout: 10000 });
  await loc.scrollIntoViewIfNeeded();
  await loc.click();
  await page.waitForTimeout(150);
  await loc.fill('');
  await loc.type(text, { delay: delayMs });
}

/**
 * Navigates to any ERP tab smoothly on both Phone (390x844 bottom bar + More grid) and Tablet (1280x800 sidebar).
 * Automatically turns on Advanced Mode if the target tab is outside Simple Mode's 5 core screens.
 */
export async function navigateToTab(page, tabId, isPhone, pauseAfterMs = 950) {
  if (isPhone) {
    const directBottom = page.locator(`[data-testid="bottom-nav-${tabId}"]`).first();
    if (await directBottom.isVisible().catch(() => false)) {
      await humanTap(page, directBottom, pauseAfterMs);
      return;
    }
    await humanTap(page, '[data-testid="mobile-bottom-more-btn"]', 750);
    const gridItem = page.locator(`[data-testid="more-grid-item-${tabId}"]`).first();
    await humanTap(page, gridItem, pauseAfterMs);
    return;
  }

  const sideBtn = page.locator(`[data-testid="sidebar-nav-${tabId}"]`).first();
  if (!(await sideBtn.isVisible().catch(() => false))) {
    const simpleToggle = page.locator('[data-testid="sidebar-simple-mode-toggle"]').first();
    if (await simpleToggle.isVisible().catch(() => false)) {
      await humanTap(page, simpleToggle, 600);
    }
  }
  await humanTap(page, sideBtn, pauseAfterMs);
}

export async function openDemoApp(page, { langCode, role = 'distributor_owner', isPhone, extraParams = {} }) {
  const url = buildDemoUrl({ langCode, role, extraParams });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.locator('[data-testid="demo-sample-ribbon"]').waitFor({ state: 'visible', timeout: 12000 });
  await installCaptionBar(page, isPhone);
  await humanPause(page, 450);
}

export async function captureCheckpoint(page, checkpoints, label) {
  const text = await page.evaluate(() => document.body.innerText || '');
  checkpoints.push({ label, capturedAtMs: Date.now(), text });
}

/**
 * Lockstep Cue Synchronizer:
 * Keeps caption bar, voiceover cue audio, and browser UI action 100% aligned!
 * Each cue holds calmly until its spoken audio + breath pause completes before advancing.
 */
export function createCueController({ page, cues, ttsCues, checkpoints }) {
  let bodyStartMs = Date.now();
  const timeline = [];

  const markBodyStart = () => {
    bodyStartMs = Date.now();
    return bodyStartMs;
  };

  const runCue = async (idx, actionFn) => {
    const cue = cues[idx];
    const ttsDurSec = Math.max(1.2, Number(ttsCues?.[idx]?.durationSec) || Number(cue?.durationHintSec) || 4.0);
    const isLast = idx === cues.length - 1;
    const minHoldSec = ttsDurSec + (isLast ? FINAL_CUE_HOLD_SEC : CUE_PAUSE_SEC);

    const cueStartWall = Date.now();
    const startSec = Math.max(0, (cueStartWall - bodyStartMs) / 1000);

    await showCaption(page, cue.caption);
    await page.waitForTimeout(180);

    if (typeof actionFn === 'function') {
      await actionFn();
    }

    const elapsedSec = (Date.now() - cueStartWall) / 1000;
    const remainingMs = Math.max(250, Math.round((minHoldSec - elapsedSec) * 1000));
    await page.waitForTimeout(remainingMs);

    const endSec = Math.max(startSec + 0.5, (Date.now() - bodyStartMs) / 1000);
    timeline.push({
      index: idx,
      caption: cue.caption,
      startSec,
      endSec,
      audioStartSec: startSec,
      audioDurSec: ttsDurSec
    });

    if (checkpoints) {
      await captureCheckpoint(page, checkpoints, `cue-${idx}-end`);
    }
  };

  return {
    markBodyStart,
    getBodyStartMs: () => bodyStartMs,
    getTimeline: () => timeline,
    runCue
  };
}
