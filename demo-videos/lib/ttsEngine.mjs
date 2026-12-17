import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { LANGUAGES } from './config.mjs';
import { prepareTtsText } from './ttsPronunciation.mjs';

let consecutiveEdgeFailures = 0;
const EDGE_CIRCUIT_BREAKER_THRESHOLD = 2;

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
 * Generates narration audio using free open-source / zero-cost TTS with automatic fallback chain:
 *   1. `edge-tts` (natural neural voices: `en-IN-NeerjaNeural` for EN, `hi-IN-SwaraNeural` for HI)
 *   2. `piper` (if locally installed with model via PIPER_MODEL_EN / PIPER_MODEL_HI)
 *   3. `espeak-ng` (guaranteed 100% offline open-source fallback)
 *
 * Includes a fast 15s timeout & 2-failure circuit breaker so network throttling can never stall CI.
 */
export function synthesizeVoiceover({ narrationText, langCode, outDir, basename }) {
  const langCfg = LANGUAGES[langCode];
  const spokenText = prepareTtsText(narrationText, langCode);
  const rawMp3 = path.join(outDir, `${basename}_tts_raw.mp3`);
  const rawWav = path.join(outDir, `${basename}_tts_raw.wav`);
  const finalWav = path.join(outDir, `${basename}_tts.wav`);

  let engineUsed = 'none';
  let voiceUsed = '';
  let generatedSource = null;

  // 1. Primary: edge-tts (free neural voices)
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
          '--rate', langCfg.edgeRate,
          '--text', spokenText,
          '--write-media', rawMp3
        ],
        { stdio: 'pipe', timeout: 15000 }
      );
      if (fs.existsSync(rawMp3) && fs.statSync(rawMp3).size > 500) {
        engineUsed = 'edge-tts';
        voiceUsed = langCfg.edgeVoice;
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

  // 3. Guaranteed Offline Fallback: espeak-ng
  if (!generatedSource && commandExists('espeak-ng')) {
    execFileSync(
      'espeak-ng',
      ['-v', langCfg.espeakVoice, '-s', '155', '-w', rawWav, spokenText],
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

  // Normalize to 44.1kHz stereo WAV with loudnorm for clear playback on tablets & phones
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', generatedSource,
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar', '44100',
      '-ac', '2',
      finalWav
    ],
    { stdio: 'pipe', timeout: 25000 }
  );

  const durationSec = probeMediaDurationSec(finalWav);
  return { audioPath: finalWav, engineUsed, voiceUsed, spokenText, durationSec };
}
