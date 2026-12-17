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
  id: '01',
  slug: 'phone-billing',
  title: {
    EN: '3-Step Billing & WhatsApp Share',
    HI: '3-Step GST Bill और WhatsApp शेयर'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Annapurna Kirana Stores', 'Share WhatsApp'],
    HI: ['DEMO – sample data', 'Annapurna Kirana Stores', 'Share WhatsApp']
  },
  cues: {
    EN: [
      { caption: 'Step 1: Pick your customer in one tap.', text: 'Making a GST bill takes three easy steps. First, pick your customer.', durationHintSec: 5 },
      { caption: 'Step 2: Add items & pick Box or Pcs — saved rate fills in.', text: 'Second, add your item and choose Box or Pcs. Your saved party rate fills in.', durationHintSec: 6 },
      { caption: 'Step 3: Review GST, choose UPI, and save.', text: 'Third, check the GST total, choose UPI, and save the bill.', durationHintSec: 5 },
      { caption: 'Done! Download PDF or share on WhatsApp.', text: 'Done! Download the PDF, or share it straight on WhatsApp.', durationHintSec: 4 }
    ],
    HI: [
      { caption: 'Step 1: एक tap में अपना customer चुनें।', text: 'GST bill बनाना सिर्फ़ तीन आसान steps का काम है। पहले customer चुनें।', durationHintSec: 5 },
      { caption: 'Step 2: Item जोड़ें, Box या Pcs चुनें — rate अपने-आप आता है।', text: 'अब item जोड़ें और Box या Pcs चुनें। Saved rate अपने-आप भर जाता है।', durationHintSec: 6 },
      { caption: 'Step 3: GST total देखें, UPI चुनें और bill save करें।', text: 'फिर GST total देखें, UPI चुनें और bill save कर दें।', durationHintSec: 5 },
      { caption: 'PDF डाउनलोड करें या WhatsApp पर शेयर करें!', text: 'Bill तैयार है। PDF डाउनलोड करें या WhatsApp पर शेयर करें।', durationHintSec: 4 }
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

    // Cue 0: Stay on Step 1 while narrating; hover customer -> click right at end of cue to enter Step 2!
    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'step-1-customer');
        await humanHover(page, '[data-testid="step-walkin-card"]', 450);
        await humanHover(page, '[data-testid="step-recent-cust-ret-demo-02"]', 500);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="step-recent-cust-ret-demo-02"]', 350);
      }
    });

    // Cue 1: Now on Step 2! Add item + switch Box unit during narration -> click Next: Review at end of cue!
    await cueCtrl.runCue(1, {
      during: async () => {
        await page.locator('[data-testid="step-billing-step-2"]').waitFor({ state: 'visible', timeout: 8000 });
        await humanTap(page, '[data-testid="step-add-sku-demo-01"]', 550);
        await humanTap(page, '[data-testid="step-unit-chip-sku-demo-01-BOX"]', 650);
        await captureCheckpoint(page, checkpoints, 'step-2-items');
        await humanHover(page, '[data-testid="step-goto-review-btn"]', 350);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="step-goto-review-btn"]', 350);
      }
    });

    // Cue 2: Now on Step 3! Select UPI during narration -> click Save right at end of cue!
    await cueCtrl.runCue(2, {
      during: async () => {
        await page.locator('[data-testid="step-billing-step-3"]').waitFor({ state: 'visible', timeout: 8000 });
        await humanTap(page, '[data-testid="step-paymode-UPI"]', 600);
        await captureCheckpoint(page, checkpoints, 'step-3-review');
        await humanHover(page, '[data-testid="step-save-bill-btn"]', 350);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="step-save-bill-btn"]', 450);
      }
    });

    // Cue 3: Now on Step 4 (Saved!) — glide smoothly over Download PDF -> Share WhatsApp (stop before sending!)
    await cueCtrl.runCue(3, {
      during: async () => {
        await page.locator('[data-testid="step4-whatsapp-pdf-btn"]').waitFor({ state: 'visible', timeout: 8000 });
        await captureCheckpoint(page, checkpoints, 'step-4-share-ready');
        await humanHover(page, '[data-testid="step4-download-pdf-btn"]', 700);
        await humanHover(page, '[data-testid="step4-whatsapp-pdf-btn"]', 700);
      }
    });
  }
};
