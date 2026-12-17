import {
  captureCheckpoint,
  humanHover,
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
      { caption: 'Stock not entered yet? Pick your customer smoothly.', text: 'Stock not entered yet? Never keep a customer waiting at the counter.', durationHintSec: 5 },
      { caption: 'Add the zero-stock item and tap Review.', text: 'Search for Basmati Rice, add the zero-stock item, and tap Review.', durationHintSec: 5 },
      { caption: 'Inline Exception: pick a short reason in one tap.', text: 'An inline exception prompt appears. Pick a short reason in one tap.', durationHintSec: 5 },
      { caption: 'Bill completes now — tracked for easy cleanup later.', text: 'Tap Approve to finish the bill now. It stays tracked for later.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'Stock entry बाकी है? Counter पर customer को मत रोकिए।', text: 'अगर stock entry बाकी है, तब भी counter पर customer को मत रोकिए।', durationHintSec: 5 },
      { caption: 'Zero stock item जोड़ें और Review पर जाएं।', text: 'Basmati Rice खोजें, zero stock item जोड़ें और Review पर जाएं।', durationHintSec: 5 },
      { caption: 'स्क्रीन पर Exception दिखेगा — एक tap में reason चुनें।', text: 'स्क्रीन पर Exception दिखेगा। एक tap में छोटा कारण चुन लीजिए।', durationHintSec: 5 },
      { caption: 'Bill अभी बन गया — बाद में stock आसानी से ठीक करें।', text: 'Approve दबाएँ और bill पूरा करें। बाद में stock ठीक हो जाएगा।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, {
      langCode,
      isPhone: format.isPhone,
      extraParams: { billMode: 'step' }
    });
    await navigateToTab(page, 'billing', format.isPhone, 650);
    await page.locator('[data-testid="step-billing-step-1"]').waitFor({ state: 'visible', timeout: 8000 });
    await showCaption(page, '');
    await humanPause(page, 250);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await humanHover(page, '[data-testid="step-recent-cust-ret-demo-02"]', 600);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="step-recent-cust-ret-demo-02"]', 350);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await humanType(page, '[data-testid="step-item-search-input"]', 'Basmati', 45);
        await humanPause(page, 350);
        await humanTap(page, '[data-testid="step-add-sku-demo-25"]', 550);
        await captureCheckpoint(page, checkpoints, 'zero-stock-added');
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="step-goto-review-btn"]', 400);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        const excBox = page.locator('[data-testid="step-inline-exception-box"]');
        await excBox.waitFor({ state: 'visible', timeout: 8000 });
        await captureCheckpoint(page, checkpoints, 'exception-detected');
        await humanTap(page, excBox.locator('button').first(), 550);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="step-save-bill-btn"]', 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await page.locator('[data-testid="step4-whatsapp-pdf-btn"]').waitFor({ state: 'visible', timeout: 8000 });
        await captureCheckpoint(page, checkpoints, 'bill-completed-with-exception');
        await humanHover(page, '[data-testid="step4-download-pdf-btn"]', 650);
        await humanHover(page, '[data-testid="step4-whatsapp-pdf-btn"]', 650);
      }
    });
  }
};
