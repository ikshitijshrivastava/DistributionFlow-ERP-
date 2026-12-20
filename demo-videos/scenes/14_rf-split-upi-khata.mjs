import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '14',
  slug: 'rf-split-upi-khata',
  product: 'RETAILFLOW',
  title: {
    EN: "Split Payments, Free UPI QR & Customer Credit",
    HI: "Split पेमेंट, मुफ़्त UPI QR और ग्राहक खाता"
  },
  expectedText: {
    EN: ["DEMO – sample data", "UPI", "Split"],
    HI: ["DEMO – sample data", "UPI", "Split"]
  },
  cues: {
    EN: [
      { caption: "Split any bill across Cash, UPI, Card, and Credit.", text: "Let customers pay part Cash, part UPI, and post the balance to Credit.", durationHintSec: 6 },
      { caption: "Show a free shop UPI QR or hosted pay link.", text: "Show a free UPI QR on screen or send a zero-fee payment link on WhatsApp.", durationHintSec: 6 },
      { caption: "UPI receipts stay unconfirmed until bank matched.", text: "Cashier-tapped UPI stays unconfirmed until matched with your bank statement.", durationHintSec: 5 },
      { caption: "See Who to Call Today and send 1-tap reminders.", text: "Check overdue customer balances and send polite 1-tap WhatsApp reminders.", durationHintSec: 4 }
    ],
    HI: [
      { caption: "बिल को Cash, UPI, Card और खाते में बाँटकर लें।", text: "एक ही बिल का भुगतान Cash, UPI, Card और ग्राहक खाते में आसानी से बाँटें।", durationHintSec: 6 },
      { caption: "मुफ़्त UPI QR दिखाएँ या पेमेंट लिंक भेजें।", text: "स्क्रीन पर मुफ़्त UPI QR दिखाएँ या WhatsApp पर पेमेंट लिंक भेजें।", durationHintSec: 6 },
      { caption: "बैंक मिलान तक UPI रसीद अनकन्फर्म्ड दिखती है।", text: "बैंक स्टेटमेंट से मिलान होने तक UPI पेमेंट अलग से चिह्नित रहता है।", durationHintSec: 5 },
      { caption: "आज किसे कॉल करें देखें और 1-टैप रिमाइंडर भेजें।", text: "बकाया सूची देखें और 1-टैप में WhatsApp रिमाइंडर भेजें।", durationHintSec: 4 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, {
      langCode,
      isPhone: format.isPhone,
      extraParams: { product: 'retailflow' }
    });
    await navigateToTab(page, 'retail', format.isPhone, 600);
    await showCaption(page, '');
    await humanPause(page, 250);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-split-upi-khata-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-PAYMENTS"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-PAYMENTS"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-split-upi-khata-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-split-upi-khata-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-split-upi-khata-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
