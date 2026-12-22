import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '11',
  slug: 'rf-counter-pos',
  product: 'RETAILFLOW',
  title: {
    EN: "Clean RetailFlow Counter: 30 Picture Tiles & More Menu",
    HI: "साफ़ RetailFlow काउंटर: 30 फोटो टाइल्स और More मेनू"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Counter POS", "More"],
    HI: ["DEMO – sample data", "Counter POS", "More"]
  },
  cues: {
    EN: [
      { caption: "Opens clean with only Scan, 30 Picture Tiles, Cart, Pay & More.", text: "RetailFlow opens clean with only Scan, thirty picture tiles, Cart, Pay, and a single More menu.", durationHintSec: 6 },
      { caption: "Tap top-30 item picture tiles or scan any barcode.", text: "Tap your thirty most-used item picture tiles or scan a barcode to fill the cart fast.", durationHintSec: 5 },
      { caption: "Discount, Customer, Hold, Offers & Returns stay inside More.", text: "Extra tools like Discount, Customer, Hold, Offers, and Returns stay neatly behind the More button.", durationHintSec: 6 },
      { caption: "Save Cash or UPI offline first — print or share on WhatsApp.", text: "Save even without internet, then print a receipt or share it on WhatsApp.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "खुलते ही सिर्फ़ Scan, 30 फोटो टाइल्स, कार्ट, Pay और More दिखते हैं।", text: "RetailFlow खुलते ही सिर्फ़ Scan, 30 फोटो टाइल्स, कार्ट, Pay और More बटन दिखते हैं।", durationHintSec: 6 },
      { caption: "30 मुख्य आइटम फोटो टाइल दबाएँ या barcode स्कैन करें।", text: "सबसे ज़्यादा बिकने वाले 30 आइटम की फोटो टाइल दबाएँ या barcode स्कैन करें।", durationHintSec: 5 },
      { caption: "छूट, ग्राहक, Hold, ऑफ़र और वापसी More बटन के अंदर हैं।", text: "छूट, ग्राहक, Hold, ऑफ़र और वापसी जैसे अतिरिक्त विकल्प More के अंदर साफ़ रहते हैं।", durationHintSec: 6 },
      { caption: "ऑफ़लाइन Cash या UPI बिल सेव करें और WhatsApp रसीद भेजें।", text: "बिना इंटरनेट बिल सेव करें, फिर प्रिंट निकालें या WhatsApp पर रसीद भेजें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-clean-counter-step-1');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        const tile = page.locator('[data-testid^="retail-quick-key-"]').first();
        if (await tile.isVisible().catch(() => false)) await humanTap(page, tile, 400);
        await captureCheckpoint(page, checkpoints, 'rf-picture-tiles-step-2');
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        const moreBtn = page.locator('[data-testid="retail-counter-more-btn"]');
        if (await moreBtn.isVisible().catch(() => false)) await humanTap(page, moreBtn, 450);
        await captureCheckpoint(page, checkpoints, 'rf-more-drawer-step-3');
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-save-offline-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
