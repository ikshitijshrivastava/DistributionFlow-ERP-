import type { SceneCue } from '../lib/srtAndCaption.mjs';

export interface DemoSceneDefinition {
  id: string;
  slug: string;
  product?: 'DISTRIBUTIONFLOW' | 'RETAILFLOW';
  title: Record<'EN' | 'HI', string>;
  expectedText: Record<'EN' | 'HI', string[]>;
  cues: Record<'EN' | 'HI', SceneCue[]>;
  run: (ctx: Record<string, unknown>) => Promise<void>;
}

export const ALL_SCENES: DemoSceneDefinition[];
export const RETAILFLOW_SCENES: DemoSceneDefinition[];
export const ALL_SUITE_SCENES: DemoSceneDefinition[];
