export const OFFICIAL_PRICING_VERSION = 'v2_2026';

export type SelectableBillingCycle = 'MONTHLY' | 'YEARLY' | 'CUSTOM';
export type PricingBillingCycle = 'TRIAL' | 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'YEARLY' | 'CUSTOM';

export type CustomQuoteStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'PAID' | 'EXPIRED' | 'REJECTED';

export interface OfficialPlanDefinition {
  id: string;
  code: string;
  name: string;
  description: string;
  targetCustomer: string;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  annualSaving: number | null;
  currency: 'INR';
  defaultBillingCycle: SelectableBillingCycle;
  durationDays: number;
  maxUsers: number;
  maxStorageMb: number;
  gracePeriodDays: number;
  sortOrder: number;
  isCustom: boolean;
  requiresQuote: boolean;
  enabledModules: string[];
  features: string[];
}

const CORE_SOLAR_MODULES = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'inventory',
  'finance',
  'hrms',
  'service',
  'reports',
  'users',
  'settings',
  'customer_portal'
];

const ALL_SOLAR_MODULES = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'live_tracking',
  'inventory',
  'finance',
  'hrms',
  'service',
  'reports',
  'users',
  'settings',
  'customer_portal'
];

/**
 * Authoritative official SaaS pricing catalog for Solar Urja ERP.
 * All checkout totals and Razorpay order amounts are computed strictly on the
 * Node.js backend from MySQL plan records seeded from this catalog.
 */
export const OFFICIAL_PRICING_PLANS: readonly OfficialPlanDefinition[] = [
  {
    id: 'plan-starter',
    code: 'STARTER',
    name: 'Starter',
    description: 'Essential Solar EPC CRM, quotations, project tracking, and GST billing for small installer teams.',
    targetCustomer: 'Small installers; 1–3 employees',
    monthlyPrice: 999,
    yearlyPrice: 9999,
    annualSaving: 1989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 3,
    maxStorageMb: 1024,
    gracePeriodDays: 7,
    sortOrder: 1,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...CORE_SOLAR_MODULES],
    features: [
      'Up to 3 team users',
      '1 GB document storage',
      'CRM, Leads, Quotations & Projects',
      'Site Survey, Inventory & GST Billing',
      '7-day renewal grace window'
    ]
  },
  {
    id: 'plan-growth',
    code: 'GROWTH',
    name: 'Growth',
    description: 'Full operational ERP with live field tracking, BOM, HRMS, and service desk for growing EPCs.',
    targetCustomer: 'Growing EPC; 5–10 employees',
    monthlyPrice: 1999,
    yearlyPrice: 19999,
    annualSaving: 3989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 10,
    maxStorageMb: 5120,
    gracePeriodDays: 7,
    sortOrder: 2,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...ALL_SOLAR_MODULES],
    features: [
      'Up to 10 team users',
      '5 GB document storage',
      'Live GPS field workforce tracking',
      'Full Accounting, GST, HRMS & AMC Desk',
      '7-day renewal grace window'
    ]
  },
  {
    id: 'plan-professional',
    code: 'PROFESSIONAL',
    name: 'Professional',
    description: 'High-capacity Solar EPC platform with multi-warehouse control, analytics, and priority support.',
    targetCustomer: 'Established EPC; 10–25 employees',
    monthlyPrice: 3999,
    yearlyPrice: 39999,
    annualSaving: 7989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 25,
    maxStorageMb: 15360,
    gracePeriodDays: 10,
    sortOrder: 3,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...ALL_SOLAR_MODULES],
    features: [
      'Up to 25 team users',
      '15 GB document storage',
      'Multi-warehouse BOM & procurement',
      'Advanced MIS reports & customer portal',
      '10-day renewal grace window'
    ]
  },
  {
    id: 'plan-enterprise',
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'Maximum standard capacity for large multi-branch EPC organizations running end-to-end solar ops.',
    targetCustomer: 'Large EPC; 25–100 employees',
    monthlyPrice: 7999,
    yearlyPrice: 79999,
    annualSaving: 15989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 100,
    maxStorageMb: 51200,
    gracePeriodDays: 14,
    sortOrder: 4,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...ALL_SOLAR_MODULES],
    features: [
      'Up to 100 team users',
      '50 GB document storage',
      'All 13 Solar EPC & Accounting modules',
      'Priority onboarding & support SLA',
      '14-day renewal grace window'
    ]
  },
  {
    id: 'plan-custom',
    code: 'CUSTOM_ENTERPRISE',
    name: 'Custom Enterprise',
    description: 'Tailored deployment, user quotas, storage, SLA, and agreed pricing via Super Admin quotation.',
    targetCustomer: 'Large or specialized organizations',
    monthlyPrice: null,
    yearlyPrice: null,
    annualSaving: null,
    currency: 'INR',
    defaultBillingCycle: 'CUSTOM',
    durationDays: 365,
    maxUsers: 250,
    maxStorageMb: 102400,
    gracePeriodDays: 15,
    sortOrder: 5,
    isCustom: true,
    requiresQuote: true,
    enabledModules: [...ALL_SOLAR_MODULES],
    features: [
      'Custom user & storage quotas',
      'Custom contract duration & SLA',
      'Agreed pricing via approved quotation',
      'Custom enabled module bundle',
      'Dedicated onboarding specialist'
    ]
  }
] as const;

