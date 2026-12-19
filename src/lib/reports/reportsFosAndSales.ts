import { AppLanguage, FieldVisit, GSTInvoice } from '../../types/domain';
import { formatINR } from '../indianFormat';
import { computeWorkingDayPace } from '../istDate';
import { round2 } from '../gstEngine';
import { calculateSalesIncentive } from '../sfaDeliveryEngine';
import { getNoOrderReasonLabel, getVisitOutcomeLabel } from '../fieldForceEngine';
import {
  applyRowSort,
  biText,
  buildBeatRetailerSet,
  ChartDatum,
  collapseTop10WithOthers,
  ComputedReport,
  diffDaysIso,
  filterRetailerByMeta,
  isDateInRange,
  ReportDataset,
  ReportFilters,
  ReportId,
  ReportTableRow,
  resolveReferenceDate
} from './reportTypes';

function getFilteredVisits(dataset: ReportDataset, filters: ReportFilters): FieldVisit[] {
  const retMap = new Map(dataset.retailers.map((r) => [r.id, r]));
  const beatSet = buildBeatRetailerSet(dataset.beats, filters);
  return dataset.visits.filter((v) => {
    if (!isDateInRange(v.date, filters.fromDate, filters.toDate)) return false;
    if (filters.fosUid !== 'ALL' && v.salespersonUid !== filters.fosUid) return false;
    if (filters.beatId !== 'ALL' && v.beatId && v.beatId !== filters.beatId) return false;
    const ret = retMap.get(v.retailerId);
    if (!filterRetailerByMeta(ret, filters, beatSet)) return false;
    return true;
  });
}

function getFilteredInvoices(dataset: ReportDataset, filters: ReportFilters): GSTInvoice[] {
  const retMap = new Map(dataset.retailers.map((r) => [r.id, r]));
  const skuMap = new Map(dataset.products.map((p) => [p.id, p]));
  const beatSet = buildBeatRetailerSet(dataset.beats, filters);

  return dataset.invoices.filter((inv) => {
    if (inv.status === 'CANCELLED') return false;
    if (!isDateInRange(inv.invoiceDate, filters.fromDate, filters.toDate)) return false;
    const ret = retMap.get(inv.retailerId);
    if (!filterRetailerByMeta(ret, filters, beatSet)) return false;
    if (filters.category !== 'ALL') {
      const hasCat = inv.lines.some((ln) => skuMap.get(ln.skuId)?.category === filters.category);
      if (!hasCat) return false;
    }
    return true;
  });
}

function parseHoursBetween(startHHMM?: string, endHHMM?: string): number {
  if (!startHHMM) return 0;
  const parse = (s: string) => {
    const [hh, mm] = s.split(':').map((n) => Number(n));
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return NaN;
    return hh + mm / 60;
  };
  const st = parse(startHHMM);
  const en = endHHMM ? parse(endHHMM) : st + 7.5; // Active day estimate if Day End not logged yet
  if (!Number.isFinite(st) || !Number.isFinite(en)) return 0;
  return round2(Math.max(0.5, Math.min(16, en - st)));
}

function weekBucketLabel(dateIso: string): string {
  const d = dateIso.slice(0, 10);
  const day = Number(d.slice(8, 10)) || 1;
  const wk = Math.min(4, Math.ceil(day / 7));
  return `${d.slice(0, 7)} W${wk}`;
}

