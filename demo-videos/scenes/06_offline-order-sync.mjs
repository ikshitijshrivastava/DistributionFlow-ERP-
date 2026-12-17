import {
  captureCheckpoint,
  humanHover,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '06',
  slug: 'offline-order-sync',
  title: {
    EN: 'Offline Field Order & Auto-Sync',
    HI: 'Offline Order बुकिंग और Auto-Sync'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Offline', 'Synced'],
    HI: ['DEMO – sample data', 'Offline', 'Synced']
  },
  cues: {
    EN: [
      { caption: 'No mobile signal on the route? Orders never stop.', text: 'No mobile signal on the route? Field orders never stop.', durationHintSec: 4 },
      { caption: 'Offline orders save safely right on the device.', text: 'Switch Offline and book an order. It saves safely with a unique ID.', durationHintSec: 5 },
      { caption: 'Zero duplicates — Pending Sync stays clearly visible.', text: 'Every queued order shows Pending Sync so nothing gets lost.', durationHintSec: 5 },
      { caption: 'Back Online: auto-sync checks live stock right away.', text: 'When signal returns, orders sync automatically with a live stock check.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'मार्केट में नेटवर्क नहीं? फिर भी order नहीं रुकता।', text: 'नेटवर्क नहीं है, फिर भी field order बुकिंग नहीं रुकती।', durationHintSec: 4 },
      { caption: 'Offline में भी order सीधा फोन में सेव रहता है।', text: 'Offline में order बुक करें — यह सुरक्षित ID के साथ सेव रहता है।', durationHintSec: 5 },
      { caption: 'कोई duplicate नहीं — Pending Sync साफ़ दिखता है।', text: 'हर order के आगे Pending Sync दिखता है, कुछ नहीं खोता।', durationHintSec: 5 },
      { caption: 'ऑनलाइन आते ही अपने-आप Sync और live stock चेक।', text: 'नेटवर्क आते ही order अपने-आप sync होकर live stock से मिलता है।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, {
      langCode,
      isPhone: format.isPhone,
      extraParams: { testOffline: '1' }
    });
    await navigateToTab(page, 'sfa', format.isPhone, 600);
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'sfa-open');
        await humanHover(page, '[data-testid="sfa-force-offline-checkbox"]', 550);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="sfa-force-offline-checkbox"]', 400);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'offline-enabled');
        await humanHover(page, '[data-testid="sfa-capture-offline-order-btn"]', 450);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="sfa-capture-offline-order-btn"]', 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'order-queued-offline');
        await humanHover(page, '[data-testid="network-status-badge"]', 600);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="sfa-force-offline-checkbox"]', 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        const syncBtn = page.locator('[data-testid="sfa-sync-now-btn"]').first();
        if (await syncBtn.isVisible().catch(() => false)) {
          await humanTap(page, syncBtn, 600);
        }
        await captureCheckpoint(page, checkpoints, 'order-synced');
        await humanHover(page, '[data-testid="network-status-badge"]', 500);
      }
    });
  }
};
