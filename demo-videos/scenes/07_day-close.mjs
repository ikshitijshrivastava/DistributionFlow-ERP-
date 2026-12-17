import {
  captureCheckpoint,
  humanHover,
  humanPause,
  humanTap,
  humanType,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '07',
  slug: 'day-close',
  title: {
    EN: 'Day Close — Cash Tally & Lock',
    HI: 'Day Close — Cash मिलान और दिन लॉक करें'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Day Close', 'Day Locked'],
    HI: ['DEMO – sample data', 'Day Close', 'Day Locked']
  },
  cues: {
    EN: [
      { caption: 'Closing the shop? Open Day Close in one tap.', text: 'Closing the shop? Open Day Close to tally everything fast.', durationHintSec: 4 },
      { caption: 'System Cash, UPI, Credit & Exceptions on one screen.', text: 'Check System Cash, UPI total, credit given, and open exceptions.', durationHintSec: 5 },
      { caption: 'Match Cash in Hand and add a short Owner Note.', text: 'Verify cash in the drawer and add a short owner note.', durationHintSec: 5 },
      { caption: 'Tap Lock Day — today’s record stays sealed safely.', text: 'Tap Lock Day to seal today’s closing record permanently.', durationHintSec: 4 }
    ],
    HI: [
      { caption: 'शाम की क्लोज़िंग? एक tap में Day Close खोलें।', text: 'दुकान बंद करते समय एक tap में Day Close खोलें।', durationHintSec: 4 },
      { caption: 'System Cash, UPI, उधार और Exceptions एक साथ देखें।', text: 'एक ही स्क्रीन पर System Cash, UPI और उधार साफ़ दिखते हैं।', durationHintSec: 5 },
      { caption: 'गल्ले का Cash मिलाएँ और Owner Note लिखें।', text: 'गल्ले का cash मिलाएँ और छोटा सा owner note लिख दें।', durationHintSec: 5 },
      { caption: 'Lock Day दबाएँ — आज का हिसाब हमेशा के लिए लॉक।', text: 'Lock Day दबाएँ — आज का पूरा हिसाब सुरक्षित लॉक।', durationHintSec: 4 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, isPhone: format.isPhone });
    await navigateToTab(page, 'dayClose', format.isPhone, 600);
    await page.locator('[data-testid="day-close-panel"]').waitFor({ state: 'visible', timeout: 8000 });
    const dateInput = page.locator('input[aria-label="Day Close Date"]');
    await dateInput.fill('2026-12-15');
    await showCaption(page, '');
    await humanPause(page, 250);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await humanHover(page, '[data-testid="dayclose-system-cash"]', 600);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await humanHover(page, '[data-testid="dayclose-upi-total"]', 550);
        await humanHover(page, '[data-testid="dayclose-credit-given"]', 550);
        await captureCheckpoint(page, checkpoints, 'dayclose-summary');
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await humanType(page, 'input[aria-label="Owner Closing Note"]', 'Cash drawer tallied and verified', 35);
        await humanHover(page, '[data-testid="lock-day-close-btn"]', 400);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="lock-day-close-btn"]', 450);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await page.locator('[data-testid="dayclose-locked-banner"]').waitFor({ state: 'visible', timeout: 8000 });
        await captureCheckpoint(page, checkpoints, 'dayclose-locked');
        await humanHover(page, '[data-testid="dayclose-locked-banner"]', 700);
      }
    });
  }
};
