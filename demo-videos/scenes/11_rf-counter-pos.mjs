import {
  captureCheckpoint,
  humanPause,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '11',
  slug: 'rf-counter-pos',
  product: 'RETAILFLOW',
  title: {
    EN: "RetailFlow Counter POS: 5 Items in 15 Seconds",
    HI: "RetailFlow काउंटर POS: 15 सेकंड में 5 आइटम बिल"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Counter POS", "Save"],
    HI: ["DEMO – sample data", "Counter POS", "Save"]
  },
  cues: {
    EN: [
      { caption: "Tap Quick-Key tiles or scan a barcode.", text: "Bill walk-in shoppers fast with one-tap Quick-Key tiles or barcode scan.", durationHintSec: 5 },
      { caption: "Search in English or Hindi like sugar or soap.", text: "Search any kirana item in English or Hindi, and add it to the cart instantly.", durationHintSec: 6 },
      { caption: "GST and total update live with zero lag.", text: "MRP-inclusive GST and bill totals update live as you tap.", durationHintSec: 5 },
      { caption: "Save offline first — thermal print or WhatsApp receipt.", text: "Save even without internet, then print a 58mm slip or share on WhatsApp.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "Quick-Key टाइल्स टैप करें या barcode स्कैन करें।", text: "वॉक-इन ग्राहकों का bill सिर्फ़ एक टैप में Quick-Key या barcode स्कैन से तैयार करें।", durationHintSec: 5 },
      { caption: "English या हिंदी में चीनी, आटा या soap खोजें।", text: "English या हिंदी में कोई भी किराना आइटम तुरंत खोजें और कार्ट में जोड़ें।", durationHintSec: 6 },
      { caption: "GST और कुल राशि तुरंत अपने-आप जुड़ती है।", text: "MRP के साथ GST और कुल बिल राशि हर टैप पर तुरंत अपडेट होती है।", durationHintSec: 5 },
      { caption: "बिना इंटरनेट सेव करें — प्रिंट या WhatsApp रसीद भेजें।", text: "इंटरनेट न होने पर भी बिल सेव होता है, फिर प्रिंट करें या WhatsApp पर भेजें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-counter-pos-step-1');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-counter-pos-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-counter-pos-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-counter-pos-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