export const OFFICIAL_PLAN_IDS = new Set(OFFICIAL_PRICING_PLANS.map((p) => p.id));

/**
 * Legacy plans are NEVER deleted from MySQL so existing tenant subscriptions,
 * invoices, and payment history remain intact. They are marked is_active = 0
 * so new purchases use the official v2_2026 catalog.
 */
export const LEGACY_PLAN_IDS = [
  'plan-trial',
  'plan-monthly',
  'plan-quarterly',
  'plan-half-yearly',
  'plan-annual'
] as const;

export const SUBSCRIPTION_MIGRATION_POLICY =
  'Official v2_2026 pricing applies to all new organization purchases and subsequent renewals. Existing paid subscriptions, invoices, and payment records are preserved untouched until their current term expires.';

export function computeAnnualSaving(monthlyPrice?: number | null, yearlyPrice?: number | null): number {
  const m = Number(monthlyPrice ?? 0);
  const y = Number(yearlyPrice ?? 0);
  if (!Number.isFinite(m) || !Number.isFinite(y) || m <= 0 || y <= 0) return 0;
  return Math.max(0, Number((m * 12 - y).toFixed(2)));
}

export function normalizeSelectableBillingCycle(raw?: string | null): SelectableBillingCycle {
  const upper = String(raw || 'MONTHLY').trim().toUpperCase();
  if (upper === 'YEARLY' || upper === 'ANNUAL') return 'YEARLY';
  if (upper === 'CUSTOM') return 'CUSTOM';
  return 'MONTHLY';
}

export function getBillingCycleDurationDays(cycle: string | null | undefined, fallbackDays = 30): number {
  const upper = String(cycle || '').trim().toUpperCase();
  if (upper === 'YEARLY' || upper === 'ANNUAL') return 365;
  if (upper === 'MONTHLY') return 30;
  if (upper === 'QUARTERLY') return 90;
  if (upper === 'HALF_YEARLY') return 180;
  if (upper === 'TRIAL') return 14;
  return Math.max(1, Number(fallbackDays || 30));
}

export type DurationUnit = 'MONTH' | 'YEAR' | 'DAYS';

export const MIN_MONTHLY_DURATION = 1;
export const MAX_MONTHLY_DURATION = 12;
export const MIN_ANNUAL_DURATION = 1;
export const MAX_ANNUAL_DURATION = 5;

