import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIO_SAMPLE_RATE,
  CUE_AUDIO_LEAD_SEC,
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
 * Generates one broadcast-mastered 48kHz stereo WAV clip:
 *   1. `edge-tts` (`en-IN-NeerjaNeural` @ `-8%` for EN, `hi-IN-SwaraNeural` @ `-7%` for HI)
 *   2. `piper` (if locally installed with model via PIPER_MODEL_EN / PIPER_MODEL_HI)
 *   3. `espeak-ng` (guaranteed offline fallback @ 132 wpm)
 * Applies clean vocal EQ (highpass 85Hz, de-mud 280Hz, presence +2dB @ 3.2kHz),
 * gentle vocal compression, loudness normalization (-16 LUFS), and click-free micro-fades.
 */
export function synthesizeVoiceover({ narrationText, langCode, outDir, basename }) {
  const langCfg = LANGUAGES[langCode];
  const rawMp3 = path.join(outDir, `${basename}_tts_raw.mp3`);
  const rawWav = path.join(outDir, `${basename}_tts_raw.wav`);
  const trimmedWav = path.join(outDir, `${basename}_tts_trim.wav`);
  const finalWav = path.join(outDir, `${basename}_tts.wav`);

  let engineUsed = 'none';
  let voiceUsed = '';
  let spokenText = prepareTtsText(narrationText, langCode, 'edge-tts');
  let generatedSource = null;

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

  if (!generatedSource && commandExists('espeak-ng')) {
    spokenText = prepareTtsText(narrationText, langCode, 'espeak-ng');
    execFileSync(
      'espeak-ng',
      ['-v', langCfg.espeakVoice, '-s', String(langCfg.espeakSpeed || 132), '-w', rawWav, spokenText],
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

  // Pass 1: trim dead digital silence + apply studio vocal EQ, compression & loudness normalization
  const vocalMasterChain = [
    'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-48dB',
    'areverse',
    'silenceremove=start_periods=1:start_duration=0.05:start_threshold=-48dB',
    'areverse',
    'highpass=f=85',
    'equalizer=f=280:t=q:w=1.2:g=-1.5',
    'equalizer=f=3200:t=q:w=1.1:g=2.0',
    'acompressor=threshold=-20dB:ratio=2.5:attack=10:release=120:makeup=2',
    'loudnorm=I=-16:TP=-1.5:LRA=9'
  ].join(',');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', generatedSource,
      '-af', vocalMasterChain,
      '-ar', String(AUDIO_SAMPLE_RATE),
      '-ac', '2',
      trimmedWav
    ],
    { stdio: 'pipe', timeout: 25000 }
  );

  const trimmedDur = Math.max(0.2, probeMediaDurationSec(trimmedWav));
  const fadeOutStart = Math.max(0.05, trimmedDur - 0.035);

  // Pass 2: click-free 15ms micro-fade-in & 35ms micro-fade-out
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', trimmedWav,
      '-af', `afade=t=in:st=0:d=0.015,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.035`,
      '-ar', String(AUDIO_SAMPLE_RATE),
      '-ac', '2',
      finalWav
    ],
    { stdio: 'pipe', timeout: 20000 }
  );

  const durationSec = probeMediaDurationSec(finalWav);
  return { audioPath: finalWav, engineUsed, voiceUsed, spokenText, durationSec };
}

export function computeCueTempoFactor(rawCueDurations, maxBodySec = MAX_BODY_DURATION_SEC) {
  const n = rawCueDurations.length;
  if (n === 0) return 1.0;
  const totalSpeech = rawCueDurations.reduce((s, d) => s + Math.max(0.5, d), 0);
  const totalPauses = n * CUE_AUDIO_LEAD_SEC + Math.max(0, n - 1) * CUE_PAUSE_SEC + FINAL_CUE_HOLD_SEC;
  const availableSpeech = Math.max(4.0, maxBodySec - totalPauses);
  if (totalSpeech <= availableSpeech) return 1.0;
  return Math.min(1.28, totalSpeech / availableSpeech);
}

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
        '-ar', String(AUDIO_SAMPLE_RATE),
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
 * Mixes all per-cue WAV clips at their EXACT measured `audioStartSec` timestamps into a 48kHz stereo track.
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
        '-i', `anullsrc=channel_layout=stereo:sample_rate=${AUDIO_SAMPLE_RATE}`,
        '-ar', String(AUDIO_SAMPLE_RATE),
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
    filterParts.push(
      `[${idx}:a]adelay=${delayMs}|${delayMs},aresample=${AUDIO_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo[a${idx}]`
    );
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
      '-ar', String(AUDIO_SAMPLE_RATE),
      '-ac', '2',
      outWavPath
    ],
    { stdio: 'pipe', timeout: 45000 }
  );

  return outWavPath;
}
