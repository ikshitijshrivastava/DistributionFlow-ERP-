import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyVisitToRetailer,
  BEAT_DAYS,
  buildDayEndAttendance,
  buildDayStartAttendance,
  buildLeaveAttendance,
  buildVisitLogRecord,
  calculateClaimAgeing,
  calculateMultiKpiTargetProgress,
  CLAIM_TYPES,
  DEMO_ATTENDANCE,
  DEMO_BEATS,
  DEMO_EXTENDED_CLAIMS,
  DEMO_MULTI_KPI_TARGETS,
  enqueueOfflineVisit,
  filterBeatsForView,
  loadOfflineVisitQueue,
  NO_ORDER_REASONS,
  OUTLET_CLASSES,
  reorderBeatRetailers,
  RETAILER_CHANNELS,
  saveOfflineVisitQueue,
  summarizeClaimsAgeing,
  VISIT_OUTCOMES
} from '../src/lib/fieldForceEngine';
import { buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import { t } from '../src/lib/i18n';
import {
  BeatRoutePlanCard,
  EnhancedVisitLogCard,
  FosAttendanceCard,
  MonthlyFosTargetsCard
} from '../src/components/FieldForceProductivityModules';
import { PrincipalClaimsModule } from '../src/components/PrincipalClaimsModule';
import { MasterCrudModals } from '../src/components/MasterCrudModals';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { BeatPlan, FieldVisit, FosAttendanceRecord, PrincipalClaim, Retailer, SalesTarget, UserProfile } from '../src/types/domain';

function makeUser(role: UserProfile['role']): UserProfile {
  return {
    uid: `u-${role}-p33`,
    email: `${role}@p33.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-p33',
    branchIds: ['br-demo-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 33: Field-Force Productivity Data (Beats, Visit Log, Multi-KPI Targets, Attendance, Retailer Fields & Extended Claims)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('supports Beat/Route plan ordering, day filtering, and FOS scoping cleanly', () => {
    expect(BEAT_DAYS).toHaveLength(7);
    const reorderedUp = reorderBeatRetailers(['r1', 'r2', 'r3'], 2, 'UP');
    expect(reorderedUp).toEqual(['r1', 'r3', 'r2']);
    const reorderedDown = reorderBeatRetailers(reorderedUp, 0, 'DOWN');
    expect(reorderedDown).toEqual(['r3', 'r1', 'r2']);

    const monBeats = filterBeatsForView(DEMO_BEATS, { dayOfWeek: 'MON' });
    expect(monBeats).toHaveLength(1);
    expect(monBeats[0].name).toBe('Indiranagar East Route');

    const repBeats = filterBeatsForView(DEMO_BEATS, { fosUid: 'demo-sales_rep', onlyAssigned: true });
    expect(repBeats).toHaveLength(2);
    expect(repBeats.every((b) => b.assignedFosUid === 'demo-sales_rep')).toBe(true);
  });

  it('logs visits with optional GPS (skip when off), all 5 outcomes, 5 no-order reasons, offline queue & retailer recency updates', () => {
    expect(VISIT_OUTCOMES.map((o) => o.code)).toEqual([
      'ORDER_TAKEN',
      'NO_ORDER',
      'PAYMENT_COLLECTED',
      'COMPLAINT',
      'NOT_VISITED'
    ]);
    expect(NO_ORDER_REASONS.map((r) => r.code)).toEqual([
      'STOCK_AVAILABLE',
      'OWES_PAYMENT',
      'SHOP_CLOSED',
      'COMPETITOR',
      'PRICE_ISSUE'
    ]);

    const demo = buildDeterministicDemoDataset();
    const baseRetailer = demo.retailers[14]; // Quick Mart Express (no lastOrderDate initially)

    // Offline NO_ORDER with GPS skipped
    const noOrderVisit = buildVisitLogRecord({
      retailer: baseRetailer,
      salespersonUid: 'demo-sales_rep',
      salespersonName: 'Karthik Sales Rep',
      outcome: 'NO_ORDER',
      noOrderReason: 'PRICE_ISSUE',
      gpsSkipped: true,
      date: '2026-12-18',
      checkInTime: '10:30',
      isOnline: false
    });
    expect(noOrderVisit.gpsSkipped).toBe(true);
    expect(noOrderVisit.offlineQueued).toBe(true);
    expect(noOrderVisit.noOrderReason).toBe('PRICE_ISSUE');

    // Offline queue persistence
    const q1 = enqueueOfflineVisit([], noOrderVisit);
    saveOfflineVisitQueue('tenant-p33', q1);
    expect(loadOfflineVisitQueue('tenant-p33')).toHaveLength(1);

    // Order Taken updates BOTH lastVisitDate and lastOrderDate on retailer
    const orderVisit = buildVisitLogRecord({
      retailer: baseRetailer,
      salespersonUid: 'demo-sales_rep',
      salespersonName: 'Karthik Sales Rep',
      outcome: 'ORDER_TAKEN',
      orderAmount: 8200,
      linesCount: 5,
      gpsSkipped: true,
      date: '2026-12-18',
      isOnline: true
    });
    const updatedRetailer = applyVisitToRetailer(baseRetailer, orderVisit);
    expect(updatedRetailer.lastVisitDate).toBe('2026-12-18');
    expect(updatedRetailer.lastOrderDate).toBe('2026-12-18');

    // NOT_VISITED does NOT overwrite lastVisitDate
    const notVisited = buildVisitLogRecord({
      retailer: baseRetailer,
      salespersonUid: 'demo-sales_rep',
      salespersonName: 'Karthik Sales Rep',
      outcome: 'NOT_VISITED',
      gpsSkipped: true,
      date: '2026-12-20',
      isOnline: true
    });
    expect(applyVisitToRetailer(baseRetailer, notVisited).lastVisitDate).toBe(baseRetailer.lastVisitDate);
  });

  it('tracks FOS Day Start, Day End & Leave attendance and computes multi-KPI monthly target progress', () => {
    const start = buildDayStartAttendance({
      salespersonUid: 'fos-1',
      salespersonName: 'Karthik',
      date: '2026-12-18',
      time: '09:15',
      gpsSkipped: true,
      isOnline: true
    });
    expect(start.status).toBe('PRESENT');
    expect(start.dayStartTime).toBe('09:15');

    const ended = buildDayEndAttendance(start, true, '18:05');
    expect(ended.dayEndTime).toBe('18:05');
    expect(ended.id).toBe(start.id);

    const leave = buildLeaveAttendance({
      salespersonUid: 'fos-2',
      salespersonName: 'Deepak',
      date: '2026-12-18',
      leaveReason: 'Medical / Sick Leave',
      isOnline: false
    });
    expect(leave.status).toBe('LEAVE');
    expect(leave.leaveReason).toBe('Medical / Sick Leave');
    expect(leave.offlineQueued).toBe(true);

    const kpi = calculateMultiKpiTargetProgress(DEMO_MULTI_KPI_TARGETS[0]);
    expect(kpi.salesPct).toBe(84);
    expect(kpi.collectionPct).toBeCloseTo(81.67, 1);
    expect(kpi.newRetailersPct).toBe(75);
    expect(kpi.linesPerCallPct).toBeCloseTo(93.33, 1);
    expect(kpi.overallScorePct).toBeGreaterThan(80);
  });

  it('calculates Principal Claim ageing, overdue days, unsettled amounts & all 5 claim types cleanly', () => {
    expect(CLAIM_TYPES.map((c) => c.code)).toEqual([
      'SCHEME_REIMBURSEMENT',
      'DAMAGE_CLAIM',
      'EXPIRY_RETURN',
      'FREIGHT_CLAIM',
      'DISPLAY_CLAIM'
    ]);

    const refDate = '2026-12-18';
    // clm-demo-01 submitted 2026-11-10, expected 2026-12-05 -> 38d age (31-60d), 13d overdue
    const age1 = calculateClaimAgeing(DEMO_EXTENDED_CLAIMS[0], refDate);
    expect(age1.ageDays).toBe(38);
    expect(age1.bucket).toBe('31-60d');
    expect(age1.isOverdue).toBe(true);
    expect(age1.overdueDays).toBe(13);
    expect(age1.unsettledAmount).toBe(18500);

    // clm-demo-03 submitted 2026-10-08 -> 71d age (60+d)
    const age3 = calculateClaimAgeing(DEMO_EXTENDED_CLAIMS[2], refDate);
    expect(age3.bucket).toBe('60+d');
    expect(age3.isOverdue).toBe(true);

    // clm-demo-04 is SETTLED (settledAmount = 11200) -> age 0, not overdue
    const age4 = calculateClaimAgeing(DEMO_EXTENDED_CLAIMS[3], refDate);
    expect(age4.ageDays).toBe(0);
    expect(age4.isOverdue).toBe(false);

    // clm-demo-05 is REJECTED -> unsettled = 0
    const age5 = calculateClaimAgeing(DEMO_EXTENDED_CLAIMS[4], refDate);
    expect(age5.unsettledAmount).toBe(0);

    const summary = summarizeClaimsAgeing(DEMO_EXTENDED_CLAIMS, refDate);
    expect(summary.totalOpenCount).toBe(3);
    expect(summary.overdueCount).toBe(2);
    expect(summary.totalSettledAmount).toBe(11200);
  });

  it('renders phone-first EN & Devanagari Hinglish UI (zero Roman Hindi) for Attendance, Beats, Visit Log, Targets, Retailer Fields & Claims', () => {
    const demo = buildDeterministicDemoDataset();
    expect(demo.beats.length).toBeGreaterThanOrEqual(3);
    expect(demo.attendance.length).toBeGreaterThanOrEqual(3);
    expect(demo.visits.length).toBeGreaterThanOrEqual(3);
    expect(demo.targets.length).toBeGreaterThanOrEqual(2);
    expect(demo.claims.length).toBeGreaterThanOrEqual(5);
    expect(demo.retailers.every((r) => r.outletClass && r.channel && r.lastVisitDate)).toBe(true);

    // Verify all Hinglish Phase 33 i18n keys & pick-lists use Devanagari script with ZERO Roman Hindi!
    for (const key of [
      'ffAttendanceTitle', 'ffDayStartBtn', 'ffDayEndBtn', 'ffMarkLeaveBtn',
      'ffBeatsTitle', 'ffAddBeatBtn', 'ffVisitLogTitle', 'ffSkipGpsLabel',
      'ffLogVisitBtn', 'ffSyncVisitsBtn', 'ffTargetsTitle', 'ffSaveTargetBtn',
      'ffClaimsTitle', 'ffNewClaimBtn'
    ]) {
      const val = t('hinglish', key);
      expect(hasDevanagariScript(val)).toBe(true);
      expect(hasRomanHindiWords(val)).toBe(false);
    }
    for (const list of [BEAT_DAYS, VISIT_OUTCOMES, NO_ORDER_REASONS, OUTLET_CLASSES, RETAILER_CHANNELS, CLAIM_TYPES]) {
      for (const item of list) {
        expect(hasRomanHindiWords(item.hinglish)).toBe(false);
      }
    }

    const owner = makeUser('distributor_owner');
    const savedAtt: FosAttendanceRecord[] = [];
    const savedBeats: BeatPlan[] = [];
    const loggedVisits: FieldVisit[] = [];
    const savedTargets: SalesTarget[] = [];
    const savedRetailers: Retailer[] = [];
    let currentClaims: PrincipalClaim[] = [...demo.claims];

    // 1. Attendance UI in Hinglish (Day Start + Leave)
    act(() => {
      root.render(
        <FosAttendanceCard
          user={owner}
          lang="hinglish"
          isOnline={true}
          attendance={DEMO_ATTENDANCE}
          onSaveAttendance={(r) => savedAtt.push(r)}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="fos-day-start-btn"]')?.className).toContain('min-h-[48px]');
    act(() => {
      (container.querySelector('[data-testid="fos-day-start-btn"]') as HTMLButtonElement).click();
    });
    expect(savedAtt).toHaveLength(1);
    expect(savedAtt[0].status).toBe('PRESENT');

    // 2. Beat Route Plan UI
    act(() => {
      root.render(
        <BeatRoutePlanCard
          user={owner}
          lang="hinglish"
          beats={demo.beats}
          retailers={demo.retailers}
          teamMembers={[owner]}
          canManageBeats={true}
          onSaveBeat={(b) => savedBeats.push(b)}
          onSelectRetailerForVisit={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="beat-card-beat-demo-01"]')).not.toBeNull();

    // 3. Visit Log UI (No Order -> pick reason -> Save Offline)
    act(() => {
      root.render(
        <EnhancedVisitLogCard
          user={owner}
          lang="hinglish"
          isOnline={false}
          retailers={demo.retailers}
          selectedRetailerId={demo.retailers[0].id}
          setSelectedRetailerId={() => {}}
          visits={demo.visits}
          offlineVisitsCount={0}
          onLogVisit={(v) => loggedVisits.push(v)}
          onSyncOfflineVisits={() => {}}
          onNotify={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="visit-outcome-NO_ORDER"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="visit-no-order-reasons"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="no-order-reason-SHOP_CLOSED"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="save-visit-log-btn"]') as HTMLButtonElement).click();
    });
    expect(loggedVisits).toHaveLength(1);
    expect(loggedVisits[0].outcome).toBe('NO_ORDER');
    expect(loggedVisits[0].noOrderReason).toBe('SHOP_CLOSED');
    expect(loggedVisits[0].offlineQueued).toBe(true);

    // 4. Multi-KPI Monthly Targets UI
    act(() => {
      root.render(
        <MonthlyFosTargetsCard
          lang="hinglish"
          targets={demo.targets}
          teamMembers={[owner]}
          canManageTargets={true}
          onSaveTarget={(tg) => savedTargets.push(tg)}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="fos-target-card-tgt-demo-01"]')).not.toBeNull();

    // 5. MasterCrudModals Retailer form shows Outlet Class, Channel, Last Visit & Last Order
    act(() => {
      root.render(
        <MasterCrudModals
          type="retailer"
          lang="hinglish"
          editingRetailer={demo.retailers[0]}
          principals={demo.principals}
          branches={demo.branches}
          products={demo.products}
          onClose={() => {}}
          onSaveRetailer={(r) => savedRetailers.push(r)}
          onSaveProduct={() => {}}
          onSaveBranch={() => {}}
          onSavePrincipal={() => {}}
          onSavePO={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="retailer-outlet-class-select"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retailer-channel-select"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retailer-last-visit-input"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retailer-last-order-input"]')).not.toBeNull();

    // 6. Extended Principal Claims UI shows ageing summary & 5 claim rows
    act(() => {
      root.render(
        <PrincipalClaimsModule
          user={owner}
          lang="hinglish"
          activePrincipalId={demo.principals[0].id}
          principals={demo.principals}
          companyName={demo.companySettings.legalName}
          claims={currentClaims}
          setClaims={(updater) => {
            currentClaims = typeof updater === 'function' ? updater(currentClaims) : updater;
          }}
          onAudit={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="claims-ageing-summary"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="claim-row-clm-demo-01"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="claim-age-badge-clm-demo-01"]')).not.toBeNull();

    // Verify Spark free-tier date-limited queries, pinch-zoom & firestore.rules coverage
    const utdSrc = readFileSync(resolve(process.cwd(), 'src/hooks/useTenantData.ts'), 'utf-8');
    expect(utdSrc).toContain("subscribeFirestoreCollectionSince<FieldVisit>(tenantId, 'visits', 'date'");
    expect(utdSrc).toContain("subscribeFirestoreCollectionSince<FosAttendanceRecord>(tenantId, 'attendance', 'date'");
    expect(utdSrc).toContain("subscribeFirestoreCollectionSince<SalesTarget>(tenantId, 'targets', 'month'");
    expect(utdSrc).toContain("subscribeFirestoreCollectionSince<PrincipalClaim>(tenantId, 'principal_claims', 'date'");

    const htmlSrc = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(htmlSrc).toContain('viewport-fit=cover');
    expect(htmlSrc).not.toContain('user-scalable=no');

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /beats/{beatId}');
    expect(rulesSrc).toContain('match /attendance/{attendanceId}');
    expect(rulesSrc).toContain('FREIGHT_CLAIM');
    expect(rulesSrc).toContain('DISPLAY_CLAIM');
    expect(rulesSrc).toContain("'beat', 'attendance'");
  });
});
