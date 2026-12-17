import {
  captureCheckpoint,
  humanHover,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '04',
  slug: 'stock-count-rack',
  title: {
    EN: 'Physical Stock Count by Rack',
    HI: 'Rack के अनुसार Stock गिनती'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Rack A1', 'FreshGlow Bath Soap'],
    HI: ['DEMO – sample data', 'Rack A1', 'FreshGlow Bath Soap']
  },
  cues: {
    EN: [
      { caption: 'Weekly godown check? Open Stock Audit on your tablet.', text: 'Time for a weekly godown check? Open Stock Audit.', durationHintSec: 4 },
      { caption: 'Tap Count by Rack to walk aisle by aisle.', text: 'Tap Count by Rack to filter shelves one rack at a time.', durationHintSec: 5 },
      { caption: 'Pick Rack A1 to see stock in Boxes and Pcs.', text: 'Choose Rack A1 to check system stock in boxes and pieces.', durationHintSec: 5 },
      { caption: 'Spot differences instantly and adjust in one tap.', text: 'Any shortage highlights immediately, ready to adjust in one tap.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'गोदाम की गिनती? Stock Audit खोलें।', text: 'गोदाम की गिनती करनी है? Stock Audit खोलें।', durationHintSec: 4 },
      { caption: 'Count by Rack दबाएँ और हर rack आराम से चेक करें।', text: 'Count by Rack दबाएँ और हर rack अलग-अलग चेक करें।', durationHintSec: 5 },
      { caption: 'Rack A1 में stock बॉक्स और पीस दोनों में दिखता है।', text: 'Rack A1 चुनें। यहाँ stock बॉक्स और पीस दोनों में दिखता है।', durationHintSec: 5 },
      { caption: 'फर्क तुरंत पहचानें और एक tap में adjust करें।', text: 'कोई भी फर्क तुरंत दिखता है — एक tap में adjust करें।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, isPhone: format.isPhone });
    await navigateToTab(page, 'stockAudit', format.isPhone, 600);
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'stock-audit-open');
        await humanHover(page, '[data-testid="toggle-count-by-rack-btn"]', 550);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="toggle-count-by-rack-btn"]', 400);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await page.locator('[data-testid="rack-filter-strip"]').waitFor({ state: 'visible', timeout: 8000 });
        await captureCheckpoint(page, checkpoints, 'rack-strip-visible');
        const rackA1Btn = page.locator('[data-testid="rack-filter-strip"] button', { hasText: 'Rack A1' }).first();
        await humanHover(page, rackA1Btn, 550);
      },
      onComplete: async () => {
        const rackA1Btn = page.locator('[data-testid="rack-filter-strip"] button', { hasText: 'Rack A1' }).first();
        await humanTap(page, rackA1Btn, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rack-a1-filtered');
        await humanHover(page, '[data-testid="physical-count-card-bat-demo-01"]', 650);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await humanHover(page, '[data-testid="adjust-batch-btn-bat-demo-01"]', 700);
        await captureCheckpoint(page, checkpoints, 'rack-count-done');
      }
    });
  }
};
