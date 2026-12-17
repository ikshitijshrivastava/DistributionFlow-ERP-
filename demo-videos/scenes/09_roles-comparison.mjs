import {
  captureCheckpoint,
  humanHover,
  humanPause,
  humanTap,
  openDemoApp,
  showCaption
} from '../lib/browserHelpers.mjs';

export const scene = {
  id: '09',
  slug: 'roles-comparison',
  title: {
    EN: 'Roles — Owner, Sales Rep & Delivery User',
    HI: 'हर Role की अलग स्क्रीन — Owner, Sales Rep और Delivery'
  },
  expectedText: {
    EN: ['DEMO – sample data', 'Owner', 'Sales Rep', 'Delivery'],
    HI: ['DEMO – sample data', 'Owner', 'Sales Rep', 'Delivery']
  },
  cues: {
    EN: [
      { caption: 'Owner sees billing, GST, profit & full controls.', text: 'The Owner sees billing, GST, profit, and full controls.', durationHintSec: 4 },
      { caption: 'Sales Rep sees beat orders — purchase costs stay hidden.', text: 'Sales Reps see beat orders, while purchase costs stay hidden.', durationHintSec: 5 },
      { caption: 'Delivery User sees only assigned stops & POD cash.', text: 'Delivery staff see only assigned van stops and cash pickup.', durationHintSec: 5 },
      { caption: 'Locked at the database level — your margins stay private.', text: 'Role rules are locked inside the database so margins stay private.', durationHintSec: 5 }
    ],
    HI: [
      { caption: 'Owner को GST, Profit और पूरा control दिखता है।', text: 'Owner को पूरा GST, profit और control दिखता है।', durationHintSec: 4 },
      { caption: 'Sales Rep को सिर्फ़ Beat और Order — purchase rate छुपा।', text: 'Sales Rep को beat और orders दिखते हैं, purchase rate छुपा रहता है।', durationHintSec: 5 },
      { caption: 'Delivery staff को सिर्फ़ आज के stops और POD cash।', text: 'Delivery staff को केवल आज के van stops और cash वसूली दिखती है।', durationHintSec: 5 },
      { caption: 'Database से लॉक — आपका मुनाफा हमेशा सुरक्षित।', text: 'यह सुरक्षा database में लॉक है, ताकि आपका मुनाफा सुरक्षित रहे।', durationHintSec: 5 }
    ]
  },
  async run({ page, langCode, format, checkpoints, cueCtrl }) {
    await openDemoApp(page, { langCode, role: 'distributor_owner', isPhone: format.isPhone });
    await showCaption(page, '');
    await humanPause(page, 200);

    cueCtrl.markBodyStart();

    await cueCtrl.runCue(0, {
      during: async () => {
        await captureCheckpoint(page, checkpoints, 'role-owner');
        await humanHover(page, '[data-testid="dashboard-qa-billing"]', 650);
      },
      onComplete: async () => {
        await openDemoApp(page, { langCode, role: 'sales_rep', isPhone: format.isPhone });
      }
    });

    await cueCtrl.runCue(1, {
      during: async () => {
        if (format.isPhone) {
          await humanTap(page, '[data-testid="mobile-bottom-more-btn"]', 650);
          await captureCheckpoint(page, checkpoints, 'role-sales-rep');
          await humanTap(page, 'button[aria-label="Close All Screens Grid"]', 350);
        } else {
          await humanHover(page, '[data-testid="sidebar-nav-sfa"]', 650);
          await captureCheckpoint(page, checkpoints, 'role-sales-rep');
        }
      },
      onComplete: async () => {
        await openDemoApp(page, { langCode, role: 'delivery_exec', isPhone: format.isPhone });
      }
    });

    await cueCtrl.runCue(2, {
      during: async () => {
        await humanHover(page, '[data-testid="demo-sample-ribbon"]', 650);
        await captureCheckpoint(page, checkpoints, 'role-delivery');
      }
    });

    await cueCtrl.runCue(3, {
      during: async () => {
        await humanHover(page, '[data-testid="header-profile-btn"]', 700);
      }
    });
  }
};
