# Automated Demo Video Pipeline (`/demo-videos`) — Adaptive Multi-Device Studio Edition (`v32.3`)

Generates **40 broadcast-grade MP4 demo videos + 40 `.srt` subtitle files + an offline-ready Auto-Adapting `demo-player.html`** (10 scenes × 2 languages × 2 universal formats, plus optional `1x1` square) using **100% free, open-source tools**:

- **Auto-Adapting Device Support (Phones, Tablets, Laptops — Portrait & Landscape):**
  - **`9x16` (`1080×1920` Full HD Portrait):** Captures crisp Retina mobile UI (`390×844 @ 2x DPR`) framed cleanly over a soft ambient blurred backdrop (zero black bars on phones, vertical tablets, Reels, Shorts, and WhatsApp Status).
  - **`16x9` (`1920×1080` Full HD Landscape):** Captures pixel-exact Full HD tablet/laptop UI (`1280×720 @ 1.5x DPR = 1920×1080`) with zero scaling blur and zero bars on tablets, laptops, desktops, and rotated phones.
  - **`1x1` (`1080×1080` Universal Square, opt-in via `FORMATS=9x16,16x9,1x1`)**: Fits mixed-orientation feeds cleanly.
  - **Responsive Auto-Adapting Player (`demo-player.html`):** Automatically bundled into the output folder (and hosted at `/demo-player.html`) — detects screen dimensions and live device rotation, switches seamlessly between `9x16` and `16x9` at the exact playback second (`currentTime`), and loads matching English / हिंग्लिश captions.
- **Larger, Transparent Glass Pointers:**
  - Hover/glide pointer (`__demo_cursor__`) enlarged to **`40px` (phone) / `48px` (tablet & laptop)** with translucent glass fill (`rgba(79, 70, 229, 0.18)`), semi-transparent ring, and soft `8px` center pinpoint so text underneath always stays legible.
  - Tap-circle ripple (`RecordingModeOverlay.tsx`) enlarged to **`64px` (`h-16 w-16`)** with translucent `bg-indigo-500/15` + `border-indigo-500/50`.
- **Per-Cue Locked Sync & Studio Audio:** `48 kHz / 192 kbps` stereo AAC with vocal EQ, compression, `-16 LUFS` normalization, BT.709 color profile, `0.35s` crossfades, and strict DOM + OCR-tolerant QA.

## One-Command Local Run
```bash
npm run demo:videos
```
Optional filters (including square `1x1`):
```bash
SCENES=01,03 LANGS=EN,HI FORMATS=9x16,16x9,1x1 npm run demo:videos
```
