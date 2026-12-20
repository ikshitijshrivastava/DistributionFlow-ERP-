import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '16',
  slug: 'rf-home-delivery-cod',
  product: 'RETAILFLOW',
  title: {
    EN: "Home Delivery Phone View & Cash Handover",
    HI: "होम डिलीवरी फ़ोन व्यू और कैश हैंडओवर"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Delivery"],
    HI: ["DEMO – sample data", "Delivery"]
  },
  cues: {
    EN: [
      { caption: "Set area delivery charges, time slots, and min order.", text: "Configure area charges, free-delivery limits, and time slots in one place.", durationHintSec: 5 },
      { caption: "Delivery boys get ordered stops with Call and Map links.", text: "Your delivery staff see ordered stops with one-tap Call and Google Maps.", durationHintSec: 6 },
      { caption: "Record partial returns, Cash or UPI, and customer signature.", text: "Handle rejected items at the doorstep and capture digital signature proof.", durationHintSec: 6 },
      { caption: "Clear each delivery boy's cash balance at shop handover.", text: "Running COD cash clears to zero at handover and posts straight to accounts.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "इलाक़े का डिलीवरी शुल्क, टाइम स्लॉट और न्यूनतम ऑर्डर तय करें।", text: "इलाक़े अनुसार डिलीवरी शुल्क और टाइम स्लॉट आसानी से सेट करें।", durationHintSec: 5 },
      { caption: "डिलीवरी बॉय को कॉल और मैप लिंक के साथ क्रमबद्ध सूची मिलती है।", text: "डिलीवरी स्टाफ़ को हर स्टॉप पर 1-टैप कॉल और Google Maps लिंक मिलता है।", durationHintSec: 6 },
      { caption: "आंशिक वापसी, Cash या UPI और डिजिटल साइन दर्ज करें।", text: "दरवाज़े पर वापस आइटम घटाएँ, पेमेंट लें और ग्राहक के डिजिटल साइन सेव करें।", durationHintSec: 6 },
      { caption: "दुकान पर हैंडओवर करते ही कैश बैलेंस शून्य होता है।", text: "डिलीवरी बॉय का रनिंग कैश बैलेंस हैंडओवर पर क्लियर होकर खाते में जुड़ता है।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-home-delivery-cod-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-HOME_DELIVERY"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-HOME_DELIVERY"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-home-delivery-cod-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-home-delivery-cod-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-home-delivery-cod-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
