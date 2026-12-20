import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '20',
  slug: 'rf-backup-hardening',
  product: 'RETAILFLOW',
  title: {
    EN: "Multi-Device Till Safety, Quota & Dry-Run Restore",
    HI: "मल्टी-डिवाइस Till सुरक्षा, कोटा और ड्राई-रन बैकअप"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Backup"],
    HI: ["DEMO – sample data", "Backup"]
  },
  cues: {
    EN: [
      { caption: "Each tablet registers as its own till with unique series.", text: "Run several tablets safely — each till gets a permanent unique bill series.", durationHintSec: 6 },
      { caption: "Monitor free Firestore reads and writes with 80% alerts.", text: "Track free daily cloud quota with clear warnings at 80 percent.", durationHintSec: 5 },
      { caption: "Crash recovery saves open carts and half-done day closes.", text: "Reloading mid-bill restores open carts and protects unsynced bills on logout.", durationHintSec: 6 },
      { caption: "Run a dry-run check before restoring any backup file.", text: "Download verified backups and preview a safe dry-run check before restoring.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "हर टैबलेट की अपनी अलग Till ID और बिल सीरीज़।", text: "कई टैबलेट सुरक्षित चलाएँ — हर Till की अपनी अनोखी बिल सीरीज़ रहती है।", durationHintSec: 6 },
      { caption: "80% चेतावनी के साथ मुफ़्त Firestore कोटा मॉनिटर करें।", text: "मुफ़्त डेली क्लाउड रीड और राइट कोटा 80% चेतावनी के साथ लाइव देखें।", durationHintSec: 5 },
      { caption: "अधूरे कार्ट और Day Close की ऑटो क्रैश रिकवरी।", text: "ऐप बंद होने पर अधूरा कार्ट वापस मिलता है और अनसिंक्ड बिल सुरक्षित रहते हैं।", durationHintSec: 6 },
      { caption: "रिस्टोर से पहले ड्राई-रन जाँच से 100% सुरक्षा।", text: "सत्यापित बैकअप डाउनलोड करें और रिस्टोर से पहले ड्राई-रन जाँच देखें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-backup-hardening-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-SAFETY_BACKUP"]'); if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-SAFETY_BACKUP"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-backup-hardening-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-backup-hardening-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-backup-hardening-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
