import {
  captureCheckpoint,
  humanPause,
  humanTap,
  humanType,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '02',
  slug: 'no-stock-exception',
  title: {
    EN: 'Bill Zero-Stock Items — Proceed with Exception',
    HI: 'Zero Stock पर भी Bill — Proceed with Exception'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Saffron Gold Basmati Rice', 'Exception Detected'],
    HI: ['DEMO – sample data', 'Saffron Gold Basmati Rice', 'Exception Detected']
  },
  cues: {
    EN: [
      { caption: 'Stock not entered yet? Never stall a customer at the counter.', text: 'What if stock is not entered yet? Never make a customer wait at the billing counter.', durationHintSec: 5 },
      { caption: 'Pick the zero-stock item and move to Review.', text: 'Search for Basmati Rice, add the zero-stock item, and tap Review.', durationHintSec: 5 },
      { caption: 'Inline Exception prompt: pick a short reason in one tap.', text: 'DistributionFlow-ERP shows an inline exception prompt. Pick a short reason in one tap.', durationHintSec: 6 },
      { caption: 'Bill completes now — logged for easy stock cleanup later.', text: 'Tap Proceed and approve. Your bill prints now, and the exception is tracked for later.', durationHintSec: 6 }
    ],
    HI: [
      { caption: 'Stock entry बाकी है? Counter पर customer को मत रोकिए।', text: 'अगर stock की entry बाकी है, तब भी counter पर customer को रोकना ज़रूरी नहीं।', durationHintSec: 5 },
      { caption: 'Zero stock वाले item को जोड़ें और Review पर जाएं।', text: 'Basmati Rice खोजें, zero stock वाले item को जोड़ें और Review पर जाएं।', durationHintSec: 5 },
      { caption: 'स्क्रीन पर Exception दिखेगा — एक tap में छोटा reason चुनें।', text: 'यहीं स्क्रीन पर Exception दिखेगा। एक tap में छोटा सा कारण चुन लीजिए।', durationHintSec: 6 },
      { caption: 'Bill अभी बन गया — बाद में purchase के साथ stock ठीक हो जाएगा।', text: 'Approve दबाएँ और bill अभी पूरा करें। बाद में stock आसानी से ठीक हो जाएगा।', durationHintSec: 6 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'billing', format.isPhone, 900);
    if (!format.isPhone) {
      const stepTab = page.locator('[data-testid="tab-step-billing-mode"]').first();
      if (await stepTab.isVisible().catch(() => false)) {
        await humanTap(page, stepTab, 700);
      }
    }
    await humanTap(page, '[data-testid="step-recent-cust-ret-demo-02"]', 900);

    await showCaption(page, cues[1].caption);
    await humanType(page, '[data-testid="step-item-search-input"]', 'Basmati', 40);
    await humanPause(page, 600);
    await humanTap(page, '[data-testid="step-add-sku-demo-25"]', 800);
    await captureCheckpoint(page, checkpoints, 'zero-stock-added');
    await humanTap(page, '[data-testid="step-goto-review-btn"]', 1000);

    await showCaption(page, cues[2].caption);
    const excBox = page.locator('[data-testid="step-inline-exception-box"]');
    await excBox.waitFor({ state: 'visible', timeout: 8000 });
    await captureCheckpoint(page, checkpoints, 'exception-detected');
    await humanTap(page, excBox.locator('button').first(), 900);

    await showCaption(page, cues[3].caption);
    await humanTap(page, '[data-testid="step-save-bill-btn"]', 1400);
    await captureCheckpoint(page, checkpoints, 'bill-completed-with-exception');
    await humanPause(page, 1200);
  }
};
