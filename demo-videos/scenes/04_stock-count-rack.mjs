import {
  captureCheckpoint,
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
      { caption: 'Open Stock Audit to count shelves right on your tablet.', text: 'Time for a weekly godown check? Open Physical Stock Count on your tablet or phone.', durationHintSec: 5 },
      { caption: 'Tap Count by Rack to walk aisle by aisle cleanly.', text: 'Tap Count by Rack to filter shelves cleanly, one rack at a time.', durationHintSec: 6 },
      { caption: 'See exact system stock vs physical count in Boxes and Pcs.', text: 'Pick Rack A one to check system stock in both boxes and pieces.', durationHintSec: 6 },
      { caption: 'Spot differences instantly and adjust with one tap.', text: 'Any shortage or excess highlights immediately, ready to adjust in one tap.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'गोदाम की गिनती? Stock Audit खोलें और सीधा फोन से गिनें।', text: 'गोदाम की गिनती करनी है? Stock Audit खोलें और सीधा फोन या tablet से गिनें।', durationHintSec: 5 },
      { caption: 'Count by Rack दबाएँ और हर rack आराम से चेक करें।', text: 'Count by Rack दबाएँ और एक-एक rack के हिसाब से पूरा stock चेक करें।', durationHintSec: 6 },
      { caption: 'Rack A1 में system stock बॉक्स और पीस दोनों में साफ़ दिखता है।', text: 'Rack A1 चुनें — यहाँ हर item का system stock बॉक्स और पीस दोनों में दिखता है।', durationHintSec: 6 },
      { caption: 'कम या ज़्यादा stock तुरंत पहचानें और एक tap में adjust करें।', text: 'कोई भी फर्क तुरंत स्क्रीन पर दिखता है, जिसे आप एक tap में adjust कर सकते हैं।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'stockAudit', format.isPhone, 1000);
    await captureCheckpoint(page, checkpoints, 'stock-audit-open');

    await showCaption(page, cues[1].caption);
    await humanTap(page, '[data-testid="toggle-count-by-rack-btn"]', 1000);
    await page.locator('[data-testid="rack-filter-strip"]').waitFor({ state: 'visible', timeout: 8000 });
    await captureCheckpoint(page, checkpoints, 'rack-strip-visible');

    await showCaption(page, cues[2].caption);
    const rackA1Btn = page.locator('[data-testid="rack-filter-strip"] button', { hasText: 'Rack A1' }).first();
    await humanTap(page, rackA1Btn, 1100);
    await captureCheckpoint(page, checkpoints, 'rack-a1-filtered');

    await showCaption(page, cues[3].caption);
    const card = page.locator('[data-testid="physical-count-card-bat-demo-01"]').first();
    if (await card.isVisible().catch(() => false)) {
      await card.scrollIntoViewIfNeeded();
    }
    await humanPause(page, 1800);
    await captureCheckpoint(page, checkpoints, 'rack-count-done');
  }
};