export function computeFosAndSalesReport(
  reportId: ReportId,
  dataset: ReportDataset,
  filters: ReportFilters,
  lang: AppLanguage
): ComputedReport | null {
  const refDate = resolveReferenceDate(dataset, filters);
  const visits = getFilteredVisits(dataset, filters);
  const invoices = getFilteredInvoices(dataset, filters);
  const retMap = new Map(dataset.retailers.map((r) => [r.id, r]));
  const skuMap = new Map(dataset.products.map((p) => [p.id, p]));
  const beatSet = buildBeatRetailerSet(dataset.beats, filters);

  // ===== 1. DAILY FOS SCORECARD =====
  if (reportId === 'fos_daily_scorecard') {
    const plannedByFos = new Map<string, { name: string; planned: number; done: number; orders: number; collections: number }>();
    for (const b of dataset.beats) {
      if (!b.active) continue;
      if (filters.fosUid !== 'ALL' && b.assignedFosUid !== filters.fosUid) continue;
      if (filters.beatId !== 'ALL' && b.id !== filters.beatId) continue;
      const cur = plannedByFos.get(b.assignedFosUid) ?? { name: b.assignedFosName, planned: 0, done: 0, orders: 0, collections: 0 };
      cur.planned += b.retailerIds.length;
      plannedByFos.set(b.assignedFosUid, cur);
    }
    const outcomeCounts: Record<string, number> = {
      ORDER_TAKEN: 0,
      NO_ORDER: 0,
      PAYMENT_COLLECTED: 0,
      COMPLAINT: 0,
      NOT_VISITED: 0
    };
    for (const v of visits) {
      const fosName = v.salespersonName || v.salespersonUid;
      const cur = plannedByFos.get(v.salespersonUid) ?? { name: fosName, planned: 0, done: 0, orders: 0, collections: 0 };
      const oc = v.outcome ?? (v.status === 'ORDER_BOOKED' ? 'ORDER_TAKEN' : v.status === 'PLANNED' ? 'NOT_VISITED' : 'NO_ORDER');
      outcomeCounts[oc] = (outcomeCounts[oc] ?? 0) + 1;
      if (oc !== 'NOT_VISITED') cur.done += 1;
      if (oc === 'ORDER_TAKEN') cur.orders += 1;
      if (oc === 'PAYMENT_COLLECTED') cur.collections += 1;
      plannedByFos.set(v.salespersonUid, cur);
    }

    const totalPlanned = Array.from(plannedByFos.values()).reduce((s, x) => s + x.planned, 0);
    const totalDone = Array.from(plannedByFos.values()).reduce((s, x) => s + x.done, 0);
    const covPct = totalPlanned > 0 ? round2((totalDone / totalPlanned) * 100) : totalDone > 0 ? 100 : 0;

    const rows: ReportTableRow[] = Array.from(plannedByFos.entries()).map(([uid, info]) => {
      const pct = info.planned > 0 ? round2((info.done / info.planned) * 100) : info.done > 0 ? 100 : 0;
      const tone = pct >= 80 ? 'good' : pct >= 50 ? 'watch' : 'bad';
      return {
        id: uid,
        drillKey: uid,
        sortValue: info.done,
        sortLabel: info.name,
        tone,
        cells: {
          fos: info.name,
          planned: info.planned,
          done: info.done,
          orders: info.orders,
          collections: info.collections,
          coverage: `${pct}%`
        }
      };
    });

    const sortedRows = applyRowSort(rows, filters.sortBy);
    const barData: ChartDatum[] = sortedRows.map((r) => ({
      id: r.id,
      label: String(r.cells.fos),
      value: Number(r.cells.done),
      secondaryValue: Number(r.cells.planned),
      valueLabel: `${r.cells.done}/${r.cells.planned}`,
      statusTag: r.tone === 'good' ? biText(lang, 'Good', 'अच्छा') : r.tone === 'watch' ? biText(lang, 'Watch', 'ध्यान दें') : biText(lang, 'Low', 'कम'),
      tone: r.tone,
      drillKey: r.drillKey,
      detailText: `${r.cells.fos}: ${r.cells.done} done vs ${r.cells.planned} planned (${r.cells.coverage})`
    }));

    const donutData: ChartDatum[] = (['ORDER_TAKEN', 'NO_ORDER', 'PAYMENT_COLLECTED', 'NOT_VISITED'] as const)
      .map((oc) => ({
        id: oc,
        label: getVisitOutcomeLabel(oc, lang),
        value: outcomeCounts[oc] ?? 0,
        tone: (oc === 'ORDER_TAKEN' ? 'good' : oc === 'PAYMENT_COLLECTED' ? 'info' : oc === 'NO_ORDER' ? 'watch' : 'bad') as ChartDatum['tone'],
        drillKey: oc
      }))
      .filter((d) => d.value > 0);

    return {
      id: 'fos_daily_scorecard',
      number: 1,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'Daily FOS Scorecard', 'दैनिक FOS Scorecard'),
      subtitle: biText(lang, 'Visits completed vs planned per FOS & call outcome split', 'हर FOS की पूरी बनाम तय Visits और Outcome का हिस्सा'),
      summaryCards: [
        { label: biText(lang, 'Planned Stops', 'तय दुकानें'), value: String(totalPlanned), tone: 'info' },
        { label: biText(lang, 'Visits Done', 'पूरी Visits'), value: String(totalDone), tone: 'good' },
        { label: biText(lang, 'Coverage %', 'कवरेज %'), value: `${covPct}%`, tone: covPct >= 75 ? 'good' : covPct >= 45 ? 'watch' : 'bad' },
        { label: biText(lang, 'Productive Orders', 'Order वाली Calls'), value: String(outcomeCounts.ORDER_TAKEN), tone: 'good' }
      ],
      mainChart: {
        id: 'fos-scorecard-bars',
        type: 'horizontal_bar',
        title: biText(lang, 'Visits Done vs Planned per FOS', 'हर FOS: पूरी बनाम तय Visits'),
        unit: 'COUNT',
        data: collapseTop10WithOthers(barData, lang)
      },
      secondaryChart: {
        id: 'fos-scorecard-donut',
        type: 'donut',
        title: biText(lang, 'Visit Outcomes Split', 'Visit Outcomes का बंटवारा'),
        unit: 'COUNT',
        data: donutData
      },
      columns: [
        { key: 'fos', label: biText(lang, 'FOS', 'FOS नाम') },
        { key: 'planned', label: biText(lang, 'Planned', 'तय'), align: 'right' },
        { key: 'done', label: biText(lang, 'Done', 'पूरी'), align: 'right' },
        { key: 'orders', label: biText(lang, 'Orders', 'Orders'), align: 'right' },
        { key: 'collections', label: biText(lang, 'Collections', 'वसूली'), align: 'right' },
        { key: 'coverage', label: biText(lang, 'Coverage', 'कवरेज'), align: 'right' }
      ],
      rows: sortedRows,
      whatToDo: covPct < 70
        ? biText(lang, 'Call any FOS below 70% coverage by 3 PM and reassign missed Class A outlets.', 'जिन FOS का कवरेज 70% से कम है, उन्हें दोपहर 3 बजे तक कॉल करें और छूटी Class A दुकानें पूरी कराएँ।')
        : biText(lang, 'Coverage is healthy — review No-Order visits to convert them into orders tomorrow.', 'कवरेज अच्छा है — No-Order दुकानों की समीक्षा करें ताकि कल Order मिल सके।'),
      howCalculated: biText(
        lang,
        'Planned = stops assigned in active Beat Plans per FOS. Done = logged visits where outcome is not "Not Visited". Coverage % = (Done ÷ Planned) × 100.',
        'तय (Planned) = सक्रिय Beat Plans की दुकानें। पूरी (Done) = दर्ज Visits (Not Visited छोड़कर)। कवरेज % = (पूरी ÷ तय) × 100।'
      ),
      emptyStateMessage: biText(lang, 'No beat plans or field visits logged yet for this period.', 'इस अवधि के लिए अभी कोई Beat Plan या Visit लॉग नहीं है।'),
      emptyStateActionLabel: biText(lang, 'Open Field Sales (SFA) to log visits →', 'Visit लॉग करने के लिए Field Sales (SFA) खोलें →'),
      emptyStateTargetTab: 'sfa',
      hasData: sortedRows.length > 0 && (totalPlanned > 0 || totalDone > 0)
    };
  }

  // ===== 2. BEAT ADHERENCE AND COVERAGE =====
  if (reportId === 'beat_adherence') {
    const visitedIds = new Set(visits.filter((v) => v.outcome !== 'NOT_VISITED').map((v) => v.retailerId));
    const filteredBeats = dataset.beats.filter((b) => {
      if (!b.active) return false;
      if (filters.fosUid !== 'ALL' && b.assignedFosUid !== filters.fosUid) return false;
      if (filters.beatId !== 'ALL' && b.id !== filters.beatId) return false;
      return true;
    });

    const beatChartData: ChartDatum[] = filteredBeats.map((b) => {
      const planned = b.retailerIds.length;
      const actual = b.retailerIds.filter((rid) => visitedIds.has(rid)).length;
      const pct = planned > 0 ? round2((actual / planned) * 100) : 0;
      const tone = pct >= 80 ? 'good' : pct >= 50 ? 'watch' : 'bad';
      return {
        id: b.id,
        label: b.name,
        value: actual,
        secondaryValue: planned,
        valueLabel: `${actual}/${planned}`,
        statusTag: `${pct}%`,
        tone,
        drillKey: b.id,
        segments: [
          { key: 'planned', label: biText(lang, 'Planned', 'तय'), value: planned, tone: 'info', patternIndex: 0 },
          { key: 'actual', label: biText(lang, 'Actual', 'पूरी'), value: actual, tone: 'good', patternIndex: 1 }
        ],
        detailText: `${b.name} (${b.dayOfWeek}): ${actual} actual vs ${planned} planned`
      };
    });

    // Repeatedly missed outlets: in active beats but not visited in window
    const missedRows: ReportTableRow[] = [];
    for (const b of filteredBeats) {
      for (const rid of b.retailerIds) {
        if (!visitedIds.has(rid)) {
          const ret = retMap.get(rid);
          if (!ret || !filterRetailerByMeta(ret, filters, null)) continue;
          const daysSince = ret.lastVisitDate ? Math.max(0, diffDaysIso(ret.lastVisitDate, refDate)) : 30;
          missedRows.push({
            id: `${b.id}_${rid}`,
            drillKey: b.id,
            sortValue: daysSince,
            sortLabel: ret.name,
            tone: daysSince >= 14 ? 'bad' : 'watch',
            phoneForCall: ret.phone,
            cells: {
              retailer: ret.name,
              beat: `${b.name} (${b.dayOfWeek})`,
              fos: b.assignedFosName,
              outletClass: `Class ${ret.outletClass ?? 'B'}`,
              lastVisit: ret.lastVisitDate ?? biText(lang, 'Never', 'कभी नहीं'),
              missedDays: `${daysSince}d`
            }
          });
        }
      }
    }

    const totalPlanned = filteredBeats.reduce((s, b) => s + b.retailerIds.length, 0);
    const totalActual = beatChartData.reduce((s, d) => s + d.value, 0);
    const adherencePct = totalPlanned > 0 ? round2((totalActual / totalPlanned) * 100) : 0;

    return {
      id: 'beat_adherence',
      number: 2,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'Beat Adherence & Coverage', 'Beat पालन और कवरेज'),
      subtitle: biText(lang, 'Planned vs actual visits per beat & repeatedly missed outlets', 'हर Beat में तय बनाम पूरी Visits और छूटी हुई दुकानें'),
      summaryCards: [
        { label: biText(lang, 'Active Beats', 'सक्रिय Beats'), value: String(filteredBeats.length), tone: 'info' },
        { label: biText(lang, 'Adherence %', 'Beat पालन %'), value: `${adherencePct}%`, tone: adherencePct >= 75 ? 'good' : adherencePct >= 45 ? 'watch' : 'bad' },
        { label: biText(lang, 'Missed Outlets', 'छूटी दुकानें'), value: String(missedRows.length), tone: missedRows.length > 0 ? 'bad' : 'good' }
      ],
      mainChart: {
        id: 'beat-adherence-bar',
        type: 'bar',
        grouped: true,
        title: biText(lang, 'Planned vs Actual Visits per Beat', 'हर Beat: तय बनाम पूरी Visits'),
        unit: 'COUNT',
        seriesLabels: [biText(lang, 'Planned', 'तय'), biText(lang, 'Actual', 'पूरी')],
        data: collapseTop10WithOthers(beatChartData, lang)
      },
      columns: [
        { key: 'retailer', label: biText(lang, 'Missed Outlet', 'छूटी दुकान') },
        { key: 'beat', label: biText(lang, 'Beat', 'Beat') },
        { key: 'fos', label: biText(lang, 'FOS', 'FOS') },
        { key: 'outletClass', label: biText(lang, 'Class', 'Class') },
        { key: 'lastVisit', label: biText(lang, 'Last Visit', 'पिछली Visit') },
        { key: 'missedDays', label: biText(lang, 'Gap', 'दिन'), align: 'right' }
      ],
      rows: applyRowSort(missedRows, filters.sortBy),
      whatToDo: missedRows.length > 0
        ? biText(lang, `Prioritize the ${missedRows.length} missed outlet(s) on tomorrow's first 2 hours of the beat.`, `कल सुबह पहले 2 घंटे में इन ${missedRows.length} छूटी दुकानों पर सबसे पहले Visit करवाएँ।`)
        : biText(lang, '100% beat outlets covered — keep the momentum going!', 'सभी Beat दुकानें कवर हो चुकी हैं — बहुत बढ़िया!'),
      howCalculated: biText(
        lang,
        'Planned = retailers listed in each active Beat Plan. Actual = distinct beat retailers with a completed visit in the selected period. Missed Outlets = beat stops with 0 completed visits.',
        'तय = Beat Plan की कुल दुकानें। पूरी = चुनी अवधि में Visit की गई दुकानें। छूटी दुकानें = जिन पर 0 Visit हुई।'
      ),
      emptyStateMessage: biText(lang, 'No active beat plans configured yet.', 'अभी कोई Beat Plan नहीं बनाया गया है।'),
      emptyStateActionLabel: biText(lang, 'Create Beat Plans in Field Sales (SFA) →', 'Field Sales (SFA) में Beat Plan बनाएँ →'),
      emptyStateTargetTab: 'sfa',
      hasData: filteredBeats.length > 0
    };
  }

  // ===== 3. TARGET VS ACHIEVEMENT =====
  if (reportId === 'target_vs_achievement') {
    const filteredTargets = dataset.targets.filter((t) => filters.fosUid === 'ALL' || t.salespersonUid === filters.fosUid);
    const totalSalesTgt = filteredTargets.reduce((s, t) => s + t.targetAmount, 0);
    const totalSalesAch = filteredTargets.reduce((s, t) => s + t.achievedAmount, 0);
    const totalCollTgt = filteredTargets.reduce((s, t) => s + (t.collectionTargetAmount ?? 0), 0);
    const totalCollAch = filteredTargets.reduce((s, t) => s + (t.collectionAchievedAmount ?? 0), 0);
    const overallPct = totalSalesTgt > 0 ? round2((totalSalesAch / totalSalesTgt) * 100) : 0;

    const progressData: ChartDatum[] = filteredTargets.map((t) => {
      const pct = t.targetAmount > 0 ? round2((t.achievedAmount / t.targetAmount) * 100) : 0;
      const tone = pct >= 90 ? 'good' : pct >= 65 ? 'watch' : 'bad';
      return {
        id: t.id,
        label: t.salespersonName,
        value: t.achievedAmount,
        maxValue: Math.max(1, t.targetAmount),
        valueLabel: `${pct}% (${formatINR(t.achievedAmount)})`,
        statusTag: tone === 'good' ? biText(lang, 'On Track', 'लक्ष्य पर') : tone === 'watch' ? biText(lang, 'Watch', 'ध्यान दें') : biText(lang, 'Behind', 'पीछे'),
        tone,
        drillKey: t.salespersonUid,
        detailText: `Sales ${formatINR(t.achievedAmount)}/${formatINR(t.targetAmount)} • Coll ${formatINR(t.collectionAchievedAmount ?? 0)}/${formatINR(t.collectionTargetAmount ?? 0)}`
      };
    });

    // Working-day target pace (excludes Sundays & Owner-listed holidays in Settings — never 4 equal weeks!)
    const activeTargetMonth = filteredTargets[0]?.month || refDate.slice(0, 7);
    const workingPace = computeWorkingDayPace(
      refDate,
      dataset.companySettings?.holidays ?? [],
      activeTargetMonth
    );
    const expectedSalesToDate =
      workingPace.totalWorkingDays > 0
        ? round2((totalSalesTgt * workingPace.workingDaysElapsed) / workingPace.totalWorkingDays)
        : 0;
    const paceDeltaPct =
      expectedSalesToDate > 0
        ? round2(((totalSalesAch - expectedSalesToDate) / expectedSalesToDate) * 100)
        : totalSalesAch > 0
          ? 100
          : 0;

    const monthInvs = activeInvoices.filter((inv) => inv.invoiceDate.startsWith(workingPace.monthIso));
    const monthInvsTotal = round2(monthInvs.reduce((s, inv) => s + inv.grandTotal, 0));
    const wdList = workingPace.workingDates;
    const checkpointIndices = (() => {
      if (wdList.length === 0) return [] as number[];
      const rawIdx = [
        0,
        Math.floor((wdList.length - 1) * 0.25),
        Math.floor((wdList.length - 1) * 0.5),
        Math.floor((wdList.length - 1) * 0.75),
        wdList.length - 1
      ];
      return Array.from(new Set(rawIdx)).sort((a, b) => a - b);
    })();

    const paceLineData: ChartDatum[] = checkpointIndices.map((wdIdx) => {
      const wdDate = wdList[wdIdx];
      const workingDaysAtPoint = wdIdx + 1;
      const requiredPaceAtPoint =
        workingPace.totalWorkingDays > 0
          ? round2((totalSalesTgt * workingDaysAtPoint) / workingPace.totalWorkingDays)
          : 0;
      const actualFromInvs = round2(
        monthInvs.filter((inv) => inv.invoiceDate.slice(0, 10) <= wdDate).reduce((s, inv) => s + inv.grandTotal, 0)
      );
      const cumActual =
        monthInvsTotal > 0
          ? actualFromInvs
          : wdDate <= refDate && workingPace.workingDaysElapsed > 0
            ? round2((totalSalesAch * Math.min(workingDaysAtPoint, workingPace.workingDaysElapsed)) / workingPace.workingDaysElapsed)
            : totalSalesAch;
      return {
        id: `wd-${workingDaysAtPoint}`,
        label: biText(lang, `WD ${workingDaysAtPoint} (${wdDate.slice(5)})`, `दिन ${workingDaysAtPoint} (${wdDate.slice(5)})`),
        value: cumActual,
        secondaryValue: requiredPaceAtPoint,
        valueLabel: formatINR(cumActual),
        tone: cumActual >= requiredPaceAtPoint * 0.9 ? 'good' : 'watch',
        drillKey: wdDate,
        detailText: `${wdDate}: Actual ${formatINR(cumActual)} vs Working-Day Pace ${formatINR(requiredPaceAtPoint)} (${workingDaysAtPoint}/${workingPace.totalWorkingDays} WD)`
      };
    });

    const rows: ReportTableRow[] = filteredTargets.map((t) => {
      const sPct = t.targetAmount > 0 ? round2((t.achievedAmount / t.targetAmount) * 100) : 0;
      const cPct = (t.collectionTargetAmount ?? 0) > 0 ? round2(((t.collectionAchievedAmount ?? 0) / (t.collectionTargetAmount ?? 1)) * 100) : 0;
      return {
        id: t.id,
        drillKey: t.salespersonUid,
        sortValue: sPct,
        sortLabel: t.salespersonName,
        tone: sPct >= 90 ? 'good' : sPct >= 65 ? 'watch' : 'bad',
        cells: {
          fos: `${t.salespersonName} (${t.month})`,
          sales: `${formatINR(t.achievedAmount)} / ${formatINR(t.targetAmount)} (${sPct}%)`,
          collection: `${formatINR(t.collectionAchievedAmount ?? 0)} / ${formatINR(t.collectionTargetAmount ?? 0)} (${cPct}%)`,
          newOutlets: `${t.newRetailersAchieved ?? 0} / ${t.newRetailersTarget ?? 0}`,
          lpc: `${t.linesPerCallAchieved ?? 0} / ${t.linesPerCallTarget ?? 0}`
        }
      };
    });

    return {
      id: 'target_vs_achievement',
      number: 3,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'Target vs Achievement', 'Target बनाम Achievement'),
      subtitle: biText(lang, 'Sales, collection & new outlets progress bars + month-end pace line', 'Sales, वसूली व नए ग्राहक Progress Bar और महीने की रफ़्तार'),
      summaryCards: [
        { label: biText(lang, 'Sales Achieved', 'कुल Sales'), value: formatINR(totalSalesAch), sublabel: `${overallPct}% of ${formatINR(totalSalesTgt)}`, tone: overallPct >= workingPace.expectedPacePct * 0.9 ? 'good' : 'watch' },
        {
          label: biText(lang, 'Working-Day Pace', 'Working-Day रफ़्तार'),
          value: `${workingPace.expectedPacePct}%`,
          sublabel: biText(
            lang,
            `${workingPace.workingDaysElapsed}/${workingPace.totalWorkingDays} working days (${formatINR(expectedSalesToDate)} expected • ${paceDeltaPct >= 0 ? '+' : ''}${paceDeltaPct}%)`,
            `${workingPace.workingDaysElapsed}/${workingPace.totalWorkingDays} Working Days (${formatINR(expectedSalesToDate)} अपेक्षित)`
          ),
          tone: totalSalesAch >= expectedSalesToDate * 0.95 ? 'good' : 'watch'
        },
        { label: biText(lang, 'Collection Achieved', 'कुल वसूली'), value: formatINR(totalCollAch), sublabel: `Target ${formatINR(totalCollTgt)}`, tone: 'info' },
        { label: biText(lang, 'Gap to Target', 'लक्ष्य से अंतर'), value: formatINR(Math.max(0, totalSalesTgt - totalSalesAch)), sublabel: biText(lang, `${workingPace.workingDaysRemaining} working days left`, `${workingPace.workingDaysRemaining} Working Days बाकी`), tone: totalSalesAch >= totalSalesTgt ? 'good' : 'watch' }
      ],
      mainChart: {
        id: 'target-progress-bars',
        type: 'progress_gauge',
        gaugeMode: false,
        title: biText(lang, 'Sales Target Progress per FOS', 'हर FOS का Sales Target प्रोग्रेस'),
        unit: 'INR',
        data: progressData
      },
      secondaryChart: {
        id: 'target-pace-line',
        type: 'line',
        title: biText(lang, 'Cumulative Sales vs Required Month-End Pace', 'कुल Sales बनाम ज़रूरी मासिक रफ़्तार'),
        unit: 'INR',
        seriesLabels: [biText(lang, 'Actual Sales', 'असली Sales'), biText(lang, 'Required Pace', 'ज़रूरी रफ़्तार')],
        data: paceLineData
      },
      columns: [
        { key: 'fos', label: biText(lang, 'FOS (Month)', 'FOS (महीना)') },
        { key: 'sales', label: biText(lang, 'Sales', 'Sales'), align: 'right' },
        { key: 'collection', label: biText(lang, 'Collection', 'वसूली'), align: 'right' },
        { key: 'newOutlets', label: biText(lang, 'New Outlets', 'नए Customer'), align: 'right' },
        { key: 'lpc', label: biText(lang, 'Lines/Call', 'Lines/Call'), align: 'right' }
      ],
      rows: applyRowSort(rows, filters.sortBy),
      whatToDo: overallPct < 80
        ? biText(lang, 'Focus reps below 80% on top-10 Class A accounts and run a combo scheme push this week.', '80% से नीचे वाले FOS को Top-10 Class A दुकानों पर भेजें और इस हफ़्ते Scheme ऑफर चलाएँ।')
        : biText(lang, 'Team is tracking well — lock pending collections so incentives qualify cleanly.', 'टीम बढ़िया रफ़्तार पर है — बकाया वसूली पूरी करें ताकि Incentive पक्का हो।'),
      howCalculated: biText(
        lang,
        `Working-Day Pace % = (Working Days Elapsed ÷ Total Working Days in ${workingPace.monthIso}) × 100 = (${workingPace.workingDaysElapsed} ÷ ${workingPace.totalWorkingDays}) × 100 = ${workingPace.expectedPacePct}% (excluding ${workingPace.sundaysCount} Sundays + ${workingPace.holidaysExcludedCount} Owner-listed holiday(s) in Settings). Required Pace = Monthly Target × (${workingPace.workingDaysElapsed} ÷ ${workingPace.totalWorkingDays}) = ${formatINR(expectedSalesToDate)}. Achievement % = (Achieved ÷ Monthly Target) × 100.`,
        `Working-Day रफ़्तार % = (बीते Working Days ÷ ${workingPace.monthIso} के कुल Working Days) × 100 = (${workingPace.workingDaysElapsed} ÷ ${workingPace.totalWorkingDays}) × 100 = ${workingPace.expectedPacePct}% (${workingPace.sundaysCount} रविवार और Settings की ${workingPace.holidaysExcludedCount} छुट्टी छोड़कर)। ज़रूरी Pace = मासिक Target × (${workingPace.workingDaysElapsed} ÷ ${workingPace.totalWorkingDays}) = ${formatINR(expectedSalesToDate)}। Achievement % = (हासिल ÷ मासिक Target) × 100।`
      ),
      emptyStateMessage: biText(lang, 'No monthly FOS targets have been set yet.', 'अभी कोई मासिक FOS Target सेट नहीं किया गया है।'),
      emptyStateActionLabel: biText(lang, 'Set Monthly Targets in Field Sales (SFA) →', 'Field Sales (SFA) में Monthly Target सेट करें →'),
      emptyStateTargetTab: 'sfa',
      hasData: filteredTargets.length > 0
    };
  }

  // ===== 4. STRIKE RATE AND NO-ORDER REASONS =====
  if (reportId === 'strike_rate_no_order') {
    const fosStats = new Map<string, { name: string; calls: number; orders: number; noOrders: number }>();
    const reasonCounts = new Map<string, number>();

    for (const v of visits) {
      if (v.outcome === 'NOT_VISITED') continue;
      const name = v.salespersonName || v.salespersonUid;
      const cur = fosStats.get(v.salespersonUid) ?? { name, calls: 0, orders: 0, noOrders: 0 };
      cur.calls += 1;
      if (v.outcome === 'ORDER_TAKEN' || v.status === 'ORDER_BOOKED') cur.orders += 1;
      if (v.outcome === 'NO_ORDER') {
        cur.noOrders += 1;
        const rKey = v.noOrderReason ?? 'STOCK_AVAILABLE';
        reasonCounts.set(rKey, (reasonCounts.get(rKey) ?? 0) + 1);
      }
      fosStats.set(v.salespersonUid, cur);
    }

    const totalCalls = Array.from(fosStats.values()).reduce((s, x) => s + x.calls, 0);
    const totalOrders = Array.from(fosStats.values()).reduce((s, x) => s + x.orders, 0);
    const overallStrike = totalCalls > 0 ? round2((totalOrders / totalCalls) * 100) : 0;

    const rows: ReportTableRow[] = Array.from(fosStats.entries()).map(([uid, s]) => {
      const sr = s.calls > 0 ? round2((s.orders / s.calls) * 100) : 0;
      const tone = sr >= 60 ? 'good' : sr >= 35 ? 'watch' : 'bad';
      return {
        id: uid,
        drillKey: uid,
        sortValue: sr,
        sortLabel: s.name,
        tone,
        cells: {
          fos: s.name,
          calls: s.calls,
          orders: s.orders,
          noOrders: s.noOrders,
          strikeRate: `${sr}%`
        }
      };
    });

    const sortedRows = applyRowSort(rows, filters.sortBy);
    const barData: ChartDatum[] = sortedRows.map((r) => ({
      id: r.id,
      label: String(r.cells.fos),
      value: r.sortValue,
      valueLabel: `${r.sortValue}%`,
      statusTag: r.tone === 'good' ? biText(lang, 'Strong', 'मज़बूत') : r.tone === 'watch' ? biText(lang, 'Watch', 'ध्यान दें') : biText(lang, 'Low', 'कम'),
      tone: r.tone,
      drillKey: r.drillKey
    }));

    const donutData: ChartDatum[] = Array.from(reasonCounts.entries()).map(([reason, count]) => ({
      id: reason,
      label: getNoOrderReasonLabel(reason as FieldVisit['noOrderReason'], lang),
      value: count,
      tone: reason === 'OWES_PAYMENT' || reason === 'PRICE_ISSUE' ? 'bad' : 'watch',
      drillKey: reason
    }));

    return {
      id: 'strike_rate_no_order',
      number: 4,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'Strike Rate & No-Order Reasons', 'Strike Rate और No-Order कारण'),
      subtitle: biText(lang, 'Order conversion % per FOS & breakdown of why shops did not buy', 'हर FOS का Order कन्वर्ज़न % और दुकान से Order न मिलने के कारण'),
      summaryCards: [
        { label: biText(lang, 'Overall Strike Rate', 'कुल Strike Rate'), value: `${overallStrike}%`, tone: overallStrike >= 55 ? 'good' : overallStrike >= 30 ? 'watch' : 'bad' },
        { label: biText(lang, 'Total Calls', 'कुल Calls'), value: String(totalCalls), tone: 'info' },
        { label: biText(lang, 'No-Order Calls', 'बिना Order Calls'), value: String(Array.from(reasonCounts.values()).reduce((a, b) => a + b, 0)), tone: 'watch' }
      ],
      mainChart: {
        id: 'strike-rate-bar',
        type: 'bar',
        title: biText(lang, 'Strike Rate % per FOS', 'हर FOS का Strike Rate %'),
        unit: 'PCT',
        data: barData
      },
      secondaryChart: {
        id: 'no-order-reasons-donut',
        type: 'donut',
        title: biText(lang, 'No-Order Reasons', 'Order न मिलने के कारण'),
        unit: 'COUNT',
        data: donutData
      },
      columns: [
        { key: 'fos', label: biText(lang, 'FOS', 'FOS') },
        { key: 'calls', label: biText(lang, 'Total Calls', 'कुल Calls'), align: 'right' },
        { key: 'orders', label: biText(lang, 'Orders', 'Orders'), align: 'right' },
        { key: 'noOrders', label: biText(lang, 'No Order', 'No Order'), align: 'right' },
        { key: 'strikeRate', label: biText(lang, 'Strike Rate', 'Strike Rate'), align: 'right' }
      ],
      rows: sortedRows,
      whatToDo: biText(
        lang,
        'If "Owes Payment" leads no-order reasons, collect partial UPI first; if "Price Issue", share active slab schemes.',
        'अगर "पुराना Payment बाकी" मुख्य कारण है तो पहले आंशिक UPI वसूली करें; "Rate मसला" हो तो सक्रिय Scheme दिखाएँ।'
      ),
      howCalculated: biText(
        lang,
        'Strike Rate % = (Visits with Order Taken ÷ Total Completed Visits) × 100. No-Order Reasons count each reason picked on No-Order calls.',
        'Strike Rate % = (Order वाली Visits ÷ कुल पूरी Visits) × 100।'
      ),
      emptyStateMessage: biText(lang, 'No completed visits recorded yet to compute strike rate.', 'Strike Rate निकालने के लिए अभी कोई Visit लॉग नहीं है।'),
      emptyStateActionLabel: biText(lang, 'Log Visits in Field Sales (SFA) →', 'Field Sales (SFA) में Visit लॉग करें →'),
      emptyStateTargetTab: 'sfa',
      hasData: totalCalls > 0
    };
  }

  // ===== 5. CALL PRODUCTIVITY TREND =====
  if (reportId === 'call_productivity_trend') {
    const byWeek = new Map<string, { calls: number; productive: number; linesSum: number; lineOrders: number }>();
    for (const v of visits) {
      if (v.outcome === 'NOT_VISITED') continue;
      const wk = weekBucketLabel(v.date);
      const cur = byWeek.get(wk) ?? { calls: 0, productive: 0, linesSum: 0, lineOrders: 0 };
      cur.calls += 1;
      if (v.outcome === 'ORDER_TAKEN' || v.status === 'ORDER_BOOKED') {
        cur.productive += 1;
        cur.linesSum += v.linesCount ?? 2;
        cur.lineOrders += 1;
      }
      byWeek.set(wk, cur);
    }
    // Supplement with invoice lines if visits are sparse
    for (const inv of invoices) {
      const wk = weekBucketLabel(inv.invoiceDate);
      const cur = byWeek.get(wk) ?? { calls: 0, productive: 0, linesSum: 0, lineOrders: 0 };
      if (cur.calls === 0) {
        cur.calls += 1;
        cur.productive += 1;
        cur.linesSum += Math.max(1, inv.lines.length);
        cur.lineOrders += 1;
      }
      byWeek.set(wk, cur);
    }

    const weeks = Array.from(byWeek.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const rows: ReportTableRow[] = weeks.map(([wk, s]) => {
      const prodPct = s.calls > 0 ? round2((s.productive / s.calls) * 100) : 0;
      const avgLpc = s.lineOrders > 0 ? round2(s.linesSum / s.lineOrders) : 0;
      return {
        id: wk,
        drillKey: wk,
        sortValue: prodPct,
        sortLabel: wk,
        tone: prodPct >= 60 ? 'good' : 'watch',
        cells: {
          week: wk,
          calls: s.calls,
          productive: s.productive,
          productivePct: `${prodPct}%`,
          lpc: avgLpc
        }
      };
    });

    const lineData: ChartDatum[] = weeks.map(([wk, s]) => {
      const prodPct = s.calls > 0 ? round2((s.productive / s.calls) * 100) : 0;
      const avgLpc = s.lineOrders > 0 ? round2(s.linesSum / s.lineOrders) : 0;
      return {
        id: wk,
        label: wk,
        value: prodPct,
        secondaryValue: avgLpc,
        valueLabel: `${prodPct}%`,
        drillKey: wk,
        detailText: `${wk}: ${prodPct}% productive • ${avgLpc} lines/call`
      };
    });

    const avgProd = rows.length > 0 ? round2(rows.reduce((s, r) => s + r.sortValue, 0) / rows.length) : 0;
    const avgLpcAll = rows.length > 0 ? round2(rows.reduce((s, r) => s + Number(r.cells.lpc), 0) / rows.length) : 0;

    return {
      id: 'call_productivity_trend',
      number: 5,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'Call Productivity Trend', 'Call प्रोडक्टिविटी ट्रेंड'),
      subtitle: biText(lang, 'Weekly productive calls % and average lines per call', 'साप्ताहिक प्रोडक्टिव Calls % और औसत Lines per Call'),
      summaryCards: [
        { label: biText(lang, 'Avg Productive %', 'औसत प्रोडक्टिव %'), value: `${avgProd}%`, tone: avgProd >= 60 ? 'good' : 'watch' },
        { label: biText(lang, 'Avg Lines / Call', 'औसत Lines / Call'), value: String(avgLpcAll), tone: avgLpcAll >= 3 ? 'good' : 'watch' },
        { label: biText(lang, 'Weeks Tracked', 'कुल सप्ताह'), value: String(weeks.length), tone: 'info' }
      ],
      mainChart: {
        id: 'call-productivity-line',
        type: 'line',
        title: biText(lang, 'Weekly Productive Calls % & Lines per Call', 'साप्ताहिक प्रोडक्टिव Calls % और Lines/Call'),
        unit: 'PCT',
        seriesLabels: [biText(lang, 'Productive %', 'प्रोडक्टिव %'), biText(lang, 'Lines / Call', 'Lines / Call')],
        data: lineData
      },
      columns: [
        { key: 'week', label: biText(lang, 'Week', 'सप्ताह') },
        { key: 'calls', label: biText(lang, 'Calls', 'Calls'), align: 'right' },
        { key: 'productive', label: biText(lang, 'Productive', 'प्रोडक्टिव'), align: 'right' },
        { key: 'productivePct', label: biText(lang, 'Productive %', 'प्रोडक्टिव %'), align: 'right' },
        { key: 'lpc', label: biText(lang, 'Lines / Call', 'Lines / Call'), align: 'right' }
      ],
      rows: applyRowSort(rows, filters.sortBy),
      whatToDo: avgLpcAll < 3.5
        ? biText(lang, 'Coach FOS to pitch 2 must-sell SKUs on every call to lift average lines per call above 4.', 'हर FOS को हर दुकान पर 2 ज़रूरी SKUs साथ में पिच करने की सलाह दें ताकि Lines/Call 4 के पार जाए।')
        : biText(lang, 'Great range selling! Keep cross-selling new launches to Class A & B outlets.', 'बढ़िया रेंज सेलिंग! Class A व B दुकानों में नए आइटम जोड़ते रहें।'),
      howCalculated: biText(
        lang,
        'Weekly Productive % = (Order Calls ÷ Total Calls) × 100 grouped by calendar week. Lines / Call = Total SKU lines ordered ÷ Order Calls.',
        'साप्ताहिक प्रोडक्टिव % = (Order Calls ÷ कुल Calls) × 100। Lines/Call = कुल आइटम लाइन्स ÷ Order Calls।'
      ),
      emptyStateMessage: biText(lang, 'No weekly visit or billing activity yet.', 'साप्ताहिक ट्रेंड के लिए अभी कोई Visit या Bill डेटा नहीं है।'),
      emptyStateActionLabel: biText(lang, 'Log Field Visits in SFA →', 'SFA में Visit लॉग करें →'),
      emptyStateTargetTab: 'sfa',
      hasData: weeks.length > 0
    };
  }

  // ===== 6. NEW RETAILER ADDS =====
  if (reportId === 'new_retailer_adds') {
    const filteredTargets = dataset.targets.filter((t) => filters.fosUid === 'ALL' || t.salespersonUid === filters.fosUid);
    const invoicedRetailerIds = new Set(dataset.invoices.filter((i) => i.status !== 'CANCELLED').map((i) => i.retailerId));
    const filteredRetailers = dataset.retailers.filter((r) => filterRetailerByMeta(r, filters, beatSet));
    const convertedCount = filteredRetailers.filter((r) => invoicedRetailerIds.has(r.id) || Boolean(r.lastOrderDate)).length;
    const convPct = filteredRetailers.length > 0 ? round2((convertedCount / filteredRetailers.length) * 100) : 0;

    const rows: ReportTableRow[] = filteredTargets.map((t) => {
      const added = t.newRetailersAchieved ?? 0;
      const target = t.newRetailersTarget ?? 0;
      const weeklyAvg = round2(added / 4);
      const tone = target > 0 && added >= target ? 'good' : added > 0 ? 'watch' : 'bad';
      return {
        id: t.id,
        drillKey: t.salespersonUid,
        sortValue: added,
        sortLabel: t.salespersonName,
        tone,
        cells: {
          fos: t.salespersonName,
          month: t.month,
          added,
          target,
          perWeek: weeklyAvg,
          firstOrderConv: `${convPct}%`
        }
      };
    });

    const sortedRows = applyRowSort(rows, filters.sortBy);
    const barData: ChartDatum[] = sortedRows.map((r) => ({
      id: r.id,
      label: String(r.cells.fos),
      value: Number(r.cells.added),
      secondaryValue: Number(r.cells.target),
      valueLabel: `${r.cells.added} (${r.cells.perWeek}/wk)`,
      tone: r.tone,
      drillKey: r.drillKey
    }));

    return {
      id: 'new_retailer_adds',
      number: 6,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'New Retailer Adds & Conversion', 'नए Retailers और First-Order कन्वर्ज़न'),
      subtitle: biText(lang, 'New outlets added per FOS per week & first-order conversion %', 'हर FOS द्वारा जोड़े गए नए ग्राहक (साप्ताहिक) और पहला Order %'),
      summaryCards: [
        { label: biText(lang, 'Total New Adds', 'कुल नए Retailers'), value: String(rows.reduce((s, r) => s + Number(r.cells.added), 0)), tone: 'good' },
        { label: biText(lang, '1st-Order Conversion', '1st-Order कन्वर्ज़न'), value: `${convPct}%`, tone: convPct >= 60 ? 'good' : 'watch' },
        { label: biText(lang, 'Active Retailers', 'सक्रिय दुकानें'), value: String(filteredRetailers.length), tone: 'info' }
      ],
      mainChart: {
        id: 'new-retailers-bar',
        type: 'bar',
        title: biText(lang, 'New Retailers Added per FOS', 'हर FOS द्वारा जोड़े नए Retailers'),
        unit: 'COUNT',
        data: barData
      },
      columns: [
        { key: 'fos', label: biText(lang, 'FOS', 'FOS') },
        { key: 'month', label: biText(lang, 'Month', 'महीना') },
        { key: 'added', label: biText(lang, 'Added', 'जोड़े'), align: 'right' },
        { key: 'target', label: biText(lang, 'Target', 'लक्ष्य'), align: 'right' },
        { key: 'perWeek', label: biText(lang, 'Avg / Week', 'औसत / हफ़्ता'), align: 'right' },
        { key: 'firstOrderConv', label: biText(lang, '1st Order %', '1st Order %'), align: 'right' }
      ],
      rows: sortedRows,
      whatToDo: biText(
        lang,
        'Follow up with newly added outlets that have zero invoices yet — offer a small trial pack order on the next beat.',
        'जिन नए Retailers का अभी पहला Bill नहीं बना है, उन्हें अगले Beat पर छोटा ट्रायल ऑर्डर दें।'
      ),
      howCalculated: biText(
        lang,
        'Weekly Rate = New Retailers Added ÷ 4 weeks. First-Order Conversion % = (Retailers with ≥ 1 invoice or lastOrderDate ÷ Total Active Retailers) × 100.',
        'साप्ताहिक औसत = नए Retailers ÷ 4। 1st-Order कन्वर्ज़न % = (कम से कम 1 Order वाले Retailers ÷ कुल Retailers) × 100।'
      ),
      emptyStateMessage: biText(lang, 'No FOS new-retailer targets or additions recorded yet.', 'अभी कोई नया Retailer Target या Entry दर्ज नहीं है।'),
      emptyStateActionLabel: biText(lang, 'Add Retailers in Masters →', 'Masters में नए Retailer जोड़ें →'),
      emptyStateTargetTab: 'masters',
      hasData: sortedRows.length > 0
    };
  }

  // ===== 7. FOS INCENTIVE STATEMENT =====
  if (reportId === 'fos_incentive_statement') {
    const filteredTargets = dataset.targets.filter((t) => filters.fosUid === 'ALL' || t.salespersonUid === filters.fosUid);
    const rows: ReportTableRow[] = filteredTargets.map((t) => {
      const inc = calculateSalesIncentive(t);
      const tone = inc.tier === 'ACCELERATOR' ? 'good' : inc.tier === 'STANDARD' ? 'info' : 'watch';
      return {
        id: t.id,
        drillKey: t.salespersonUid,
        sortValue: inc.incentiveAmount,
        sortLabel: t.salespersonName,
        tone,
        cells: {
          fos: t.salespersonName,
          month: t.month,
          achieved: formatINR(t.achievedAmount),
          achievementPct: `${inc.achievementPercent}%`,
          tier: inc.tier,
          incentive: formatINR(inc.incentiveAmount)
        }
      };
    });
    const sortedRows = applyRowSort(rows, filters.sortBy);
    const totalIncentive = round2(sortedRows.reduce((s, r) => s + r.sortValue, 0));

    return {
      id: 'fos_incentive_statement',
      number: 7,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'FOS Incentive Statement', 'FOS Incentive स्टेटमेंट'),
      subtitle: biText(lang, 'Commission earned per FOS based on 80% threshold & 100% 1.5x accelerator', '80% थ्रेशहोल्ड और 100% पर 1.5x एक्सेलरेटर के अनुसार Incentive'),
      summaryCards: [
        { label: biText(lang, 'Total Incentive Payable', 'कुल देय Incentive'), value: formatINR(totalIncentive), tone: 'good' },
        { label: biText(lang, 'Qualifying FOS', 'योग्य FOS'), value: String(sortedRows.filter((r) => r.sortValue > 0).length), tone: 'info' },
        { label: biText(lang, '1.5x Accelerator', '1.5x बोनस पाने वाले'), value: String(sortedRows.filter((r) => r.cells.tier === 'ACCELERATOR').length), tone: 'good' }
      ],
      mainChart: {
        id: 'fos-incentive-bar',
        type: 'bar',
        title: biText(lang, 'Incentive Earned per FOS (₹)', 'हर FOS का Incentive (₹)'),
        unit: 'INR',
        data: sortedRows.map((r) => ({
          id: r.id,
          label: String(r.cells.fos),
          value: r.sortValue,
          valueLabel: formatINR(r.sortValue),
          statusTag: String(r.cells.tier),
          tone: r.tone,
          drillKey: r.drillKey
        }))
      },
      columns: [
        { key: 'fos', label: biText(lang, 'FOS', 'FOS') },
        { key: 'month', label: biText(lang, 'Month', 'महीना') },
        { key: 'achieved', label: biText(lang, 'Achieved', 'हासिल Sales'), align: 'right' },
        { key: 'achievementPct', label: biText(lang, 'Ach %', 'हासिल %'), align: 'right' },
        { key: 'tier', label: biText(lang, 'Tier', 'स्लैब') },
        { key: 'incentive', label: biText(lang, 'Incentive', 'Incentive'), align: 'right' }
      ],
      rows: sortedRows,
      whatToDo: biText(
        lang,
        'Share this statement with FOS mid-month so reps near 80% or 100% push to unlock the next slab.',
        'महीने के बीच में यह स्टेटमेंट FOS के साथ शेयर करें ताकि 80% या 100% के करीब वाले अगला स्लैब हासिल कर सकें।'
      ),
      howCalculated: biText(
        lang,
        'Below 80% target = ₹0. 80%–99.99% = Achieved × Base Incentive %. 100%+ = Achieved × Base Incentive % × 1.5x Accelerator.',
        '80% से कम = ₹0। 80%–99.99% = हासिल Sales × Base %। 100% या अधिक = हासिल Sales × Base % × 1.5 गुना।'
      ),
      emptyStateMessage: biText(lang, 'No FOS targets configured yet to calculate incentives.', 'Incentive गणना के लिए अभी कोई FOS Target नहीं है।'),
      emptyStateActionLabel: biText(lang, 'Configure Targets in Field Sales (SFA) →', 'Field Sales (SFA) में Target सेट करें →'),
      emptyStateTargetTab: 'sfa',
      hasData: sortedRows.length > 0
    };
  }

  // ===== 8. ATTENDANCE AND TIME-ON-MARKET =====
  if (reportId === 'attendance_market_time') {
    const filteredAtt = dataset.attendance.filter((a) => {
      if (!isDateInRange(a.date, filters.fromDate, filters.toDate)) return false;
      if (filters.fosUid !== 'ALL' && a.salespersonUid !== filters.fosUid) return false;
      return true;
    });

    const hoursByFos = new Map<string, { name: string; totalHours: number; presentDays: number; leaveDays: number }>();
    for (const a of filteredAtt) {
      const cur = hoursByFos.get(a.salespersonUid) ?? { name: a.salespersonName, totalHours: 0, presentDays: 0, leaveDays: 0 };
      if (a.status === 'LEAVE') {
        cur.leaveDays += 1;
      } else {
        cur.presentDays += 1;
        cur.totalHours = round2(cur.totalHours + parseHoursBetween(a.dayStartTime, a.dayEndTime));
      }
      hoursByFos.set(a.salespersonUid, cur);
    }

    const barData: ChartDatum[] = Array.from(hoursByFos.entries()).map(([uid, info]) => {
      const avgHrs = info.presentDays > 0 ? round2(info.totalHours / info.presentDays) : 0;
      const tone = avgHrs >= 7 ? 'good' : avgHrs >= 4 ? 'watch' : 'bad';
      return {
        id: uid,
        label: info.name,
        value: avgHrs,
        valueLabel: `${avgHrs}h/d`,
        statusTag: info.leaveDays > 0 ? `${info.leaveDays}L` : `${info.presentDays}P`,
        tone,
        drillKey: uid,
        detailText: `${info.name}: ${info.totalHours}h total across ${info.presentDays} present day(s)`
      };
    });

    const rows: ReportTableRow[] = filteredAtt.map((a) => {
      const hrs = a.status === 'LEAVE' ? 0 : parseHoursBetween(a.dayStartTime, a.dayEndTime);
      return {
        id: a.id,
        drillKey: a.salespersonUid,
        sortValue: hrs,
        sortLabel: `${a.salespersonName} ${a.date}`,
        tone: a.status === 'LEAVE' ? 'watch' : hrs >= 7 ? 'good' : 'info',
        cells: {
          fos: a.salespersonName,
          date: a.date,
          status: a.status,
          start: a.dayStartTime ?? '—',
          end: a.dayEndTime ?? (a.status === 'PRESENT' ? biText(lang, 'Active', 'चालू') : '—'),
          hours: a.status === 'LEAVE' ? (a.leaveReason ?? 'Leave') : `${hrs}h`
        }
      };
    });

    const presentCount = filteredAtt.filter((a) => a.status === 'PRESENT').length;
    const leaveCount = filteredAtt.filter((a) => a.status === 'LEAVE').length;

    return {
      id: 'attendance_market_time',
      number: 8,
      categoryId: 'FOS_PRODUCTIVITY',
      title: biText(lang, 'Attendance & Time-on-Market', 'Attendance और मार्केट में समय'),
      subtitle: biText(lang, 'Average market hours per FOS & daily Day Start / Day End log', 'हर FOS के मार्केट में घंटे और रोज़ का Day Start / End लॉग'),
      summaryCards: [
        { label: biText(lang, 'Present Logs', 'हाज़िर दिन'), value: String(presentCount), tone: 'good' },
        { label: biText(lang, 'Leave Days', 'छुट्टी (Leave)'), value: String(leaveCount), tone: leaveCount > 0 ? 'watch' : 'good' },
        { label: biText(lang, 'Avg Hours / Day', 'औसत घंटे / दिन'), value: `${barData.length > 0 ? round2(barData.reduce((s, d) => s + d.value, 0) / barData.length) : 0}h`, tone: 'info' }
      ],
      mainChart: {
        id: 'attendance-hours-bar',
        type: 'bar',
        title: biText(lang, 'Average Hours in Market per FOS', 'हर FOS: मार्केट में औसत घंटे'),
        unit: 'HOURS',
        data: barData
      },
      columns: [
        { key: 'fos', label: biText(lang, 'FOS', 'FOS') },
        { key: 'date', label: biText(lang, 'Date', 'तारीख') },
        { key: 'status', label: biText(lang, 'Status', 'स्थिति') },
        { key: 'start', label: biText(lang, 'Day Start', 'Start') },
        { key: 'end', label: biText(lang, 'Day End', 'End') },
        { key: 'hours', label: biText(lang, 'Hours / Reason', 'घंटे / कारण'), align: 'right' }
      ],
      rows: applyRowSort(rows, filters.sortBy),
      whatToDo: biText(
        lang,
        'Ensure every FOS taps Day Start before 9:30 AM and Day End after their final shop call.',
        'सुनिश्चित करें कि हर FOS सुबह 9:30 से पहले Day Start और अंतिम दुकान के बाद Day End ज़रूर दबाए।'
      ),
      howCalculated: biText(
        lang,
        'Hours in Market = Day End Time − Day Start Time (active ongoing days estimate 7.5h until Day End is recorded). Leave days count as 0h.',
        'मार्केट घंटे = Day End समय − Day Start समय (चालू दिन के लिए 7.5 घंटे अनुमान)। Leave = 0 घंटे।'
      ),
      emptyStateMessage: biText(lang, 'No FOS attendance logs found in this date range.', 'इस अवधि के लिए कोई Attendance लॉग नहीं है।'),
      emptyStateActionLabel: biText(lang, 'Mark Attendance in Field Sales (SFA) →', 'Field Sales (SFA) में Attendance मार्क करें →'),
      emptyStateTargetTab: 'sfa',
      hasData: filteredAtt.length > 0
    };
  }

  // ===== 9. OUTLET-WISE SALES & DROP-IN-SALES RETAILERS (DOWN >30%) =====
  if (reportId === 'outlet_sales_drop') {
    const salesByRet = new Map<string, { name: string; total: number; recent: number; earlier: number; count: number; cls: string }>();
    for (const inv of invoices) {
      const ret = retMap.get(inv.retailerId);
      const cur = salesByRet.get(inv.retailerId) ?? {
        name: inv.retailerName,
        total: 0,
        recent: 0,
        earlier: 0,
        count: 0,
        cls: ret?.outletClass ?? 'B'
      };
      cur.total = round2(cur.total + inv.grandTotal);
      cur.count += 1;
      const age = diffDaysIso(inv.invoiceDate, refDate);
      if (age <= 7) cur.recent = round2(cur.recent + inv.grandTotal);
      else cur.earlier = round2(cur.earlier + inv.grandTotal);
      salesByRet.set(inv.retailerId, cur);
    }

    const allOutletRows: ReportTableRow[] = Array.from(salesByRet.entries()).map(([rid, info]) => {
      // Compare recent half vs earlier half to identify >30% drop
      const changePct =
        info.earlier > 0
          ? round2(((info.recent - info.earlier) / info.earlier) * 100)
          : info.recent > 0
            ? 100
            : 0;
      const isDrop = info.earlier > 0 && changePct <= -30;
      return {
        id: rid,
        drillKey: rid,
        sortValue: info.total,
        sortLabel: info.name,
        tone: isDrop ? 'bad' : changePct >= 0 ? 'good' : 'watch',
        phoneForCall: retMap.get(rid)?.phone,
        cells: {
          retailer: info.name,
          outletClass: `Class ${info.cls}`,
          bills: info.count,
          totalSales: formatINR(info.total),
          changePct: `${changePct > 0 ? '+' : ''}${changePct}%`,
          status: isDrop ? biText(lang, 'Drop >30%', '30%+ गिरावट') : biText(lang, 'Stable', 'स्थिर')
        }
      };
    });

    const sortedRows = applyRowSort(allOutletRows, filters.sortBy);
    const top10Bars: ChartDatum[] = collapseTop10WithOthers(
      [...allOutletRows]
        .sort((a, b) => b.sortValue - a.sortValue)
        .map((r) => ({
          id: r.id,
          label: String(r.cells.retailer),
          value: r.sortValue,
          valueLabel: formatINR(r.sortValue),
          tone: r.tone,
          drillKey: r.drillKey
        })),
      lang,
      10
    );

    const dropBars: ChartDatum[] = allOutletRows
      .filter((r) => r.tone === 'bad')
      .map((r) => ({
        id: `drop-${r.id}`,
        label: String(r.cells.retailer),
        value: Math.abs(parseFloat(String(r.cells.changePct)) || 0),
        valueLabel: String(r.cells.changePct),
        tone: 'bad' as const,
        drillKey: r.drillKey
      }));

    return {
      id: 'outlet_sales_drop',
      number: 9,
      categoryId: 'SALES_RETAILER',
      title: biText(lang, 'Outlet-Wise Sales & Drop >30%', 'दुकान-वार Sales और 30%+ गिरावट'),
      subtitle: biText(lang, 'Top 10 retailers by billing & outlets whose sales dropped >30%', 'Top 10 दुकानें और वे दुकानें जिनकी खरीद 30% से ज़्यादा गिरी'),
      summaryCards: [
        { label: biText(lang, 'Billed Outlets', 'बिलिंग वाली दुकानें'), value: String(allOutletRows.length), tone: 'info' },
        { label: biText(lang, 'Total Sales', 'कुल Sales'), value: formatINR(round2(allOutletRows.reduce((s, r) => s + r.sortValue, 0))), tone: 'good' },
        { label: biText(lang, 'Drop >30% Outlets', '30%+ गिरावट दुकानें'), value: String(dropBars.length), tone: dropBars.length > 0 ? 'bad' : 'good' }
      ],
      mainChart: {
        id: 'outlet-top10-bar',
        type: 'horizontal_bar',
        title: biText(lang, 'Top 10 Outlets by Sales (₹)', 'Top 10 दुकानें — कुल Sales (₹)'),
        unit: 'INR',
        data: top10Bars
      },
      secondaryChart: dropBars.length > 0 ? {
        id: 'outlet-drop-bar',
        type: 'bar',
        title: biText(lang, 'Drop-in-Sales Retailers (% Drop)', '30%+ गिरावट वाली दुकानें (% गिरावट)'),
        unit: 'PCT',
        data: dropBars
      } : undefined,
      columns: [
        { key: 'retailer', label: biText(lang, 'Retailer', 'ग्राहक / दुकान') },
        { key: 'outletClass', label: biText(lang, 'Class', 'Class') },
        { key: 'bills', label: biText(lang, 'Bills', 'Bills'), align: 'right' },
        { key: 'totalSales', label: biText(lang, 'Sales', 'कुल Sales'), align: 'right' },
        { key: 'changePct', label: biText(lang, 'Change %', 'बदलाव %'), align: 'right' },
        { key: 'status', label: biText(lang, 'Status', 'स्थिति') }
      ],
      rows: sortedRows,
      whatToDo: dropBars.length > 0
        ? biText(lang, `Visit the ${dropBars.length} drop-in-sales outlet(s) personally this week to check competitor offers or service gaps.`, `जिन ${dropBars.length} दुकानों की खरीद 30% से ज़्यादा गिरी है, वहाँ इस हफ़्ते खुद मिलकर कारण जानें।`)
        : biText(lang, 'No major >30% sales drops detected — expand SKU width in your Top 10 outlets.', 'किसी दुकान में 30%+ गिरावट नहीं है — Top 10 दुकानों में नए SKUs बढ़ाएँ।'),
      howCalculated: biText(
        lang,
        'Outlet Sales = sum of non-cancelled GST invoice grand totals. Drop % compares recent 7-day sales against earlier period sales; flagged red when drop exceeds 30%.',
        'दुकान Sales = सभी सक्रिय GST Bills का जोड़। हाल के 7 दिन की तुलना पिछले समय से की जाती है; 30%+ गिरावट लाल निशान में दिखती है।'
      ),
      emptyStateMessage: biText(lang, 'No invoices found in this date range to compare outlet sales.', 'इस अवधि में कोई GST Bill नहीं मिला।'),
      emptyStateActionLabel: biText(lang, 'Create a GST Bill in Billing →', 'Billing में नया GST Bill बनाएँ →'),
      emptyStateTargetTab: 'billing',
      hasData: sortedRows.length > 0
    };
  }

  // ===== 10. LAPSED RETAILERS (30/60/90 DAYS) =====
  if (reportId === 'lapsed_retailers') {
    const pastSalesByRet = new Map<string, number>();
    const lastInvByRet = new Map<string, string>();
    for (const inv of dataset.invoices) {
      if (inv.status === 'CANCELLED') continue;
      pastSalesByRet.set(inv.retailerId, round2((pastSalesByRet.get(inv.retailerId) ?? 0) + inv.grandTotal));
      const curLast = lastInvByRet.get(inv.retailerId);
      if (!curLast || inv.invoiceDate > curLast) lastInvByRet.set(inv.retailerId, inv.invoiceDate);
    }

    const buckets: Record<string, number> = { '30–60d': 0, '61–90d': 0, '90+d / Never': 0, 'Active (<30d)': 0 };
    const rows: ReportTableRow[] = [];

    for (const r of dataset.retailers) {
      if (!filterRetailerByMeta(r, filters, beatSet)) continue;
      const lastOrder = lastInvByRet.get(r.id) || r.lastOrderDate;
      const gapDays = lastOrder ? Math.max(0, diffDaysIso(lastOrder, refDate)) : 95;
      const pastVal = pastSalesByRet.get(r.id) ?? r.outstandingBalance;

      let bucket = 'Active (<30d)';
      if (!lastOrder || gapDays > 90) bucket = '90+d / Never';
      else if (gapDays > 60) bucket = '61–90d';
      else if (gapDays >= 30) bucket = '30–60d';
      buckets[bucket] += 1;

      if (bucket !== 'Active (<30d)') {
        rows.push({
          id: r.id,
          drillKey: bucket,
          sortValue: pastVal,
          sortLabel: r.name,
          tone: bucket === '90+d / Never' ? 'bad' : 'watch',
          phoneForCall: r.phone,
          whatsappText: `Namaste ${r.name}, we missed your recent order at ${dataset.companySettings.legalName}. Let us know what stock you need today!`,
          cells: {
            retailer: r.name,
            outletClass: `Class ${r.outletClass ?? 'B'}`,
            lastOrder: lastOrder ?? biText(lang, 'No Order Yet', 'अभी Order नहीं'),
            bucket,
            pastValue: formatINR(pastVal)
          }
        });
      }
    }

    const donutData: ChartDatum[] = Object.entries(buckets)
      .filter(([, cnt]) => cnt > 0)
      .map(([bk, cnt]) => ({
        id: bk,
        label: bk,
        value: cnt,
        tone: bk === 'Active (<30d)' ? 'good' : bk === '90+d / Never' ? 'bad' : 'watch',
        drillKey: bk
      }));

    return {
      id: 'lapsed_retailers',
      number: 10,
      categoryId: 'SALES_RETAILER',
      title: biText(lang, 'Lapsed Retailers (30 / 60 / 90 Days)', 'रुके हुए Retailers (30 / 60 / 90 दिन)'),
      subtitle: biText(lang, 'Retailers who stopped ordering, sorted by past business value', 'जिन दुकानों से 30/60/90 दिन से Order नहीं आया — पिछले वैल्यू के क्रम में'),
      summaryCards: [
        { label: biText(lang, 'Lapsed Outlets', 'रुकी दुकानें'), value: String(rows.length), tone: rows.length > 0 ? 'bad' : 'good' },
        { label: biText(lang, 'Active (<30d)', 'सक्रिय (<30 दिन)'), value: String(buckets['Active (<30d)']), tone: 'good' },
        { label: biText(lang, 'At-Risk Value', 'दांव पर वैल्यू'), value: formatINR(round2(rows.reduce((s, r) => s + r.sortValue, 0))), tone: 'watch' }
      ],
      mainChart: {
        id: 'lapsed-donut',
        type: 'donut',
        title: biText(lang, 'Retailers by Ordering Recency Bucket', 'Order अंतराल के अनुसार दुकानें'),
        unit: 'COUNT',
        data: donutData
      },
      columns: [
        { key: 'retailer', label: biText(lang, 'Retailer', 'दुकान') },
        { key: 'outletClass', label: biText(lang, 'Class', 'Class') },
        { key: 'lastOrder', label: biText(lang, 'Last Order', 'पिछला Order') },
        { key: 'bucket', label: biText(lang, 'Lapsed Bucket', 'अंतराल') },
        { key: 'pastValue', label: biText(lang, 'Past Value', 'पिछला वैल्यू'), align: 'right' }
      ],
      rows: applyRowSort(rows, filters.sortBy),
      whatToDo: rows.length > 0
        ? biText(lang, 'Call the top 5 high-value lapsed outlets today using the 1-tap Call/WhatsApp buttons below.', 'नीचे Call/WhatsApp बटन से सबसे बड़े 5 रुके हुए Customers को आज ही फॉलो-अप करें।')
        : biText(lang, 'All tracked retailers ordered within the last 30 days!', 'सभी Retailers ने पिछले 30 दिन में Order दिया है!'),
      howCalculated: biText(
        lang,
        'Days Since Last Order = Reference Date − max(last invoice date, retailer lastOrderDate). Buckets: <30d Active, 30–60d, 61–90d, 90+d / Never.',
        'अंतराल = आज की तारीख − आखिरी Order तारीख। 30–60, 61–90 और 90+ दिन की श्रेणी में बांटा गया है।'
      ),
      emptyStateMessage: biText(lang, 'No retailers found matching your filters.', 'इस फ़िल्टर में कोई Retailer नहीं मिला।'),
      emptyStateActionLabel: biText(lang, 'Manage Retailers in Masters →', 'Masters में Retailers देखें →'),
      emptyStateTargetTab: 'masters',
      hasData: dataset.retailers.length > 0
    };
  }

  // ===== 11. PRODUCT AND BRAND-WISE SALES, FAST AND SLOW MOVERS =====
  if (reportId === 'product_brand_movers') {
    const qtyBySku = new Map<string, number>();
    const revBySku = new Map<string, number>();
    for (const inv of invoices) {
      for (const ln of inv.lines) {
        qtyBySku.set(ln.skuId, (qtyBySku.get(ln.skuId) ?? 0) + ln.qty);
        revBySku.set(ln.skuId, round2((revBySku.get(ln.skuId) ?? 0) + ln.lineTotal));
      }
    }

    const filteredProducts = dataset.products.filter((p) => filters.category === 'ALL' || p.category === filters.category);
    const rows: ReportTableRow[] = filteredProducts.map((p) => {
      const qty = qtyBySku.get(p.id) ?? 0;
      const rev = revBySku.get(p.id) ?? 0;
      const velocity = qty >= 50 ? 'FAST' : qty > 0 ? 'SLOW' : 'NO_SALE';
      const tone = velocity === 'FAST' ? 'good' : velocity === 'SLOW' ? 'watch' : 'bad';
      return {
        id: p.id,
        drillKey: p.id,
        sortValue: rev,
        sortLabel: p.name,
        tone,
        cells: {
          product: p.name,
          brand: p.brand,
          category: p.category,
          qty,
          revenue: formatINR(rev),
          velocity: velocity === 'FAST' ? biText(lang, 'Fast Mover', 'तेज़ बिकाऊ') : velocity === 'SLOW' ? biText(lang, 'Slow Mover', 'धीमा') : biText(lang, 'Zero Sale', '0 बिक्री')
        }
      };
    });

    const desc = [...rows].sort((a, b) => b.sortValue - a.sortValue);
    const top10Bars: ChartDatum[] = collapseTop10WithOthers(
      desc.filter((r) => r.sortValue > 0).map((r) => ({
        id: r.id,
        label: String(r.cells.product),
        value: r.sortValue,
        valueLabel: formatINR(r.sortValue),
        tone: 'good' as const,
        drillKey: r.drillKey
      })),
      lang,
      10
    );

    const bottom10Bars: ChartDatum[] = [...rows]
      .sort((a, b) => Number(a.cells.qty) - Number(b.cells.qty))
      .slice(0, 10)
      .map((r) => ({
        id: `slow-${r.id}`,
        label: String(r.cells.product),
        value: Number(r.cells.qty),
        valueLabel: `${r.cells.qty} qty`,
        tone: Number(r.cells.qty) === 0 ? 'bad' as const : 'watch' as const,
        drillKey: r.drillKey
      }));

    return {
      id: 'product_brand_movers',
      number: 11,
      categoryId: 'SALES_RETAILER',
      title: biText(lang, 'Product & Brand Sales (Fast & Slow Movers)', 'Product और Brand Sales (तेज़ व धीमे आइटम)'),
      subtitle: biText(lang, 'Top 10 revenue drivers and Bottom 10 slow/zero-sale products', 'Top 10 तेज़ बिकने वाले और Bottom 10 धीमे आइटम'),
      summaryCards: [
        { label: biText(lang, 'Fast Movers', 'तेज़ बिकाऊ'), value: String(rows.filter((r) => r.tone === 'good').length), tone: 'good' },
        { label: biText(lang, 'Slow Movers', 'धीमे आइटम'), value: String(rows.filter((r) => r.tone === 'watch').length), tone: 'watch' },
        { label: biText(lang, 'Zero-Sale SKUs', '0 बिक्री वाले SKUs'), value: String(rows.filter((r) => r.tone === 'bad').length), tone: 'bad' }
      ],
      mainChart: {
        id: 'products-top10-hbar',
        type: 'horizontal_bar',
        title: biText(lang, 'Top 10 Products by Sales Value (₹)', 'Top 10 Products — कुल बिक्री (₹)'),
        unit: 'INR',
        data: top10Bars
      },
      secondaryChart: {
        id: 'products-bottom10-hbar',
        type: 'horizontal_bar',
        title: biText(lang, 'Bottom 10 Slow / Zero-Sale Products (Qty)', 'Bottom 10 धीमे / 0 बिक्री आइटम'),
        unit: 'COUNT',
        data: bottom10Bars
      },
      columns: [
        { key: 'product', label: biText(lang, 'Product', 'Product') },
        { key: 'brand', label: biText(lang, 'Brand', 'Brand') },
        { key: 'category', label: biText(lang, 'Category', 'श्रेणी') },
        { key: 'qty', label: biText(lang, 'Qty Sold', 'बिकी Qty'), align: 'right' },
        { key: 'revenue', label: biText(lang, 'Sales', 'बिक्री (₹)'), align: 'right' },
        { key: 'velocity', label: biText(lang, 'Velocity', 'गति') }
      ],
      rows: applyRowSort(rows, filters.sortBy),
      whatToDo: biText(
        lang,
        'Keep Top 10 fast movers stocked above 15 days cover; bundle zero-sale SKUs into trade schemes before expiry.',
        'Top 10 तेज़ आइटम्स का 15 दिन का Stock हमेशा रखें; 0 बिक्री वाले SKUs को Expiry से पहले Scheme में निकालें।'
      ),
      howCalculated: biText(
        lang,
        'Sales & Qty aggregate all non-cancelled GST invoice lines per SKU. Fast Mover ≥ 50 units sold; Slow = 1–49 units; Zero Sale = 0 units.',
        'सभी सक्रिय Bills की SKU लाइन्स जोड़कर निकाला गया। Fast ≥ 50 पीस, Slow = 1–49 पीस, Zero = 0 पीस।'
      ),
      emptyStateMessage: biText(lang, 'No products in catalog for this category filter.', 'इस श्रेणी में कोई Product नहीं मिला।'),
      emptyStateActionLabel: biText(lang, 'Add Products in Masters →', 'Masters में Products जोड़ें →'),
      emptyStateTargetTab: 'masters',
      hasData: rows.length > 0
    };
  }

  // ===== 12. SCHEME-WISE SALES AND BENEFIT GIVEN =====
  if (reportId === 'scheme_sales_benefit') {
    const rows: ReportTableRow[] = dataset.schemes.map((sch) => {
      const sku = skuMap.get(sch.skuId);
      let schemeSales = 0;
      let benefitGiven = 0;
      let billCount = 0;

      for (const inv of invoices) {
        for (const ln of inv.lines) {
          if (ln.skuId !== sch.skuId) continue;
          if (ln.qty >= sch.minQty) {
            billCount += 1;
            schemeSales = round2(schemeSales + ln.lineTotal);
            const discBen = ln.discountAmount > 0 ? ln.discountAmount : round2((ln.taxableValue * (sch.discountPercent ?? 0)) / 100);
            const freeBen = sch.type === 'FREE_QTY' ? round2((ln.freeQty > 0 ? ln.freeQty : Math.floor(ln.qty / Math.max(1, sch.minQty)) * (sch.freeQty ?? 0)) * ln.unitPrice) : 0;
            benefitGiven = round2(benefitGiven + discBen + freeBen);
          }
        }
      }
      const roi = benefitGiven > 0 ? round2(schemeSales / benefitGiven) : 0;
      return {
        id: sch.id,
        drillKey: sch.id,
        sortValue: schemeSales,
        sortLabel: sch.name,
        tone: schemeSales > 0 ? 'good' : 'watch',
        cells: {
          scheme: sch.name,
          product: sku?.name ?? sch.skuId,
          bills: billCount,
          sales: formatINR(schemeSales),
          benefit: formatINR(benefitGiven),
          roi: benefitGiven > 0 ? `${roi}x` : '—'
        }
      };
    });

    const sortedRows = applyRowSort(rows, filters.sortBy);
    const barData: ChartDatum[] = sortedRows.map((r) => {
      const benNum = Number(String(r.cells.benefit).replace(/[^0-9.-]/g, '')) || 0;
      return {
        id: r.id,
        label: String(r.cells.scheme),
        value: r.sortValue,
        secondaryValue: benNum,
        valueLabel: formatINR(r.sortValue),
        tone: r.tone,
        drillKey: r.drillKey,
        segments: [
          { key: 'sales', label: biText(lang, 'Sales', 'बिक्री'), value: r.sortValue, tone: 'good', patternIndex: 0 },
          { key: 'benefit', label: biText(lang, 'Benefit', 'छूट/फ्री'), value: benNum, tone: 'watch', patternIndex: 1 }
        ]
      };
    });

    return {
      id: 'scheme_sales_benefit',
      number: 12,
      categoryId: 'SALES_RETAILER',
      title: biText(lang, 'Scheme-Wise Sales & Benefit Given', 'Scheme-वार Sales और दिया गया लाभ'),
      subtitle: biText(lang, 'Sales generated vs discount/free-qty benefit per active scheme', 'हर Scheme से हुई बिक्री बनाम दी गई छूट या फ्री माल'),
      summaryCards: [
        { label: biText(lang, 'Active Schemes', 'सक्रिय Schemes'), value: String(dataset.schemes.length), tone: 'info' },
        { label: biText(lang, 'Scheme Sales', 'Scheme से Sales'), value: formatINR(round2(rows.reduce((s, r) => s + r.sortValue, 0))), tone: 'good' },
        { label: biText(lang, 'Benefit Given', 'दिया गया लाभ'), value: formatINR(round2(barData.reduce((s, d) => s + (d.secondaryValue ?? 0), 0))), tone: 'watch' }
      ],
      mainChart: {
        id: 'scheme-sales-benefit-bar',
        type: 'bar',
        grouped: true,
        title: biText(lang, 'Sales vs Benefit Given per Scheme (₹)', 'हर Scheme: Sales बनाम लाभ (₹)'),
        unit: 'INR',
        seriesLabels: [biText(lang, 'Sales', 'बिक्री'), biText(lang, 'Benefit', 'लाभ')],
        data: barData
      },
      columns: [
        { key: 'scheme', label: biText(lang, 'Scheme', 'Scheme') },
        { key: 'product', label: biText(lang, 'Product', 'आइटम') },
        { key: 'bills', label: biText(lang, 'Bills', 'Bills'), align: 'right' },
        { key: 'sales', label: biText(lang, 'Sales', 'बिक्री'), align: 'right' },
        { key: 'benefit', label: biText(lang, 'Benefit', 'लाभ'), align: 'right' },
        { key: 'roi', label: biText(lang, 'Sales / Benefit', 'रिटर्न'), align: 'right' }
      ],
      rows: sortedRows,
      whatToDo: biText(
        lang,
        'Submit principal scheme reimbursement claims for every rupee of benefit given above so margin stays protected.',
        'ऊपर दिए गए पूरे Scheme लाभ का Principal Claim तुरंत दर्ज करें ताकि आपका मार्जिन सुरक्षित रहे।'
      ),
      howCalculated: biText(
        lang,
        'Qualifying invoice lines (qty ≥ scheme minQty) sum into Scheme Sales. Benefit = line discount ₹ + (free qty × unit rate).',
        'Scheme शर्त (minQty) पूरी करने वाली Bill लाइन्स से Sales और छूट + फ्री पीस का मूल्य निकाला गया है।'
      ),
      emptyStateMessage: biText(lang, 'No trade schemes configured yet.', 'अभी कोई Trade Scheme नहीं बनाई गई है।'),
      emptyStateActionLabel: biText(lang, 'Create Schemes in Schemes & Transfer →', 'Schemes में नई स्कीम बनाएँ →'),
      emptyStateTargetTab: 'schemes',
      hasData: dataset.schemes.length > 0
    };
  }

  // ===== 13. DISCOUNT AND BELOW-COST SALES =====
  if (reportId === 'discount_below_cost') {
    const byDate = new Map<string, { gross: number; discount: number }>();
    for (const inv of invoices) {
      const cur = byDate.get(inv.invoiceDate) ?? { gross: 0, discount: 0 };
      for (const ln of inv.lines) {
        cur.gross = round2(cur.gross + ln.qty * ln.unitPrice);
        cur.discount = round2(cur.discount + ln.discountAmount);
      }
      byDate.set(inv.invoiceDate, cur);
    }

    const lineData: ChartDatum[] = Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dt, val]) => {
        const pct = val.gross > 0 ? round2((val.discount / val.gross) * 100) : 0;
        return {
          id: dt,
          label: dt.slice(5),
          value: pct,
          valueLabel: `${pct}%`,
          tone: pct > 8 ? 'bad' : pct > 3 ? 'watch' : 'good',
          drillKey: dt
        };
      });

    const belowCostExcs = dataset.exceptions.filter(
      (e) => e.type === 'BELOW_COST_RATE' && isDateInRange(e.date, filters.fromDate, filters.toDate)
    );

    const rows: ReportTableRow[] = belowCostExcs.map((e) => ({
      id: e.id,
      drillKey: e.date,
      sortValue: e.amountINR ?? 0,
      sortLabel: e.entityReference ?? e.title,
      tone: e.resolved ? 'good' : 'bad',
      cells: {
        date: e.date,
        ref: e.entityReference ?? e.entityId,
        summary: e.problemSummary,
        reason: e.reason,
        amount: formatINR(e.amountINR ?? 0),
        status: e.status
      }
    }));

    const totalGross = Array.from(byDate.values()).reduce((s, v) => s + v.gross, 0);
    const totalDisc = Array.from(byDate.values()).reduce((s, v) => s + v.discount, 0);
    const blendedDiscPct = totalGross > 0 ? round2((totalDisc / totalGross) * 100) : 0;

    return {
      id: 'discount_below_cost',
      number: 13,
      categoryId: 'SALES_RETAILER',
      title: biText(lang, 'Discount & Below-Cost Sales', 'Discount और लागत से कम बिक्री'),
      subtitle: biText(lang, 'Daily discount % trend & below-cost rate exceptions list', 'रोज़ का Discount % ट्रेंड और लागत से कम Rate के Exceptions'),
      summaryCards: [
        { label: biText(lang, 'Blended Discount %', 'औसत Discount %'), value: `${blendedDiscPct}%`, tone: blendedDiscPct > 6 ? 'bad' : 'good' },
        { label: biText(lang, 'Total Discount ₹', 'कुल Discount ₹'), value: formatINR(totalDisc), tone: 'watch' },
        { label: biText(lang, 'Below-Cost Alerts', 'लागत से कम Bills'), value: String(belowCostExcs.length), tone: belowCostExcs.length > 0 ? 'bad' : 'good' }
      ],
      mainChart: {
        id: 'discount-trend-line',
        type: 'line',
        title: biText(lang, 'Discount % Over Time', 'समय के साथ Discount %'),
        unit: 'PCT',
        data: lineData
      },
      columns: [
        { key: 'date', label: biText(lang, 'Date', 'तारीख') },
        { key: 'ref', label: biText(lang, 'Bill Ref', 'Bill नंबर') },
        { key: 'summary', label: biText(lang, 'Details', 'विवरण') },
        { key: 'reason', label: biText(lang, 'Reason', 'कारण') },
        { key: 'amount', label: biText(lang, 'Amount', 'रकम'), align: 'right' },
        { key: 'status', label: biText(lang, 'Status', 'स्थिति') }
      ],
      rows: applyRowSort(rows, filters.sortBy),
      whatToDo: belowCostExcs.length > 0
        ? biText(lang, 'Review every pending Below-Cost exception in the Exceptions Register — lock price overrides to Owner Approval.', 'Exceptions रजिस्टर में हर Below-Cost एंट्री की जाँच करें और बिना Owner Approval कम Rate बंद करें।')
        : biText(lang, 'Zero below-cost leaks! Margins are well protected.', 'लागत से कम कोई बिक्री नहीं हुई — आपका मार्जिन सुरक्षित है।'),
      howCalculated: biText(
        lang,
        'Discount % = (Total Line Discount ₹ ÷ Gross Line Value ₹) × 100 per date. Below-Cost list reads all BELOW_COST_RATE entries from the Exceptions Register.',
        'Discount % = (कुल छूट ÷ कुल ग्रॉस वैल्यू) × 100। लागत से कम बिक्री की सूची Exceptions रजिस्टर से ली जाती है।'
      ),
      emptyStateMessage: biText(lang, 'No invoices or below-cost exceptions in this period.', 'इस अवधि में कोई Discount या Below-Cost एंट्री नहीं मिली।'),
      emptyStateActionLabel: biText(lang, 'Review Exceptions Register →', 'Exceptions रजिस्टर खोलें →'),
      emptyStateTargetTab: 'exceptions',
      hasData: lineData.length > 0 || rows.length > 0
    };
  }

  return null;
}
