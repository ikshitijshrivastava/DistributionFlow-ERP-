import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIO_BITRATE,
  AUDIO_SAMPLE_RATE,
  INTRO_DURATION_SEC,
  LANGUAGES,
  MAX_BODY_DURATION_SEC,
  OUTRO_DURATION_SEC,
  VIDEO_CRF,
  XFADE_DURATION_SEC
} from './config.mjs';
import { probeMediaDurationSec } from './ttsEngine.mjs';

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', ...args], { stdio: 'pipe', timeout: 150000 });
}

/**
 * Generates a subtle, warm brand chime WAV (pure ffmpeg synthesis, zero external audio assets).
 * Plays gently during the 2s Intro / Outro logo cards at -24 dB and fades cleanly to silence.
 */
function buildBrandChimeWav({ kind, durationSec, outWav }) {
  const expr =
    kind === 'intro'
      ? '0.055*exp(-3.1*t)*(sin(2*PI*523.25*t)+0.7*sin(2*PI*659.25*t)+0.5*sin(2*PI*783.99*t))'
      : '0.050*exp(-2.6*t)*(0.8*sin(2*PI*392.0*t)+sin(2*PI*523.25*t)+0.7*sin(2*PI*659.25*t)+0.5*sin(2*PI*783.99*t))';

  const fadeOutSt = Math.max(0.4, durationSec - 0.55);
  runFfmpeg([
    '-f', 'lavfi',
    '-i', `aevalsrc='${expr}':s=${AUDIO_SAMPLE_RATE}:d=${durationSec.toFixed(3)}:c=stereo`,
    '-af', `afade=t=in:st=0:d=0.06,afade=t=out:st=${fadeOutSt.toFixed(3)}:d=0.50`,
    '-ar', String(AUDIO_SAMPLE_RATE),
    '-ac', '2',
    outWav
  ]);
}

function buildStaticCardVideo({ pngPath, durationSec, width, height, outMp4 }) {
  runFfmpeg([
    '-loop', '1',
    '-t', durationSec.toFixed(3),
    '-i', pngPath,
    '-vf', `scale=${width}:${height}:flags=lanczos:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p,setsar=1`,
    '-an',
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level', '4.1',
    '-preset', 'fast',
    '-crf', VIDEO_CRF,
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    outMp4
  ]);
}

/**
 * Builds the adaptive framing filter chain for the recorded app body:
 * - When `adaptiveAmbientFill` is true (e.g. modern 19.5:9 phone capture framed into universal 9:16 1080x1920):
 *   composites the razor-sharp centered UI over a soft, subtly darkened blurred ambient fill of the exact
 *   same live frame — zero harsh black pillarboxes on any phone, tablet, or laptop!
 * - When `adaptiveAmbientFill` is false (e.g. pixel-exact 1920x1080 16:9 or 1080x1080 1:1):
 *   direct full-bleed `lanczos` scale with zero bars.
 */
export function buildAdaptiveBodyFilter({
  inputLabel,
  outputLabel,
  videoPtsExpr,
  width,
  height,
  finalBodyDur,
  adaptiveAmbientFill = false
}) {
  const durStr = Number(finalBodyDur).toFixed(3);
  if (adaptiveAmbientFill) {
    return [
      `[${inputLabel}]setpts=${videoPtsExpr},fps=30,tpad=stop_mode=clone:stop_duration=15,trim=duration=${durStr},setpts=PTS-STARTPTS,split=2[ambsrc][fgsrc]`,
      `[ambsrc]scale=${width}:${height}:flags=bicubic:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=26:4,eq=brightness=-0.16:saturation=0.85,setsar=1[ambbg]`,
      `[fgsrc]scale=${width}:${height}:flags=lanczos:force_original_aspect_ratio=decrease,setsar=1[fgsharp]`,
      `[ambbg][fgsharp]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p,setsar=1[${outputLabel}]`
    ];
  }
  return [
    `[${inputLabel}]setpts=${videoPtsExpr},scale=${width}:${height}:flags=lanczos:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#f8fafc,fps=30,format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=15,trim=duration=${durStr},setpts=PTS-STARTPTS[${outputLabel}]`
  ];
}

