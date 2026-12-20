import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '17',
  slug: 'rf-purchase-scan-ocr',
  product: 'RETAILFLOW',
  title: {
    EN: "Quick Purchase Bill & Free On-Device Bill Scan",
    HI: "तेज़ खरीद बिल और मुफ़्त बिल स्कैन OCR"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Scan"],
    HI: ["DEMO – sample data", "Scan"]
  },
  cues: {
    EN: [
      { caption: "Upload a supplier bill photo, PDF, or e-Invoice QR.", text: "Snap a supplier bill photo, upload a PDF, or scan its e-Invoice QR first.", durationHintSec: 6 },
      { caption: "Free on-device OCR reads English and Hindi lines.", text: "On-device OCR extracts GSTIN with checksum, lines, tax, and grand total.", durationHintSec: 6 },
      { caption: "Review side-by-side — stays draft until you confirm.", text: "Check low-confidence fields beside the bill photo before tapping Confirm.", durationHintSec: 5 },
      { caption: "See rate changes, MRP alerts, and auto debit notes.", text: "Spot purchase rate jumps, suggested selling prices, and short-receipt debit notes.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "सप्लायर बिल की फोटो, PDF या e-Invoice QR चुनें।", text: "सप्लायर बिल की फोटो, PDF या e-Invoice QR से तुरंत बिल ड्राफ्ट बनाएँ।", durationHintSec: 6 },
      { caption: "मुफ़्त ऑन-डिवाइस OCR English और हिंदी बिल पढ़ता है।", text: "ऑन-डिवाइस OCR GSTIN चेकसम, आइटम, टैक्स और कुल राशि निकालता है।", durationHintSec: 6 },
      { caption: "फ़ोटो के साथ मिलान करें — आपके Confirm तक ड्राफ्ट रहता है।", text: "कम भरोसे वाले फ़ील्ड अलग दिखते हैं; जाँच करके Confirm दबाएँ।", durationHintSec: 5 },
      { caption: "रेट बदलाव, MRP सुझाव और शॉर्ट डेबिट नोट तुरंत देखें।", text: "नया रेट, सुझाया बिक्री दाम और कम सामान का डेबिट नोट अपने-आप बनता है।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-purchase-scan-ocr-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-SCAN_BILL"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-SCAN_BILL"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-purchase-scan-ocr-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-purchase-scan-ocr-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-purchase-scan-ocr-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
