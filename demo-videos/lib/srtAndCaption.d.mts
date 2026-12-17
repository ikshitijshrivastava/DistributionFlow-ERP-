export interface SceneCue {
  caption: string;
  text: string;
  durationHintSec: number;
}
export function formatSrtTimestamp(totalSeconds: number): string;
export function buildSrtContent(input: {
  sceneTitle: string;
  cues: SceneCue[];
  bodyDurationSec: number;
  endCardHeadline: string;
}): string;
export function parseSrtCueCount(srtText: string): number;
export function writeSrtFile(filePath: string, content: string): void;
