import { DEFAULT_BASE_URL } from './config.mjs';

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

export async function humanPause(page, ms = 1000) {
  await page.waitForTimeout(ms);
}

/**
 * Installs a crisp, high-contrast caption bar overlay on the page for recording.
 * Positioned above the mobile bottom navigation bar on phones and cleanly centered at the bottom on tablets.
 */
export async function installCaptionBar(page, isPhone) {
  await page.evaluate((phone) => {
    let el = document.getElementById('__demo_caption_bar__');
    if (el) return;
    el = document.createElement('div');
    el.id = '__demo_caption_bar__';
    el.setAttribute('data-testid', 'demo-caption-bar');
    Object.assign(el.style, {
      position: 'fixed',
      left: phone ? '10px' : '50%',
      right: phone ? '10px' : 'auto',
      bottom: phone ? '74px' : '18px',
      transform: phone ? 'none' : 'translateX(-50%)',
      maxWidth: phone ? 'calc(100vw - 20px)' : '880px',
      zIndex: '9999',
      background: 'rgba(15, 23, 42, 0.92)',
      color: '#ffffff',
      border: '2px solid rgba(99, 102, 241, 0.85)',
      borderRadius: '14px',
      padding: phone ? '10px 14px' : '12px 22px',
      fontSize: phone ? '16px' : '18px',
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
 * Moves mouse smoothly at human speed, triggers a real pointerdown+click (showing the ?rec=1 tap circle!),
 * and waits ~1s after screen changes.
 */
export async function humanTap(page, selector, pauseAfterMs = 1000) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
  }
  await loc.click();
  if (pauseAfterMs > 0) {
    await page.waitForTimeout(pauseAfterMs);
  }
}

export async function humanType(page, selector, text, delayMs = 35) {
  const loc = typeof selector === 'string' ? page.locator(selector).first() : selector.first();
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  await loc.scrollIntoViewIfNeeded();
  await loc.click();
  await loc.fill('');
  await loc.type(text, { delay: delayMs });
}

/**
 * Navigates to any ERP tab smoothly on both Phone (390x844 bottom bar + More grid) and Tablet (1280x800 sidebar).
 * Automatically turns on Advanced Mode if the target tab is outside Simple Mode's 5 core screens.
 */
export async function navigateToTab(page, tabId, isPhone, pauseAfterMs = 1000) {
  if (isPhone) {
    const directBottom = page.locator(`[data-testid="bottom-nav-${tabId}"]`).first();
    if (await directBottom.isVisible().catch(() => false)) {
      await humanTap(page, directBottom, pauseAfterMs);
      return;
    }
    await humanTap(page, '[data-testid="mobile-bottom-more-btn"]', 700);
    const gridItem = page.locator(`[data-testid="more-grid-item-${tabId}"]`).first();
    await humanTap(page, gridItem, pauseAfterMs);
    return;
  }

  // Tablet / Desktop sidebar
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
  await humanPause(page, 800);
}

export async function captureCheckpoint(page, checkpoints, label) {
  const text = await page.evaluate(() => document.body.innerText || '');
  checkpoints.push({ label, capturedAtMs: Date.now(), text });
}
