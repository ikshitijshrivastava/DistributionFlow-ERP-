import {
  captureCheckpoint,
  humanPause,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '12',
  slug: 'rf-loose-mrp-guard',
  product: 'RETAILFLOW',
  title: {
    EN: "Loose Weighed Items & Printed MRP Guard",
    HI: "खुले तौल वाले आइटम और Printed MRP सुरक्षा"
  },
  expectedText: {
    EN: ["DEMO – sample data", "MRP", "Counter POS"],
    HI: ["DEMO – sample data", "MRP", "Counter POS"]
  },
  cues: {
    EN: [
      { caption: "Tap a loose item like sugar or toor dal.", text: "Selling loose staples? Tap sugar or dal to open the quick weight helper.", durationHintSec: 5 },
      { caption: "Type weight in grams or rupees — rate calculates live.", text: "Type 500 grams or 50 rupees and the exact price calculates immediately.", durationHintSec: 6 },
      { caption: "Printed MRP Guard blocks accidental overcharging.", text: "For packed items, Printed MRP Guard protects customers from accidental overcharging.", durationHintSec: 6 },
      { caption: "Override only with a recorded audit reason.", text: "Special overrides need a recorded reason so every rupee stays audited.", durationHintSec: 4 }
    ],
    HI: [
      { caption: "चीनी या तूर दाल जैसे खुले आइटम टैप करें।", text: "खुला सामान बेचने के लिए चीनी या दाल टैप करके तौल विंडो खोलें।", durationHintSec: 5 },
      { caption: "ग्राम या रुपये डालें — सही दाम तुरंत निकलता है।", text: "500 ग्राम या 50 रुपये लिखें, सटीक वजन और राशि तुरंत आ जाती है।", durationHintSec: 6 },
      { caption: "Printed MRP सुरक्षा ज़्यादा दाम लगने से रोकती है।", text: "पैक्ड सामान पर Printed MRP सुरक्षा गलती से ज़्यादा दाम लगने नहीं देती।", durationHintSec: 6 },
      { caption: "ओवरराइड के लिए कारण लिखना ज़रूरी है।", text: "किसी भी बदलाव का कारण ऑडिट लॉग में सुरक्षित दर्ज होता है।", durationHintSec: 4 }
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
        await captureCheckpoint(page, checkpoints, 'rf-loose-mrp-guard-step-1');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-loose-mrp-guard-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-loose-mrp-guard-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-loose-mrp-guard-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
