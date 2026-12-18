import fs from 'node:fs';

/**
 * Pure helper to choose the best video aspect format for any viewport dimensions
 * (phones, tablets, laptops, desktops — portrait or landscape).
 */
export function pickAdaptiveVideoFormat({ width, height, availableFormats = ['9x16', '16x9'] }) {
  const avail = new Set(availableFormats);
  const w = Math.max(1, Number(width) || 1280);
  const h = Math.max(1, Number(height) || 720);
  const ratio = w / h;

  // Square-ish windows (e.g. split-screen tablet) can use 1x1 if generated
  if (ratio >= 0.85 && ratio <= 1.18 && avail.has('1x1')) {
    return '1x1';
  }
  if (h > w) {
    if (avail.has('9x16')) return '9x16';
    if (avail.has('1x1')) return '1x1';
    return '16x9';
  }
  if (avail.has('16x9')) return '16x9';
  if (avail.has('1x1')) return '1x1';
  return '9x16';
}

/**
 * Generates a self-contained, offline-ready `demo-player.html` that auto-adapts
 * every demo video to phones, tablets, and laptops in both portrait and landscape orientations.
 */
export function buildAdaptivePlayerHtml(scenesCatalog) {
  const safeCatalogJson = JSON.stringify(scenesCatalog).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>DistributionFlow-ERP — Adaptive Demo Video Player</title>
  <style>
    :root {
      --bg: #0b1120;
      --panel: rgba(15, 23, 42, 0.88);
      --border: rgba(148, 163, 184, 0.22);
      --accent: #6366f1;
      --text: #f8fafc;
      --muted: #94a3b8;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      min-height: 100dvh;
      background: var(--bg);
      color: var(--text);
      font-family: 'Noto Sans Devanagari', 'Noto Sans', system-ui, -apple-system, sans-serif;
      overflow-x: hidden;
    }
    .app {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
      backdrop-filter: blur(10px);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      font-size: 15px;
    }
    .badge {
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.22);
      border: 1px solid rgba(129, 140, 248, 0.45);
      color: #c7d2fe;
      font-size: 12px;
      font-weight: 700;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    select, button {
      min-height: 40px;
      padding: 6px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: #1e293b;
      color: var(--text);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    button.active {
      background: var(--accent);
      border-color: #818cf8;
    }
    .stage {
      position: relative;
      flex: 1 1 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 0;
      padding: clamp(6px, 1.8vmin, 20px);
      background: radial-gradient(circle at center, #1e1b4b 0%, #0b1120 72%);
    }
    video {
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: calc(100dvh - 130px);
      object-fit: contain;
      border-radius: 14px;
      background: #020617;
      box-shadow: 0 20px 55px rgba(0, 0, 0, 0.55);
    }
    footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 14px;
      font-size: 12px;
      color: var(--muted);
      background: var(--panel);
      border-top: 1px solid var(--border);
    }
  </style>
</head>
<body>
  <div class="app">
    <header>
      <div class="brand">
        <span>DistributionFlow-ERP Demo</span>
        <span id="deviceBadge" class="badge">Auto</span>
      </div>
      <div class="controls">
        <select id="sceneSelect" aria-label="Select demo scene"></select>
        <button id="langEn" type="button" class="active">English</button>
        <button id="langHi" type="button">हिंग्लिश</button>
        <select id="modeSelect" aria-label="Aspect adaptation mode">
          <option value="auto">Auto-Fit Device</option>
          <option value="9x16">Portrait 9:16</option>
          <option value="16x9">Landscape 16:9</option>
        </select>
      </div>
    </header>
    <main class="stage">
      <video id="demoVideo" controls playsinline preload="metadata"></video>
    </main>
    <footer>
      <span id="statusLine">Auto-adapting to screen size &amp; orientation...</span>
      <span>Rotate phone/tablet or resize window — playback resumes smoothly at the exact second.</span>
    </footer>
  </div>
  <script>
    const SCENES = ${safeCatalogJson};
    const videoEl = document.getElementById('demoVideo');
    const sceneSel = document.getElementById('sceneSelect');
    const modeSel = document.getElementById('modeSelect');
    const btnEn = document.getElementById('langEn');
    const btnHi = document.getElementById('langHi');
    const deviceBadge = document.getElementById('deviceBadge');
    const statusLine = document.getElementById('statusLine');

    let currentLang = 'EN';
    let currentSceneIdx = 0;
    let activeFormat = '';
    let activeTrackUrl = null;

    SCENES.forEach((s, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = s.id + '. ' + s.titleEN;
      sceneSel.appendChild(opt);
    });

    function detectFormat() {
      if (modeSel.value !== 'auto') return modeSel.value;
      return window.innerHeight > window.innerWidth ? '9x16' : '16x9';
    }

    function describeDevice() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const orient = h > w ? 'Portrait' : 'Landscape';
      const kind = Math.min(w, h) < 600 ? 'Phone' : Math.max(w, h) < 1366 ? 'Tablet' : 'Laptop/Desktop';
      return kind + ' • ' + orient + ' (' + w + 'x' + h + ')';
    }

    function srtToVtt(srt) {
      return 'WEBVTT\\n\\n' + String(srt || '').replace(/\\r+/g, '').replace(/(\\d{2}:\\d{2}:\\d{2}),(\\d{3})/g, '$1.$2');
    }

    async function loadSubtitles(srtFile, langCode) {
      Array.from(videoEl.querySelectorAll('track')).forEach((t) => t.remove());
      if (activeTrackUrl) {
        URL.revokeObjectURL(activeTrackUrl);
        activeTrackUrl = null;
      }
      try {
        const res = await fetch(srtFile);
        if (!res.ok) return;
        const vtt = srtToVtt(await res.text());
        activeTrackUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
        const tr = document.createElement('track');
        tr.kind = 'subtitles';
        tr.label = langCode === 'HI' ? 'हिंग्लिश' : 'English';
        tr.srclang = langCode === 'HI' ? 'hi' : 'en';
        tr.src = activeTrackUrl;
        tr.default = true;
        videoEl.appendChild(tr);
      } catch {
        // Standalone file:// playback gracefully uses embedded mov_text subtitle track inside MP4
      }
    }

    function loadSource(preserveTime) {
      const scene = SCENES[currentSceneIdx] || SCENES[0];
      if (!scene) return;
      const fmt = detectFormat();
      const base = scene.id + '_' + scene.slug + '_' + currentLang + '_' + fmt;
      const mp4File = base + '.mp4';
      const srtFile = base + '.srt';
      const resumeAt = preserveTime ? (videoEl.currentTime || 0) : 0;
      const wasPlaying = preserveTime && !videoEl.paused && !videoEl.ended;

      activeFormat = fmt;
      deviceBadge.textContent = (modeSel.value === 'auto' ? 'Auto ' : '') + fmt + ' • ' + describeDevice();
      statusLine.textContent = 'Playing ' + mp4File + ' (' + (currentLang === 'HI' ? scene.titleHI : scene.titleEN) + ')';

      videoEl.src = mp4File;
      videoEl.load();
      loadSubtitles(srtFile, currentLang);

      videoEl.addEventListener('loadedmetadata', function onMeta() {
        videoEl.removeEventListener('loadedmetadata', onMeta);
        if (resumeAt > 0 && resumeAt < (videoEl.duration || 999)) {
          videoEl.currentTime = resumeAt;
        }
        if (wasPlaying) {
          videoEl.play().catch(() => {});
        }
      });
    }

    sceneSel.addEventListener('change', () => {
      currentSceneIdx = Number(sceneSel.value) || 0;
      loadSource(false);
    });
    modeSel.addEventListener('change', () => loadSource(true));
    btnEn.addEventListener('click', () => {
      currentLang = 'EN';
      btnEn.classList.add('active');
      btnHi.classList.remove('active');
      loadSource(true);
    });
    btnHi.addEventListener('click', () => {
      currentLang = 'HI';
      btnHi.classList.add('active');
      btnEn.classList.remove('active');
      loadSource(true);
    });

    let resizeTimer = null;
    function handleViewportChange() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const nextFmt = detectFormat();
        deviceBadge.textContent = (modeSel.value === 'auto' ? 'Auto ' : '') + nextFmt + ' • ' + describeDevice();
        if (nextFmt !== activeFormat) {
          loadSource(true);
        }
      }, 180);
    }

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);

    loadSource(false);
  </script>
</body>
</html>
`;
}

export function writeAdaptivePlayerHtml(outputHtmlPath, scenes) {
  const catalog = scenes.map((s) => ({
    id: s.id,
    slug: s.slug,
    titleEN: s.title?.EN || s.slug,
    titleHI: s.title?.HI || s.title?.EN || s.slug
  }));
  fs.writeFileSync(outputHtmlPath, buildAdaptivePlayerHtml(catalog), 'utf-8');
  return outputHtmlPath;
}
