import React, { useEffect, useState } from 'react';
import {
  Building2,
  User,
  Mail,
  Phone,
  MapPin,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Globe,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  Briefcase
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { PLATFORM_BRAND_NAME, PLATFORM_LOGO_HEIGHT, PLATFORM_LOGO_URL, PLATFORM_LOGO_WIDTH } from '../../utils/platformBranding';
import { slugifyCompanyName } from '../../../shared/tenantSlugRules';
import {
  computeDurationPricing,
  computeEquivalentMonthlyCost,
  formatInrExact,
  FREE_TRIAL_DAYS,
  FREE_TRIAL_PLAN,
  FREE_TRIAL_PLAN_ID,
  OFFICIAL_PRICING_PLANS
} from '../../../shared/pricingCatalog';

interface OrganizationRegisterPageProps {
  mainDomain: string;
}

const INDUSTRY_OPTIONS = [
  'Solar EPC',
  'Rooftop Solar Installer',
  'Commercial & Industrial Solar',
  'Solar Distribution & Wholesale',
  'Solar O&M Services',
  'Electrical Contracting',
  'Renewable Energy Consulting',
  'Other'
];

export const OrganizationRegisterPage: React.FC<OrganizationRegisterPageProps> = ({ mainDomain }) => {
  const initialQuery = (() => {
    if (typeof window === 'undefined') return { planId: null as string | null, cycle: 'MONTHLY' as 'MONTHLY' | 'YEARLY' };
    try {
      const sp = new URLSearchParams(window.location.search);
      const rawPlan = String(sp.get('plan') || '').trim().toLowerCase();
      const rawBilling = String(sp.get('billing') || '').trim().toLowerCase();
      if (
        rawPlan === FREE_TRIAL_PLAN_ID ||
        rawPlan === 'free_trial' ||
        rawPlan === 'free-trial' ||
        rawPlan === 'trial' ||
        rawBilling === 'trial'
      ) {
        return { planId: FREE_TRIAL_PLAN_ID, cycle: 'MONTHLY' as const };
      }
      const matched = OFFICIAL_PRICING_PLANS.find((p) => !p.isCustom && (p.id === rawPlan || p.code.toLowerCase() === rawPlan));
      const cycle: 'MONTHLY' | 'YEARLY' = rawBilling === 'yearly' || rawBilling === 'annual' ? 'YEARLY' : 'MONTHLY';
      return { planId: matched ? matched.id : null, cycle };
    } catch {
      return { planId: null as string | null, cycle: 'MONTHLY' as 'MONTHLY' | 'YEARLY' };
    }
  })();

  const [mode, setMode] = useState<'register' | 'signin'>('register');
  const [preselectedPlanId, setPreselectedPlanId] = useState<string | null>(initialQuery.planId);
  const [previewCycle, setPreviewCycle] = useState<'MONTHLY' | 'YEARLY'>(initialQuery.cycle);
  const [previewDuration, setPreviewDuration] = useState<number>(1);

  // Registration form fields
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [industryType, setIndustryType] = useState('Solar EPC');
  const [subdomain, setSubdomain] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Returning applicant login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Slug availability check
  const [slugState, setSlugState] = useState<{
    checking: boolean;
    available?: boolean;
    valid?: boolean;
    reason?: string;
    suggestedSlug?: string;
  }>({ checking: false });

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!slugTouched && companyName.trim()) {
      setSubdomain(slugifyCompanyName(companyName));
    }
  }, [companyName, slugTouched]);

  useEffect(() => {
    const clean = subdomain.trim().toLowerCase();
    if (!clean || clean.length < 3 || mode !== 'register') {
      setSlugState({ checking: false });
      return;
    }
    const timer = window.setTimeout(async () => {
      setSlugState({ checking: true });
      try {
        const res = await apiClient.checkOnboardingSlug({ slug: clean, name: companyName });
        setSlugState({
          checking: false,
          available: res.available,
          valid: res.valid,
          reason: res.reason,
          suggestedSlug: res.suggestedSlug
        });
      } catch {
        setSlugState({ checking: false });
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [subdomain, companyName, mode]);

  const navigateTo = (path: string) => {
    window.location.assign(path);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and confirm password do not match.');
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(pinCode.trim())) {
      setErrorMsg('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    const cleanGst = gstNumber.trim().toUpperCase();
    if (cleanGst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGst)) {
      setErrorMsg('GSTIN format is invalid (expected 15-character GSTIN, e.g., 22AAAAA0000A1Z5).');
      return;
    }
    if (slugState.valid === false || slugState.available === false) {
      setErrorMsg(slugState.reason || 'Please choose an available organization URL slug.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.registerOrganization({
        companyName: companyName.trim(),
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim().toLowerCase(),
        ownerPhone: ownerPhone.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pinCode: pinCode.trim(),
        gstNumber: cleanGst,
        industryType,
        password,
        confirmPassword,
        subdomain: subdomain.trim().toLowerCase()
      });
      const onboardingQuery = new URLSearchParams();
      if (preselectedPlanId) {
        onboardingQuery.set('plan', preselectedPlanId);
        onboardingQuery.set(
          'billing',
          preselectedPlanId === FREE_TRIAL_PLAN_ID
            ? 'trial'
            : previewCycle === 'YEARLY'
              ? 'yearly'
              : 'monthly'
        );
      }
      const qs = onboardingQuery.toString();
      navigateTo(qs ? `/onboarding?${qs}` : '/onboarding');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to register organization. Please verify your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await apiClient.loginOnboarding(loginEmail.trim().toLowerCase(), loginPassword);
      const onboardingQuery = new URLSearchParams();
      if (preselectedPlanId) {
        onboardingQuery.set('plan', preselectedPlanId);
        onboardingQuery.set(
          'billing',
          preselectedPlanId === FREE_TRIAL_PLAN_ID
            ? 'trial'
            : previewCycle === 'YEARLY'
              ? 'yearly'
              : 'monthly'
        );
      }
      const qs = onboardingQuery.toString();
      navigateTo(qs ? `/onboarding?${qs}` : '/onboarding');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid business email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0C1931] via-[#152645] to-[#0C1931] py-8 px-4 sm:px-6 text-slate-900">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="bg-white rounded-xl px-3 py-1.5 shadow-lg inline-flex items-center self-start sm:self-auto shrink-0">
              <img
                src={PLATFORM_LOGO_URL}
                alt={PLATFORM_BRAND_NAME}
                width={PLATFORM_LOGO_WIDTH}
                height={PLATFORM_LOGO_HEIGHT}
                loading="eager"
                decoding="async"
                className="h-7 sm:h-8 w-auto max-w-[165px] sm:max-w-[205px] object-contain block"
              />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">Register Your Organization</h1>
              <p className="text-xs text-slate-400">Launch your dedicated workspace on {mainDomain}</p>
            </div>
          </div>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white self-start sm:self-auto"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Platform Home</span>
          </a>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-4 gap-2 mb-6">
          {[
            { num: 1, label: 'Register', active: true },
            { num: 2, label: 'Select Package', active: false },
            { num: 3, label: 'Payment', active: false },
            { num: 4, label: 'Approval', active: false }
          ].map((step) => (
            <div
              key={step.num}
              className={`rounded-2xl px-3 py-2.5 border text-center ${
                step.active
                  ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-500'
              }`}
            >
              <span className="block text-[10px] font-bold uppercase tracking-wider">Step {step.num}</span>
              <span className="text-xs font-bold">{step.label}</span>
            </div>
          ))}
        </div>

        {/* Official Pricing Preview (Monthly / Yearly) */}
        <div className="mb-6 bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-black text-white">Subscription Plans & Pricing</h2>
              <p className="text-[11px] text-slate-400">All prices exclude 18% GST. Final payable amount is calculated securely on the server after registration.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="grid grid-cols-2 sm:inline-flex items-center bg-slate-950 border border-slate-700 rounded-xl p-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewCycle('MONTHLY');
                    setPreviewDuration(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    previewCycle === 'MONTHLY'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewCycle('YEARLY');
                    setPreviewDuration(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    previewCycle === 'YEARLY'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Annual Billing
                </button>
              </div>
              <select
                aria-label="Preview subscription duration"
                value={previewDuration}
                onChange={(e) => setPreviewDuration(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-amber-400"
              >
                {(previewCycle === 'YEARLY' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map((n) => (
                  <option key={n} value={n}>
                    {n} {previewCycle === 'YEARLY' ? (n === 1 ? 'Year' : 'Years') : (n === 1 ? 'Month' : 'Months')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {preselectedPlanId && (
            <div className="mb-3 rounded-xl border border-[#18988E]/50 bg-[#18988E]/15 px-3.5 py-2.5 text-xs text-teal-100 flex items-center justify-between gap-2">
              <span>
                Selected package:{' '}
                <strong className="text-white">
                  {preselectedPlanId === FREE_TRIAL_PLAN_ID
                    ? FREE_TRIAL_PLAN.name
                    : OFFICIAL_PRICING_PLANS.find((p) => p.id === preselectedPlanId)?.name || preselectedPlanId}
                </strong>{' '}
                {preselectedPlanId === FREE_TRIAL_PLAN_ID
                  ? `(₹0 for ${FREE_TRIAL_DAYS} days — requires Super Admin approval after registration)`
                  : `(${previewCycle === 'YEARLY' ? 'Annual billing' : 'Monthly billing'}) — carried forward to checkout after registration.`}
              </span>
              <button
                type="button"
                onClick={() => setPreselectedPlanId(null)}
                className="text-[11px] font-semibold text-teal-200 hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {/* Separate Free Trial – 7 Days Option */}
          <div
            onClick={() => setPreselectedPlanId(FREE_TRIAL_PLAN_ID)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setPreselectedPlanId(FREE_TRIAL_PLAN_ID);
              }
            }}
            className={`mb-3 rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
              preselectedPlanId === FREE_TRIAL_PLAN_ID
                ? 'bg-[#18988E]/20 border-[#18988E] ring-2 ring-[#18988E]/40'
                : 'bg-slate-950/60 border-slate-800 hover:border-[#18988E]/60'
            }`}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs sm:text-sm font-black text-white">
                  Free Trial – {FREE_TRIAL_DAYS} Days
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">
                  ₹0 • No payment required
                </span>
                {preselectedPlanId === FREE_TRIAL_PLAN_ID && (
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                    Selected
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300">
                Up to {FREE_TRIAL_PLAN.maxUsers} users • {(FREE_TRIAL_PLAN.maxStorageMb)} MB storage •{' '}
                {FREE_TRIAL_PLAN.maxActiveProjects} active projects • {FREE_TRIAL_PLAN.enabledModules.length} core ERP modules • Server-enforced {FREE_TRIAL_DAYS}-day access after approval.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-base font-black text-white tabular-nums">₹0</span>
              <span className="text-[10px] font-semibold text-slate-400">/ {FREE_TRIAL_DAYS} Days</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {OFFICIAL_PRICING_PLANS.map((plan) => {
              const unitPrice = previewCycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice;
              const breakdown = unitPrice !== null
                ? computeDurationPricing({
                    unitPrice,
                    billingCycle: previewCycle,
                    durationCount: previewDuration,
                    annualSavingPerYear: previewCycle === 'YEARLY' ? plan.annualSaving : 0,
                    gstRatePercent: 18
                  })
                : null;
              const eqMonthly = previewCycle === 'YEARLY' ? computeEquivalentMonthlyCost(plan.yearlyPrice) : null;
              const isSelected = preselectedPlanId === plan.id;
              return (
                <div
                  key={plan.id}
                  onClick={() => {
                    if (!plan.isCustom) setPreselectedPlanId(plan.id);
                  }}
                  className={`rounded-2xl p-3.5 border flex flex-col justify-between transition-colors ${
                    !plan.isCustom ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'bg-amber-500/20 border-amber-400 ring-2 ring-amber-400/40'
                      : plan.id === 'plan-professional'
                        ? 'bg-amber-500/10 border-amber-400/60'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <h3 className="text-xs font-black text-white">{plan.name}</h3>
                      {isSelected && (
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                          Selected
                        </span>
                      )}
                      {plan.id === 'plan-growth' && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">Popular</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 min-h-[28px]">{plan.description || plan.targetCustomer}</p>
                    <div className="mt-2 pt-2 border-t border-slate-800">
                      {plan.isCustom || breakdown === null ? (
                        <>
                          <p className="text-sm font-black text-amber-300">Contact Sales</p>
                          <p className="text-[10px] text-slate-400">Request Custom Quote</p>
                        </>
                      ) : (
                        <>
                          <p className="text-lg font-black text-white">
                            {formatInrExact(breakdown.subtotal, false)}
                            <span className="text-[10px] font-semibold text-slate-400"> / {breakdown.durationLabel}</span>
                          </p>
                          {previewDuration > 1 && (
                            <p className="text-[10px] text-amber-300 font-semibold">
                              {formatInrExact(breakdown.unitPrice, false)}/{previewCycle === 'YEARLY' ? 'yr' : 'mo'} × {previewDuration}
                            </p>
                          )}
                          {eqMonthly !== null && (
                            <p className="text-[10px] font-semibold text-indigo-300">
                              ≈ {formatInrExact(eqMonthly)}/mo eq.
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400">
                            {formatInrExact(breakdown.totalAmount)} incl. 18% GST
                          </p>
                          {previewCycle === 'YEARLY' && breakdown.annualSavingTotal > 0 ? (
                            <p className="mt-1 inline-block text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded px-1.5 py-0.5">
                              Save {formatInrExact(breakdown.annualSavingTotal, false)}
                            </p>
                          ) : null}
                        </>
                      )}
                    </div>
                    {!plan.isCustom && (
                      <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-1 text-[10px] text-slate-300">
                        <p className="font-semibold text-slate-200">
                          {plan.maxUsers} users • {(plan.maxStorageMb / 1024).toFixed(0)} GB storage
                        </p>
                        <p className="text-slate-400">
                          {plan.maxActiveProjects.toLocaleString('en-IN')} active projects • {plan.maxLeads.toLocaleString('en-IN')} leads
                        </p>
                        {plan.maxBranches ? (
                          <p className="text-slate-400">Up to {plan.maxBranches} branches (if enabled)</p>
                        ) : null}
                        {plan.restrictions && plan.restrictions.length > 0 && (
                          <p className="text-[9px] text-rose-300/90 leading-snug pt-0.5">
                            Limit: {plan.restrictions[0]}
                            {plan.restrictions.length > 1 ? ` (+${plan.restrictions.length - 1})` : ''}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden">
          <div className="flex border-b border-slate-100 bg-slate-50/70">
            <button
              type="button"
              onClick={() => { setMode('register'); setErrorMsg(null); }}
              className={`flex-1 py-3.5 text-xs font-bold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-950 border-b-2 border-amber-500'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              New Organization Registration
            </button>
            <button
              type="button"
              onClick={() => { setMode('signin'); setErrorMsg(null); }}
              className={`flex-1 py-3.5 text-xs font-bold transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-slate-950 border-b-2 border-amber-500'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Already Registered? Resume / Check Status
            </button>
          </div>

          <div className="p-6 sm:p-8">
            {errorMsg && (
              <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <p className="font-semibold flex-1">{errorMsg}</p>
              </div>
            )}

            {mode === 'signin' ? (
              <form onSubmit={handleSignIn} className="max-w-md mx-auto space-y-4 py-4">
                <p className="text-xs text-slate-600 text-center">
                  Sign in with your registered organization business email and password to select a package, complete or retry payment, or check Super Admin approval status.
                </p>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Registered Business Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="owner@yourcompany.com"
                      className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><span>Continue to Onboarding Portal</span><ArrowRight className="w-4 h-4" /></>}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-6">
                {/* Section 1: Organization Details */}
                <div>
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-amber-500" />
                    <span>Organization Details</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Organization / Company Name *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Sunrise Energy Pvt. Ltd."
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Industry / Business Type *</label>
                      <div className="relative">
                        <Briefcase className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                        <select
                          required
                          value={industryType}
                          onChange={(e) => setIndustryType(e.target.value)}
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                        >
                          {INDUSTRY_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Unique Organization URL Slug *</label>
                      <div className="flex items-stretch rounded-xl overflow-hidden border border-slate-200 bg-slate-50 focus-within:ring-2 focus-within:ring-amber-500/30 focus-within:border-amber-500">
                        <span className="inline-flex items-center px-3 bg-slate-100 border-r border-slate-200 text-xs font-mono text-slate-500">
                          <Globe className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                          https://{mainDomain}/
                        </span>
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={50}
                          value={subdomain}
                          onChange={(e) => {
                            setSlugTouched(true);
                            setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                          }}
                          placeholder="sunrise-energy"
                          className="flex-1 px-3 py-2.5 bg-transparent text-xs font-mono font-bold text-slate-900 focus:outline-hidden"
                        />
                      </div>
                      <div className="mt-1.5 text-[11px] flex items-center gap-1.5">
                        {slugState.checking && (
                          <span className="text-slate-500 inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Checking availability...</span>
                        )}
                        {!slugState.checking && slugState.available === true && (
                          <span className="text-emerald-700 font-semibold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> /{subdomain} is available!</span>
                        )}
                        {!slugState.checking && (slugState.available === false || slugState.valid === false) && (
                          <span className="text-rose-700 font-semibold">
                            {slugState.reason || 'This URL slug is unavailable.'}
                            {slugState.suggestedSlug && (
                              <button
                                type="button"
                                onClick={() => { setSlugTouched(true); setSubdomain(slugState.suggestedSlug!); }}
                                className="ml-2 underline text-amber-700 hover:text-amber-800 cursor-pointer"
                              >
                                Use /{slugState.suggestedSlug}
                              </button>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 2: Authorized Person */}
                <div className="pt-4 border-t border-slate-100">
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-amber-500" />
                    <span>Owner / Authorized Person</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Full Name *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Authorized person name"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Business Email *</label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                        <input
                          type="email"
                          required
                          value={ownerEmail}
                          onChange={(e) => setOwnerEmail(e.target.value)}
                          placeholder="owner@company.com"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Mobile Number *</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                        <input
                          type="tel"
                          required
                          value={ownerPhone}
                          onChange={(e) => setOwnerPhone(e.target.value)}
                          placeholder="+91 98250 00000"
                          className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 3: Business Address & GST */}
                <div className="pt-4 border-t border-slate-100">
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-amber-500" />
                    <span>Business Address & Tax Info</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Business Address *</label>
                      <input
                        type="text"
                        required
                        minLength={5}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Street, building, area"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">City *</label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Raipur"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">State *</label>
                      <input
                        type="text"
                        required
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        placeholder="e.g. Chhattisgarh"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">PIN Code *</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={pinCode}
                        onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="492001"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">GSTIN (Optional)</label>
                      <input
                        type="text"
                        maxLength={15}
                        value={gstNumber}
                        onChange={(e) => setGstNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
                        placeholder="22AAAAA0000A1Z5"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 4: Account Password */}
                <div className="pt-4 border-t border-slate-100">
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-500" />
                    <span>Admin Account Password</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Password * (min 8 chars)</label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Create a strong password"
                          className="w-full px-3.5 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Confirm Password *</label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Next step: Choose a subscription package and complete verified payment before workspace activation.</span>
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <span>Register & Continue to Packages</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
