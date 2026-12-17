import {
  captureCheckpoint,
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
    EN: 'Day Close — Cash Tally & Daily Lock',
    HI: 'Day Close — Cash मिलान और दिन लॉक करें'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Day Close', 'Day Locked'],
    HI: ['DEMO – sample data', 'Day Close', 'Day Locked']
  },
  cues: {
    EN: [
      { caption: 'End of the business day? Open Day Close in one tap.', text: 'Closing the shop for the day? Open Day Close to reconcile everything in thirty seconds.', durationHintSec: 5 },
      { caption: 'See System Cash, UPI Total, Credit Given & Pending Exceptions.', text: 'Review System Cash, U P I total, credit given, and open exceptions on one screen.', durationHintSec: 6 },
      { caption: 'Match Cash in Hand and add a short Owner Closing Note.', text: 'Verify physical cash in the drawer and add a short owner closing note.', durationHintSec: 5 },
      { caption: 'Tap Lock Day — immutable daily record saved safely.', text: 'Tap Lock Day to seal today’s closing record permanently.', durationHintSec: 6 }
    ],
    HI: [
      { caption: 'दिन का काम खत्म? एक tap में Day Close खोलें।', text: 'शाम को दुकान बंद करते समय सिर्फ़ तीस सेकंड में पूरा हिसाब मिलाएँ।', durationHintSec: 5 },
      { caption: 'System Cash, UPI Total, उधार और Pending Exceptions एक साथ देखें।', text: 'एक ही स्क्रीन पर System Cash, UPI total, उधार और pending exceptions साफ़ दिखते हैं।', durationHintSec: 6 },
      { caption: 'गल्ले का Cash मिलाएँ और छोटा Owner Note लिखें।', text: 'हाथ में मौजूद cash चेक करें और अपना छोटा सा closing note लिख दें।', durationHintSec: 5 },
      { caption: 'Lock Day दबाएँ — आज का हिसाब हमेशा के लिए लॉक।', text: 'Lock Day दबाते ही आज की पूरी क्लोज़िंग हमेशा के लिए सुरक्षित लॉक हो जाती है।', durationHintSec: 6 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'dayClose', format.isPhone, 900);
    await page.locator('[data-testid="day-close-panel"]').waitFor({ state: 'visible', timeout: 8000 });

    await showCaption(page, cues[1].caption);
    const dateInput = page.locator('input[aria-label="Day Close Date"]');
    await dateInput.fill('2026-12-15');
    await humanPause(page, 1200);
    await captureCheckpoint(page, checkpoints, 'dayclose-summary');

    await showCaption(page, cues[2].caption);
    await humanType(page, 'input[aria-label="Owner Closing Note"]', 'Cash drawer tallied and verified', 25);
    await humanPause(page, 800);

    await showCaption(page, cues[3].caption);
    await humanTap(page, '[data-testid="lock-day-close-btn"]', 1200);
    await page.locator('[data-testid="dayclose-locked-banner"]').waitFor({ state: 'visible', timeout: 8000 });
    await captureCheckpoint(page, checkpoints, 'dayclose-locked');
    await humanPause(page, 1000);
  }
};
