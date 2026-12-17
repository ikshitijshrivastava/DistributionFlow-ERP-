import {
  captureCheckpoint,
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
    EN: 'Offline Field Order Booking & Auto-Sync',
    HI: 'Offline Order बुकिंग और Auto-Sync'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Offline', 'Synced'],
    HI: ['DEMO – sample data', 'Offline', 'Synced']
  },
  cues: {
    EN: [
      { caption: 'No mobile signal on the market route? Field orders never stop.', text: 'No internet signal on the beat route? Field order booking never stops.', durationHintSec: 5 },
      { caption: 'Even when Offline, orders save safely on the device.', text: 'Switch to Offline mode and book a retailer order. It saves safely on the device with a unique I D.', durationHintSec: 6 },
      { caption: 'Zero duplicates — pending count stays clearly visible.', text: 'Every queued order shows Pending Sync so nothing is lost or double-booked.', durationHintSec: 5 },
      { caption: 'Back Online: orders sync automatically with live stock check!', text: 'As soon as signal returns, orders sync automatically with a live stock check.', durationHintSec: 6 }
    ],
    HI: [
      { caption: 'मार्केट में नेटवर्क नहीं है? फिर भी Field Order नहीं रुकता।', text: 'मार्केट रूट पर नेटवर्क नहीं है? फिर भी order बुकिंग बिल्कुल नहीं रुकती।', durationHintSec: 5 },
      { caption: 'Offline होने पर भी order सीधा फोन में सेव हो जाता है।', text: 'Offline में भी retailer का order बुक करें — यह सुरक्षित ID के साथ फोन में सेव रहता है।', durationHintSec: 6 },
      { caption: 'कोई duplicate नहीं — हर order का status साफ़ दिखता है।', text: 'हर order के आगे Pending Sync दिखता है, ताकि कोई भी entry खोए नहीं।', durationHintSec: 5 },
      { caption: 'ऑनलाइन आते ही अपने-आप Sync और live stock चेक!', text: 'नेटवर्क वापस आते ही order अपने-आप sync होकर live stock से मिलान कर लेता है।', durationHintSec: 6 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, {
      langCode,
      isPhone: format.isPhone,
      extraParams: { testOffline: '1' }
    });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'sfa', format.isPhone, 1000);
    await captureCheckpoint(page, checkpoints, 'sfa-open');

    await showCaption(page, cues[1].caption);
    await humanTap(page, '[data-testid="sfa-force-offline-checkbox"]', 900);
    await captureCheckpoint(page, checkpoints, 'offline-enabled');
    await humanTap(page, '[data-testid="sfa-capture-offline-order-btn"]', 1200);

    await showCaption(page, cues[2].caption);
    await captureCheckpoint(page, checkpoints, 'order-queued-offline');
    await humanPause(page, 1000);

    await showCaption(page, cues[3].caption);
    await humanTap(page, '[data-testid="sfa-force-offline-checkbox"]', 1200);
    const syncBtn = page.locator('[data-testid="sfa-sync-now-btn"]').first();
    if (await syncBtn.isVisible().catch(() => false)) {
      await humanTap(page, syncBtn, 1000);
    }
    await captureCheckpoint(page, checkpoints, 'order-synced');
    await humanPause(page, 1000);
  }
};