export function getDefaultDurationUnit(billingCycle: string | null | undefined): DurationUnit {
  const upper = String(billingCycle || '').trim().toUpperCase();
  if (upper === 'YEARLY' || upper === 'ANNUAL') return 'YEAR';
  if (upper === 'MONTHLY') return 'MONTH';
  return 'DAYS';
}

export function validateDurationCount(
  billingCycle: string | null | undefined,
  rawCount: unknown
): { valid: boolean; count: number; unit: DurationUnit; error?: string } {
  const normalized = normalizeSelectableBillingCycle(billingCycle);
  if (normalized === 'CUSTOM') {
    return { valid: true, count: 1, unit: 'DAYS' };
  }
  const unit: DurationUnit = normalized === 'YEARLY' ? 'YEAR' : 'MONTH';
  const min = unit === 'YEAR' ? MIN_ANNUAL_DURATION : MIN_MONTHLY_DURATION;
  const max = unit === 'YEAR' ? MAX_ANNUAL_DURATION : MAX_MONTHLY_DURATION;

  if (rawCount === undefined || rawCount === null || rawCount === '') {
    return { valid: true, count: 1, unit };
  }

  const parsed = typeof rawCount === 'number' ? rawCount : Number(String(rawCount).trim());
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return {
      valid: false,
      count: 1,
      unit,
      error: `Subscription duration must be a whole number of ${unit === 'YEAR' ? 'years' : 'months'} (${min}–${max}).`
    };
  }
  if (parsed < min || parsed > max) {
    return {
      valid: false,
      count: 1,
      unit,
      error: unit === 'YEAR'
        ? `Annual billing duration must be between ${min} and ${max} years.`
        : `Monthly billing duration must be between ${min} and ${max} months.`
    };
  }
  return { valid: true, count: parsed, unit };
}

export function normalizeSafeDurationCount(
  billingCycle: string | null | undefined,
  rawCount: unknown
): { count: number; unit: DurationUnit } {
  const result = validateDurationCount(billingCycle, rawCount);
  if (result.valid) return { count: result.count, unit: result.unit };
  return { count: 1, unit: getDefaultDurationUnit(billingCycle) };
}

export function formatDurationLabel(
  count: number | null | undefined,
  unitOrCycle: string | null | undefined,
  fallbackDays?: number | null
): string {
  const upper = String(unitOrCycle || '').trim().toUpperCase();
  if (upper === 'DAYS' || upper === 'CUSTOM' || upper === 'TRIAL') {
    const days = Math.max(1, Number(fallbackDays || count || 30));
    return days === 1 ? '1 Day' : `${days} Days`;
  }
  const safeCount = Math.max(1, Math.floor(Number(count || 1)));
  if (upper === 'YEAR' || upper === 'YEARLY' || upper === 'ANNUAL') {
    return safeCount === 1 ? '1 Year' : `${safeCount} Years`;
  }
  return safeCount === 1 ? '1 Month' : `${safeCount} Months`;
}

export function computeDurationPricing(params: {
  unitPrice: number;
  billingCycle: string;
  durationCount: number;
  annualSavingPerYear?: number | null;
  gstRatePercent?: number;
}): {
  unitPrice: number;
  durationCount: number;
  durationUnit: DurationUnit;
  durationLabel: string;
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  totalAmountSubunits: number;
  annualSavingTotal: number;
} {
  const normalized = normalizeSelectableBillingCycle(params.billingCycle);
  const safeCount = Math.max(1, Math.floor(Number(params.durationCount || 1)));
  const unit: DurationUnit = normalized === 'YEARLY' ? 'YEAR' : normalized === 'MONTHLY' ? 'MONTH' : 'DAYS';
  const unitPrice = Number(Number(params.unitPrice || 0).toFixed(2));
  const subtotal = Number((unitPrice * safeCount).toFixed(2));
  const gst = computePricingBreakdown(subtotal, params.gstRatePercent ?? 18);
  const savingPerYear = Number(params.annualSavingPerYear || 0);
  const annualSavingTotal = normalized === 'YEARLY' && Number.isFinite(savingPerYear) && savingPerYear > 0
    ? Number((savingPerYear * safeCount).toFixed(2))
    : 0;
  return {
    unitPrice,
    durationCount: safeCount,
    durationUnit: unit,
    durationLabel: formatDurationLabel(safeCount, unit),
    subtotal: gst.subtotal,
    gstRate: gst.gstRate,
    gstAmount: gst.gstAmount,
    totalAmount: gst.totalAmount,
    totalAmountSubunits: gst.totalAmountSubunits,
    annualSavingTotal
  };
}

