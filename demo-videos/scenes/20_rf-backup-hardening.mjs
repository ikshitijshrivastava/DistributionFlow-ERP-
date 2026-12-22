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
    EN: "Offline Ready Cache, Anonymous Feedback & WhatsApp Diagnostics",
    HI: "ऑफ़लाइन तैयारी, गोपनीय फ़ीडबैक और WhatsApp डायग्नोस्टिक्स"
  },
  expectedText: {
    EN: ["DEMO – sample data", "Backup"],
    HI: ["DEMO – sample data", "Backup"]
  },
  cues: {
    EN: [
      { caption: "Tap Prepare for offline once until the badge turns green.", text: "Tap Prepare for offline once while on Wi-Fi so billing keeps working even if internet stops.", durationHintSec: 6 },
      { caption: "Tap Feedback anytime to rate and share what confused you.", text: "Tap the Feedback button anytime to send a rating and note with zero personal data.", durationHintSec: 5 },
      { caption: "Tap Send diagnostics to share version, quota & errors on WhatsApp.", text: "Use Send diagnostics to share version, plan, cache status, quota, and recent errors on WhatsApp.", durationHintSec: 6 },
      { caption: "Download daily verified backups and test Dry-Run restore safely.", text: "Download your daily verified backup and run a safe dry-run check before restoring.", durationHintSec: 5 }
    ],
    HI: [
      { caption: "हरा बैज आने तक एक बार ऑफ़लाइन तैयार करें दबाएँ।", text: "Wi-Fi पर एक बार ऑफ़लाइन तैयार करें दबाएँ ताकि इंटरनेट बंद होने पर भी बिलिंग चलती रहे।", durationHintSec: 6 },
      { caption: "बिना निजी डेटा के कभी भी फ़ीडबैक बटन से सुझाव भेजें।", text: "फ़ीडबैक बटन दबाकर 1 से 5 रेटिंग और उलझन की बात बिना निजी डेटा के भेजें।", durationHintSec: 5 },
      { caption: "WhatsApp पर वर्ज़न, कोटा और 50 एरर तुरंत शेयर करें।", text: "डायग्नोस्टिक्स भेजें दबाकर वर्ज़न, प्लान, कैश, कोटा और पिछले एरर WhatsApp पर भेजें।", durationHintSec: 6 },
      { caption: "रोज़ सत्यापित बैकअप डाउनलोड करें और Dry-Run से जाँचें।", text: "दैनिक सत्यापित बैकअप सेव करें और रिस्टोर से पहले सुरक्षित Dry-Run जाँच देखें।", durationHintSec: 5 }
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
        await captureCheckpoint(page, checkpoints, 'rf-offline-ready-step-1');
        const tabBtn = page.locator('[data-testid="retailflow-tab-SAFETY_BACKUP"]');
        if (await tabBtn.isVisible().catch(() => false)) await humanTap(page, '[data-testid="retailflow-tab-SAFETY_BACKUP"]', 450);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-feedback-step-2');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-diagnostics-wa-step-3');
        await humanPause(page, 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'rf-dryrun-backup-step-4');
        await humanPause(page, 400);
      }
    });
  }
};
