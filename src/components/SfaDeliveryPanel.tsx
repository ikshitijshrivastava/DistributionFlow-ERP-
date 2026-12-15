import React, { useEffect, useState } from 'react';
import {
  MapPin, WifiOff, RefreshCw, Truck, CheckCircle2, XCircle, Target, Clock, Phone, MessageCircle, ClipboardList, Printer, Plus, X
} from 'lucide-react';
import {
  DeliveryAssignment, FieldVisit, GSTInvoice, OfflineOrderItem,
  ProductSKU, Retailer, SalesTarget, UserProfile
} from '../types/domain';
import { formatINR, normalizeIndianPhoneForLinks } from '../lib/indianFormat';
import {
  calculateSalesIncentive,
  enqueueOfflineOrder,
  isValidPodSignatureDataUrl,
  markOfflineOrdersSynced,
  reconcileDeliveryRun
} from '../lib/sfaDeliveryEngine';
import { loadOfflineOrderQueue, saveOfflineOrderQueue } from '../lib/storageService';
import { hasPermission } from '../lib/rbac';
import { SignaturePad } from './SignaturePad';
import { NumericInput } from './NumericInput';
import { buildVanLoadSheet } from '../lib/bulkOpsEngine';

interface Props {
  mode: 'sfa' | 'delivery';
  user: UserProfile;
  retailers: Retailer[];
  products: ProductSKU[];
  visits: FieldVisit[];
  setVisits: React.Dispatch<React.SetStateAction<FieldVisit[]>>;
  targets: SalesTarget[];
  onSaveTarget?: (target: SalesTarget) => void;
  teamMembers?: UserProfile[];
  invoices?: GSTInvoice[];
  deliveries: DeliveryAssignment[];
  setDeliveries: React.Dispatch<React.SetStateAction<DeliveryAssignment[]>>;
  onSyncVisit?: (visit: FieldVisit) => void;
  onSyncDelivery?: (delivery: DeliveryAssignment) => void;
  onDeliveryCashCollected?: (delivery: DeliveryAssignment, amount: number) => void;
  onAudit: (action: string, entityType: string, entityId: string, summary: string) => void;
  onNotify: (msg: string) => void;
}

