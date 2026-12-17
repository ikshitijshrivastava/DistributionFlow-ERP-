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
  id: '10',
  slug: 'backup-undo-safety',
  title: {
    EN: 'Local Backup, 10-Min Undo & Data Safety',
    HI: '1-Tap Backup, 10-Min Undo और Data Safety'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Backup', 'Quick Mart Express'],
    HI: ['DEMO – sample data', 'Backup', 'Quick Mart Express']
  },
  cues: {
    EN: [
      { caption: 'Your records always stay yours — open Backup & Plans.', text: 'Your business records always belong to you. Open Backup and Plans.', durationHintSec: 4 },
      { caption: 'One tap saves a JSON or CSV backup to Downloads.', text: 'Tap Download CSV or JSON to save a backup straight to Downloads.', durationHintSec: 5 },
      { caption: 'Deleted a party by mistake? 10-min Undo keeps it safe.', text: 'Deleted a party by mistake? It stays recoverable for ten minutes.', durationHintSec: 5 },
      { caption: 'Tap Undo — restored cleanly with zero data loss.', text: 'Tap Undo to restore it cleanly. Complete peace of mind.', durationHintSec: 4 }
    ],
    HI: [
      { caption: 'आपका business data हमेशा आपके हाथ में रहता है।', text: 'आपके business का data हमेशा आपके हाथ में रहता है।', durationHintSec: 4 },
      { caption: 'एक tap में JSON या CSV backup सीधा Downloads में सेव करें।', text: 'एक tap में JSON या CSV backup सीधा Downloads में सेव करें।', durationHintSec: 5 },
      { caption: 'गलती से party delete हो गई? 10 मिनट का Undo तैयार है।', text: 'गलती से party delete हो जाए, तो दस मिनट तक Undo रहता है।', durationHintSec: 5 },
      { caption: 'Undo दबाएँ — पूरा डेटा सुरक्षित वापस।', text: 'Undo दबाएँ और पूरा रिकॉर्ड तुरंत वापस। पूरी data safety।', durationHintSec: 4 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, isPhone: format.isPhone });
    await navigateToTab(page, 'saas', format.isPhone, 600);
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'backup-screen');
        await humanHover(page, '[data-testid="backup-download-json-btn"]', 600);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        const dlPromise = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
        await humanTap(page, '[data-testid="backup-download-csv-btn"]', 650);
        await dlPromise;
        await captureCheckpoint(page, checkpoints, 'backup-downloaded');
      },
      onComplete: async () => {
        await navigateToTab(page, 'masters', format.isPhone, 450);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await humanTap(page, '[data-testid="delete-retailer-ret-demo-15"]', 650);
        await page.locator('[data-testid="masters-recent-deletions-card"]').waitFor({ state: 'visible', timeout: 8000 });
        await captureCheckpoint(page, checkpoints, 'undo-card-visible');
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await humanTap(page, '[data-testid^="masters-undo-"]', 750);
        await captureCheckpoint(page, checkpoints, 'restored-cleanly');
      }
    });
  }
};
