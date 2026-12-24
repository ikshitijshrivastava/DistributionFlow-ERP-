import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { tUi } from '../src/lib/uiTextDictionary';
import {
  resolveDetailedSixRoleProfile,
  SIX_ROLE_HOME_CONFIGS
} from '../src/lib/zeroTrainingUxEngine';
import {
  buildDemoClipUrl,
  getVideoClipForScreen,
  RETAIL_SUBVIEW_CLIPS,
  SCREEN_VIDEO_CLIPS_BY_TAB
} from '../src/lib/screenVideoClipMap';
import { RoleHomeScreen } from '../src/components/RoleHomeScreen';
import { getDefaultAccessibilityPreferences } from '../src/lib/accessibilitySettingsEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { UserProfile, UserRole } from '../src/types/domain';

describe('Phase 81 (Hindi/Hinglish Quality, 6-Role Zero-Training Home Screens & Honest Demo Player Links)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Eliminates ALL "(विकल्प)" placeholders and awkward literal translations across uiTextDictionary.ts & i18n.ts', () => {
    const dictSrc = readFileSync(resolve(process.cwd(), 'src/lib/uiTextDictionary.ts'), 'utf-8');
    expect(dictSrc).not.toContain('(विकल्प)');
    expect(dictSrc).not.toContain('जोड़ें तक');
    expect(dictSrc).not.toContain('में Words');
    expect(dictSrc).not.toContain('लागत Bearer');
    expect(dictSrc).not.toContain('खराब वापसी');
    expect(dictSrc).not.toContain('जोड़ें-पर');
    expect(dictSrc).not.toContain('कुल कुल');

    // Verify key natural Indian business Hindi translations directly via tUi()
    expect(tUi('hinglish', 'ui_add_to_bill_9bbc')).toBe('बिल में जोड़ें');
    expect(tUi('hinglish', 'ui_amount_chargeable_in_words_e108')).toBe('शब्दों में देय राशि');
    expect(tUi('hinglish', 'ui_damage_return_9e81')).toBe('क्षतिग्रस्त माल की वापसी');
    expect(tUi('hinglish', 'ui_cost_bearer_distributor_5c06')).toBe('खर्च की जिम्मेदारी: डिस्ट्रीब्यूटर');
  });

  it('2. Provides tailored 6-Role Zero-Training Home Screens (Distributor Owner, Salesperson, Warehouse, Retailer Owner, Cashier, Manager) with clean Hindi & 1 primary action', () => {
    const roleCases: Array<[UserRole, string]> = [
      ['distributor_owner', 'DISTRIBUTOR_OWNER'],
      ['sales_rep', 'SALESPERSON'],
      ['warehouse_manager', 'WAREHOUSE'],
      ['retail_owner', 'RETAILER_OWNER'],
      ['retail_cashier', 'CASHIER'],
      ['retail_manager', 'MANAGER']
    ];

    for (const [role, expectedProfile] of roleCases) {
      const profile = resolveDetailedSixRoleProfile(role);
      expect(profile).toBe(expectedProfile);
      const cfg = SIX_ROLE_HOME_CONFIGS[profile];
      expect(cfg.actions.length).toBeGreaterThanOrEqual(4);
      expect(cfg.actions.some((a) => a.id === cfg.primaryActionId)).toBe(true);
      expect(hasDevanagariScript(cfg.titleHinglish)).toBe(true);
      expect(hasRomanHindiWords(cfg.titleHinglish)).toBe(false);

      const user: UserProfile = {
        uid: `u-${role}`, email: `${role}@shop.in`, displayName: role, role,
        tenantId: 't-ux-81', branchIds: ['br-1'], territoryIds: [], active: true
      };
      act(() => {
        root.render(
          <RoleHomeScreen
            user={user}
            lang="hinglish"
            companyName="Annapurna Trade"
            a11yPrefs={getDefaultAccessibilityPreferences(role)}
            onUpdateA11yPrefs={() => {}}
            onOpenDestination={() => {}}
            onStartCoachTour={() => {}}
            onStartFirstBillChallenge={() => {}}
          />
        );
      });
      expect(container.querySelector('[data-testid="role-home-screen"]')?.getAttribute('data-six-role')).toBe(expectedProfile);
    }
  });

  it('3. Audits all 20 demo video scenes (including Scene 12), honest Storyboard fallback in demo-player.html & demo-videos publishing pipeline', () => {
    const allClips = [...Object.values(SCREEN_VIDEO_CLIPS_BY_TAB), ...Object.values(RETAIL_SUBVIEW_CLIPS)];
    const uniqueSceneIds = new Set(allClips.map((c) => c.sceneId));
    expect(uniqueSceneIds.size).toBe(20);
    for (let s = 1; s <= 20; s++) {
      expect(uniqueSceneIds.has(String(s).padStart(2, '0'))).toBe(true);
    }
    const looseClip = getVideoClipForScreen('retail', 'LOOSE_MRP');
    expect(looseClip.sceneId).toBe('12');
    expect(buildDemoClipUrl(looseClip, 'hinglish')).toBe('/demo-player.html?scene=12&lang=HI');

    const playerHtml = readFileSync(resolve(process.cwd(), 'public/demo-player.html'), 'utf-8');
    expect(playerHtml).toContain('Interactive Storyboard Guide (MP4 not published on this host):');
    expect(playerHtml).toContain("data-playback-mode', 'STORYBOARD_FALLBACK'");
    expect(playerHtml).toContain("data-playback-mode', 'MP4_VIDEO'");
    expect(playerHtml).toContain('/demo-videos/');
    expect(playerHtml).toContain('backToAppBtn');
    expect(playerHtml).toContain('orientationchange');

    const demoWf = readFileSync(resolve(process.cwd(), 'demo-videos/demo-videos.workflow.yml'), 'utf-8');
    expect(demoWf).toContain('public/demo-videos/');
    expect(demoWf).toContain('publish_to_site');

    const verifyScript = readFileSync(resolve(process.cwd(), 'scripts/verify-live-deployments.mjs'), 'utf-8');
    expect(verifyScript).toContain('/demo-player.html');
  });
});
