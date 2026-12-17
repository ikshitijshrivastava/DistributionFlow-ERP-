import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '01',
  slug: 'phone-billing',
  title: {
    EN: '3-Step Phone Billing & WhatsApp Share',
    HI: '3-Step GST Bill और WhatsApp शेयर'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Annapurna Kirana Stores', 'Share WhatsApp'],
    HI: ['DEMO – sample data', 'Annapurna Kirana Stores', 'Share WhatsApp']
  },
  cues: {
    EN: [
      { caption: 'Step 1: Pick your customer in one tap.', text: 'Making a GST bill takes three simple steps. First, pick your customer in one tap.', durationHintSec: 5 },
      { caption: 'Step 2: Add items, pick Box or Pcs with saved party rate.', text: 'Second, tap to add items and choose Box or Pcs. Your saved party rate fills in automatically.', durationHintSec: 6 },
      { caption: 'Step 3: Review GST, choose UPI, and save.', text: 'Third, review the GST total, tap U P I, and save the invoice.', durationHintSec: 5 },
      { caption: 'Ready to download PDF or share on WhatsApp!', text: 'Your bill is ready to download as P D F or share straight on WhatsApp.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'Step 1: एक tap में अपना customer चुनें।', text: 'GST bill बनाना सिर्फ़ तीन आसान steps का काम है। पहले अपना customer चुनें।', durationHintSec: 5 },
      { caption: 'Step 2: Item जोड़ें, Box या Pcs चुनें — rate अपने-आप आता है।', text: 'दूसरे step में item जोड़ें और Box या Pcs चुनें। Customer का rate अपने-आप भर जाता है।', durationHintSec: 6 },
      { caption: 'Step 3: GST total देखें, UPI चुनें और bill save करें।', text: 'तीसरे step में GST total चेक करें, UPI चुनें और bill save कर दें।', durationHintSec: 5 },
      { caption: 'PDF डाउनलोड करें या सीधे WhatsApp पर शेयर करें!', text: 'अब आपका bill PDF डाउनलोड करने या WhatsApp पर शेयर करने के लिए तैयार है।', durationHintSec: 5 }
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
        await humanTap(page, stepTab, 800);
      }
    }
    await captureCheckpoint(page, checkpoints, 'step-1-customer');
    await humanTap(page, '[data-testid="step-recent-cust-ret-demo-02"]', 1000);

    await showCaption(page, cues[1].caption);
    await humanTap(page, '[data-testid="step-add-sku-demo-01"]', 700);
    await humanTap(page, '[data-testid="step-unit-chip-sku-demo-01-BOX"]', 800);
    await captureCheckpoint(page, checkpoints, 'step-2-items');
    await humanTap(page, '[data-testid="step-goto-review-btn"]', 1000);

    await showCaption(page, cues[2].caption);
    await humanTap(page, '[data-testid="step-paymode-UPI"]', 800);
    await captureCheckpoint(page, checkpoints, 'step-3-review');
    await humanTap(page, '[data-testid="step-save-bill-btn"]', 1200);

    // Step 4: Show Save & Share screen (STOP before clicking WhatsApp send!)
    await showCaption(page, cues[3].caption);
    await page.locator('[data-testid="step4-whatsapp-pdf-btn"]').waitFor({ state: 'visible', timeout: 8000 });
    await captureCheckpoint(page, checkpoints, 'step-4-share-ready');
    await humanPause(page, 1600);
  }
};