/**
 * Adds a calendar billing period to startDate:
 * - MONTHLY -> exactly `1 * durationCount` calendar months (clamped to end-of-month, e.g. Jan 31 -> Feb 28/29)
 * - YEARLY / ANNUAL -> exactly `12 * durationCount` calendar months (clamped for leap days, e.g. Feb 29 -> Feb 28)
 * - Other cycles (CUSTOM, TRIAL, etc.) -> fallbackDurationDays days
 */
export function addBillingPeriod(
  startDate: Date,
  billingCycle: string | null | undefined,
  fallbackDurationDays = 30,
  durationCount = 1
): Date {
  const base = new Date(startDate.getTime());
  const upper = String(billingCycle || '').trim().toUpperCase();
  const safeCount = Math.max(1, Math.floor(Number(durationCount || 1)));
  if (upper === 'MONTHLY' || upper === 'YEARLY' || upper === 'ANNUAL') {
    const monthsPerUnit = upper === 'MONTHLY' ? 1 : 12;
    const monthsToAdd = monthsPerUnit * safeCount;
    const targetDay = base.getUTCDate();
    const targetYear = base.getUTCFullYear();
    const targetMonth = base.getUTCMonth() + monthsToAdd;
    const result = new Date(base.getTime());
    result.setUTCDate(1);
    result.setUTCFullYear(targetYear, targetMonth, 1);
    const daysInTargetMonth = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(targetDay, daysInTargetMonth));
    return result;
  }
  const days = Math.max(1, Number(fallbackDurationDays || getBillingCycleDurationDays(upper, 30)));
  return new Date(base.getTime() + days * 86400 * 1000);
}

export function getBillingPeriodDurationDays(
  startDate: Date,
  billingCycle: string | null | undefined,
  fallbackDurationDays = 30,
  durationCount = 1
): number {
  const end = addBillingPeriod(startDate, billingCycle, fallbackDurationDays, durationCount);
  return Math.max(1, Math.round((end.getTime() - startDate.getTime()) / 86400000));
}

export function computeEquivalentMonthlyCost(annualPrice?: number | null): number | null {
  const y = Number(annualPrice ?? 0);
  if (!Number.isFinite(y) || y <= 0) return null;
  return Number((y / 12).toFixed(2));
}

export function formatBillingCycleLabel(cycle?: string | null): string {
  const upper = String(cycle || '').trim().toUpperCase();
  if (upper === 'YEARLY' || upper === 'ANNUAL') return 'Annual Billing';
  if (upper === 'MONTHLY') return 'Monthly Billing';
  if (upper === 'CUSTOM') return 'Custom Enterprise';
  if (upper === 'TRIAL') return 'Trial';
  return upper ? upper.replace(/_/g, ' ') : 'Monthly Billing';
}

