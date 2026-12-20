import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '19',
  slug: 'rf-day-close-bank-recon',
  product: 'RETAILFLOW',
  title: {
    EN: "Day Close Count & Free Bank Reconciliation",
    HI: "Day Close गिनती और मुफ़्त बैंक मिलान"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Day Close"],
    HI: ["DEMO – sample data", "Day Close"]
  },
  cues: {
    EN: [
      { caption: "Count notes and coins against exact expected cash.", text: "Type note counts and compare live against expected drawer cash.", durationHintSec: 5 },
      { caption: "Verify Soundbox UPI and Card slips against POS.", text: "Check your UPI Soundbox and EDC card slip totals right alongside POS records.", durationHintSec: 6 },
      { caption: "Lock the day and send a WhatsApp summary to the owner.", text: "Lock Day Close with one tap and send the daily summary on WhatsApp.", durationHintSec: 5 },
      { caption: "Import CSV, Excel, or PDF bank statements to reconcile.", text: "Match UPI, card settlements, and supplier payments in 30-day learning mode.", durationHintSec: 6 }
    ],
    HI: [
      { caption: "नोट और सिक्के गिनकर अपेक्षित कैश से मिलान करें।", text: "नोट व सिक्के की संख्या डालें और अपेक्षित कैश से तुरंत मिलान देखें।", durationHintSec: 5 },
      { caption: "Soundbox UPI और Card स्लिप की POS से तुलना करें।", text: "UPI Soundbox और कार्ड स्लिप का टोटल POS रिकॉर्ड से सीधे मिलाएँ।", durationHintSec: 6 },
      { caption: "दिन लॉक करें और मालिक को WhatsApp सारांश भेजें।", text: "Day Close लॉक करें और दिन का पूरा सारांश WhatsApp पर भेजें।", durationHintSec: 5 },
      { caption: "CSV, Excel या PDF बैंक स्टेटमेंट से मिलान करें।", text: "30-दिन लर्निंग मोड में UPI, कार्ड सेटलमेंट और सप्लायर भुगतान मिलाएँ।", durationHintSec: 6 }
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
        await captureCheckpoint(page, checkpoints, 'rf-day-close-bank-recon-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-DAY_CLOSE"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-DAY_CLOSE"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-day-close-bank-recon-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-day-close-bank-recon-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-day-close-bank-recon-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