export const SfaDeliveryPanel: React.FC<Props> = ({
  mode, user, retailers, products, visits, setVisits,
  targets, onSaveTarget, teamMembers = [], invoices = [], deliveries, setDeliveries, onSyncVisit, onSyncDelivery, onDeliveryCashCollected, onAudit, onNotify
}) => {
  const [attendanceMarked, setAttendanceMarked] = useState(false);
  const [gpsConsent, setGpsConsent] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineOrderItem[]>(() =>
    loadOfflineOrderQueue(user.tenantId)
  );
  const [quickRetailerId, setQuickRetailerId] = useState(retailers[0]?.id ?? '');
  const [quickSkuId, setQuickSkuId] = useState(products[0]?.id ?? '');
  const [quickQty, setQuickQty] = useState(5);
  const [podName, setPodName] = useState('Store Manager');
  const [podCash, setPodCash] = useState(14800);
  const [podSignature, setPodSignature] = useState<string | undefined>(undefined);
  const [dispatchInvoiceId, setDispatchInvoiceId] = useState<string>('');
  const [dispatchRoute, setDispatchRoute] = useState<string>('Indiranagar Morning Van');
  const [dispatchExec, setDispatchExec] = useState<string>('Ramesh (Delivery Exec)');
  const [dispatchExecUid, setDispatchExecUid] = useState<string>(teamMembers.find((m) => m.active && m.role === 'delivery_exec')?.uid ?? 'demo-delivery_exec');
  const [onlyMyTerritory, setOnlyMyTerritory] = useState<boolean>(user.role === 'sales_rep');
  const [onlyMyDeliveries, setOnlyMyDeliveries] = useState<boolean>(user.role === 'delivery_exec');
  const [newVisitRetailerId, setNewVisitRetailerId] = useState<string>(retailers[0]?.id ?? '');
  const [targetRepName, setTargetRepName] = useState<string>('');
  const [targetAmt, setTargetAmt] = useState<number>(250000);
  const [targetAchieved, setTargetAchieved] = useState<number>(0);
  const [targetBasePct, setTargetBasePct] = useState<number>(2);
  const [showPickSheet, setShowPickSheet] = useState<boolean>(false);
  const [pickSheetRoute, setPickSheetRoute] = useState<string>('ALL');

  useEffect(() => {
    saveOfflineOrderQueue(user.tenantId, offlineQueue);
  }, [user.tenantId, offlineQueue]);

  const canManageTeamPlans = user.role === 'distributor_owner' || user.role === 'sales_manager';

  const handleAssignBeatVisit = (e: React.FormEvent) => {
    e.preventDefault();
    const ret = retailers.find((r) => r.id === (newVisitRetailerId || retailers[0]?.id));
    if (!ret) return;
    const visit: FieldVisit = {
      id: `vis-${Date.now()}`,
      retailerId: ret.id,
      retailerName: ret.name,
      territory: ret.territory,
      salespersonUid: user.uid,
      date: new Date().toISOString().slice(0, 10),
      status: 'PLANNED',
      gpsConsent: true
    };
    setVisits((prev) => [visit, ...prev]);
    onSyncVisit?.(visit);
    onAudit('BEAT_VISIT_ASSIGNED', 'visit', visit.id, `Scheduled beat visit for ${ret.name} (${ret.territory})`);
    onNotify(`Scheduled beat visit for ${ret.name}.`);
  };

  const handleCreateTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveTarget || !targetRepName.trim() || targetAmt <= 0) return;
    const target: SalesTarget = {
      id: `tgt-${Date.now()}`,
      salespersonUid: `rep-${Date.now().toString(36)}`,
      salespersonName: targetRepName.trim(),
      month: new Date().toISOString().slice(0, 7),
      targetAmount: targetAmt,
      achievedAmount: targetAchieved,
      baseIncentivePercent: Math.max(0.5, targetBasePct)
    };
    onSaveTarget(target);
    setTargetRepName('');
    onNotify(`Saved monthly target (${formatINR(target.targetAmount)}) for ${target.salespersonName}.`);
  };

  const handleCheckIn = (visit: FieldVisit) => {
    const completeCheckIn = (lat?: number, lng?: number) => {
      const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      const updated: FieldVisit = {
        ...visit,
        status: 'CHECKED_IN',
        gpsConsent,
        lat,
        lng,
        checkInTime: now
      };
      setVisits((prev) => prev.map((v) => (v.id === visit.id ? updated : v)));
      onSyncVisit?.(updated);
      onAudit(
        'SFA_VISIT_CHECKIN',
        'visit',
        visit.id,
        `Checked in at ${visit.retailerName}${lat ? ` (GPS ${lat.toFixed(4)}, ${lng?.toFixed(4)})` : ' (No GPS)'}`
      );
      onNotify(`Checked in at ${visit.retailerName} at ${now}.`);
    };

    if (gpsConsent && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => completeCheckIn(pos.coords.latitude, pos.coords.longitude),
        () => completeCheckIn(undefined, undefined),
        { timeout: 4000 }
      );
    } else {
      completeCheckIn(undefined, undefined);
    }
  };

  const handleCaptureFieldOrder = () => {
    const ret = retailers.find((r) => r.id === (quickRetailerId || retailers[0]?.id));
    const sku = products.find((p) => p.id === (quickSkuId || products[0]?.id));
    if (!ret || !sku) return;

    const item: OfflineOrderItem = {
      id: `ord-${Date.now()}`,
      retailerId: ret.id,
      retailerName: ret.name,
      skuId: sku.id,
      skuName: sku.name,
      qty: Math.max(1, quickQty),
      estimatedTotal: Math.max(1, quickQty) * sku.sellingPrice,
      createdAt: new Date().toISOString(),
      synced: !offlineMode
    };

    setOfflineQueue((prev) => enqueueOfflineOrder(prev, item));
    onAudit(
      offlineMode ? 'OFFLINE_ORDER_QUEUED' : 'FIELD_ORDER_BOOKED',
      'sales_order',
      item.id,
      `${ret.name}: ${item.qty} x ${sku.skuCode} (${formatINR(item.estimatedTotal)})`
    );
    onNotify(
      offlineMode
        ? `Saved offline order locally for ${ret.name} (safe across browser refresh). Tap Sync when online.`
        : `Field order booked for ${ret.name} (${formatINR(item.estimatedTotal)}).`
    );
  };

  const handleSyncQueue = () => {
    const { updatedQueue, syncedCount } = markOfflineOrdersSynced(offlineQueue);
    setOfflineQueue(updatedQueue);
    if (syncedCount > 0) {
      onAudit('OFFLINE_ORDERS_SYNCED', 'sales_order', 'batch-sync', `Synchronised ${syncedCount} offline field orders`);
      onNotify(`Synchronised ${syncedCount} offline order(s) to cloud.`);
    } else {
      onNotify('All field orders are already synced.');
    }
  };

  const handleDeliveryUpdate = (
    delivery: DeliveryAssignment,
    status: 'DELIVERED' | 'PARTIAL' | 'FAILED',
    reason?: string
  ) => {
    if (delivery.status !== 'DISPATCHED') {
      onNotify('Only DISPATCHED deliveries can be updated with POD.');
      return;
    }
    if (user.role === 'delivery_exec' && delivery.assignedUid !== user.uid) {
      onNotify('Access Denied: You can only update deliveries explicitly assigned to your account.');
      return;
    }
    if (status !== 'FAILED' && podName.trim().length < 2) {
      onNotify('Enter Receiver Name (minimum 2 characters) before confirming POD delivery.');
      return;
    }
    if (status === 'FAILED' && (!reason || reason.trim().length < 3)) {
      onNotify('A failure reason (minimum 3 characters) is required.');
      return;
    }
    if (status !== 'FAILED' && !isValidPodSignatureDataUrl(podSignature)) {
      onNotify('Invalid POD signature image format or size. Clear and capture a fresh signature.');
      return;
    }
    const collected = status === 'FAILED' ? 0 : Math.max(0, podCash);
    if (collected > delivery.invoiceAmount) {
      onNotify(`Cash collected (${formatINR(collected)}) cannot exceed invoice amount (${formatINR(delivery.invoiceAmount)}).`);
      return;
    }
    const updated: DeliveryAssignment = {
      ...delivery,
      status,
      podReceiverName: status === 'FAILED' ? undefined : podName.trim(),
      podSignatureDataUrl: status === 'FAILED' ? undefined : podSignature,
      failureReason: status === 'FAILED' ? reason?.trim() : undefined,
      cashCollected: collected,
      updatedAt: new Date().toISOString()
    };
    setDeliveries((prev) => prev.map((d) => (d.id === delivery.id ? updated : d)));
    onSyncDelivery?.(updated);
    if (collected > 0 && status !== 'FAILED') {
      onDeliveryCashCollected?.(updated, collected);
    }
    onAudit(
      `DELIVERY_${status}`,
      'delivery',
      delivery.id,
      `${delivery.invoiceNumber} (${delivery.retailerName}) marked ${status}. Collected: ${formatINR(collected)}`
    );
    onNotify(
      `${delivery.invoiceNumber} marked ${status}${collected > 0 ? ` — ${formatINR(collected)} queued as Pending Reconciliation` : ''}.`
    );
  };

  if (mode === 'sfa') {
    const pendingSyncCount = offlineQueue.filter((q) => !q.synced).length;
    return (
      <div className="space-y-6">
        {/* Field Attendance & Offline Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setAttendanceMarked(true);
                onAudit('SFA_ATTENDANCE', 'user', user.uid, `Field attendance marked by ${user.displayName}`);
                onNotify('Daily field attendance marked.');
              }}
              disabled={attendanceMarked}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                attendanceMarked ? 'bg-emerald-600' : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <Clock className="h-4 w-4" />
              {attendanceMarked ? 'Attendance Marked (Present)' : 'Mark Day-Start Attendance'}
            </button>
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={gpsConsent}
                onChange={(e) => setGpsConsent(e.target.checked)}
                className="rounded"
              />
              GPS Visit Consent
            </label>
          </div>
          <label className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
            <input
              type="checkbox"
              checked={offlineMode}
              onChange={(e) => setOfflineMode(e.target.checked)}
            />
            <WifiOff className="h-3.5 w-3.5" /> Simulate Offline Mode
          </label>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Daily Beat Plan */}
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900">Today&apos;s Beat Plan &amp; Visits</h2>
              {user.territoryIds.length > 0 && (
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-700">
                  <input
                    type="checkbox"
                    checked={onlyMyTerritory}
                    onChange={(e) => setOnlyMyTerritory(e.target.checked)}
                  />
                  My Territory Only ({user.territoryIds.join(', ')})
                </label>
              )}
            </div>
            {canManageTeamPlans && retailers.length > 0 && (
              <form onSubmit={handleAssignBeatVisit} className="flex gap-2 text-xs">
                <select
                  value={newVisitRetailerId || retailers[0]?.id || ''}
                  onChange={(e) => setNewVisitRetailerId(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5"
                >
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.territory})</option>
                  ))}
                </select>
                <button type="submit" className="rounded-xl bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800">
                  + Add Visit
                </button>
              </form>
            )}
            {visits
              .filter((v) => !onlyMyTerritory || user.territoryIds.length === 0 || user.territoryIds.includes(v.territory))
              .map((v) => {
              const ret = retailers.find((r) => r.id === v.retailerId);
              const waPhone = ret ? normalizeIndianPhoneForLinks(ret.phone) : '';
              return (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                  <div>
                    <p className="font-medium text-slate-900">{v.retailerName}</p>
                    <p className="text-xs text-slate-500">
                      {v.territory} • Status: <strong>{v.status}</strong>
                      {v.checkInTime ? ` (${v.checkInTime})` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {ret && (
                      <>
                        <a
                          href={`tel:+${waPhone}`}
                          className="rounded-lg bg-slate-100 p-2 text-slate-700 hover:bg-slate-200"
                          title={`Call ${ret.name}`}
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={`https://wa.me/${waPhone}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                          title={`WhatsApp ${ret.name}`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      </>
                    )}
                    {hasPermission(user, 'manage_sfa_visits') && v.status === 'PLANNED' && (
                      <button
                        onClick={() => handleCheckIn(v)}
                        className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        <MapPin className="h-3.5 w-3.5" /> Check In
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Field Order Capture (Persisted Offline Queue) */}
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Field Order Booking (Offline Persisted)</h2>
              {pendingSyncCount > 0 && (
                <button
                  onClick={handleSyncQueue}
                  className="flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Sync ({pendingSyncCount})
                </button>
              )}
            </div>
            <select
              value={quickRetailerId || retailers[0]?.id || ''}
              onChange={(e) => setQuickRetailerId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {retailers.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={quickSkuId || products[0]?.id || ''}
                onChange={(e) => setQuickSkuId(e.target.value)}
                className="col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <NumericInput
                min={1}
                value={quickQty}
                onChange={setQuickQty}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
              />
            </div>
            <button
              onClick={handleCaptureFieldOrder}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {offlineMode ? 'Save Order Offline (Local Storage)' : 'Book Field Order'}
            </button>
            {offlineQueue.length > 0 && (
              <div className="space-y-1.5 pt-2 text-xs">
                {offlineQueue.slice(0, 5).map((q) => (
                  <div key={q.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <span>{q.retailerName} ({q.qty} units)</span>
                    <span className={q.synced ? 'font-semibold text-emerald-600' : 'font-semibold text-amber-600'}>
                      {q.synced ? 'Synced' : 'Pending Sync'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Target vs Achievement & Incentives */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Target className="h-4 w-4 text-indigo-600" /> Sales Targets &amp; Incentive Tracker
          </h2>
          {canManageTeamPlans && onSaveTarget && (
            <form onSubmit={handleCreateTarget} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-5">
              <input
                required
                value={targetRepName}
                onChange={(e) => setTargetRepName(e.target.value)}
                placeholder="Salesperson Name *"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
              />
              <NumericInput min={1000} value={targetAmt} onChange={setTargetAmt} placeholder="Target ₹" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold" />
              <NumericInput min={0} value={targetAchieved} onChange={setTargetAchieved} placeholder="Achieved ₹" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold" />
              <NumericInput min={1} max={20} allowDecimal value={targetBasePct} onChange={setTargetBasePct} placeholder="Inc %" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold" />
              <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">
                Set Target
              </button>
            </form>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {targets.map((t) => {
              const inc = calculateSalesIncentive(t);
              return (
                <div key={t.id} className="rounded-xl border border-slate-100 p-4 text-xs space-y-1.5">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{t.salespersonName}</span>
                    <span>{inc.achievementPercent}% Achieved</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-indigo-600"
                      style={{ width: `${Math.min(100, inc.achievementPercent)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{formatINR(t.achievedAmount)} / {formatINR(t.targetAmount)}</span>
                    <span className="font-semibold text-emerald-700">
                      Incentive ({inc.tier}): {formatINR(inc.incentiveAmount)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Delivery & POD Mode
  const summary = reconcileDeliveryRun(deliveries);
  const dispatchedIds = new Set(deliveries.map((d) => d.invoiceId));
  const unassignedInvoices = invoices.filter((inv) => !dispatchedIds.has(inv.id));
  const routeNames = Array.from(new Set(deliveries.map((d) => d.routeName)));
  const vanLoadSheet = buildVanLoadSheet(pickSheetRoute, deliveries, invoices, products);

  const handleDispatchInvoice = () => {
    const inv = unassignedInvoices.find((i) => i.id === (dispatchInvoiceId || unassignedInvoices[0]?.id));
    if (!inv) {
      onNotify('No unassigned GST invoices available to dispatch.');
      return;
    }
    const deliveryStaff = teamMembers.filter((m) => m.active && m.role === 'delivery_exec');
    const resolvedUid = dispatchExecUid || deliveryStaff[0]?.uid || 'demo-delivery_exec';
    const resolvedName =
      deliveryStaff.find((m) => m.uid === resolvedUid)?.displayName ||
      dispatchExec.trim() ||
      'Delivery Executive';

    const assignment: DeliveryAssignment = {
      id: `del-${Date.now()}`,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      retailerId: inv.retailerId,
      retailerName: inv.retailerName,
      routeName: dispatchRoute.trim() || 'Main Delivery Route',
      assignedTo: resolvedName,
      assignedUid: resolvedUid,
      invoiceAmount: inv.grandTotal,
      status: 'DISPATCHED',
      cashCollected: 0,
      updatedAt: new Date().toISOString()
    };
    setDeliveries((prev) => [assignment, ...prev]);
    onSyncDelivery?.(assignment);
    onAudit(
      'INVOICE_DISPATCHED',
      'delivery',
      assignment.id,
      `Dispatched ${inv.invoiceNumber} (${inv.retailerName}) on ${assignment.routeName}`
    );
    onNotify(`Dispatched ${inv.invoiceNumber} onto route "${assignment.routeName}".`);
  };
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Assigned Stops</p>
          <p className="mt-1 text-2xl font-bold">{summary.totalAssigned}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs text-emerald-700">Delivered (POD)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-800">{summary.deliveredCount}</p>
        </div>
        <div className="rounded-2xl bg-rose-50 p-4 shadow-sm">
          <p className="text-xs text-rose-700">Partial / Failed</p>
          <p className="mt-1 text-2xl font-bold text-rose-800">{summary.partialCount + summary.failedCount}</p>
        </div>
        <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
          <p className="text-xs text-indigo-700">Cash/UPI Collected</p>
          <p className="mt-1 text-xl font-bold text-indigo-900">{formatINR(summary.totalCashCollected)}</p>
        </div>
      </div>

      {/* Dispatch Unassigned GST Invoices to Delivery Route */}
      {hasPermission(user, 'manage_deliveries') && user.role !== 'delivery_exec' && (
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Plus className="h-4 w-4 text-indigo-600" /> Dispatch GST Invoice to Route ({unassignedInvoices.length} Pending)
            </h2>
            <button
              type="button"
              onClick={() => setShowPickSheet(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <ClipboardList className="h-3.5 w-3.5" /> Van Load / Pick Sheet
            </button>
          </div>
          {unassignedInvoices.length === 0 ? (
            <p className="text-xs text-slate-500">All GST invoices are already assigned to delivery routes.</p>
          ) : (
            <div className="grid gap-2.5 md:grid-cols-4 text-xs">
              <select
                value={dispatchInvoiceId || unassignedInvoices[0]?.id || ''}
                onChange={(e) => setDispatchInvoiceId(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 md:col-span-2"
              >
                {unassignedInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — {inv.retailerName} ({formatINR(inv.grandTotal)})
                  </option>
                ))}
              </select>
              <input
                value={dispatchRoute}
                onChange={(e) => setDispatchRoute(e.target.value)}
                placeholder="Route / Van Name"
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="flex gap-2">
                {(() => {
                  const execs = teamMembers.filter((m) => m.active && m.role === 'delivery_exec');
                  if (execs.length > 0) {
                    return (
                      <select
                        value={dispatchExecUid}
                        onChange={(e) => {
                          const uid = e.target.value;
                          setDispatchExecUid(uid);
                          const matched = execs.find((x) => x.uid === uid);
                          if (matched) setDispatchExec(matched.displayName);
                        }}
                        className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2 py-2"
                      >
                        <option value="">Any Delivery Exec</option>
                        {execs.map((ex) => (
                          <option key={ex.uid} value={ex.uid}>{ex.displayName}</option>
                        ))}
                      </select>
                    );
                  }
                  return (
                    <input
                      value={dispatchExec}
                      onChange={(e) => setDispatchExec(e.target.value)}
                      placeholder="Driver / Exec"
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-2"
                    />
                  );
                })()}
                <button
                  type="button"
                  onClick={handleDispatchInvoice}
                  className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-700"
                >
                  Dispatch
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Printable Van Load / SKU Pick Sheet Modal */}
      {showPickSheet && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 print:static print:bg-white print:p-0"
          onClick={() => setShowPickSheet(false)}
        >
          <div
            className="print-only-container w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Van Load / Warehouse Pick Sheet</span>
                <select
                  value={pickSheetRoute}
                  onChange={(e) => setPickSheetRoute(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                >
                  <option value="ALL">All Routes</option>
                  {routeNames.map((rn) => (
                    <option key={rn} value={rn}>{rn}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Pick Sheet
                </button>
                <button onClick={() => setShowPickSheet(false)} className="rounded-lg p-1 text-slate-500">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="border-b-2 border-slate-900 pb-2">
              <p className="text-[11px] font-bold uppercase text-indigo-700">WAREHOUSE LOADING &amp; PICK MANIFEST</p>
              <h3 className="text-base font-bold text-slate-900">{vanLoadSheet.routeName}</h3>
              <p className="text-slate-600">
                Stops: <strong>{vanLoadSheet.stopCount}</strong> • Total Pick Units: <strong>{vanLoadSheet.totalPickUnits}</strong> • Manifest Value: <strong>{formatINR(vanLoadSheet.totalInvoiceValue)}</strong>
              </p>
            </div>

            <div>
              <p className="mb-1.5 font-bold uppercase text-slate-600">1. Consolidated SKU Pick List (Load into Van)</p>
              <table className="w-full border-collapse border border-slate-300 text-left text-[11px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-300 p-2">SKU Code</th>
                    <th className="border border-slate-300 p-2">Product Name</th>
                    <th className="border border-slate-300 p-2 text-right">Billed</th>
                    <th className="border border-slate-300 p-2 text-right">Free</th>
                    <th className="border border-slate-300 p-2 text-right">Total Pick</th>
                  </tr>
                </thead>
                <tbody>
                  {vanLoadSheet.skuRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="border border-slate-300 p-3 text-center text-slate-400">
                        Dispatch newly created multi-line GST invoices to see consolidated SKU pick quantities.
                      </td>
                    </tr>
                  ) : (
                    vanLoadSheet.skuRows.map((row) => (
                      <tr key={row.skuId}>
                        <td className="border border-slate-300 p-2 font-mono">{row.skuCode}</td>
                        <td className="border border-slate-300 p-2 font-medium">{row.skuName}</td>
                        <td className="border border-slate-300 p-2 text-right">{row.billedQty}</td>
                        <td className="border border-slate-300 p-2 text-right">{row.freeQty}</td>
                        <td className="border border-slate-300 p-2 text-right font-bold">{row.totalPickQty} {row.uom}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div>
              <p className="mb-1.5 font-bold uppercase text-slate-600">2. Stop-by-Stop Delivery Manifest</p>
              <div className="space-y-1.5">
                {vanLoadSheet.stops.map((st, idx) => (
                  <div key={st.id} className="flex justify-between rounded border border-slate-200 px-3 py-1.5 text-[11px]">
                    <span><strong>#{idx + 1}</strong> {st.invoiceNumber} — {st.retailerName} ({st.assignedTo})</span>
                    <span className="font-semibold">{formatINR(st.invoiceAmount)} • {st.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Truck className="h-4 w-4 text-indigo-600" /> Delivery Route &amp; Digital Signature POD
          </h2>
          {user.role === 'delivery_exec' && (
            <label className="flex items-center gap-1.5 text-xs font-medium text-indigo-700">
              <input
                type="checkbox"
                checked={onlyMyDeliveries}
                onChange={(e) => setOnlyMyDeliveries(e.target.checked)}
              />
              My Assigned Deliveries Only
            </label>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <input
            type="text"
            value={podName}
            onChange={(e) => setPodName(e.target.value)}
            placeholder="Receiver Name (POD)"
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <NumericInput
            min={0}
            allowDecimal
            value={podCash}
            onChange={setPodCash}
            placeholder="Cash/UPI Collected (INR)"
            className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
          />
        </div>
        <SignaturePad onChange={setPodSignature} />
        <div className="space-y-3">
          {deliveries.filter((d) => (user.role === 'delivery_exec' ? d.assignedUid === user.uid : (!onlyMyDeliveries || d.assignedUid === user.uid))).map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4">
              <div className="space-y-1">
                <p className="font-semibold text-slate-900">{d.invoiceNumber} — {d.retailerName}</p>
                <p className="text-xs text-slate-500">
                  Route: {d.routeName} • Exec: {d.assignedTo} • Value: {formatINR(d.invoiceAmount)}
                </p>
                <p className="text-xs font-medium text-slate-700">
                  Status: <strong>{d.status}</strong>
                  {d.podReceiverName ? ` • Received by ${d.podReceiverName}` : ''}
                  {d.failureReason ? ` • Reason: ${d.failureReason}` : ''}
                </p>
                {d.podSignatureDataUrl && (
                  <img
                    src={d.podSignatureDataUrl}
                    alt="Retailer POD Signature"
                    className="mt-1 h-12 rounded border border-slate-200 bg-white p-1"
                  />
                )}
              </div>
              {hasPermission(user, 'manage_deliveries') && d.status === 'DISPATCHED' && (user.role !== 'delivery_exec' || d.assignedUid === user.uid) && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDeliveryUpdate(d, 'DELIVERED')}
                    className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Delivered
                  </button>
                  <button
                    onClick={() => handleDeliveryUpdate(d, 'FAILED', 'Shop Closed')}
                    className="flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Failed
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
