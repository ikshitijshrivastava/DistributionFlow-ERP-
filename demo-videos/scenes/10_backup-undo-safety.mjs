import {
  captureCheckpoint,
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
    EN: 'One-Tap Local Backup, 10-Min Undo & Data Safety',
    HI: '1-Tap Local Backup, 10-Min Undo और Data Safety'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Backup', 'Quick Mart Express'],
    HI: ['DEMO – sample data', 'Backup', 'Quick Mart Express']
  },
  cues: {
    EN: [
      { caption: 'Your data always belongs to you — back up in JSON or CSV.', text: 'Your business records always belong to you. Open Backup and Plans anytime.', durationHintSec: 5 },
      { caption: 'Tap once to save a local backup straight to Downloads.', text: 'Tap Download C S V or J S O N to save a full local backup straight to Downloads.', durationHintSec: 5 },
      { caption: 'Deleted a customer by mistake? 10-minute Undo has your back.', text: 'Deleted a party by mistake? Every deletion stays safely recoverable for ten minutes.', durationHintSec: 6 },
      { caption: 'Tap Undo — restored cleanly with zero data loss!', text: 'Tap Undo to bring the record straight back. Total peace of mind.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'आपका पूरा business data हमेशा आपके हाथ में रहता है।', text: 'आपके business का सारा हिसाब हमेशा आपके हाथ में रहता है। Backup और Plans खोलें।', durationHintSec: 5 },
      { caption: 'एक tap में पूरा JSON या CSV backup सीधा Downloads में सेव करें।', text: 'एक tap में पूरा JSON या CSV backup सीधा अपने फोन के Downloads में सेव करें।', durationHintSec: 5 },
      { caption: 'गलती से कोई party delete हो गई? 10 मिनट का Undo तैयार है।', text: 'अगर गलती से कोई customer delete हो जाए, तो दस मिनट तक Undo उपलब्ध रहता है।', durationHintSec: 6 },
      { caption: 'Undo दबाएँ — पूरा डेटा बिना किसी नुकसान के वापस!', text: 'Undo दबाते ही पूरा रिकॉर्ड तुरंत वापस आ जाता है। पूरी data safety।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'saas', format.isPhone, 1000);
    await captureCheckpoint(page, checkpoints, 'backup-screen');

    await showCaption(page, cues[1].caption);
    const dlPromise = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    await humanTap(page, '[data-testid="backup-download-csv-btn"]', 1000);
    await dlPromise;
    await captureCheckpoint(page, checkpoints, 'backup-downloaded');

    await showCaption(page, cues[2].caption);
    await navigateToTab(page, 'masters', format.isPhone, 1000);
    await humanTap(page, '[data-testid="delete-retailer-ret-demo-15"]', 1200);
    await page.locator('[data-testid="masters-recent-deletions-card"]').waitFor({ state: 'visible', timeout: 8000 });
    await captureCheckpoint(page, checkpoints, 'undo-card-visible');

    await showCaption(page, cues[3].caption);
    await humanTap(page, '[data-testid^="masters-undo-"]', 1200);
    await captureCheckpoint(page, checkpoints, 'restored-cleanly');
    await humanPause(page, 900);
  }
};
