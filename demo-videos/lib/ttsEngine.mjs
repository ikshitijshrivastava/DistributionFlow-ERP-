import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  CUE_PAUSE_SEC,
  FINAL_CUE_HOLD_SEC,
  LANGUAGES,
  MAX_BODY_DURATION_SEC
} from './config.mjs';
import { prepareTtsText } from './ttsPronunciation.mjs';

let consecutiveEdgeFailures = 0;
const EDGE_CIRCUIT_BREAKER_THRESHOLD = 3;

function commandExists(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function probeMediaDurationSec(filePath) {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { encoding: 'utf-8', timeout: 15000 }
    ).trim();
    const num = Number(out);
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

/**
 * Generates one normalized stereo WAV clip using:
 *   1. `edge-tts` (`en-IN-NeerjaNeural` @ `-6%` for EN, `hi-IN-SwaraNeural` @ `-5%` for HI)
 *   2. `piper` (if locally installed with model via PIPER_MODEL_EN / PIPER_MODEL_HI)
 *   3. `espeak-ng` (guaranteed offline fallback @ 138 wpm)
 */
export function synthesizeVoiceover({ narrationText, langCode, outDir, basename }) {
  const langCfg = LANGUAGES[langCode];
  const rawMp3 = path.join(outDir, `${basename}_tts_raw.mp3`);
  const rawWav = path.join(outDir, `${basename}_tts_raw.wav`);
  const finalWav = path.join(outDir, `${basename}_tts.wav`);

  let engineUsed = 'none';
  let voiceUsed = '';
  let spokenText = prepareTtsText(narrationText, langCode, 'edge-tts');
  let generatedSource = null;

  // 1. Primary: edge-tts (free natural Indian neural voices)
  if (
    commandExists('edge-tts') &&
    process.env.FORCE_ESPEAK !== '1' &&
    consecutiveEdgeFailures < EDGE_CIRCUIT_BREAKER_THRESHOLD
  ) {
    try {
      execFileSync(
        'edge-tts',
        [
          '--voice', langCfg.edgeVoice,
          `--rate=${langCfg.edgeRate}`,
          '--text', spokenText,
          '--write-media', rawMp3
        ],
        { stdio: 'pipe', timeout: 20000 }
      );
      if (fs.existsSync(rawMp3) && fs.statSync(rawMp3).size > 500) {
        engineUsed = 'edge-tts';
        voiceUsed = `${langCfg.edgeVoice} (${langCfg.edgeRate})`;
        generatedSource = rawMp3;
        consecutiveEdgeFailures = 0;
      } else {
        consecutiveEdgeFailures += 1;
      }
    } catch (err) {
      consecutiveEdgeFailures += 1;
      console.warn(
        `[tts] edge-tts failed (${langCode}, streak=${consecutiveEdgeFailures}), falling back:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // 2. Secondary: Piper (if installed + model path provided)
  const piperModel = langCode === 'HI' ? process.env.PIPER_MODEL_HI : process.env.PIPER_MODEL_EN;
  if (!generatedSource && piperModel && fs.existsSync(piperModel) && commandExists('piper')) {
    try {
      spokenText = prepareTtsText(narrationText, langCode, 'piper');
      execFileSync('piper', ['--model', piperModel, '--output_file', rawWav], {
        input: spokenText,
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 20000
      });
      if (fs.existsSync(rawWav) && fs.statSync(rawWav).size > 500) {
        engineUsed = 'piper';
        voiceUsed = path.basename(piperModel);
        generatedSource = rawWav;
      }
    } catch (err) {
      console.warn(`[tts] piper failed (${langCode}), falling back to espeak-ng:`, err instanceof Error ? err.message : String(err));
    }
  }

  // 3. Guaranteed Offline Fallback: espeak-ng (slower 138 wpm + spaced EN acronyms)
  if (!generatedSource && commandExists('espeak-ng')) {
    spokenText = prepareTtsText(narrationText, langCode, 'espeak-ng');
    execFileSync(
      'espeak-ng',
      ['-v', langCfg.espeakVoice, '-s', String(langCfg.espeakSpeed || 138), '-w', rawWav, spokenText],
      { stdio: 'pipe', timeout: 15000 }
    );
    if (fs.existsSync(rawWav) && fs.statSync(rawWav).size > 500) {
      engineUsed = 'espeak-ng';
      voiceUsed = `espeak-ng:${langCfg.espeakVoice}`;
      generatedSource = rawWav;
    }
  }

  if (!generatedSource) {
    throw new Error('No TTS engine found! Install `edge-tts` (`pip install edge-tts`) or `espeak-ng` (`apt install espeak-ng`).');
  }

  // Trim tiny leading/trailing digital silence & normalize loudness cleanly
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', generatedSource,
      '-af', 'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_duration=0.05:start_threshold=-48dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar', '44100',
      '-ac', '2',
      finalWav
    ],
    { stdio: 'pipe', timeout: 25000 }
  );

  const durationSec = probeMediaDurationSec(finalWav);
  return { audioPath: finalWav, engineUsed, voiceUsed, spokenText, durationSec };
}

/**
 * Computes a gentle uniform audio tempo factor so all cues + natural breath pauses
 * stay comfortably inside MAX_BODY_DURATION_SEC (25.5s -> 29.5s total with 2s intro & 2s outro).
 */
export function computeCueTempoFactor(rawCueDurations, maxBodySec = MAX_BODY_DURATION_SEC) {
  const n = rawCueDurations.length;
  if (n === 0) return 1.0;
  const totalSpeech = rawCueDurations.reduce((s, d) => s + Math.max(0.5, d), 0);
  const totalPauses = Math.max(0, n - 1) * CUE_PAUSE_SEC + FINAL_CUE_HOLD_SEC;
  const availableSpeech = Math.max(4.0, maxBodySec - totalPauses);
  if (totalSpeech <= availableSpeech) return 1.0;
  return Math.min(1.35, totalSpeech / availableSpeech);
}

/**
 * Synthesizes EVERY cue individually so browser actions, captions, SRT subtitles,
 * and spoken audio are mathematically locked together with ZERO drift!
 */
export function synthesizeCueTracks({ cues, langCode, outDir, basenamePrefix }) {
  fs.mkdirSync(outDir, { recursive: true });
  const rawTracks = cues.map((cue, idx) =>
    synthesizeVoiceover({
      narrationText: cue.text,
      langCode,
      outDir,
      basename: `${basenamePrefix}_cue${idx}`
    })
  );

  const tempo = computeCueTempoFactor(rawTracks.map((t) => t.durationSec), MAX_BODY_DURATION_SEC);
  const finalTracks = rawTracks.map((tr, idx) => {
    if (tempo <= 1.01) return tr;
    const adjustedPath = path.join(outDir, `${basenamePrefix}_cue${idx}_fit.wav`);
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i', tr.audioPath,
        '-af', `atempo=${tempo.toFixed(4)}`,
        '-ar', '44100',
        '-ac', '2',
        adjustedPath
      ],
      { stdio: 'pipe', timeout: 25000 }
    );
    return {
      ...tr,
      audioPath: adjustedPath,
      durationSec: probeMediaDurationSec(adjustedPath)
    };
  });

  const totalAudioDurSec = finalTracks.reduce((s, t) => s + t.durationSec, 0);
  return {
    cues: finalTracks,
    tempoApplied: Number(tempo.toFixed(3)),
    engineUsed: finalTracks[0]?.engineUsed || 'none',
    voiceUsed: finalTracks[0]?.voiceUsed || 'unknown',
    totalAudioDurSec
  };
}

/**
 * Mixes all per-cue WAV clips at their EXACT measured start timestamps (`cueTimeline[i].audioStartSec`)
 * into one perfectly synced stereo body audio track matching `totalBodyDurSec`.
 */
export function buildAlignedBodyAudioTrack({ cueTracks, cueTimeline, totalBodyDurSec, outWavPath }) {
  const safeBody = Math.max(2.0, Number(totalBodyDurSec) || 18.0);
  if (!cueTracks.length || !cueTimeline.length) {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-f', 'lavfi',
        '-t', safeBody.toFixed(3),
        '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
        '-ar', '44100',
        '-ac', '2',
        outWavPath
      ],
      { stdio: 'pipe', timeout: 25000 }
    );
    return outWavPath;
  }

  const inputArgs = [];
  const filterParts = [];
  const mixLabels = [];

  cueTracks.forEach((tr, idx) => {
    const slot = cueTimeline[idx];
    const delayMs = Math.max(0, Math.round((slot?.audioStartSec ?? 0) * 1000));
    inputArgs.push('-i', tr.audioPath);
    filterParts.push(`[${idx}:a]adelay=${delayMs}|${delayMs},aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${idx}]`);
    mixLabels.push(`[a${idx}]`);
  });

  if (cueTracks.length === 1) {
    filterParts.push(`[a0]apad=whole_dur=${safeBody.toFixed(3)},atrim=duration=${safeBody.toFixed(3)}[aout]`);
  } else {
    filterParts.push(
      `${mixLabels.join('')}amix=inputs=${cueTracks.length}:normalize=0:dropout_transition=0,apad=whole_dur=${safeBody.toFixed(3)},atrim=duration=${safeBody.toFixed(3)}[aout]`
    );
  }

  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...inputArgs,
      '-filter_complex', filterParts.join(';'),
      '-map', '[aout]',
      '-ar', '44100',
      '-ac', '2',
      outWavPath
    ],
    { stdio: 'pipe', timeout: 45000 }
  );

  return outWavPath;
}
