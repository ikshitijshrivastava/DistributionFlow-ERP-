import {
  captureCheckpoint,
  humanPause,
  humanTap,
  navigateToTab,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '05',
  slug: 'collections-cheques',
  title: {
    EN: 'Collections, Overdue Reminders & Cheque Register',
    HI: 'Payment वसूली और Cheque Register'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Cheque Register', 'CHQ-441021'],
    HI: ['DEMO – sample data', 'Cheque Register', 'CHQ-441021']
  },
  cues: {
    EN: [
      { caption: 'Track every rupee collected and every overdue party.', text: 'Open Collections to see overdue parties with one-tap WhatsApp payment reminders.', durationHintSec: 5 },
      { caption: 'Cheque Register tracks Post-Dated, Deposited, Cleared & Bounced.', text: 'Scroll to the Cheque Register to track Post-Dated, Deposited, Cleared, and Bounced cheques.', durationHintSec: 6 },
      { caption: 'Mark a Post-Dated cheque Deposited in one tap.', text: 'Filter Post-Dated cheques and mark them Deposited the day they go to your bank.', durationHintSec: 5 },
      { caption: 'Mark Deposited cheques Cleared — FIFO updates invoices automatically.', text: 'When a cheque clears, tap Mark Cleared to settle the oldest bills automatically.', durationHintSec: 6 }
    ],
    HI: [
      { caption: 'हर payment वसूली और overdue party एक ही स्क्रीन पर।', text: 'Collections खोलें — यहाँ बकाया parties और 1-tap WhatsApp रिमाइंडर एक साथ दिखते हैं।', durationHintSec: 5 },
      { caption: 'Cheque Register में Post-Dated, Deposited और Cleared cheque देखें।', text: 'नीचे Cheque Register में Post-Dated, Deposited, Cleared और Bounced सभी cheque रहते हैं।', durationHintSec: 6 },
      { caption: 'Post-Dated cheque को बैंक में जमा करते ही Deposited मार्क करें।', text: 'बैंक में जमा होते ही Post-Dated cheque को एक tap में Deposited मार्क करें।', durationHintSec: 5 },
      { caption: 'Cheque क्लियर होते ही Mark Cleared दबाएँ — पुराने bill अपने-आप एडजस्ट।', text: 'Cheque पास होते ही Mark Cleared दबाएँ। पुराने bill अपने-आप सेटल हो जाते हैं।', durationHintSec: 6 }
    ]
  },
  async run({ page, langCode, format, checkpoints }) {
    const cues = this.cues[langCode];
    await openDemoApp(page, { langCode, isPhone: format.isPhone });

    await showCaption(page, cues[0].caption);
    await navigateToTab(page, 'collections', format.isPhone, 1000);
    await captureCheckpoint(page, checkpoints, 'collections-top');

    await showCaption(page, cues[1].caption);
    const chqSection = page.locator('[data-testid="pending-cheques-section"]');
    await chqSection.waitFor({ state: 'visible', timeout: 8000 });
    await chqSection.scrollIntoViewIfNeeded();
    await humanPause(page, 1000);
    await captureCheckpoint(page, checkpoints, 'cheque-register-visible');

    await showCaption(page, cues[2].caption);
    await humanTap(page, '[data-testid="cheque-filter-POST_DATED"]', 800);
    await humanTap(page, '[data-testid="mark-cheque-deposited-pay-demo-chq-01"]', 1000);

    await showCaption(page, cues[3].caption);
    await humanTap(page, '[data-testid="cheque-filter-DEPOSITED"]', 800);
    await humanTap(page, '[data-testid="mark-cheque-cleared-pay-demo-chq-02"]', 1000);
    await humanTap(page, '[data-testid="cheque-filter-CLEARED"]', 1200);
    await captureCheckpoint(page, checkpoints, 'cheque-cleared');
  }
};
