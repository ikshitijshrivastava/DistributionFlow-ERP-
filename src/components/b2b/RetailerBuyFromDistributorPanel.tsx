import React, { useMemo, useState } from 'react';
import {
  BadgePercent,
  Calculator,
  CheckCircle2,
  Package,
  Search,
  Sparkles,
  Store,
  Truck
} from 'lucide-react';
import type {
  AppLanguage,
  B2bBusinessConnection,
  B2bCatalogItem,
  B2bDataMode,
  B2bPriceList,
  B2bRetailerOfferComparisonRow,
  B2bTradeScheme,
  UserProfile
} from '../../types/domain';
import {
  b2bText,
  listConnectionsForTenant,
  loadLocalB2bConnectionsStore
} from '../../lib/b2bCommerceConnectionsEngine';
import {
  compareConnectedDistributorOffersForRetailer,
  loadLocalB2bCatalogStore
} from '../../lib/b2bCatalogPricingEngine';
import { formatINR } from '../../lib/indianFormat';

interface Props {
  user: UserProfile;
  lang: AppLanguage;
  demoMode?: boolean;
  connectionsOverride?: readonly B2bBusinessConnection[];
  catalogItemsOverride?: readonly B2bCatalogItem[];
  priceListsOverride?: readonly B2bPriceList[];
  schemesOverride?: readonly B2bTradeScheme[];
  onOpenConnections?: () => void;
  onSelectOfferForOrder?: (offer: B2bRetailerOfferComparisonRow) => void;
}

