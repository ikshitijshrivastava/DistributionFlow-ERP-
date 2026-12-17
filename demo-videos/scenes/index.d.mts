import type { SceneCue } from '../lib/srtAndCaption.mjs';

export interface DemoSceneDefinition {
  id: string;
  slug: string;
  title: Record<'EN' | 'HI', string>;
  expectedText: Record<'EN' | 'HI', string[]>;
  cues: Record<'EN' | 'HI', SceneCue[]>;
  run: (ctx: Record<string, unknown>) => Promise<void>;
}

export const ALL_SCENES: DemoSceneDefinition[];