/**
 * Studio-grade adaptive video assembly:
 *   [2.0s Full-HD Logo Intro + Chime] --(0.35s fade)--> [Synced Adaptive Body + Mastered Voice] --(0.35s fade)--> [2.0s Full-HD End Card + Chime]
 *
 * Output is broadcast BT.709 H.264 High Profile + 48kHz/192k stereo AAC + embedded soft subtitles (`mov_text`).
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
  adaptiveAmbientFill = false,
  tmpDir,
  basename,
  finalMp4Path
}) {
  const introVid = path.join(tmpDir, `${basename}_intro_v.mp4`);
  const outroVid = path.join(tmpDir, `${basename}_outro_v.mp4`);
  const introChime = path.join(tmpDir, `${basename}_intro_a.wav`);
  const outroChime = path.join(tmpDir, `${basename}_outro_a.wav`);
  const mergedMp4 = path.join(tmpDir, `${basename}_merged.mp4`);

  const fade = XFADE_DURATION_SEC;
  buildStaticCardVideo({ pngPath: introPngPath, durationSec: INTRO_DURATION_SEC + fade, width, height, outMp4: introVid });
  buildStaticCardVideo({ pngPath: outroPngPath, durationSec: OUTRO_DURATION_SEC + fade, width, height, outMp4: outroVid });
  buildBrandChimeWav({ kind: 'intro', durationSec: INTRO_DURATION_SEC, outWav: introChime });
  buildBrandChimeWav({ kind: 'outro', durationSec: OUTRO_DURATION_SEC, outWav: outroChime });

  const rawWebmTotalDur = probeMediaDurationSec(rawWebmPath);
  const safeStartOffset = Math.max(0, Math.min(Math.max(0, rawWebmTotalDur - 1.5), Number(bodyStartOffsetSec) || 0));
  const rawAudioDur = Math.max(2.0, probeMediaDurationSec(alignedBodyWavPath));
  const naturalBodyDur = Math.max(4.0, Number(recordedBodyDurSec) || rawAudioDur);

  const needsClamp = naturalBodyDur > MAX_BODY_DURATION_SEC;
  const timelineScale = needsClamp ? MAX_BODY_DURATION_SEC / naturalBodyDur : 1.0;
  const finalBodyDur = needsClamp ? MAX_BODY_DURATION_SEC : naturalBodyDur;
  const audioTempo = needsClamp ? Math.min(1.4, 1.0 / timelineScale) : 1.0;

  const videoPtsExpr = needsClamp ? `${timelineScale.toFixed(5)}*(PTS-STARTPTS)` : 'PTS-STARTPTS';
  const audioSpeedExpr = needsClamp ? `atempo=${audioTempo.toFixed(5)},` : '';

  const introXfadeOffset = INTRO_DURATION_SEC;
  const outroXfadeOffset = Math.max(INTRO_DURATION_SEC + 1.0, INTRO_DURATION_SEC + finalBodyDur - fade);

  const bodyFilterParts = buildAdaptiveBodyFilter({
    inputLabel: '1:v',
    outputLabel: 'v1',
    videoPtsExpr,
    width,
    height,
    finalBodyDur,
    adaptiveAmbientFill
  });

  const filterComplex = [
    `[0:v]scale=${width}:${height}:flags=lanczos:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v0]`,
    ...bodyFilterParts,
    `[2:v]scale=${width}:${height}:flags=lanczos:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v2]`,
    `[v0][v1]xfade=transition=fade:duration=${fade.toFixed(2)}:offset=${introXfadeOffset.toFixed(3)}[v01]`,
    `[v01][v2]xfade=transition=fade:duration=${fade.toFixed(2)}:offset=${outroXfadeOffset.toFixed(3)},format=yuv420p,setsar=1[vout]`,
    `[3:a]aresample=${AUDIO_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${INTRO_DURATION_SEC.toFixed(3)},atrim=duration=${INTRO_DURATION_SEC.toFixed(3)},asetpts=PTS-STARTPTS[a0]`,
    `[4:a]${audioSpeedExpr}aresample=${AUDIO_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${finalBodyDur.toFixed(3)},atrim=duration=${finalBodyDur.toFixed(3)},asetpts=PTS-STARTPTS[a1]`,
    `[5:a]aresample=${AUDIO_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${OUTRO_DURATION_SEC.toFixed(3)},atrim=duration=${OUTRO_DURATION_SEC.toFixed(3)},asetpts=PTS-STARTPTS[a2]`,
    `[a0][a1][a2]concat=n=3:v=0:a=1[aout]`
  ].join(';');

  runFfmpeg([
    '-i', introVid,
    '-ss', safeStartOffset.toFixed(3),
    '-i', rawWebmPath,
    '-i', outroVid,
    '-i', introChime,
    '-i', alignedBodyWavPath,
    '-i', outroChime,
    '-filter_complex', filterComplex,
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level', '4.1',
    '-preset', 'fast',
    '-crf', VIDEO_CRF,
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-c:a', 'aac',
    '-b:a', AUDIO_BITRATE,
    '-ar', String(AUDIO_SAMPLE_RATE),
    '-ac', '2',
    '-movflags', '+faststart',
    mergedMp4
  ]);

  const subLangTag = LANGUAGES[langCode]?.subtitleLang || 'eng';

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
