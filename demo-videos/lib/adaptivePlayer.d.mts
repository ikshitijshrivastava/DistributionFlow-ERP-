export function pickAdaptiveVideoFormat(input: {
  width: number;
  height: number;
  availableFormats?: Array<'9x16' | '16x9' | '1x1'>;
}): '9x16' | '16x9' | '1x1';

export function buildAdaptivePlayerHtml(
  scenesCatalog: Array<{ id: string; slug: string; titleEN: string; titleHI: string }>
): string;
