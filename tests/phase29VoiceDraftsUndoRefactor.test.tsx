import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { generateDocumentId, generateUuid } from '../src/lib/idGenerator';
import {
  extractTranscriptFromSpeechEvent,
  normalizeVoiceSearchTranscript,
  resolveVoiceLocale,
  SpeechRecognitionLike
} from '../src/lib/voiceSearchEngine';
import {
  clearDraft,
  formatDraftSavedTime,
  loadDraft,
  saveDraft
} from '../src/lib/draftPersistenceEngine';
import {
  buildWorkspaceCsvBackup,
  getWeeklyBackupReminder,
  recordLocalBackupCompleted,
  resetWeeklyBackupReminderStore,
  snoozeWeeklyBackupReminder
} from '../src/lib/localBackupEngine';
import {
  clearUndoDeletionStore,
  consumeUndoDeletion,
  formatUndoRemainingMinutes,
  getActiveUndoDeletions,
  recordUndoableDeletion,
  UNDO_DELETION_WINDOW_MS
} from '../src/lib/undoDeletionEngine';
import { buildEntitledNavigationGroups } from '../src/lib/appNavigationBuilder';
import { buildInvoiceDraftFromSalesOrder } from '../src/lib/invoiceWorkflowHelpers';
import { VoiceSearchButton } from '../src/components/VoiceSearchButton';
import { UndoDeletionToast } from '../src/components/UndoDeletionToast';
import { StepBillingWizard } from '../src/components/StepBillingWizard';
import { DashboardPanel } from '../src/components/DashboardPanel';
import { computeGstr3bSummary } from '../src/lib/payablesAndGstr3bEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS,
  DEMO_SALES_ORDERS
} from '../src/data/demoData';
import { UserProfile } from '../src/types/domain';

