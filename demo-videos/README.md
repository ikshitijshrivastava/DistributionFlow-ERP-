# Automated Demo Video Pipeline (`/demo-videos`) — Per-Cue Synced Edition (`v32.1`)

Generates **40 ready-to-share MP4 demo videos + 40 `.srt` subtitle files** (10 scenes × 2 languages × 2 formats) using **100% free, open-source tools**:
- **Playwright + Headless Chromium** (drives `/?demo=1&rec=1` at calm human speed with tap circles & `?billMode=step` zero-flash starts)
- **Per-Cue Audio-Video Sync (`createCueController`)**: every step's narration clip (`edge-tts` `en-IN-NeerjaNeural` @ `-6%` / `hi-IN-SwaraNeural` @ `-5%`, fallback `piper` / `espeak-ng`) is synthesized separately, timed directly against the live browser step, and mixed at exact `adelay` offsets so commentary, caption bar, `.srt` subtitles, and screen transitions stay aligned without rushing or freezing.
- **Frame-Accurate `ffmpeg` Assembly (`filter_complex concat`)**: exact `2.0s` logo intro + exact synced app body + exact `2.0s` end card (`<= 30s` total, uniform scale clamp when needed, `hin`/`eng` soft subtitles + standalone `.srt`).
- **Natural Pronunciation**: keeps `GST`, `UPI`, `PDF`, `HSN`, `CSV`, `JSON` natural for Indian neural English TTS (avoids `"AGST"` slurring), spaces them only for offline `espeak-ng`, and uses Devanagari phonetics strictly for Hinglish spoken audio while keeping captions in natural Hinglish.
- **Automatic QA**: checks `<= 30.0s`, audio + video + subtitle streams, `<= 0.6s` A/V drift, no error screen, 2s frame extraction + OCR + DOM checkpoints, and strict demo-only PII whitelist, with up to 3 retries.

## One-Command Local Run
```bash
npm run demo:videos
```
Optional filters:
```bash
SCENES=01,03 LANGS=EN,HI FORMATS=9x16 npm run demo:videos
```

## Regenerate All 40 Synced Videos on GitHub Actions
1. Upload the latest ZIP to `main` and wait for `extract-test-deploy` to pass.
2. Open **Actions → Generate Automated Demo Videos (40 MP4s + SRTs) → Run workflow** (leave `scenes` blank for all 40 videos, or enter `01` for a quick test).
3. Download **`distributionflow-erp-demo-videos`** under **Artifacts** when finished.
