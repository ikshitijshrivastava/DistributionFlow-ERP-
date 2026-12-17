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
  id: '05',
  slug: 'collections-cheques',
  title: {
    EN: 'Collections & Cheque Register',
    HI: 'Payment वसूली और Cheque Register'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Cheque Register', 'CHQ-441021'],
    HI: ['DEMO – sample data', 'Cheque Register', 'CHQ-441021']
  },
  cues: {
    EN: [
      { caption: 'See every overdue party with WhatsApp reminders.', text: 'Open Collections for overdue parties and one-tap WhatsApp reminders.', durationHintSec: 5 },
      { caption: 'Cheque Register tracks Post-Dated, Deposited & Cleared.', text: 'The Cheque Register tracks Post-Dated, Deposited, Cleared, and Bounced cheques.', durationHintSec: 5 },
      { caption: 'Mark Post-Dated cheques Deposited in one tap.', text: 'Filter Post-Dated cheques and mark them Deposited at the bank.', durationHintSec: 5 },
      { caption: 'Mark Deposited cheques Cleared — FIFO settles old bills.', text: 'Tap Mark Cleared to settle the oldest invoices automatically.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'बकाया parties और WhatsApp रिमाइंडर एक साथ देखें।', text: 'Collections खोलें — बकाया parties और WhatsApp रिमाइंडर एक साथ।', durationHintSec: 5 },
      { caption: 'Cheque Register में Post-Dated, Deposited और Cleared देखें।', text: 'नीचे Cheque Register में सभी cheque की स्थिति साफ़ दिखती है।', durationHintSec: 5 },
      { caption: 'Post-Dated cheque बैंक में जमा होते ही Deposited मार्क करें।', text: 'Post-Dated cheque को एक tap में Deposited मार्क करें।', durationHintSec: 5 },
      { caption: 'Cheque पास होते ही Mark Cleared — पुराने bill अपने-आप सेटल।', text: 'Mark Cleared दबाएँ और पुराने bill अपने-आप सेटल हों।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, isPhone: format.isPhone });
    await navigateToTab(page, 'collections', format.isPhone, 600);
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'collections-top');
        await humanHover(page, '[data-testid="overdue-whatsapp-reminders-card"]', 650);
      },
      onComplete: async () => {
        const chqSection = page.locator('[data-testid="pending-cheques-section"]');
        await chqSection.waitFor({ state: 'visible', timeout: 8000 });
        await chqSection.scrollIntoViewIfNeeded();
        await humanPause(page, 350);
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'cheque-register-visible');
        await humanHover(page, '[data-testid="cheque-filter-POST_DATED"]', 600);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="cheque-filter-POST_DATED"]', 400);
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await humanTap(page, '[data-testid="mark-cheque-deposited-pay-demo-chq-01"]', 600);
      },
      onComplete: async () => {
        await humanTap(page, '[data-testid="cheque-filter-DEPOSITED"]', 400);
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await humanTap(page, '[data-testid="mark-cheque-cleared-pay-demo-chq-02"]', 650);
        await humanTap(page, '[data-testid="cheque-filter-CLEARED"]', 550);
        await captureCheckpoint(page, checkpoints, 'cheque-cleared');
      }
    });
  }
};
