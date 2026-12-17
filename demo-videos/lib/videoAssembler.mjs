import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  INTRO_DURATION_SEC,
  LANGUAGES,
  MAX_BODY_DURATION_SEC,
  OUTRO_DURATION_SEC
} from './config.mjs';
import { probeMediaDurationSec } from './ttsEngine.mjs';

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', ...args], { stdio: 'pipe', timeout: 120000 });
}

/**
 * Turns a static PNG (intro/outro card) into an exact-duration H.264 MP4 clip with silent stereo audio.
 */
function buildStaticCardClip({ pngPath, durationSec, width, height, outMp4 }) {
  runFfmpeg([
    '-loop', '1',
    '-t', String(durationSec),
    '-i', pngPath,
    '-f', 'lavfi',
    '-t', String(durationSec),
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p,setsar=1`,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-ar', '44100',
    '-ac', '2',
    '-shortest',
    outMp4
  ]);
}

/**
 * Assembles the final MP4 with frame-accurate filter_complex concatenation:
 *   [Exact 2.0s Logo Intro] + [Exact Synced App Body + Per-Cue Audio] + [Exact 2.0s End Card]
 *
 * If the recorded body slightly exceeds MAX_BODY_DURATION_SEC (25.5s), applies a gentle uniform
 * factor to BOTH video (`setpts`) and audio (`atempo`) and returns `timelineScale` so SRT stays locked!
 */
export function assembleFinalDemoVideo({
  introPngPath,
  outroPngPath,
  rawWebmPath,
  alignedBodyWavPath,
  bodyStartOffsetSec = 0,
  recordedBodyDurSec,
  srtPath,
  langCode = 'EN',
  width,
  height,
  tmpDir,
  basename,
  finalMp4Path
}) {
  const introMp4 = path.join(tmpDir, `${basename}_intro.mp4`);
  const outroMp4 = path.join(tmpDir, `${basename}_outro.mp4`);
  const mergedMp4 = path.join(tmpDir, `${basename}_merged.mp4`);

  buildStaticCardClip({ pngPath: introPngPath, durationSec: INTRO_DURATION_SEC, width, height, outMp4: introMp4 });
  buildStaticCardClip({ pngPath: outroPngPath, durationSec: OUTRO_DURATION_SEC, width, height, outMp4: outroMp4 });

  const rawWebmTotalDur = probeMediaDurationSec(rawWebmPath);
  const safeStartOffset = Math.max(0, Math.min(Math.max(0, rawWebmTotalDur - 1.5), Number(bodyStartOffsetSec) || 0));
  const rawAudioDur = Math.max(2.0, probeMediaDurationSec(alignedBodyWavPath));
  const naturalBodyDur = Math.max(4.0, Number(recordedBodyDurSec) || rawAudioDur);

  // Uniform scale when body slightly exceeds 25.5s budget -> locks video, audio & SRT identically!
  const needsClamp = naturalBodyDur > MAX_BODY_DURATION_SEC;
  const timelineScale = needsClamp ? MAX_BODY_DURATION_SEC / naturalBodyDur : 1.0;
  const finalBodyDur = needsClamp ? MAX_BODY_DURATION_SEC : naturalBodyDur;
  const audioTempo = needsClamp ? Math.min(1.5, 1.0 / timelineScale) : 1.0;

  const videoPtsExpr = needsClamp ? `${timelineScale.toFixed(5)}*(PTS-STARTPTS)` : 'PTS-STARTPTS';
  const audioSpeedExpr = needsClamp ? `atempo=${audioTempo.toFixed(5)},` : '';

  const filterComplex = [
    `[0:v]trim=duration=${INTRO_DURATION_SEC.toFixed(3)},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p,setsar=1,settb=AVTB,setpts=PTS-STARTPTS[v0]`,
    `[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${INTRO_DURATION_SEC.toFixed(3)},asetpts=PTS-STARTPTS[a0]`,
    `[1:v]setpts=${videoPtsExpr},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#f8fafc,fps=30,format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=15,trim=duration=${finalBodyDur.toFixed(3)},settb=AVTB,setpts=PTS-STARTPTS[v1]`,
    `[2:a]${audioSpeedExpr}aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${finalBodyDur.toFixed(3)},atrim=duration=${finalBodyDur.toFixed(3)},asetpts=PTS-STARTPTS[a1]`,
    `[3:v]trim=duration=${OUTRO_DURATION_SEC.toFixed(3)},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p,setsar=1,settb=AVTB,setpts=PTS-STARTPTS[v2]`,
    `[3:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${OUTRO_DURATION_SEC.toFixed(3)},asetpts=PTS-STARTPTS[a2]`,
    `[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[vout][aout]`
  ].join(';');

  runFfmpeg([
    '-i', introMp4,
    '-ss', safeStartOffset.toFixed(3),
    '-i', rawWebmPath,
    '-i', alignedBodyWavPath,
    '-i', outroMp4,
    '-filter_complex', filterComplex,
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-ar', '44100',
    '-ac', '2',
    '-movflags', '+faststart',
    mergedMp4
  ]);

  const subLangTag = LANGUAGES[langCode]?.subtitleLang || 'eng';

  // Mux finalized SRT subtitle track (`mov_text`) cleanly into final MP4
  runFfmpeg([
    '-i', mergedMp4,
    '-i', srtPath,
    '-c:v', 'copy',
    '-c:a', 'copy',
    '-c:s', 'mov_text',
    '-metadata:s:s:0', `language=${subLangTag}`,
    '-movflags', '+faststart',
    finalMp4Path
  ]);

  const finalDurationSec = probeMediaDurationSec(finalMp4Path);
  const finalSizeBytes = fs.existsSync(finalMp4Path) ? fs.statSync(finalMp4Path).size : 0;

  return {
    finalMp4Path,
    bodyDurationSec: finalBodyDur,
    timelineScale,
    finalDurationSec,
    finalSizeBytes
  };
}