export const RetailerBuyFromDistributorPanel: React.FC<Props> = ({
  user,
  lang,
  demoMode = false,
  connectionsOverride,
  catalogItemsOverride,
  priceListsOverride,
  schemesOverride,
  onOpenConnections,
  onSelectOfferForOrder
}) => {
  const dataMode: B2bDataMode = demoMode ? 'DEMO_SANDBOX' : 'LIVE';
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [onlyNewLaunches, setOnlyNewLaunches] = useState(false);
  const [onlyWithSchemes, setOnlyWithSchemes] = useState(false);
  const [compareQty, setCompareQty] = useState<number>(10);
  const [compareBarcode, setCompareBarcode] = useState<string | null>(null);

  const connections = useMemo(() => {
    const all = connectionsOverride ?? loadLocalB2bConnectionsStore(dataMode).connections;
    return listConnectionsForTenant(all, user.tenantId, 'RETAILER').filter((c) => c.status === 'ACTIVE');
  }, [connectionsOverride, dataMode, user.tenantId]);

  const catalogStore = useMemo(() => loadLocalB2bCatalogStore(dataMode), [dataMode]);
  const catalogItems = catalogItemsOverride ?? catalogStore.catalogItems;
  const priceLists = priceListsOverride ?? catalogStore.priceLists;
  const schemes = schemesOverride ?? catalogStore.schemes;

  const offers = useMemo(
    () =>
      compareConnectedDistributorOffersForRetailer({
        retailerTenantId: user.tenantId,
        connections,
        catalogItems,
        priceLists,
        schemes,
        searchQuery,
        categoryFilter,
        onlyNewLaunches,
        onlyWithSchemes,
        compareQty
      }),
    [user.tenantId, connections, catalogItems, priceLists, schemes, searchQuery, categoryFilter, onlyNewLaunches, onlyWithSchemes, compareQty]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const o of offers) set.add(o.catalogItem.category);
    return ['ALL', ...Array.from(set).sort()];
  }, [offers]);

  const offersByBarcode = useMemo(() => {
    const map = new Map<string, B2bRetailerOfferComparisonRow[]>();
    for (const o of offers) {
      const k = (o.catalogItem.barcode || o.catalogItem.skuCode).toUpperCase();
      map.set(k, [...(map.get(k) ?? []), o]);
    }
    return map;
  }, [offers]);

  const comparisonRows = compareBarcode ? (offersByBarcode.get(compareBarcode) ?? []) : [];

  return (
    <div data-testid="b2b-retailer-buy-panel" className="space-y-4 text-xs">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-4 shadow-sm">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              {b2bText(lang, 'Buy from Connected Distributors — Compare Prices & Schemes', 'जुड़े डिस्ट्रीब्यूटर से खरीदें — दाम और स्कीम तुलना करें')}
            </h3>
            <p className="text-[11px] font-semibold text-slate-700">
              {b2bText(
                lang,
                `${connections.length} connected distributor(s) • Compare effective per-unit cost after schemes & GST`,
                `${connections.length} जुड़े डिस्ट्रीब्यूटर • स्कीम व GST के बाद असली प्रति-यूनिट दाम तुलना करें`
              )}
            </p>
          </div>
        </div>
        {onOpenConnections && (
          <button
            type="button"
            data-testid="b2b-open-connections-btn"
            onClick={onOpenConnections}
            className="min-h-[44px] rounded-xl border border-indigo-300 bg-white px-3.5 py-2 font-extrabold text-indigo-900"
          >
            {b2bText(lang, 'Manage Distributors', 'डिस्ट्रीब्यूटर जोड़ें')}
          </button>
        )}
      </div>

      {/* Search, Quantity & Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5">
        <div className="grid gap-2 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              data-testid="b2b-buy-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={b2bText(lang, 'Search product, brand, barcode or distributor...', 'प्रोडक्ट, ब्रांड, बारकोड या डिस्ट्रीब्यूटर खोजें...')}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-base"
            />
          </div>
          <select
            data-testid="b2b-buy-category-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-base"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? b2bText(lang, 'All Categories', 'सभी श्रेणियाँ') : cat}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3">
            <span className="font-bold text-slate-700">{b2bText(lang, 'Qty:', 'मात्रा:')}</span>
            <input
              type="number"
              min={1}
              data-testid="b2b-compare-qty-input"
              value={compareQty}
              onChange={(e) => setCompareQty(Math.max(1, Number(e.target.value) || 10))}
              className="min-h-[40px] w-full bg-transparent text-base font-extrabold text-slate-900 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="b2b-filter-new-launches"
            onClick={() => setOnlyNewLaunches((v) => !v)}
            className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 py-1.5 font-bold ${
              onlyNewLaunches ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-slate-50 text-slate-800'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{b2bText(lang, 'New Launches', 'नए लॉन्च')}</span>
          </button>
          <button
            type="button"
            data-testid="b2b-filter-schemes"
            onClick={() => setOnlyWithSchemes((v) => !v)}
            className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 py-1.5 font-bold ${
              onlyWithSchemes ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-300 bg-slate-50 text-slate-800'
            }`}
          >
            <BadgePercent className="h-3.5 w-3.5" />
            <span>{b2bText(lang, 'Special Schemes Only', 'सिर्फ़ स्कीम वाले')}</span>
          </button>
        </div>
      </div>

      {/* Product Discovery Grid */}
      {offers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center space-y-2">
          <p className="text-sm font-extrabold text-slate-800">
            {connections.length === 0
              ? b2bText(lang, 'No connected distributors yet.', 'अभी कोई डिस्ट्रीब्यूटर जुड़ा नहीं है।')
              : b2bText(lang, 'No matching distributor products found.', 'कोई मिलता हुआ प्रोडक्ट नहीं मिला।')}
          </p>
          <p className="text-slate-600">
            {b2bText(
              lang,
              'Connect with your distributor using an Invite Code or QR in Manage Distributors to see live prices & schemes.',
              'लाइव दाम और स्कीम देखने के लिए डिस्ट्रीब्यूटर जोड़ें में जाकर आमंत्रण कोड या QR से जुड़ें।'
            )}
          </p>
        </div>
      ) : (
        <div data-testid="b2b-buy-offers-grid" className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {offers.map((offer) => {
            const barKey = (offer.catalogItem.barcode || offer.catalogItem.skuCode).toUpperCase();
            const competitorCount = offersByBarcode.get(barKey)?.length ?? 1;
            const p = offer.profitability;
            return (
              <div
                key={`${offer.distributorTenantId}_${offer.catalogItem.id}`}
                data-testid={`b2b-offer-card-${offer.catalogItem.skuCode}`}
                className={`flex flex-col justify-between rounded-2xl border-2 bg-white p-4 shadow-sm space-y-3 ${
                  offer.isBestPrice ? 'border-emerald-400' : 'border-slate-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    {offer.catalogItem.photoUrl ? (
                      <img src={offer.catalogItem.photoUrl} alt={offer.catalogItem.name} className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover" />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                        <Package className="h-7 w-7" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap gap-1">
                        {offer.isBestPrice && (
                          <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-black text-white">
                            {b2bText(lang, 'BEST PRICE', 'सबसे कम दाम')}
                          </span>
                        )}
                        {offer.catalogItem.isNewLaunch && (
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-black text-indigo-900">
                            {b2bText(lang, 'NEW', 'नया')}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 leading-snug">{offer.catalogItem.name}</h4>
                      <p className="text-[11px] text-slate-500">{offer.catalogItem.brand} • {offer.catalogItem.category}</p>
                    </div>
                  </div>

                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-900">
                    <Store className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{offer.distributorBusinessName}</span>
                    <span className="text-slate-500">({offer.paymentTermsDays}d)</span>
                  </p>

                  {offer.appliedScheme && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-950">
                      {offer.appliedScheme.name}
                      {p.freeQty > 0 ? ` (+${p.freeQty} ${b2bText(lang, 'Free', 'मुफ़्त')})` : ''}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-50 p-2.5 text-[11px]">
                    <div>
                      <span className="text-slate-500">MRP</span>
                      <p className="font-bold text-slate-800">{formatINR(offer.catalogItem.mrp)}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">{b2bText(lang, 'Trade Rate + GST', 'रेट + GST')}</span>
                      <p className="font-bold text-slate-800">{formatINR(p.retailerBasePurchasePriceINR)} (+{p.gstRate}%)</p>
                    </div>
                    <div>
                      <span className="text-slate-500">{b2bText(lang, 'Effective / Unit', 'असली प्रति यूनिट')}</span>
                      <p className="text-sm font-black text-emerald-800">{formatINR(p.effectiveUnitCostInclGstINR)}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">{b2bText(lang, 'Est. Margin', 'मार्जिन')}</span>
                      <p className="font-extrabold text-indigo-800">{p.retailerMarginAtMrpPercent}%</p>
                    </div>
                  </div>

                  <p className="text-[10px] font-semibold text-slate-600">
                    {b2bText(lang, `MOQ ${offer.catalogItem.moq} • Pack ${offer.catalogItem.packSize}`, `न्यूनतम ${offer.catalogItem.moq} • पैक ${offer.catalogItem.packSize}`)} • {offer.catalogItem.stockStatus}
                    {offer.catalogItem.expectedReplenishmentIso ? ` (${b2bText(lang, 'Restock:', 'स्टॉक:')} ${offer.catalogItem.expectedReplenishmentIso})` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {competitorCount > 1 && (
                    <button
                      type="button"
                      data-testid={`b2b-compare-btn-${offer.catalogItem.skuCode}`}
                      onClick={() => setCompareBarcode(barKey)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 font-extrabold text-indigo-950"
                    >
                      <Calculator className="h-4 w-4" />
                      <span>{b2bText(lang, `Compare (${competitorCount})`, `तुलना (${competitorCount})`)}</span>
                    </button>
                  )}
                  {onSelectOfferForOrder && (
                    <button
                      type="button"
                      data-testid={`b2b-select-offer-btn-${offer.catalogItem.skuCode}`}
                      onClick={() => onSelectOfferForOrder(offer)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 font-extrabold text-white"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{b2bText(lang, 'Select', 'चुनें')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-Distributor Price & Scheme Side-by-Side Comparison Modal */}
      {compareBarcode && comparisonRows.length > 0 && (
        <div role="dialog" aria-modal="true" data-testid="b2b-price-comparison-modal" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-extrabold text-slate-900">
                {b2bText(lang, `Distributor Price Comparison — ${comparisonRows[0].catalogItem.name}`, `डिस्ट्रीब्यूटर दाम तुलना — ${comparisonRows[0].catalogItem.name}`)}
              </h4>
              <button type="button" onClick={() => setCompareBarcode(null)} className="min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-1.5 font-bold text-slate-700">
                {b2bText(lang, 'Close', 'बंद करें')}
              </button>
            </div>
            <div className="space-y-2">
              {comparisonRows.map((row) => (
                <div key={row.connectionId} className={`rounded-xl border-2 p-3 flex flex-wrap items-center justify-between gap-2 ${row.isBestPrice ? 'border-emerald-400 bg-emerald-50/60' : 'border-slate-200 bg-slate-50'}`}>
                  <div>
                    <p className="font-extrabold text-slate-900">{row.distributorBusinessName}</p>
                    <p className="text-[11px] text-slate-600">
                      {row.appliedPriceListName} (v{row.appliedPriceListVersion}) • {row.appliedScheme?.name || b2bText(lang, 'No scheme', 'कोई स्कीम नहीं')} • {row.paymentTermsDays}d
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-emerald-900">{formatINR(row.profitability.effectiveUnitCostInclGstINR)} / {b2bText(lang, 'unit', 'यूनिट')}</p>
                    <p className="text-[10px] font-bold text-slate-600">
                      {b2bText(lang, 'Savings:', 'बचत:')} {formatINR(row.profitability.retailerSavingsINR)} • {b2bText(lang, 'Margin:', 'मार्जिन:')} {row.profitability.retailerMarginAtMrpPercent}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
