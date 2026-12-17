import React from 'react';
import { Plus } from 'lucide-react';
import { AppLanguage, UserProfile } from '../types/domain';
import { AppTabId } from '../lib/helpIndex';
import { hasPermission } from '../lib/rbac';
import { t } from '../lib/i18n';

export const FLOATING_NEW_BILL_TABS: readonly AppTabId[] = [
  'dashboard',
  'billing',
  'collections'
] as const;

export function shouldShowFloatingNewBill(input: {
  activeTab: AppTabId;
  allowedTabsSet: Set<AppTabId>;
  user: UserProfile | null;
}): boolean {
  if (!input.user) return false;
  return (
    FLOATING_NEW_BILL_TABS.includes(input.activeTab) &&
    input.allowedTabsSet.has('billing') &&
    hasPermission(input.user, 'generate_gst_invoice')
  );
}

interface Props {
  activeTab: AppTabId;
  allowedTabsSet: Set<AppTabId>;
  user: UserProfile;
  lang: AppLanguage;
  onStartNewBill: () => void;
}

export const FloatingNewBillButton: React.FC<Props> = ({
  activeTab,
  allowedTabsSet,
  user,
  lang,
  onStartNewBill
}) => {
  if (!shouldShowFloatingNewBill({ activeTab, allowedTabsSet, user })) {
    return null;
  }

  return (
    <button
      type="button"
      data-testid="floating-new-bill-btn"
      aria-label={t(lang, 'floatingNewBillBtn')}
      onClick={onStartNewBill}
      className="fixed right-4 z-30 flex min-h-[48px] items-center gap-1.5 rounded-full bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-xl transition hover:bg-indigo-700 active:scale-95 md:hidden print:hidden fab-safe-bottom"
    >
      <Plus className="h-4 w-4 shrink-0" />
      <span>{t(lang, 'floatingNewBillBtn').replace(/^\+\s*/, '')}</span>
    </button>
  );
};
