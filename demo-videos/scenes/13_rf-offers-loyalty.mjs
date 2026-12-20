import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '13',
  slug: 'rf-offers-loyalty',
  product: 'RETAILFLOW',
  title: {
    EN: "Automatic Offers, Combos & Loyalty Points",
    HI: "ऑटोमैटिक ऑफ़र, कॉम्बो और लॉयल्टी पॉइंट्स"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Offers"],
    HI: ["DEMO – sample data", "Offers"]
  },
  cues: {
    EN: [
      { caption: "Create slab, combo, or happy-hour shop offers.", text: "Set up item discounts, combos, or happy-hour deals in seconds.", durationHintSec: 5 },
      { caption: "Track Shop vs Brand-funded offer budgets.", text: "Tag each offer as Shop, Distributor, or Brand funded for easy claims.", durationHintSec: 6 },
      { caption: "Margin Guard warns before below-cost discounts.", text: "Margin Guard alerts you if stacked discounts ever dip below purchase cost.", durationHintSec: 5 },
      { caption: "Loyalty points accrue only with customer consent.", text: "Reward regular shoppers with mobile-consent loyalty points and gift vouchers.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "आइटम छूट, कॉम्बो या हैप्पी-आवर ऑफ़र बनाएँ।", text: "आइटम छूट, कॉम्बो पैक या हैप्पी-आवर ऑफ़र कुछ सेकंड में सेट करें।", durationHintSec: 5 },
      { caption: "दुकान बनाम कंपनी द्वारा दिए खर्च को अलग ट्रैक करें।", text: "हर ऑफ़र का खर्च दुकान या ब्रांड के नाम से अलग ट्रैक होता है।", durationHintSec: 6 },
      { caption: "लागत से नीचे बिकने पर Margin Guard चेतावनी देता है।", text: "अगर छूट खरीद लागत से नीचे जाए, तो Margin Guard तुरंत सावधान करता है।", durationHintSec: 5 },
      { caption: "ग्राहक की सहमति से लॉयल्टी पॉइंट्स और वाउचर दें।", text: "नियमित ग्राहकों को मोबाइल सहमति के साथ लॉयल्टी पॉइंट्स और वाउचर दें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-offers-loyalty-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-OFFERS"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-OFFERS"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-offers-loyalty-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-offers-loyalty-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-offers-loyalty-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
