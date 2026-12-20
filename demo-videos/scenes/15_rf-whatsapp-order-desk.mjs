import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '15',
  slug: 'rf-whatsapp-order-desk',
  product: 'RETAILFLOW',
  title: {
    EN: "WhatsApp Order Desk & Free Shareable Catalogue",
    HI: "WhatsApp ऑर्डर डेस्क और मुफ़्त कैटलॉग लिंक"
  },
  expectedText: {
    EN: ["DEMO – sample data", "WhatsApp"],
    HI: ["DEMO – sample data", "WhatsApp"]
  },
  cues: {
    EN: [
      { caption: "Paste or Android-share any WhatsApp grocery list.", text: "Paste a customer WhatsApp list like 2 kg cheeni and 1 packet atta.", durationHintSec: 6 },
      { caption: "Hindi and Hinglish aliases convert lines into cart items.", text: "Built-in Hindi aliases and remembered corrections fill the cart automatically.", durationHintSec: 6 },
      { caption: "Unmatched lines stay highlighted for 1-tap mapping.", text: "Any unfamiliar item highlights in amber — map it once and it remembers forever.", durationHintSec: 5 },
      { caption: "Share a free public catalogue link with zero private data.", text: "Publish selected shelf items on a free link so customers order straight on WhatsApp.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "WhatsApp ऑर्डर लिस्ट पेस्ट या शेयर करें।", text: "ग्राहक की WhatsApp लिस्ट जैसे 2 kg चीनी और 1 पैकेट आटा सीधे पेस्ट करें।", durationHintSec: 6 },
      { caption: "हिंदी और हिंग्लिश उपनाम अपने-आप आइटम पहचानते हैं।", text: "बिल्ट-इन हिंदी उपनाम और याद किए गए सुधार कार्ट अपने-आप भर देते हैं।", durationHintSec: 6 },
      { caption: "न मिलने वाली लाइनें अलग दिखती हैं — 1-टैप में जोड़ें।", text: "न मिलने वाला आइटम अलग रंग में दिखता है; एक बार मैप करें, आगे अपने-आप पहचानेगा।", durationHintSec: 5 },
      { caption: "बिना निजी डेटा के मुफ़्त कैटलॉग लिंक शेयर करें।", text: "सिर्फ़ चुने हुए आइटम का मुफ़्त कैटलॉग लिंक WhatsApp पर शेयर करें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-whatsapp-order-desk-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-ORDER_DESK"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-ORDER_DESK"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-whatsapp-order-desk-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-whatsapp-order-desk-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-whatsapp-order-desk-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
