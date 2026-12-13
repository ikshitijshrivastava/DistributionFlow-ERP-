import React, { useState } from 'react';
import { BookOpen, Search, ArrowUpRight, Tag } from 'lucide-react';
import { AppTabId, filterHelpArticles } from '../lib/helpIndex';

interface Props {
  initialArticleId?: string | null;
  isSuperAdmin?: boolean;
  allowedTabs?: Set<AppTabId>;
  onGoToTab: (tab: AppTabId) => void;
}

const ALL_CATEGORIES = [
  'ALL',
  'Getting Started',
  'Inventory & FEFO',
  'GST Billing & Schemes',
  'Field Sales & Delivery',
  'Principal & BI',
  'Tally & SAP',
  'SaaS & Security'
] as const;

export const HelpCenterPanel: React.FC<Props> = ({
  initialArticleId,
  isSuperAdmin = false,
  allowedTabs,
  onGoToTab
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const visibleBase = filterHelpArticles('', 'ALL', { isSuperAdmin, allowedTabs });
  const articles = filterHelpArticles(query, selectedCategory, { isSuperAdmin, allowedTabs });
  const [expandedId, setExpandedId] = useState<string | null>(
    initialArticleId ?? visibleBase[0]?.id ?? null
  );

  const visibleCategories = ALL_CATEGORIES.filter(
    (cat) => cat === 'ALL' || visibleBase.some((a) => a.category === cat)
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="font-semibold text-slate-900">Indexed Help Center</h2>
              <p className="text-xs text-slate-500">
                Search step-by-step guides for your authorized DistributionFlow-ERP modules
              </p>
            </div>
          </div>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {articles.length} / {visibleBase.length} Guides
          </span>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search help index (e.g., FEFO, CGST, TallyPrime, Offline, Backup)..."
            className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-4 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {visibleCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                selectedCategory === cat
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {articles.map((article) => {
          const isOpen = expandedId === article.id;
          const canJump = !allowedTabs || allowedTabs.has(article.relatedTab);
          return (
            <div key={article.id} className="rounded-2xl bg-white p-5 shadow-sm">
              <button
                onClick={() => setExpandedId(isOpen ? null : article.id)}
                className="flex w-full items-start justify-between gap-3 text-left"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                      {article.code}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">{article.category}</span>
                  </div>
                  <h3 className="mt-1 font-semibold text-slate-900">{article.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{article.summary}</p>
                </div>
                <span className="text-xs font-semibold text-indigo-600">
                  {isOpen ? 'Hide' : 'Read'}
                </span>
              </button>

              {isOpen && (
                <div className="mt-4 border-t border-slate-100 pt-4 space-y-3">
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs text-slate-700">
                    {article.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-slate-400" />
                      {article.keywords.map((kw) => (
                        <span key={kw} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {kw}
                        </span>
                      ))}
                    </div>
                    {canJump && (
                      <button
                        onClick={() => onGoToTab(article.relatedTab)}
                        className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Open Module <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
