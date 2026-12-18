import {
  CUE_AUDIO_LEAD_SEC,
  CUE_PAUSE_SEC,
  DEFAULT_BASE_URL,
  FINAL_CUE_HOLD_SEC,
  POINTER_STYLE
} from './config.mjs';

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

export async function humanPause(page, ms = 850) {
  await page.waitForTimeout(ms);
}

/**
 * Installs:
 * 1. Frosted glass high-contrast caption bar with smooth fade/slide transitions + step pill.
 * 2. Smooth visible pointer cursor dot (`__demo_cursor__`) so viewers follow every glide before each tap ring.
 * 3. Bottom scroll clearance so captions never hide primary buttons on Step Billing, Purchase, or Day Close.
 */
export async function installCaptionBar(page, isPhone) {
  await page.evaluate(({ phone, ptr }) => {
    if (!document.getElementById('__demo_caption_pad_style__')) {
      const style = document.createElement('style');
      style.id = '__demo_caption_pad_style__';
      style.textContent = phone
        ? 'body { padding-bottom: 144px !important; } .sticky.bottom-16 { bottom: 142px !important; }'
        : 'body { padding-bottom: 86px !important; }';
      document.head.appendChild(style);
    }

    if (!document.getElementById('__demo_caption_bar__')) {
      const el = document.createElement('div');
      el.id = '__demo_caption_bar__';
      el.setAttribute('data-testid', 'demo-caption-bar');
      Object.assign(el.style, {
        position: 'fixed',
        left: phone ? '10px' : '50%',
        right: phone ? '10px' : 'auto',
        bottom: phone ? '72px' : '14px',
        transform: phone ? 'translateY(8px)' : 'translate(-50%, 8px)',
        maxWidth: phone ? 'calc(100vw - 20px)' : '920px',
        zIndex: '9999',
        background: 'rgba(15, 23, 42, 0.92)',
        backdropFilter: 'blur(10px)',
        webkitBackdropFilter: 'blur(10px)',
        color: '#ffffff',
        border: '1.5px solid rgba(129, 140, 248, 0.9)',
        borderRadius: '14px',
        padding: phone ? '9px 13px' : '10px 22px',
        fontSize: phone ? '15.5px' : '17.5px',
        fontWeight: '700',
        lineHeight: '1.35',
        textAlign: 'center',
        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.4)',
        pointerEvents: 'none',
        fontFamily: "'Noto Sans Devanagari', 'Noto Sans', system-ui, sans-serif",
        opacity: '0',
        transition: 'opacity 220ms ease, transform 220ms ease',
        display: 'none'
      });
      document.body.appendChild(el);
    }

    if (!document.getElementById('__demo_cursor__')) {
      const size = phone ? ptr.phoneDiameterPx : ptr.desktopDiameterPx;
      const cursor = document.createElement('div');
      cursor.id = '__demo_cursor__';
      cursor.setAttribute('aria-hidden', 'true');
      cursor.setAttribute('data-testid', 'demo-transparent-pointer');
      Object.assign(cursor.style, {
        position: 'fixed',
        left: '-80px',
        top: '-80px',
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '9999px',
        background: ptr.fillRgba,
        border: `2.5px solid ${ptr.ringRgba}`,
        boxShadow: `0 0 0 2px ${ptr.haloRgba}, 0 6px 18px rgba(15, 23, 42, 0.16)`,
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: '10001',
        transition: 'transform 130ms ease, opacity 180ms ease, background 130ms ease',
        opacity: '0'
      });

      const dot = document.createElement('span');
      Object.assign(dot.style, {
        width: `${ptr.centerDotPx}px`,
        height: `${ptr.centerDotPx}px`,
        borderRadius: '9999px',
        background: ptr.centerDotRgba,
        display: 'block'
      });
      cursor.appendChild(dot);
      document.body.appendChild(cursor);

      window.addEventListener(
        'mousemove',
        (ev) => {
          cursor.style.left = `${ev.clientX}px`;
          cursor.style.top = `${ev.clientY}px`;
          cursor.style.opacity = String(ptr.restingOpacity);
        },
        true
      );
      window.addEventListener(
        'mousedown',
        () => {
          cursor.style.transform = 'translate(-50%, -50%) scale(0.82)';
          cursor.style.background = ptr.pressedFillRgba;
        },
        true
      );
      window.addEventListener(
        'mouseup',
        () => {
          cursor.style.transform = 'translate(-50%, -50%) scale(1)';
          cursor.style.background = ptr.fillRgba;
        },
        true
      );
    }
  }, { phone: isPhone, ptr: POINTER_STYLE });
}

