import React, { useState } from 'react';
import { Lock, Mail, User, Building2, Eye, EyeOff, ShieldCheck, KeyRound, Crown, ExternalLink, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isVendorPortalUrl } from '../lib/vendorUrlGuard';
import { CustomerType } from '../types/domain';
import { CUSTOMER_TYPE_LABELS } from '../lib/productCatalogue';
import { APP_VERSION_INFO, isDemoBuildEnabled } from '../lib/appVersion';
import { getCurrentSiteBrand, getOtherSiteBrand } from '../lib/siteConfig';
import type { ProductBuildMode } from '../lib/productBuildMode';

type AuthMode = 'signin' | 'signup' | 'reset';

interface LoginScreenProps {
  demoBuildOverride?: boolean;
  siteModeOverride?: ProductBuildMode;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ demoBuildOverride, siteModeOverride }) => {
  const showVendorDemoButtons = isDemoBuildEnabled(demoBuildOverride);
  const currentBrand = getCurrentSiteBrand(siteModeOverride);
  const otherBrand = getOtherSiteBrand(siteModeOverride);
  const isRetailSite = currentBrand.siteId === 'retailflow';
  const {
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    loginDemo,
    loginVendorDemo,
    firebaseReady,
    authError,
    clearAuthError
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('DISTRIBUTOR');
  const [inviteCode, setInviteCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Strictly detect dedicated Parent Company Vendor Portal URL (?portal=vendor or #vendor)
  const vendorPortalMode =
    typeof window !== 'undefined' &&
    isVendorPortalUrl(window.location.search, window.location.hash);

  const joiningTeam = inviteCode.trim().length > 0;
  const displayError = error || authError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearAuthError();
    setInfo(null);
    setSubmitting(true);

    try {
      if (mode === 'signin') {
        await loginWithEmail(email, password);
      } else if (mode === 'signup') {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        await registerWithEmail(email, password, displayName, companyName, inviteCode.trim() || undefined, customerType);
      } else {
        await resetPassword(email);
        setInfo('Password reset link sent to your email address.');
        setMode('signin');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed. Please try again.';
      setError(msg.replace('Firebase: ', ''));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 text-center">
          <div className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-md ${vendorPortalMode ? 'bg-slate-900' : isRetailSite ? 'bg-emerald-700' : 'bg-indigo-600'}`}>
            {vendorPortalMode ? <Crown className="h-6 w-6 text-amber-400" /> : isRetailSite ? <Store className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {vendorPortalMode ? 'Vendor Control Portal' : currentBrand.appName}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {vendorPortalMode
              ? 'Parent Company Internal Operations • Multi-Role Console'
              : currentBrand.taglineEn}
          </p>
          <p data-testid="login-version-badge" className={`mt-1 font-mono text-[11px] font-semibold ${isRetailSite ? 'text-emerald-700' : 'text-indigo-600'}`}>
            {APP_VERSION_INFO.fullLabel}
          </p>
          {!vendorPortalMode && (
            <div data-testid="login-site-switch-box" className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 space-y-1">
              <p>Sign-in sessions are separate per website. Both sites share your live Firebase data.</p>
              <a
                href={otherBrand.siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="login-switch-site-link"
                className={`inline-flex items-center gap-1 font-bold underline ${isRetailSite ? 'text-indigo-700' : 'text-emerald-700'}`}
              >
                <ExternalLink className="h-3 w-3" />
                <span>Switch to {otherBrand.appName} ({otherBrand.hostLabel})</span>
              </a>
            </div>
          )}
        </div>

        {mode !== 'reset' && !vendorPortalMode && (
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => { setMode('signin'); setError(null); clearAuthError(); setInfo(null); }}
              className={`rounded-lg py-2 transition ${mode === 'signin' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setError(null); clearAuthError(); setInfo(null); }}
              className={`rounded-lg py-2 transition ${mode === 'signup' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}
            >
              Create Account
            </button>
          </div>
        )}

        {displayError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {displayError}
          </div>
        )}

        {info && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && !vendorPortalMode && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Anand Sharma"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Staff Invite Code <span className="text-slate-400">(Required to join an existing team)</span>
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-indigo-500" />
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="e.g., DF-7K9P-2X4M (leave blank for new company)"
                    className="w-full rounded-xl border border-indigo-200 bg-indigo-50/30 py-2.5 pl-9 pr-3 font-mono text-xs uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {!joiningTeam && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Distributor / Company Name</label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required={!joiningTeam}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g., Sharma Distributors Pvt Ltd"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {!joiningTeam && (
                <div data-testid="signup-customer-type-picker" className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Business Type (Products Enabled)
                  </label>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {(['DISTRIBUTOR', 'RETAILER', 'BOTH'] as const).map((ct) => {
                      const active = customerType === ct;
                      const meta = CUSTOMER_TYPE_LABELS[ct];
                      return (
                        <button
                          key={ct}
                          type="button"
                          data-testid={`signup-customer-type-${ct}`}
                          onClick={() => setCustomerType(ct)}
                          className={`min-h-[48px] rounded-xl border-2 px-2.5 py-2 text-left text-xs transition ${
                            active
                              ? 'border-indigo-600 bg-indigo-50 font-bold text-indigo-950'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="block font-extrabold">{meta.en}</span>
                          <span className="block text-[10px] text-slate-500 leading-tight mt-0.5">
                            {ct === 'DISTRIBUTOR' ? 'DistributionFlow' : ct === 'RETAILER' ? 'RetailFlow' : 'Both Products'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Work Email</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.in"
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">Password</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => { setMode('reset'); setError(null); clearAuthError(); setInfo(null); }}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-10 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !firebaseReady}
            className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'signin'
                ? vendorPortalMode
                  ? 'Sign In to Vendor Console'
                  : 'Sign In to Workspace'
                : mode === 'signup'
                  ? joiningTeam
                    ? 'Join Team Workspace'
                    : 'Create Distributor Workspace'
                  : 'Send Reset Link'}
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => setMode('signin')}
              className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-700"
            >
              Back to Sign In
            </button>
          )}
        </form>

        {(!vendorPortalMode || showVendorDemoButtons) && (
          <>
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Or</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            {/* Strict Separation: Vendor Login hides Demo buttons unless Demo/Practice build */}
            {vendorPortalMode ? (
              <div data-testid="vendor-demo-buttons-box" className="space-y-2">
                <button
                  type="button"
                  data-testid="vendor-demo-login-btn"
                  onClick={() => loginVendorDemo('vendor_super_admin')}
                  className="min-h-[44px] w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Explore Vendor Console Demo (5 Parent Company Roles)
                </button>
                <button
                  type="button"
                  onClick={() => loginDemo('distributor_owner')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Switch to Public Customer Demo
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => loginDemo('distributor_owner')}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Explore Distributor Demo Workspace (8 Customer Roles)
              </button>
            )}
          </>
        )}

        {!firebaseReady && (
          <p className="mt-3 text-center text-[11px] text-amber-600">
            Firebase secrets not detected in this build — Email Sign-In activates once secrets are set.
          </p>
        )}
      </div>
    </div>
  );
};