function makeOwner(): UserProfile {
  return {
    uid: 'u-owner-p29',
    email: 'owner@p29.in',
    displayName: 'Anand Owner',
    role: 'owner_accountant',
    tenantId: 'tenant-p29',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 29: Voice Search (HI/EN), Auto-Save Drafts, One-Tap Backup + Weekly Reminder, 10-Min Undo & Modular Refactor', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    resetWeeklyBackupReminderStore();
    clearUndoDeletionStore('tenant-p29');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('normalizes Hindi/English voice transcripts and captures speech via VoiceSearchButton using browser SpeechRecognition API', () => {
    expect(resolveVoiceLocale('en')).toBe('en-IN');
    expect(resolveVoiceLocale('hi')).toBe('hi-IN');
    expect(normalizeVoiceSearchTranscript('  search for FreshGlow soap. ')).toBe('FreshGlow soap');
    expect(normalizeVoiceSearchTranscript('खोजें लक्ष्मी किराना।')).toBe('लक्ष्मी किराना');
    expect(
      extractTranscriptFromSpeechEvent({ results: [{ 0: { transcript: 'FreshGlow.' } }] })
    ).toBe('FreshGlow');

    // Mock browser SpeechRecognition
    const startedLangs: string[] = [];
    class MockSpeechRecognition implements SpeechRecognitionLike {
      lang = 'en-IN';
      interimResults = false;
      maxAlternatives = 1;
      continuous = false;
      onresult: SpeechRecognitionLike['onresult'] = null;
      onerror: SpeechRecognitionLike['onerror'] = null;
      onend: SpeechRecognitionLike['onend'] = null;
      start() {
        startedLangs.push(this.lang);
        this.onresult?.({ results: [{ 0: { transcript: 'Lakshmi Kirana.' } }] });
        this.onend?.();
      }
      stop() {
        this.onend?.();
      }
    }
    window.SpeechRecognition = MockSpeechRecognition;

    const spokenResults: string[] = [];
    act(() => {
      root.render(
        <VoiceSearchButton
          lang="en"
          testId="test-voice-btn"
          onResult={(txt) => { spokenResults.push(txt); }}
        />
      );
    });

    // Toggle locale to Hindi (hi-IN) then tap mic!
    act(() => {
      (container.querySelector('[data-testid="test-voice-btn-locale"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="test-voice-btn-locale"]')?.textContent).toBe('HI');
    act(() => {
      (container.querySelector('[data-testid="test-voice-btn"]') as HTMLButtonElement).click();
    });
    expect(startedLangs).toEqual(['hi-IN']);
    expect(spokenResults).toEqual(['Lakshmi Kirana']);
  });

  it('auto-saves and restores bill & purchase drafts cleanly across unmounts (phone call / app switch simulation)', () => {
    const saved = saveDraft('tenant-p29', 'quick_purchase', { billNumber: 'QPB/99', lines: [{ id: '1' }] });
    expect(formatDraftSavedTime(saved.savedAt)).toBe('just now');
    const restored = loadDraft<{ billNumber: string; lines: Array<{ id: string }> }>('tenant-p29', 'quick_purchase');
    expect(restored?.data.billNumber).toBe('QPB/99');

    clearDraft('tenant-p29', 'quick_purchase');
    expect(loadDraft('tenant-p29', 'quick_purchase')).toBeNull();

    // Full StepBillingWizard unmount/remount test: add item -> unmount (phone call!) -> remount -> draft restored!
    const owner = makeOwner();
    act(() => {
      root.render(
        <StepBillingWizard
          user={owner}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={[]}
          invoices={[]}
          estimates={[]}
          onCompleteQuickSale={async () => null}
          onSaveEstimate={() => {}}
          onNotify={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector(`[data-testid="step-recent-cust-${DEMO_RETAILERS[0].id}"]`) as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector(`[data-testid="step-add-${DEMO_PRODUCTS[0].id}"]`) as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="step-billing-draft-banner"]')).not.toBeNull();

    // Unmount and remount cleanly -> resumes on Step 2 with saved cart intact!
    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    act(() => {
      root.render(
        <StepBillingWizard
          user={owner}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={[]}
          invoices={[]}
          estimates={[]}
          onCompleteQuickSale={async () => null}
          onSaveEstimate={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="step-billing-step-2"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="step-billing-draft-banner"]')).not.toBeNull();
  });

  it('builds CSV local backups, tracks 7-day weekly backup reminder + snooze, and renders Dashboard "Back up now" banner', () => {
    const csv = buildWorkspaceCsvBackup('tenant-p29', {
      retailers: DEMO_RETAILERS,
      invoices: DEMO_INVOICES
    });
    expect(csv).toContain('Tenant ID,Collection,Record ID');
    expect(csv).toContain('Sri Venkateshwara Super Mart');
    expect(csv).toContain('INV/26-27/001');

    expect(getWeeklyBackupReminder('tenant-p29', '2026-12-17').isDue).toBe(true);
    recordLocalBackupCompleted('tenant-p29', '2026-12-17');
    expect(getWeeklyBackupReminder('tenant-p29', '2026-12-17').isDue).toBe(false);
    expect(getWeeklyBackupReminder('tenant-p29', '2026-12-25').isDue).toBe(true);
    snoozeWeeklyBackupReminder('tenant-p29', 7, '2026-12-25');
    expect(getWeeklyBackupReminder('tenant-p29', '2026-12-26').isDue).toBe(false);

    resetWeeklyBackupReminderStore();
    const backupHits: string[] = [];
    act(() => {
      root.render(
        <DashboardPanel
          user={makeOwner()}
          lang="en"
          demoMode={false}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={DEMO_BRANCHES}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          purchaseOrders={[]}
          invoices={DEMO_INVOICES}
          creditNotes={[]}
          visits={[]}
          targets={[]}
          nearExpiry={[]}
          reorderList={[]}
          ageing={{ bucket0to30: 0, bucket31to60: 0, bucket61to90: 0, bucket90Plus: 0, totalOutstanding: 0 }}
          gstr3b={computeGstr3bSummary([], [], [], [])}
          totalBilled={0}
          totalCollected={0}
          onGoToTab={() => {}}
          onDownloadJsonBackup={() => { backupHits.push('JSON'); }}
          onDownloadCsvBackup={() => { backupHits.push('CSV'); }}
          onLoadSampleData={async () => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="dashboard-weekly-backup-reminder"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="dashboard-backup-json-btn"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="dashboard-backup-csv-btn"]') as HTMLButtonElement).click();
    });
    expect(backupHits).toEqual(['JSON', 'CSV']);
  });

  it('provides a 10-minute Undo buffer for deletions that expires after 10 minutes and restores cleanly via UndoDeletionToast', () => {
    const t0 = 1_700_000_000_000;
    const rec = recordUndoableDeletion({
      tenantId: 'tenant-p29',
      entityKind: 'retailer',
      entityId: DEMO_RETAILERS[0].id,
      label: DEMO_RETAILERS[0].name,
      payload: DEMO_RETAILERS[0] as unknown as Record<string, unknown>,
      deletedBy: 'Anand Owner',
      nowMs: t0
    });

    // Still active at 9 minutes; expired at 10m + 1s!
    expect(getActiveUndoDeletions('tenant-p29', t0 + 9 * 60 * 1000)).toHaveLength(1);
    expect(formatUndoRemainingMinutes(rec.expiresAtMs, t0 + 4 * 60 * 1000)).toBe('6 min left');
    expect(getActiveUndoDeletions('tenant-p29', t0 + UNDO_DELETION_WINDOW_MS + 1000)).toHaveLength(0);

    // Re-add and verify UndoDeletionToast triggers restore cleanly
    const rec2 = recordUndoableDeletion({
      tenantId: 'tenant-p29',
      entityKind: 'product',
      entityId: DEMO_PRODUCTS[0].id,
      label: DEMO_PRODUCTS[0].name,
      payload: DEMO_PRODUCTS[0] as unknown as Record<string, unknown>,
      deletedBy: 'Anand Owner'
    });
    const undoneIds: string[] = [];
    act(() => {
      root.render(
        <UndoDeletionToast
          latestEntry={rec2}
          totalActiveCount={1}
          onUndo={(id) => { undoneIds.push(id); }}
          onDismissToast={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="undo-deletion-btn"]') as HTMLButtonElement).click();
    });
    expect(undoneIds).toEqual([rec2.undoId]);

    const popped = consumeUndoDeletion('tenant-p29', rec2.undoId);
    expect(popped?.label).toBe(DEMO_PRODUCTS[0].name);
    expect(getActiveUndoDeletions('tenant-p29')).toHaveLength(0);
  });

  it('verifies crypto.randomUUID IDs, meaningful renamed engines, extracted App/Billing modules, and updated Android README', () => {
    const u1 = generateUuid();
    const u2 = generateUuid();
    expect(u1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(u1).not.toBe(u2);
    expect(generateDocumentId('inv')).toMatch(/^inv-[0-9a-f-]{36}$/i);

    // Extracted helpers work cleanly
    const nav = buildEntitledNavigationGroups({
      user: makeOwner(),
      lang: 'en',
      isSuperAdmin: false,
      currentTenantOrg: null
    });
    expect(nav.sidebarGroups).toHaveLength(6);
    expect(nav.allowedTabsSet.has('dayClose')).toBe(true);

    const draftRes = buildInvoiceDraftFromSalesOrder({
      order: DEMO_SALES_ORDERS[0],
      retailer: DEMO_RETAILERS[0],
      products: DEMO_PRODUCTS,
      schemes: [],
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      sellerBranch: DEMO_BRANCHES[0]
    });
    expect(draftRes.ok).toBe(true);

    // Verify all 5 phase-numbered engine files were replaced by meaningful engines with zero active imports left
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    const txSource = readFileSync(resolve(process.cwd(), 'src/lib/transactionEngine.ts'), 'utf-8');
    const dashSource = readFileSync(resolve(process.cwd(), 'src/components/DashboardPanel.tsx'), 'utf-8');
    const combinedActiveSources = `${appSource}
${txSource}
${dashSource}`;
    for (const oldStem of ['phase11Engine', 'phase12Engine', 'phase15Engine', 'phase16Engine', 'phase18Engine']) {
      expect(combinedActiveSources).not.toContain(`/${oldStem}`);
    }
    for (const newName of [
      'payablesAndGstr3bEngine.ts',
      'cashbookAndStockAuditEngine.ts',
      'grnAndFieldReconciliationEngine.ts',
      'stakeholderIsolationEngine.ts',
      'commercialGrowthEngine.ts'
    ]) {
      expect(existsSync(resolve(process.cwd(), 'src/lib', newName))).toBe(true);
    }

    // Verify extracted GstBillingPanel modals & updated README with Android guide exist
    expect(existsSync(resolve(process.cwd(), 'src/components/CreditNoteModal.tsx'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'src/components/InvoicePrintPreviewModal.tsx'))).toBe(true);
    const readme = readFileSync(resolve(process.cwd(), 'README.md'), 'utf-8');
    expect(readme).toContain('How to Deploy & Test on Android');
    expect(readme).toContain('Lenovo Tab P12');
    expect(readme).toContain('payablesAndGstr3bEngine.ts');
  });
});
