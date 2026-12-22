import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  AlertCircle,
  CreditCard,
  ShieldCheck,
  Users,
  HardDrive,
  Receipt,
  LogOut,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  XCircle,
  Lock,
  Loader2,
  ExternalLink,
  Printer
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { PLATFORM_BRAND_NAME, PLATFORM_LOGO_HEIGHT, PLATFORM_LOGO_URL, PLATFORM_LOGO_WIDTH } from '../../utils/platformBranding';
import {
  computeDurationPricing,
  computeEquivalentMonthlyCost,
  formatBillingCycleLabel,
  formatDurationLabel,
  FREE_TRIAL_DAYS,
  isFreeTrialPlan,
  MAX_ANNUAL_DURATION,
  MAX_MONTHLY_DURATION
} from '../../../shared/pricingCatalog';
import { MODULE_LABELS, OnboardingContextResponse, PublicSubscriptionPlan } from '../saas/SaasTypes';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

interface OnboardingPortalPageProps {
  mainDomain: string;
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatInr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const OnboardingPortalPage: React.FC<OnboardingPortalPageProps> = ({ mainDomain }) => {
  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<OnboardingContextResponse | null>(null);
  const [unauth, setUnauth] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorRefId, setErrorRefId] = useState<string | null>(null);
  const [errorMeta, setErrorMeta] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPackagePicker, setShowPackagePicker] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [billingCycleChoice, setBillingCycleChoice] = useState<'monthly' | 'annual'>('monthly');
  const [durationCount, setDurationCount] = useState<number>(1);
  const [selectedPlanDraftId, setSelectedPlanDraftId] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<{ scope: string; key: string } | null>(null);

  const getOrCreateIdempotencyKey = useCallback((orgId: string, planId: string, forceNew = false) => {
    const scope = `${orgId}:${planId}`;
    if (!forceNew && idempotencyKeyRef.current && idempotencyKeyRef.current.scope === scope) {
      return idempotencyKeyRef.current.key;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const key = `onb-${orgId}-${planId}-${rand}`.replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 128);
    idempotencyKeyRef.current = { scope, key };
    return key;
  }, []);

  const setFormattedError = useCallback((err: any, fallback: string) => {
    setErrorMsg(err?.message || fallback);
    setErrorRefId(err?.requestId ? String(err.requestId) : null);
    const metaParts: string[] = [];
    if (err?.origin) metaParts.push(`Source: ${String(err.origin)}`);
    if (err?.gatewayStatus) metaParts.push(`Gateway HTTP: ${String(err.gatewayStatus)}`);
    const diag = err?.diagnostics;
    if (diag && typeof diag === 'object') {
      if (diag.code) metaParts.push(`Code: ${String(diag.code)}`);
      if (diag.field) metaParts.push(`Field: ${String(diag.field)}`);
      if (diag.reason) metaParts.push(`Reason: ${String(diag.reason)}`);
      if (diag.step) metaParts.push(`Step: ${String(diag.step)}`);
      if (diag.source) metaParts.push(`Gateway Source: ${String(diag.source)}`);
    }
    setErrorMeta(metaParts.length > 0 ? metaParts.join(' • ') : null);
  }, []);

  // Quick sign-in if session expired
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const refreshContext = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getOnboardingMe();
      if (res.ok && res.data) {
        setContext(res.data);
        setUnauth(false);
        const st = res.data.organization?.onboardingStatus;
        const orgCycle = String(res.data.organization?.selectedBillingCycle || '').toUpperCase();
        const orgDur = Math.max(1, Math.floor(Number(res.data.organization?.selectedDurationCount || 1)));
        const urlParams =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const urlPlan = urlParams ? String(urlParams.get('plan') || '').trim().toLowerCase() : '';
        const urlBilling = urlParams ? String(urlParams.get('billing') || '').trim().toLowerCase() : '';
        const matchingUrlPlan = urlPlan
          ? (res.data.plans || []).find(
              (p: PublicSubscriptionPlan) =>
                p.id.toLowerCase() === urlPlan ||
                String(p.code || '').toLowerCase() === urlPlan ||
                (urlPlan === 'trial' && isFreeTrialPlan(p))
            )
          : urlBilling === 'trial'
            ? (res.data.plans || []).find((p: PublicSubscriptionPlan) => isFreeTrialPlan(p))
            : undefined;

        if (orgCycle === 'YEARLY' || orgCycle === 'ANNUAL') {
          setBillingCycleChoice('annual');
          setDurationCount(Math.min(MAX_ANNUAL_DURATION, orgDur));
        } else if (orgCycle === 'MONTHLY') {
          setBillingCycleChoice('monthly');
          setDurationCount(Math.min(MAX_MONTHLY_DURATION, orgDur));
        } else if (urlBilling === 'yearly' || urlBilling === 'annual') {
          setBillingCycleChoice('annual');
          setDurationCount(1);
        }

        if (res.data.organization?.selectedPlanId) {
          setSelectedPlanDraftId(res.data.organization.selectedPlanId);
        } else if (matchingUrlPlan) {
          setSelectedPlanDraftId(matchingUrlPlan.id);
        }
        if (st === 'REGISTERED') setShowPackagePicker(true);
      } else if (res.status === 401) {
        setUnauth(true);
        setContext(null);
      } else {
        setErrorMsg(res.message || 'Unable to load organization onboarding status.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to reach onboarding API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshContext();
  }, [refreshContext]);

  const handleApplicantLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiClient.loginOnboarding(email.trim().toLowerCase(), password);
      if (res.data) {
        setContext(res.data);
        setUnauth(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid registered email or password.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await apiClient.logoutOnboarding();
    window.location.assign('/register');
  };

  const handleBillingCycleToggle = (nextCycle: 'monthly' | 'annual') => {
    if (nextCycle === billingCycleChoice) return;
    setBillingCycleChoice(nextCycle);
    setDurationCount(1);
    idempotencyKeyRef.current = null;
  };

  const handleSelectPackage = async (plan: PublicSubscriptionPlan, overrideCycle?: 'trial' | 'monthly' | 'annual' | 'custom', quoteId?: string) => {
    const planId = plan.id || plan.code;
    const isTrialPlan = isFreeTrialPlan(plan);
    const cycleToSend: 'trial' | 'monthly' | 'annual' | 'custom' = isTrialPlan
      ? 'trial'
      : plan.isCustom
        ? 'custom'
        : (overrideCycle || billingCycleChoice);
    const durationToSend = isTrialPlan ? FREE_TRIAL_DAYS : plan.isCustom ? undefined : durationCount;
    const cycleLabel = isTrialPlan
      ? `Free Trial (${FREE_TRIAL_DAYS} Days)`
      : cycleToSend === 'annual'
        ? 'Annual Billing'
        : cycleToSend === 'monthly'
          ? 'Monthly Billing'
          : 'Custom Enterprise';
    const durLabel = isTrialPlan || plan.isCustom ? '' : `, ${formatDurationLabel(durationCount, cycleToSend)}`;
    setSelectedPlanDraftId(planId);
    setErrorMsg(null);
    setErrorRefId(null);
    setErrorMeta(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await apiClient.selectOnboardingPackage(planId, cycleToSend, quoteId, durationToSend);
      idempotencyKeyRef.current = null;
      setContext(res.data);
      setSelectedPlanDraftId(res.data?.organization?.selectedPlanId || planId);
      setShowPackagePicker(false);
      setInfoMsg(
        isTrialPlan
          ? `"${plan.name}" selected (₹0 for ${FREE_TRIAL_DAYS} days). Click "Submit ${FREE_TRIAL_DAYS}-Day Free Trial for Approval" below to finish.`
          : plan.isCustom
            ? `Approved Custom Enterprise quotation selected. Review your payable summary below to proceed.`
            : `Package "${plan.name}" (${cycleLabel}${durLabel}) selected. Review your payable summary below to proceed.`
      );
    } catch (err: any) {
      setFormattedError(err, 'Could not select package.');
    } finally {
      setBusy(false);
    }
  };

  const handleProceedToPayment = async () => {
    if (!context?.selectedPlan || busy) return;
    setErrorMsg(null);
    setErrorRefId(null);
    setErrorMeta(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const summaryCycle = context.paymentSummary?.billingCycle || context.organization.selectedBillingCycle || 'MONTHLY';
      const summaryDuration = context.paymentSummary?.durationCount || context.organization.selectedDurationCount || 1;
      const planKey = `${context.selectedPlan.id || context.selectedPlan.code}-${summaryCycle}-${summaryDuration}`;
      const forceNewAttempt = context.organization.onboardingStatus === 'PAYMENT_FAILED';
      const idempotencyKey = getOrCreateIdempotencyKey(context.organization.id, planKey, forceNewAttempt);
      const orderRes = await apiClient.createOnboardingPaymentOrder(idempotencyKey);
      setContext(orderRes.data);

      if (orderRes.alreadyVerified) {
        idempotencyKeyRef.current = null;
        setInfoMsg('Your payment has already been verified. Your organization is awaiting Super Admin approval.');
        return;
      }

      if (orderRes.freeTrialSubmitted) {
        idempotencyKeyRef.current = null;
        setInfoMsg('Your free trial request has been submitted and is now awaiting Super Admin approval.');
        return;
      }

      const order = orderRes.order;
      const gateway = orderRes.gateway;
      if (!gateway?.configured || !gateway?.keyId || !order?.gatewayOrderId) {
        setErrorMsg(
          gateway?.message ||
            'Payment gateway is not configured on the server yet. Please contact the platform administrator.'
        );
        return;
      }

      const scriptOk = await loadRazorpayScript();
      if (!scriptOk || !window.Razorpay) {
        setErrorMsg('Unable to load payment checkout script. Please disable script blockers and retry.');
        return;
      }

      const payableSubunits =
        Number.isSafeInteger(order.amountSubunits) && order.amountSubunits > 0
          ? order.amountSubunits
          : Math.round(Number(order.totalAmount || 0) * 100);

      const rzp = new window.Razorpay({
        key: gateway.keyId,
        amount: payableSubunits,
        currency: order.currency || 'INR',
        name: 'Solar Urja ERP',
        description: `${order.planName} (${order.billingCycle}${order.durationLabel ? ` • ${order.durationLabel}` : ''})`,
        order_id: order.gatewayOrderId,
        prefill: {
          name: context.organization.ownerName,
          email: context.organization.ownerEmail,
          contact: context.organization.ownerPhone
        },
        notes: {
          orderRef: order.orderRef,
          tenantCode: context.organization.tenantCode
        },
        theme: { color: '#f59e0b' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setBusy(true);
          setErrorMsg(null);
          setErrorRefId(null);
          try {
            const verifyRes = await apiClient.verifyOnboardingPayment({
              orderRef: order.orderRef,
              gatewayOrderId: response.razorpay_order_id,
              gatewayPaymentId: response.razorpay_payment_id,
              gatewaySignature: response.razorpay_signature
            });
            idempotencyKeyRef.current = null;
            setContext(verifyRes.data);
            setInfoMsg('Payment verified successfully! Your organization is now awaiting Super Admin approval.');
          } catch (vErr: any) {
            idempotencyKeyRef.current = null;
            setFormattedError(vErr, 'Payment signature verification failed.');
            await refreshContext();
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            try {
              const failRes = await apiClient.reportOnboardingPaymentFailed({
                orderRef: order.orderRef,
                gatewayOrderId: order.gatewayOrderId,
                reason: 'Checkout window closed before payment completion'
              });
              idempotencyKeyRef.current = null;
              setContext(failRes.data);
            } catch {
              await refreshContext();
            }
          }
        }
      });

      rzp.on('payment.failed', async (failEvent: any) => {
        const desc = failEvent?.error?.description || 'Payment failed at gateway';
        idempotencyKeyRef.current = null;
        setErrorMsg(`Payment failed: ${desc}`);
        setErrorRefId(null);
        try {
          const failRes = await apiClient.reportOnboardingPaymentFailed({
            orderRef: order.orderRef,
            gatewayOrderId: order.gatewayOrderId,
            reason: desc
          });
          setContext(failRes.data);
        } catch {}
      });

      rzp.open();
    } catch (err: any) {
      if (
        [
          'IDEMPOTENCY_ORDER_FAILED',
          'IDEMPOTENCY_KEY_CONFLICT',
          'PAYMENT_GATEWAY_BAD_REQUEST',
          'PAYMENT_GATEWAY_ORDER_FAILED',
          'PAYMENT_GATEWAY_INVALID_RESPONSE',
          'PAYMENT_GATEWAY_RESPONSE_MISMATCH',
          'PAYMENT_GATEWAY_AUTH_FAILED',
          'PAYMENT_GATEWAY_FORBIDDEN'
        ].includes(String(err?.code || ''))
      ) {
        idempotencyKeyRef.current = null;
      }
      setFormattedError(err, 'Unable to start payment checkout.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
        <p className="text-xs text-slate-400 font-semibold">Loading organization onboarding status...</p>
      </div>
    );
  }

  if (unauth || !context) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0C1931] via-[#152645] to-[#0C1931] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-7 shadow-2xl space-y-5">
          <div className="text-center">
            <img
              src={PLATFORM_LOGO_URL}
              alt={PLATFORM_BRAND_NAME}
              width={PLATFORM_LOGO_WIDTH}
              height={PLATFORM_LOGO_HEIGHT}
              loading="eager"
              decoding="async"
              className="h-10 sm:h-11 w-auto max-w-[240px] object-contain mx-auto mb-3"
            />
            <h1 className="text-xl font-black text-slate-900">Onboarding Portal Sign In</h1>
            <p className="text-xs text-slate-500 mt-1">Sign in with your registered organization email to continue setup or check approval status.</p>
          </div>
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          <form onSubmit={handleApplicantLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Business Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Signing in...' : 'Sign In & Check Status'}
            </button>
          </form>
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <a href="/register" className="font-bold text-amber-700 hover:text-amber-800">Register new organization</a>
            <a href="/" className="text-slate-500 hover:text-slate-800">Platform home</a>
          </div>
        </div>
      </div>
    );
  }

  const org = context.organization;
  const st = org.onboardingStatus;
  const stepIndex =
    st === 'REGISTERED'
      ? 2
      : ['PACKAGE_SELECTED', 'PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(st)
        ? 3
        : 4;

  const isSelectingPackage = st === 'REGISTERED' || (showPackagePicker && ['PACKAGE_SELECTED', 'PAYMENT_FAILED', 'PAYMENT_PENDING'].includes(st));
  const isCheckoutStage = !isSelectingPackage && ['PACKAGE_SELECTED', 'PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(st);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 py-8 px-4 sm:px-6 text-slate-900">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-slate-800 border border-slate-700 text-amber-400 flex items-center justify-center shadow-lg shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white">{org.companyName}</h1>
              <p className="text-xs text-slate-400 font-mono">
                {org.tenantCode} • https://{mainDomain}/{org.subdomain}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshContext()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Status</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-4 gap-2 mb-6">
          {[
            { num: 1, label: 'Registered' },
            { num: 2, label: 'Select Package' },
            { num: 3, label: 'Payment' },
            { num: 4, label: 'Approval' }
          ].map((step) => {
            const done = stepIndex > step.num || st === 'APPROVED';
            const active = stepIndex === step.num && st !== 'APPROVED';
            return (
              <div
                key={step.num}
                className={`rounded-2xl px-3 py-2.5 border text-center ${
                  done
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : active
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                      : 'bg-slate-900/60 border-slate-800 text-slate-500'
                }`}
              >
                <span className="block text-[10px] font-bold uppercase tracking-wider">Step {step.num}</span>
                <span className="text-xs font-bold">{step.label}</span>
              </div>
            );
          })}
        </div>

        {errorMsg && (
          <div className="mb-4 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="space-y-1">
              <p>{errorMsg}</p>
              {errorMeta && (
                <p className="text-[11px] font-mono font-normal text-rose-700 break-words">
                  {errorMeta}
                </p>
              )}
              {errorRefId && (
                <p className="text-[11px] font-mono font-normal text-rose-600">
                  Reference ID: {errorRefId}
                </p>
              )}
            </div>
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* STAGE: PACKAGE SELECTION */}
        {isSelectingPackage && (
          <div className="bg-white rounded-3xl p-5 sm:p-8 shadow-2xl space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-black text-slate-900">Choose Your Subscription Package</h2>
                <p className="text-xs text-slate-500">Package selection and verified payment are mandatory before accessing your ERP workspace.</p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full md:w-auto">
                <div
                  role="group"
                  aria-label="Billing cycle"
                  className="grid grid-cols-2 sm:inline-flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 w-full sm:w-auto"
                >
                  <button
                    type="button"
                    aria-pressed={billingCycleChoice === 'monthly'}
                    onClick={() => handleBillingCycleToggle('monthly')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer text-center whitespace-nowrap ${
                      billingCycleChoice === 'monthly'
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Monthly Billing
                  </button>
                  <button
                    type="button"
                    aria-pressed={billingCycleChoice === 'annual'}
                    onClick={() => handleBillingCycleToggle('annual')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer text-center whitespace-nowrap ${
                      billingCycleChoice === 'annual'
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Annual Billing
                  </button>
                </div>
                {org.selectedPlanId && (
                  <button
                    type="button"
                    onClick={() => setShowPackagePicker(false)}
                    className="inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Payment Summary</span>
                  </button>
                )}
              </div>
            </div>

            {/* Duration Selector */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black text-slate-900">
                  Subscription Duration ({billingCycleChoice === 'annual' ? '1–5 Years' : '1–12 Months'})
                </p>
                <p className="text-[11px] text-slate-500">
                  {billingCycleChoice === 'annual'
                    ? 'Choose how many years to prepay. Totals multiply the official annual rate; GST is calculated at checkout.'
                    : 'Choose how many months to prepay. Totals multiply the official monthly rate; GST is calculated at checkout.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(billingCycleChoice === 'annual' ? [1, 2, 3, 5] : [1, 3, 6, 12]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDurationCount(preset)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        durationCount === preset
                          ? 'bg-slate-900 text-amber-400 border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-amber-400'
                      }`}
                    >
                      {formatDurationLabel(preset, billingCycleChoice)}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Select subscription duration"
                  value={durationCount}
                  onChange={(e) => setDurationCount(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                >
                  {Array.from(
                    { length: billingCycleChoice === 'annual' ? MAX_ANNUAL_DURATION : MAX_MONTHLY_DURATION },
                    (_, i) => i + 1
                  ).map((n) => (
                    <option key={n} value={n}>
                      {formatDurationLabel(n, billingCycleChoice)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {billingCycleChoice === 'annual' && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">Annual Billing selected — save 2 full months every year compared to Monthly Billing.</span>
                <span className="text-[11px] font-semibold text-emerald-700">
                  {formatDurationLabel(durationCount, 'annual')} ({durationCount * 12} months) • GST calculated at checkout
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {context.plans.map((plan) => {
                const isTrialPlan = isFreeTrialPlan(plan);
                const isCustomPlan = !isTrialPlan && Boolean(plan.isCustom || plan.requiresQuote || plan.code === 'CUSTOM_ENTERPRISE');
                const approvedQuote = isCustomPlan ? context.approvedCustomQuote : null;
                const planIdentifier = plan.id || plan.code;
                const isSelected = Boolean(
                  (selectedPlanDraftId && selectedPlanDraftId === planIdentifier) ||
                  (!selectedPlanDraftId && org.selectedPlanId === plan.id)
                );

                const unitBasePrice = !isCustomPlan && !isTrialPlan
                  ? Number((billingCycleChoice === 'annual' ? plan.yearlyPrice : plan.monthlyPrice) ?? plan.price ?? 0)
                  : 0;
                const activeGstRate = !isCustomPlan && !isTrialPlan
                  ? Number((billingCycleChoice === 'annual' ? plan.yearlyPricing?.gstRate : plan.monthlyPricing?.gstRate) ?? plan.gstRate ?? context.gstRatePercent ?? 18)
                  : 0;
                const dp = !isCustomPlan && !isTrialPlan
                  ? computeDurationPricing({
                      unitPrice: unitBasePrice,
                      billingCycle: billingCycleChoice,
                      durationCount,
                      annualSavingPerYear: billingCycleChoice === 'annual' ? Number(plan.annualSaving || 0) : 0,
                      gstRatePercent: activeGstRate
                    })
                  : null;
                const annualSavingTotal = dp?.annualSavingTotal ?? 0;
                const equivalentMonthly =
                  !isCustomPlan && !isTrialPlan && billingCycleChoice === 'annual'
                    ? computeEquivalentMonthlyCost(plan.yearlyPrice)
                    : null;
                const durationLabel = isTrialPlan ? `${FREE_TRIAL_DAYS} Days` : formatDurationLabel(durationCount, billingCycleChoice);
                const cycleBadgeLabel = isTrialPlan
                  ? `FREE TRIAL · ${FREE_TRIAL_DAYS} DAYS`
                  : isCustomPlan
                    ? 'CUSTOM QUOTE'
                    : (billingCycleChoice === 'annual' ? 'ANNUAL BILLING' : 'MONTHLY BILLING');
                const savedOrgCycle = String(org.selectedBillingCycle || '').toUpperCase();
                const savedOrgDur = Math.max(1, Math.floor(Number(org.selectedDurationCount || 1)));
                const matchesSavedOrder =
                  org.selectedPlanId === plan.id &&
                  (isTrialPlan ||
                    isCustomPlan ||
                    ((billingCycleChoice === 'annual' ? (savedOrgCycle === 'YEARLY' || savedOrgCycle === 'ANNUAL') : savedOrgCycle === 'MONTHLY') &&
                      savedOrgDur === durationCount));

                return (
                  <div
                    key={planIdentifier}
                    onClick={() => {
                      if (!isCustomPlan || approvedQuote) setSelectedPlanDraftId(planIdentifier);
                    }}
                    className={`rounded-2xl border p-5 flex flex-col justify-between transition-all ${
                      isSelected ? 'border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/20' : 'border-slate-200 bg-slate-50/40 hover:border-amber-400'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isCustomPlan ? 'bg-indigo-900 text-amber-300' : 'bg-slate-900 text-amber-400'
                            }`}>
                              {cycleBadgeLabel}
                            </span>
                            {isSelected && (
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500 text-slate-950">
                                Selected
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-black text-slate-900">{plan.name}</h3>
                          {plan.targetCustomer && (
                            <p className="text-[11px] font-semibold text-amber-700 mt-0.5">{plan.targetCustomer}</p>
                          )}
                        </div>
                        {!isCustomPlan && billingCycleChoice === 'annual' && annualSavingTotal > 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold whitespace-nowrap">
                            Save {formatInr(annualSavingTotal).replace('.00', '')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 min-h-[32px]">{plan.description}</p>
                      <div className="py-2.5 border-y border-slate-200">
                        {isTrialPlan ? (
                          <>
                            <div className="text-2xl font-black text-[#0C1931]">
                              ₹0
                              <span className="text-xs font-semibold text-slate-500">
                                {' '}/ {FREE_TRIAL_DAYS} Days
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-[#12766F] mt-0.5">
                              No payment required • One trial per organization
                            </p>
                            <p className="text-[11px] text-slate-500 mt-1">
                              Server-enforced {FREE_TRIAL_DAYS}-day access starts upon Super Admin approval.
                            </p>
                          </>
                        ) : isCustomPlan ? (
                          approvedQuote ? (
                            <>
                              <div className="text-xl font-black text-indigo-900">{formatInr(approvedQuote.agreedPrice)}</div>
                              <p className="text-[11px] text-emerald-700 font-semibold">
                                Approved Quote {approvedQuote.quoteNumber} • Total {formatInr(approvedQuote.totalAmount)} incl. {approvedQuote.gstRate}% GST
                              </p>
                              {approvedQuote.validUntil && (
                                <p className="text-[10px] text-slate-500">Valid until {new Date(approvedQuote.validUntil).toLocaleDateString()}</p>
                              )}
                            </>
                          ) : (
                            <>
                              <div className="text-xl font-black text-slate-900">Contact Sales</div>
                              <p className="text-[11px] text-slate-500 font-medium">
                                Request Custom Quote — tailored pricing approved by Super Admin before checkout.
                              </p>
                            </>
                          )
                        ) : (
                          <>
                            <div className="text-2xl font-black text-slate-900">
                              {formatInr(dp?.subtotal ?? 0)}
                              <span className="text-xs font-semibold text-slate-500">
                                {' '}/ {durationLabel}
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                              {formatInr(unitBasePrice)}/{billingCycleChoice === 'annual' ? 'year' : 'month'} × {durationLabel}
                            </p>
                            {billingCycleChoice === 'annual' && equivalentMonthly !== null && (
                              <p className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                                Equivalent to {formatInr(equivalentMonthly)}/month (billed annually)
                              </p>
                            )}
                            <p className="text-[11px] text-slate-500 mt-1">
                              + {dp?.gstRate ?? context.gstRatePercent}% GST ({formatInr(dp?.gstAmount ?? 0)}) ={' '}
                              <strong className="text-slate-800">{formatInr(dp?.totalAmount ?? 0)}</strong>
                            </p>
                            {billingCycleChoice === 'annual' && annualSavingTotal > 0 && (
                              <p className="text-[11px] font-bold text-emerald-700 mt-1">
                                You save {formatInr(annualSavingTotal)} over {durationLabel} vs Monthly Billing
                              </p>
                            )}
                          </>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold text-slate-700">
                        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1.5">
                          <Users className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{isCustomPlan ? (approvedQuote ? `${approvedQuote.maxUsers} Users` : 'Custom Users') : `${plan.maxUsers || 3} Users`}</span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>
                            {isCustomPlan
                              ? (approvedQuote ? `${(approvedQuote.maxStorageMb / 1024).toFixed(0)} GB` : 'Custom Storage')
                              : (plan.maxStorageMb || 2048) >= 1024
                                ? `${((plan.maxStorageMb || 2048) / 1024).toFixed(0)} GB`
                                : `${plan.maxStorageMb} MB`}
                          </span>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-center">
                          <span className="text-slate-900 font-bold">
                            {isCustomPlan
                              ? (approvedQuote?.maxActiveProjects ? approvedQuote.maxActiveProjects.toLocaleString('en-IN') : 'Custom')
                              : (plan.maxActiveProjects ?? 25).toLocaleString('en-IN')}
                          </span>{' '}
                          <span className="text-slate-500">Active Projects</span>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-center">
                          <span className="text-slate-900 font-bold">
                            {isCustomPlan
                              ? (approvedQuote?.maxLeads ? approvedQuote.maxLeads.toLocaleString('en-IN') : 'Custom')
                              : (plan.maxLeads ?? 500).toLocaleString('en-IN')}
                          </span>{' '}
                          <span className="text-slate-500">Leads</span>
                        </div>
                      </div>
                      {!isCustomPlan && plan.maxBranches ? (
                        <p className="text-[10px] font-semibold text-indigo-700 bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1">
                          Up to {plan.maxBranches} branches (applicable only where multi-branch functionality exists)
                        </p>
                      ) : null}
                      <div>
                        <p className="text-[10px] font-bold uppercase text-slate-400 mb-1">Included</p>
                        <ul className="space-y-1 text-[11px] text-slate-700">
                          {(plan.features || []).map((f, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      {Array.isArray(plan.restrictions) && plan.restrictions.length > 0 && (
                        <div className="pt-1 border-t border-slate-200/70">
                          <p className="text-[10px] font-bold uppercase text-rose-500 mb-1">Restrictions</p>
                          <ul className="space-y-0.5 text-[10px] text-slate-600">
                            {plan.restrictions.map((r, idx) => (
                              <li key={idx} className="flex items-start gap-1">
                                <span className="text-rose-500 font-bold">•</span>
                                <span>{r}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {Array.isArray(plan.enabledModules) && plan.enabledModules.length > 0 && (
                        <div className="pt-1">
                          <p className="text-[10px] font-bold uppercase text-slate-400 mb-1">Enabled Modules ({plan.enabledModules.length})</p>
                          <p className="text-[10px] text-slate-500 leading-relaxed">
                            {plan.enabledModules.map((m) => MODULE_LABELS[m] || m).join(', ')}
                          </p>
                        </div>
                      )}
                    </div>
                    {isCustomPlan && !approvedQuote ? (
                      <div className="mt-5 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-center space-y-1">
                        <p className="text-xs font-bold text-indigo-900">Contact Sales / Request Custom Quote</p>
                        <p className="text-[10px] text-indigo-700">No online payment until a Super Admin approves your quotation.</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSelectPackage(
                            plan,
                            isTrialPlan ? 'trial' : isCustomPlan ? 'custom' : billingCycleChoice,
                            approvedQuote?.id
                          );
                        }}
                        className={`w-full mt-5 py-2.5 px-4 rounded-xl text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                          isTrialPlan
                            ? 'bg-[#12766F] hover:bg-[#0E5E58]'
                            : 'bg-[#0C1931] hover:bg-[#EE6927]'
                        }`}
                      >
                        <span>
                          {isTrialPlan
                            ? `Select Free Trial (${FREE_TRIAL_DAYS} Days)`
                            : isCustomPlan
                              ? 'Accept Approved Quote & Continue'
                              : matchesSavedOrder
                                ? `Keep ${plan.name} (${durationLabel})`
                                : `Select ${plan.name} (${durationLabel})`}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STAGE: PAYMENT CHECKOUT SUMMARY */}
        {isCheckoutStage && context.selectedPlan && context.paymentSummary && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase mb-1 ${
                    st === 'PAYMENT_FAILED'
                      ? 'bg-rose-100 text-rose-700'
                      : st === 'PAYMENT_PENDING'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-sky-100 text-sky-800'
                  }`}>
                    {st.replace(/_/g, ' ')}
                  </span>
                  <h2 className="text-lg font-black text-slate-900">Subscription Payment Summary</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPackagePicker(true)}
                  className="text-xs font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
                >
                  Change Package
                </button>
              </div>

              {st === 'PAYMENT_FAILED' && context.latestOrder?.failureReason && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Previous payment attempt failed</p>
                    <p>{context.latestOrder.failureReason}</p>
                  </div>
                </div>
              )}

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Selected Package</span>
                  <span className="font-bold text-slate-900">
                    {context.selectedPlan.name} ({formatBillingCycleLabel(context.paymentSummary.billingCycle || org.selectedBillingCycle || context.selectedPlan.billingCycle)})
                  </span>
                </div>
                {context.paymentSummary.quoteNumber && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Approved Quote Ref</span>
                    <span className="font-mono font-bold text-indigo-800">{context.paymentSummary.quoteNumber}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Billing Cycle</span>
                  <span className="font-semibold text-slate-900">
                    {formatBillingCycleLabel(context.paymentSummary.billingCycle || org.selectedBillingCycle || 'MONTHLY')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Subscription Duration</span>
                  <span className="font-bold text-slate-900">
                    {context.paymentSummary.durationLabel ||
                      formatDurationLabel(
                        context.paymentSummary.durationCount || org.selectedDurationCount || 1,
                        context.paymentSummary.durationUnit || context.paymentSummary.billingCycle || org.selectedBillingCycle || 'MONTHLY',
                        context.paymentSummary.durationDays
                      )}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Included Quotas</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {context.selectedPlan.isCustom && context.approvedCustomQuote
                      ? `${context.approvedCustomQuote.maxUsers} users • ${(context.approvedCustomQuote.maxStorageMb / 1024).toFixed(0)} GB • ${(context.approvedCustomQuote.maxActiveProjects ?? 5000).toLocaleString('en-IN')} active projects • ${(context.approvedCustomQuote.maxLeads ?? 100000).toLocaleString('en-IN')} leads`
                      : `${context.selectedPlan.maxUsers} users • ${
                          (context.selectedPlan.maxStorageMb || 2048) >= 1024
                            ? `${((context.selectedPlan.maxStorageMb || 2048) / 1024).toFixed(0)} GB`
                            : `${context.selectedPlan.maxStorageMb} MB`
                        } • ${(context.selectedPlan.maxActiveProjects ?? 25).toLocaleString('en-IN')} active projects • ${(context.selectedPlan.maxLeads ?? 500).toLocaleString('en-IN')} leads`}
                  </span>
                </div>
                {!context.selectedPlan.isCustom && !isFreeTrialPlan(context.selectedPlan) && context.paymentSummary.unitPrice ? (
                  <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between">
                    <span className="text-slate-600">Unit Rate</span>
                    <span className="font-semibold">
                      {formatInr(context.paymentSummary.unitPrice)} / {String(context.paymentSummary.billingCycle || '').toUpperCase() === 'YEARLY' ? 'year' : 'month'} × {context.paymentSummary.durationCount || 1}
                    </span>
                  </div>
                ) : null}
                <div className={`flex justify-between ${!context.selectedPlan.isCustom && context.paymentSummary.unitPrice ? '' : 'border-t border-slate-200 pt-2 mt-2'}`}>
                  <span className="text-slate-600">Base Total</span>
                  <span className="font-semibold">{formatInr(context.paymentSummary.subtotal)}</span>
                </div>
                {Number(context.paymentSummary.annualSaving || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Annual Saving vs Monthly</span>
                    <span>- {formatInr(context.paymentSummary.annualSaving || 0)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-600">GST ({context.paymentSummary.gstRate}%)</span>
                  <span className="font-semibold">{formatInr(context.paymentSummary.gstAmount)}</span>
                </div>
                <div className="border-t border-slate-300 pt-2 mt-1 flex justify-between text-base font-black text-slate-950">
                  <span>Total Payable</span>
                  <span>{formatInr(context.paymentSummary.totalAmount)}</span>
                </div>
              </div>

              {!context.gateway.configured && context.paymentSummary.totalAmount > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-600" />
                    <span>Payment Gateway Configuration Required</span>
                  </p>
                  <p>{context.gateway.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={busy || (!context.gateway.configured && context.paymentSummary.totalAmount > 0)}
                onClick={() => void handleProceedToPayment()}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 text-xs font-black shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {context.paymentSummary.totalAmount === 0
                        ? `Submit ${FREE_TRIAL_DAYS}-Day Free Trial for Approval`
                        : st === 'PAYMENT_FAILED'
                          ? `Retry Secure Payment (${formatInr(context.paymentSummary.totalAmount)})`
                          : `Pay Securely (${formatInr(context.paymentSummary.totalAmount)})`}
                    </span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-500 flex items-center gap-1.5 justify-center">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>All payments are verified server-side via signed gateway confirmation before approval.</span>
              </p>
            </div>

            <div className="bg-white rounded-3xl p-6 shadow-2xl space-y-4">
              <h3 className="text-sm font-black text-slate-900">Organization Summary</h3>
              <div className="space-y-2 text-xs text-slate-600">
                <p><span className="text-slate-400">Company:</span> <strong className="text-slate-900">{org.companyName}</strong></p>
                <p><span className="text-slate-400">Owner:</span> <strong className="text-slate-900">{org.ownerName}</strong></p>
                <p><span className="text-slate-400">Email:</span> <strong className="text-slate-900">{org.ownerEmail}</strong></p>
                <p><span className="text-slate-400">Mobile:</span> <strong className="text-slate-900">{org.ownerPhone}</strong></p>
                <p><span className="text-slate-400">Location:</span> <strong className="text-slate-900">{org.city}, {org.state} - {org.pinCode}</strong></p>
                {org.gstNumber && <p><span className="text-slate-400">GSTIN:</span> <strong className="font-mono text-slate-900">{org.gstNumber}</strong></p>}
              </div>

              {context.paymentOrders.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h4 className="text-[11px] font-bold uppercase text-slate-400">Recent Payment Attempts</h4>
                  {context.paymentOrders.slice(0, 4).map((o) => (
                    <div key={o.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-slate-800 truncate">{o.orderRef}</p>
                        <p className="text-slate-500">{formatInr(o.totalAmount)}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        o.status === 'VERIFIED' || o.status === 'TRIAL_NO_PAYMENT'
                          ? 'bg-emerald-100 text-emerald-700'
                          : o.status === 'FAILED'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}>
                        {o.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STAGE: PENDING APPROVAL / PAYMENT VERIFIED */}
        {['PENDING_ADMIN_APPROVAL', 'PAYMENT_VERIFIED'].includes(st) && (
          <div className="bg-white rounded-3xl p-8 shadow-2xl max-w-2xl mx-auto text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <Clock className="w-8 h-8" />
            </div>
            <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold uppercase tracking-wider">
              Pending Super Admin Approval
            </span>
            <h2 className="text-2xl font-black text-slate-900">Thank You! Your Application Is Under Review</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {String(context.latestOrder?.provider || '').toUpperCase() === 'FREE_TRIAL' ||
              String(context.latestOrder?.billingCycle || '').toUpperCase() === 'TRIAL'
                ? `Your ${FREE_TRIAL_DAYS}-day free trial request has been submitted securely. Our platform administrator is reviewing your registration details. Your ${FREE_TRIAL_DAYS}-day evaluation window will begin once approved.`
                : 'Your subscription payment has been verified securely. Our platform administrator is reviewing your registration details. ERP workspace access will remain locked until approved, and you will receive an email notification once activated.'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left text-xs space-y-1.5">
              <div className="flex justify-between"><span className="text-slate-500">Organization</span><strong className="text-slate-900">{org.companyName}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Workspace URL</span><strong className="font-mono text-slate-900">/{org.subdomain}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Selected Package</span><strong className="text-slate-900">{context.selectedPlan?.name || context.latestOrder?.planName}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Duration</span><strong className="text-slate-900">{context.latestOrder?.durationLabel || context.paymentSummary?.durationLabel || org.durationLabel || '—'}</strong></div>
              {context.latestOrder && (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">Order Reference</span><strong className="font-mono text-slate-900">{context.latestOrder.orderRef}</strong></div>
                  <div className="flex justify-between"><span className="text-slate-500">Amount</span><strong className="text-slate-900">{formatInr(context.latestOrder.totalAmount)}</strong></div>
                  <div className="flex justify-between"><span className="text-slate-500">Verification Status</span><strong className="text-emerald-700">{context.latestOrder.status}</strong></div>
                </>
              )}
            </div>
            {context.receipt && (
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>View Payment Receipt ({context.receipt.invoiceNumber})</span>
              </button>
            )}
          </div>
        )}

        {/* STAGE: REJECTED */}
        {st === 'REJECTED' && (
          <div className="bg-white rounded-3xl p-8 shadow-2xl max-w-2xl mx-auto text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8" />
            </div>
            <span className="inline-block px-3 py-1 rounded-full bg-rose-100 text-rose-700 text-[11px] font-bold uppercase tracking-wider">
              Registration Rejected
            </span>
            <h2 className="text-2xl font-black text-slate-900">Application Not Approved</h2>
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-left text-xs text-rose-900">
              <p className="font-bold mb-1">Administrator Reason:</p>
              <p>{org.rejectionReason || 'Your registration could not be approved at this time. Please contact support for details.'}</p>
            </div>
            {context.receipt && (
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>View Payment Receipt</span>
              </button>
            )}
          </div>
        )}

        {/* STAGE: APPROVED */}
        {st === 'APPROVED' && (
          <div className="bg-white rounded-3xl p-8 shadow-2xl max-w-2xl mx-auto text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <span className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold uppercase tracking-wider">
              Approved & Active
            </span>
            <h2 className="text-2xl font-black text-slate-900">Your ERP Workspace Is Ready!</h2>
            <p className="text-xs text-slate-600">
              Sign in at your dedicated workspace URL using your registered email <strong>{org.ownerEmail}</strong> and password.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <a
                href={`/${org.subdomain}/login`}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md"
              >
                <span>Open Workspace Login (/{org.subdomain})</span>
                <ExternalLink className="w-4 h-4" />
              </a>
              {context.receipt && (
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold cursor-pointer"
                >
                  <Receipt className="w-4 h-4" />
                  <span>View Receipt</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Receipt Modal */}
      {showReceiptModal && context.receipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Payment Receipt</h3>
                <p className="text-xs font-mono text-slate-500">{context.receipt.invoiceNumber}</p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                {context.receipt.status}
              </span>
            </div>
            <div className="text-xs space-y-1.5 text-slate-700">
              <div className="flex justify-between"><span className="text-slate-500">Organization</span><strong>{org.companyName}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Package</span><strong>{context.receipt.planName} ({context.receipt.billingCycle})</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatInr(context.receipt.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">GST ({context.receipt.gstRate}%)</span><span>{formatInr(context.receipt.gstAmount)}</span></div>
              <div className="flex justify-between text-sm font-black text-slate-950 border-t border-slate-200 pt-2">
                <span>Amount Paid</span><span>{formatInr(context.receipt.totalAmount)}</span>
              </div>
              {context.latestOrder?.gatewayPaymentId && (
                <div className="flex justify-between pt-1"><span className="text-slate-500">Transaction Ref</span><span className="font-mono">{context.latestOrder.gatewayPaymentId}</span></div>
              )}
              {context.receipt.paidAt && (
                <div className="flex justify-between"><span className="text-slate-500">Verified At</span><span>{new Date(context.receipt.paidAt).toLocaleString()}</span></div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