export async function showCaption(page, text, stepLabel = '') {
  await page.evaluate(({ captionText, badgeText }) => {
    const el = document.getElementById('__demo_caption_bar__');
    if (!el) return;
    const isPhone = window.innerWidth < 700;
    if (!captionText) {
      el.style.opacity = '0';
      el.style.transform = isPhone ? 'translateY(8px)' : 'translate(-50%, 8px)';
      el.style.display = 'none';
      el.textContent = '';
      return;
    }
    el.innerHTML = '';
    if (badgeText) {
      const pill = document.createElement('span');
      pill.textContent = badgeText;
      Object.assign(pill.style, {
        display: 'inline-block',
        marginRight: '8px',
        padding: '2px 8px',
        borderRadius: '999px',
        background: 'rgba(99, 102, 241, 0.9)',
        color: '#ffffff',
        fontSize: '12px',
        fontWeight: '800',
        verticalAlign: 'middle'
      });
      el.appendChild(pill);
    }
    const span = document.createElement('span');
    span.textContent = captionText;
    span.style.verticalAlign = 'middle';
    el.appendChild(span);
    el.style.display = 'block';
    requestAnimationFrame(() => {
      el.style.opacity = '1';
      el.style.transform = isPhone ? 'translateY(0px)' : 'translate(-50%, 0px)';
    });
  }, { captionText: text, badgeText: stepLabel });
}

/**
 * Smoothly glides the visible pointer cursor onto an element WITHOUT clicking
 * (great for highlighting options while narrating before clicking, or on the final share screen).
 */
export async function humanHover(page, selector, pauseAfterMs = 550) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  if (!(await loc.isVisible().catch(() => false))) return;
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 });
  }
  if (pauseAfterMs > 0) {
    await page.waitForTimeout(pauseAfterMs);
  }
}

/**
 * Calm, deliberate human tap: smooth cursor glide -> brief focus beat -> click (pulses tap ring!) -> post-tap pause.
 */
export async function humanTap(page, selector, pauseAfterMs = 700) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  await loc.waitFor({ state: 'visible', timeout: 10000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 22 });
    await page.waitForTimeout(220);
  }
  await loc.click();
  if (pauseAfterMs > 0) {
    await page.waitForTimeout(pauseAfterMs);
  }
}

export async function humanType(page, selector, text, delayMs = 45) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  await loc.waitFor({ state: 'visible', timeout: 10000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 16 });
  }
  await loc.click();
  await page.waitForTimeout(140);
  await loc.fill('');
  await loc.type(text, { delay: delayMs });
}

export async function navigateToTab(page, tabId, isPhone, pauseAfterMs = 700) {
  if (isPhone) {
    const directBottom = page.locator(`[data-testid="bottom-nav-${tabId}"]`).first();
    if (await directBottom.isVisible().catch(() => false)) {
      await humanTap(page, directBottom, pauseAfterMs);
      return;
    }
    await humanTap(page, '[data-testid="mobile-bottom-more-btn"]', 600);
    const gridItem = page.locator(`[data-testid="more-grid-item-${tabId}"]`).first();
    await humanTap(page, gridItem, pauseAfterMs);
    return;
  }

  const sideBtn = page.locator(`[data-testid="sidebar-nav-${tabId}"]`).first();
  if (!(await sideBtn.isVisible().catch(() => false))) {
    const simpleToggle = page.locator('[data-testid="sidebar-simple-mode-toggle"]').first();
    if (await simpleToggle.isVisible().catch(() => false)) {
      await humanTap(page, simpleToggle, 500);
    }
  }
  await humanTap(page, sideBtn, pauseAfterMs);
}

