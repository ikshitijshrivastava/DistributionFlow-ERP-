import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '18',
  slug: 'rf-stock-mini-count',
  product: 'RETAILFLOW',
  title: {
    EN: "2-Minute Stock Mini-Count & 1-Tap Reorder",
    HI: "2-मिनट स्टॉक मिनी-काउंट और 1-टैप रीऑर्डर"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Stock"],
    HI: ["DEMO – sample data", "Stock"]
  },
  cues: {
    EN: [
      { caption: "Count 10 priority items in two minutes every morning.", text: "Keep stock accurate with a fast two-minute mini-count of ten top items.", durationHintSec: 6 },
      { caption: "Record variance reasons with Owner self-approval.", text: "Pick a clear variance reason and self-approve adjustments as Shop Owner.", durationHintSec: 5 },
      { caption: "Track ageing buckets, near-expiry, and missed sales.", text: "Spot 90-day dead stock, near-expiry batches, and items customers asked for.", durationHintSec: 6 },
      { caption: "Generate supplier orders and send via WhatsApp or PDF.", text: "Build supplier-wise reorder lists and share them on WhatsApp or PDF in one tap.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "हर सुबह 2 मिनट में 10 ज़रूरी आइटम गिनें।", text: "रोज़ सिर्फ़ 2 मिनट में 10 मुख्य आइटम गिनकर स्टॉक सटीक रखें।", durationHintSec: 6 },
      { caption: "अंतर का कारण दर्ज कर Owner स्वयं मंज़ूरी दें।", text: "अंतर का कारण चुनें और मालिक के रूप में स्टॉक अपडेट तुरंत मंज़ूर करें।", durationHintSec: 5 },
      { caption: "स्टॉक एजिंग, एक्सपायरी बकेट और मिस्ड सेल देखें।", text: "90+ दिन का डेड स्टॉक, एक्सपायरी बैच और न मिले आइटम एक स्क्रीन पर देखें।", durationHintSec: 6 },
      { caption: "सप्लायर ऑर्डर बनाएँ और WhatsApp या PDF भेजें।", text: "सप्लायर-अनुसार ऑर्डर लिस्ट तैयार कर 1-टैप में WhatsApp या PDF भेजें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-stock-mini-count-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-STOCK_CONTROL"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-STOCK_CONTROL"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-stock-mini-count-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-stock-mini-count-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-stock-mini-count-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
