import { describe, it, expect } from 'vitest';
import { filterHelpArticles, runGlobalSearch, GOTO_DESTINATIONS, HELP_ARTICLES } from '../src/lib/helpIndex';
import { DEMO_INVOICES, DEMO_PRODUCTS, DEMO_PURCHASE_ORDERS, DEMO_RETAILERS } from '../src/data/demoData';

const searchData = {
  retailers: DEMO_RETAILERS,
  products: DEMO_PRODUCTS,
  invoices: DEMO_INVOICES,
  purchaseOrders: DEMO_PURCHASE_ORDERS
};

describe('Indexed Help & Global Search / Go-To', () => {
  it('returns default Go-To destinations when query is empty', () => {
    const results = runGlobalSearch('', searchData);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.kind === 'GOTO')).toBe(true);
  });

  it('finds Go-To screens, Help articles, Retailers, SKUs, and Invoices globally', () => {
    expect(runGlobalSearch('Tally', searchData).some((r) => r.targetTab === 'erp')).toBe(true);
    expect(runGlobalSearch('Venkateshwara', searchData).some((r) => r.kind === 'RETAILER')).toBe(true);
    expect(runGlobalSearch('8901030865432', searchData).some((r) => r.kind === 'PRODUCT')).toBe(true);
    expect(runGlobalSearch('INV/26-27/001', searchData).some((r) => r.kind === 'INVOICE')).toBe(true);
  });

  it('filters Indexed Help articles by keyword and category', () => {
    const fefoHelp = filterHelpArticles('FEFO');
    expect(fefoHelp.some((h) => h.code === 'H-102')).toBe(true);

    const tallyOnly = filterHelpArticles('', 'Tally & SAP');
    expect(tallyOnly.length).toBeGreaterThan(0);
    expect(tallyOnly.every((h) => h.category === 'Tally & SAP')).toBe(true);
    expect(GOTO_DESTINATIONS.some((d) => d.tab === 'help')).toBe(true);
    expect(HELP_ARTICLES.length).toBeGreaterThanOrEqual(8);
  });
});