export async function openDemoApp(page, { langCode, role = 'distributor_owner', isPhone, extraParams = {} }) {
  const url = buildDemoUrl({ langCode, role, extraParams });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.locator('[data-testid="demo-sample-ribbon"]').waitFor({ state: 'visible', timeout: 12000 });
  await installCaptionBar(page, isPhone);
  await humanPause(page, 400);
}

export async function captureCheckpoint(page, checkpoints, label) {
  const text = await page.evaluate(() => document.body.innerText || '');
  checkpoints.push({ label, capturedAtMs: Date.now(), text });
}

/**
 * Pro Video-Editor Lockstep Cue Controller:
 * Accepts either a plain function OR `{ during, onComplete }`:
 * - `during()`: runs on the CURRENT screen while this cue's narration speaks.
 * - Waits calmly until the narration is almost done so the viewer stays on the screen being explained.
 * - `onComplete()`: clicks the transition/next button right at the tail of the cue so the next screen
 *   lands cleanly as the NEXT cue's caption & narration start — zero premature jumps & zero 5–9s freezes!
 */
export function createCueController({ page, cues, ttsCues, checkpoints }) {
  let bodyStartMs = Date.now();
  const timeline = [];

  const markBodyStart = () => {
    bodyStartMs = Date.now();
    return bodyStartMs;
  };

  const runCue = async (idx, handler) => {
    const cue = cues[idx];
    const ttsDurSec = Math.max(1.2, Number(ttsCues?.[idx]?.durationSec) || Number(cue?.durationHintSec) || 4.0);
    const isLast = idx === cues.length - 1;
    const minSlotSec = CUE_AUDIO_LEAD_SEC + ttsDurSec + (isLast ? FINAL_CUE_HOLD_SEC : CUE_PAUSE_SEC);

    const duringFn = typeof handler === 'function' ? handler : handler?.during;
    const onCompleteFn = typeof handler === 'function' ? null : handler?.onComplete;

    const cueStartWall = Date.now();
    const startSec = Math.max(0, (cueStartWall - bodyStartMs) / 1000);
    const audioStartSec = startSec + CUE_AUDIO_LEAD_SEC;

    await showCaption(page, cue.caption, `${idx + 1}/${cues.length}`);
    await page.waitForTimeout(Math.round(CUE_AUDIO_LEAD_SEC * 1000));

    if (typeof duringFn === 'function') {
      await duringFn();
    }

    if (typeof onCompleteFn === 'function') {
      // Reserve ~0.75s at the tail of the cue for the smooth glide + tap transition into the next screen
      const preTransitionElapsedSec = (Date.now() - cueStartWall) / 1000;
      const waitBeforeClickMs = Math.max(150, Math.round((minSlotSec - 0.75 - preTransitionElapsedSec) * 1000));
      await page.waitForTimeout(waitBeforeClickMs);
      await onCompleteFn();
      // Ensure we never end earlier than minSlotSec (keeps audio 100% finished before next cue!)
      const postClickElapsedSec = (Date.now() - cueStartWall) / 1000;
      const tailPadMs = Math.max(150, Math.round((minSlotSec - postClickElapsedSec) * 1000));
      await page.waitForTimeout(tailPadMs);
    } else {
      const elapsedSec = (Date.now() - cueStartWall) / 1000;
      const remainingMs = Math.max(250, Math.round((minSlotSec - elapsedSec) * 1000));
      await page.waitForTimeout(remainingMs);
    }

    const endSec = Math.max(startSec + 0.5, (Date.now() - bodyStartMs) / 1000);
    timeline.push({
      index: idx,
      caption: cue.caption,
      startSec,
      endSec,
      audioStartSec,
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
