export interface SceneCue {
  caption: string;
  text: string;
  durationHintSec: number;
}
export interface CueTimelineSlot {
  index: number;
  caption: string;
  startSec: number;
  endSec: number;
  audioStartSec: number;
  audioDurSec: number;
}
export function formatSrtTimestamp(totalSeconds: number): string;
export function buildSrtContent(input: {
  sceneTitle: string;
  cues: SceneCue[];
  bodyDurationSec: number;
  endCardHeadline: string;
  cueTimeline?: CueTimelineSlot[] | null;
  timelineScale?: number;
}): string;
export function parseSrtCueCount(srtText: string): number;
export function writeSrtFile(filePath: string, content: string): void;
