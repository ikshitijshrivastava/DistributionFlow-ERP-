# Automated Demo Video Pipeline (`/demo-videos`)

Generates **40 ready-to-share MP4 demo videos + 40 `.srt` subtitle files** (10 scenes × 2 languages × 2 formats) using **100% free, open-source tools**:
- **Playwright + Headless Chromium** (drives `/?demo=1&rec=1` at human speed with tap circles)
- **edge-tts** (`en-IN-NeerjaNeural` & `hi-IN-SwaraNeural`) with **Piper** & **espeak-ng** offline fallbacks
- **ffmpeg / ffprobe** (2s logo intro, voiced app body, 2s end card, soft SRT muxing, <= 30s cap)
- **Tesseract OCR + DOM checkpoints + PII leak guard** (automatic QA after every video with up to 3 retries)

## One-Command Local Run
```bash
npm run demo:videos
```
Optional filters:
```bash
SCENES=01,03 LANGS=EN,HI FORMATS=9x16 npm run demo:videos
```

## Download All 40 Videos on Your Tablet (GitHub Actions — Zero PC Needed)
1. Open your GitHub repository → **Actions** tab.
2. Tap **Generate Automated Demo Videos (40 MP4s + SRTs)** → tap **Run workflow** → **Run workflow**.
3. Wait ~6–8 minutes for the 4 parallel shards + merge job to finish.
4. Scroll to **Artifacts** at the bottom of the run and tap **`distributionflow-erp-demo-videos`** to download the ZIP of all 40 MP4s, 40 `.srt` files, and `video-qa-report.md` directly to your Lenovo Tab P12 Downloads folder.