export function resolvePlanBasePrice(
  plan: {
    price?: number | null;
    monthlyPrice?: number | null;
    yearlyPrice?: number | null;
    isCustom?: boolean;
  },
  billingCycle: string
): number | null {
  if (plan.isCustom) return null;
  const cycle = normalizeSelectableBillingCycle(billingCycle);
  if (cycle === 'YEARLY') {
    if (plan.yearlyPrice !== null && plan.yearlyPrice !== undefined && Number(plan.yearlyPrice) > 0) {
      return Number(Number(plan.yearlyPrice).toFixed(2));
    }
    return null;
  }
  if (cycle === 'MONTHLY') {
    if (plan.monthlyPrice !== null && plan.monthlyPrice !== undefined && Number(plan.monthlyPrice) > 0) {
      return Number(Number(plan.monthlyPrice).toFixed(2));
    }
    if (plan.price !== null && plan.price !== undefined && Number(plan.price) > 0) {
      return Number(Number(plan.price).toFixed(2));
    }
    return null;
  }
  return null;
}

export function computePricingBreakdown(subtotalInr: number, gstRatePercent = 18): {
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  totalAmountSubunits: number;
} {
  const raw = Number(subtotalInr ?? 0);
  const subtotal = Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : 0;
  const gstRate = subtotal > 0 ? Number(Number(gstRatePercent || 0).toFixed(2)) : 0;
  const gstAmount = subtotal > 0 ? Number(((subtotal * gstRate) / 100).toFixed(2)) : 0;
  const totalAmount = Number((subtotal + gstAmount).toFixed(2));
  const totalAmountSubunits = Math.round(totalAmount * 100);
  return { subtotal, gstRate, gstAmount, totalAmount, totalAmountSubunits };
}

export function computeMrrContribution(params: {
  amountPaidOrBase: number;
  billingCycle: string;
  durationDays?: number;
}): number {
  const amt = Number(params.amountPaidOrBase || 0);
  if (!Number.isFinite(amt) || amt <= 0) return 0;
  const cycle = String(params.billingCycle || '').trim().toUpperCase();
  if (cycle === 'YEARLY' || cycle === 'ANNUAL') {
    return Number((amt / 12).toFixed(2));
  }
  if (cycle === 'MONTHLY') {
    return Number(amt.toFixed(2));
  }
  if (cycle === 'QUARTERLY') {
    return Number((amt / 3).toFixed(2));
  }
  if (cycle === 'HALF_YEARLY') {
    return Number((amt / 6).toFixed(2));
  }
  const days = Math.max(1, Number(params.durationDays || 30));
  return Number((amt / Math.max(1, days / 30)).toFixed(2));
}

export type RenewalStatus =
  | 'ONBOARDING'
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'INACTIVE'
  | 'EXPIRED'
  | 'GRACE_PERIOD'
  | 'DUE_SOON'
  | 'UPCOMING'
  | 'ACTIVE';

export function deriveRenewalStatus(params: {
  effectiveStatus: string;
  onboardingStatus?: string;
  daysUntilExpiry: number;
}): RenewalStatus {
  const onb = String(params.onboardingStatus || 'APPROVED').toUpperCase();
  const eff = String(params.effectiveStatus || '').toUpperCase();
  if (onb === 'REJECTED' || eff === 'REJECTED') return 'REJECTED';
  if (onb === 'PENDING_ADMIN_APPROVAL' || onb === 'PAYMENT_VERIFIED') return 'PENDING_APPROVAL';
  if (['REGISTERED', 'PACKAGE_SELECTED', 'PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(onb)) return 'ONBOARDING';
  if (eff === 'EXPIRED') return 'EXPIRED';
  if (eff === 'GRACE_PERIOD') return 'GRACE_PERIOD';
  if (['SUSPENDED', 'CANCELLED', 'DEACTIVATED'].includes(eff)) return 'INACTIVE';
  if (params.daysUntilExpiry <= 7) return 'DUE_SOON';
  if (params.daysUntilExpiry <= 30) return 'UPCOMING';
  return 'ACTIVE';
}

export function formatInrExact(amount: number, showDecimals = true): string {
  const val = Number(amount || 0);
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals && Math.abs(val % 1) > 0.001 ? 2 : 0,
    maximumFractionDigits: 2
  })}`;
}
