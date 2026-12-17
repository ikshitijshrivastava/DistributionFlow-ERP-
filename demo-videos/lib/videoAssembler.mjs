import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  INTRO_DURATION_SEC,
  MAX_BODY_DURATION_SEC,
  OUTRO_DURATION_SEC
} from './config.mjs';
import { probeMediaDurationSec } from './ttsEngine.mjs';

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', ...args], { stdio: 'pipe', timeout: 120000 });
}

/**
 * Turns a static PNG (intro/outro card) into an H.264 MP4 clip with a silent stereo audio track
 * matching 44.1kHz AAC so concat with the voiced body clip never drops audio sync.
 */
function buildStaticCardClip({ pngPath, durationSec, width, height, outMp4 }) {
  runFfmpeg([
    '-loop', '1',
    '-t', String(durationSec),
    '-i', pngPath,
    '-f', 'lavfi',
    '-t', String(durationSec),
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#0f172a,fps=30,format=yuv420p`,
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
 * Assembles the final MP4:
 *   [2s Logo Intro Card] + [<= 25s App Recording + Voice-Over] + [2s End Card]
 * Embeds the .srt subtitles as a standard `mov_text` soft subtitle track AND preserves the standalone .srt.
 */
export function assembleFinalDemoVideo({
  introPngPath,
  outroPngPath,
  rawWebmPath,
  voiceWavPath,
  srtPath,
  width,
  height,
  tmpDir,
  basename,
  finalMp4Path
}) {
  const introMp4 = path.join(tmpDir, `${basename}_intro.mp4`);
  const bodyMp4 = path.join(tmpDir, `${basename}_body.mp4`);
  const outroMp4 = path.join(tmpDir, `${basename}_outro.mp4`);
  const mergedMp4 = path.join(tmpDir, `${basename}_merged.mp4`);
  const concatListPath = path.join(tmpDir, `${basename}_concat.txt`);

  buildStaticCardClip({ pngPath: introPngPath, durationSec: INTRO_DURATION_SEC, width, height, outMp4: introMp4 });
  buildStaticCardClip({ pngPath: outroPngPath, durationSec: OUTRO_DURATION_SEC, width, height, outMp4: outroMp4 });

  const rawVideoDur = Math.max(2.0, probeMediaDurationSec(rawWebmPath));
  const rawAudioDur = Math.max(2.0, probeMediaDurationSec(voiceWavPath));
  const targetBodyDur = Math.min(MAX_BODY_DURATION_SEC, Math.max(rawVideoDur, rawAudioDur));

  // If raw video is slightly longer than targetBodyDur, apply gentle uniform speed-up so nothing gets chopped off!
  const videoPtsFactor = rawVideoDur > targetBodyDur ? targetBodyDur / rawVideoDur : 1.0;
  // If raw audio is longer than targetBodyDur, speed up cleanly with atempo (chained if > 2.0)
  let audioFilter = `apad=whole_dur=${targetBodyDur.toFixed(3)},atrim=0:${targetBodyDur.toFixed(3)}`;
  if (rawAudioDur > targetBodyDur) {
    const tempo = Math.min(1.6, rawAudioDur / targetBodyDur);
    audioFilter = `atempo=${tempo.toFixed(3)},apad=whole_dur=${targetBodyDur.toFixed(3)},atrim=0:${targetBodyDur.toFixed(3)}`;
  }

  const videoFilter = [
    `setpts=${videoPtsFactor.toFixed(4)}*PTS`,
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=#f8fafc`,
    'fps=30',
    'format=yuv420p'
  ].join(',');

  runFfmpeg([
    '-i', rawWebmPath,
    '-i', voiceWavPath,
    '-t', targetBodyDur.toFixed(3),
    '-vf', videoFilter,
    '-af', audioFilter,
    '-map', '0:v:0',
    '-map', '1:a:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-ar', '44100',
    '-ac', '2',
    bodyMp4
  ]);

  // Concat intro + body + outro cleanly
  fs.writeFileSync(
    concatListPath,
    `file '${introMp4.replace(/'/g, "'\\''")}'\nfile '${bodyMp4.replace(/'/g, "'\\''")}'\nfile '${outroMp4.replace(/'/g, "'\\''")}'\n`,
    'utf-8'
  );

  runFfmpeg([
    '-f', 'concat',
    '-safe', '0',
    '-i', concatListPath,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    mergedMp4
  ]);

  // Mux SRT subtitle stream (`mov_text`) into final MP4
  runFfmpeg([
    '-i', mergedMp4,
    '-i', srtPath,
    '-c:v', 'copy',
    '-c:a', 'copy',
    '-c:s', 'mov_text',
    '-metadata:s:s:0', 'language=eng',
    '-movflags', '+faststart',
    finalMp4Path
  ]);

  const finalDurationSec = probeMediaDurationSec(finalMp4Path);
  const finalSizeBytes = fs.existsSync(finalMp4Path) ? fs.statSync(finalMp4Path).size : 0;

  return {
    finalMp4Path,
    bodyDurationSec: targetBodyDur,
    finalDurationSec,
    finalSizeBytes
  };
}
