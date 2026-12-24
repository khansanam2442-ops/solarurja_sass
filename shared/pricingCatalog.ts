export const OFFICIAL_PRICING_VERSION = 'v2_2026';
export const FREE_TRIAL_DAYS = 7;
export const FREE_TRIAL_PLAN_ID = 'plan-trial';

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
  maxActiveProjects: number;
  maxLeads: number;
  maxWarehouses: number;
  maxBranches: number | null;
  gracePeriodDays: number;
  sortOrder: number;
  isCustom: boolean;
  requiresQuote: boolean;
  enabledModules: string[];
  features: string[];
  restrictions: string[];
}

export const BRANCH_MANAGEMENT_SUPPORTED = false;

export const OFFICIAL_MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  crm: 'CRM & Lead Management',
  projects: 'Project Management',
  survey: 'Site Survey',
  live_tracking: 'Live GPS Tracking',
  inventory: 'Inventory & Purchase',
  finance: 'Finance & Payment Management',
  hrms: 'HRMS, Attendance & Payroll',
  service: 'Service Management',
  amc: 'AMC Management',
  reports: 'Standard Reports',
  advanced_reports: 'Advanced Reports & Analytics',
  users: 'User Management',
  settings: 'Settings & Role Permissions',
  customer_portal: 'Customer Portal',
  data_export: 'Data Export'
};

const STARTER_MODULES = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'service',
  'reports',
  'users',
  'settings'
];

const GROWTH_MODULES = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'inventory',
  'finance',
  'service',
  'customer_portal',
  'reports',
  'users',
  'settings'
];

const PROFESSIONAL_MODULES = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'live_tracking',
  'inventory',
  'finance',
  'hrms',
  'service',
  'amc',
  'customer_portal',
  'reports',
  'advanced_reports',
  'users',
  'settings'
];

const ENTERPRISE_MODULES = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'live_tracking',
  'inventory',
  'finance',
  'hrms',
  'service',
  'amc',
  'customer_portal',
  'reports',
  'advanced_reports',
  'users',
  'settings',
  'data_export'
];

/**
 * Authoritative official SaaS pricing catalog for Solar Urja ERP.
 * All checkout totals, Razorpay order amounts, module permissions, and usage
 * quotas are enforced strictly on the Node.js backend from MySQL plan records
 * seeded from this catalog.
 */
export const OFFICIAL_PRICING_PLANS: readonly OfficialPlanDefinition[] = [
  {
    id: 'plan-starter',
    code: 'STARTER',
    name: 'Starter',
    description: 'Small solar installers starting digital operations.',
    targetCustomer: 'Small solar installers starting digital operations',
    monthlyPrice: 999,
    yearlyPrice: 9999,
    annualSaving: 1989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 3,
    maxStorageMb: 2048,
    maxActiveProjects: 25,
    maxLeads: 500,
    maxWarehouses: 1,
    maxBranches: null,
    gracePeriodDays: 7,
    sortOrder: 1,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...STARTER_MODULES],
    features: [
      'Dashboard',
      'CRM and lead management',
      'Customer management',
      'Basic project management',
      'Site survey',
      'Basic reports',
      'Basic service features only',
      'Users and settings'
    ],
    restrictions: [
      'No live tracking',
      'No inventory or purchase management',
      'No finance or payment management',
      'No HRMS or payroll',
      'No customer portal',
      'Basic service features only (no AMC)'
    ]
  },
  {
    id: 'plan-growth',
    code: 'GROWTH',
    name: 'Growth',
    description: 'Growing EPC companies managing multiple installations.',
    targetCustomer: 'Growing EPC companies managing multiple installations',
    monthlyPrice: 1999,
    yearlyPrice: 19999,
    annualSaving: 3989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 10,
    maxStorageMb: 5120,
    maxActiveProjects: 100,
    maxLeads: 2500,
    maxWarehouses: 1,
    maxBranches: null,
    gracePeriodDays: 7,
    sortOrder: 2,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...GROWTH_MODULES],
    features: [
      'Everything in Starter',
      'Full CRM and project management',
      'Site survey',
      'Inventory and purchase management',
      'Finance and payment management',
      'Service management',
      'Customer portal',
      'Standard reports'
    ],
    restrictions: [
      'Maximum 1 warehouse',
      'No live tracking',
      'No advanced HRMS or payroll',
      'No multi-branch administration',
      'No advanced analytics or AMC'
    ]
  },
  {
    id: 'plan-professional',
    code: 'PROFESSIONAL',
    name: 'Professional',
    description: 'Established EPC companies with multiple installation teams.',
    targetCustomer: 'Established EPC companies with multiple installation teams',
    monthlyPrice: 3999,
    yearlyPrice: 39999,
    annualSaving: 7989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 25,
    maxStorageMb: 15360,
    maxActiveProjects: 500,
    maxLeads: 10000,
    maxWarehouses: 3,
    maxBranches: 2,
    gracePeriodDays: 10,
    sortOrder: 3,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...PROFESSIONAL_MODULES],
    features: [
      'Everything in Growth',
      'Live tracking',
      'Advanced project management',
      'Advanced inventory',
      'Complete finance',
      'HRMS and attendance',
      'Service and AMC management',
      'Advanced reports and analytics',
      'Role-based permissions',
      'Priority support'
    ],
    restrictions: [
      'Up to 3 warehouses',
      'No custom integrations',
      'No white-label branding',
      'Up to 2 branches only if multi-branch functionality exists'
    ]
  },
  {
    id: 'plan-enterprise',
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'Large EPC businesses, distributors and multi-location companies.',
    targetCustomer: 'Large EPC businesses, distributors and multi-location companies',
    monthlyPrice: 7999,
    yearlyPrice: 79999,
    annualSaving: 15989,
    currency: 'INR',
    defaultBillingCycle: 'MONTHLY',
    durationDays: 30,
    maxUsers: 100,
    maxStorageMb: 51200,
    maxActiveProjects: 2000,
    maxLeads: 50000,
    maxWarehouses: 15,
    maxBranches: 10,
    gracePeriodDays: 14,
    sortOrder: 4,
    isCustom: false,
    requiresQuote: false,
    enabledModules: [...ENTERPRISE_MODULES],
    features: [
      'All Professional features',
      'All available modules',
      'Advanced finance and reporting',
      'Advanced HRMS',
      'Multi-branch management (where implemented)',
      'Custom roles and permissions',
      'Data export',
      'Assisted onboarding',
      'Priority support'
    ],
    restrictions: [
      'Up to 15 warehouses',
      'Custom API and external integrations quoted separately',
      'Up to 10 branches only if multi-branch functionality exists'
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
    maxActiveProjects: 5000,
    maxLeads: 100000,
    maxWarehouses: 50,
    maxBranches: 25,
    gracePeriodDays: 15,
    sortOrder: 5,
    isCustom: true,
    requiresQuote: true,
    enabledModules: [...ENTERPRISE_MODULES],
    features: [
      'Custom user, project, lead & storage quotas',
      'Custom contract duration & SLA',
      'Agreed pricing via approved quotation',
      'Custom enabled module bundle',
      'Dedicated onboarding specialist'
    ],
    restrictions: [
      'Pricing and terms finalized via Super Admin quotation',
      'Custom API & external integrations scoped per agreement'
    ]
  }
] as const;

export const FREE_TRIAL_PLAN = {
  id: FREE_TRIAL_PLAN_ID,
  code: 'FREE_TRIAL',
  name: 'Free Trial (7 Days)',
  description: 'Full-featured 7-day evaluation plan for solar EPC companies before committing to a paid subscription.',
  targetCustomer: 'Solar EPC teams evaluating Solar Urja ERP',
  monthlyPrice: 0,
  yearlyPrice: 0,
  annualSaving: 0,
  currency: 'INR' as const,
  defaultBillingCycle: 'TRIAL' as const,
  durationDays: FREE_TRIAL_DAYS,
  maxUsers: 5,
  maxStorageMb: 512,
  maxActiveProjects: 25,
  maxLeads: 250,
  maxWarehouses: 1,
  maxBranches: null,
  gracePeriodDays: 0,
  sortOrder: 0,
  isCustom: false,
  requiresQuote: false,
  enabledModules: [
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
  ],
  features: [
    '7 days of evaluation workspace access',
    'Up to 5 team users',
    '512 MB document storage',
    'Up to 25 active projects & 250 leads',
    'All core Solar EPC modules included',
    'No payment card required (₹0 total)'
  ],
  restrictions: [
    'One 7-day free trial per organization',
    'Requires Super Admin approval before activation',
    'Access expires after 7 days unless upgraded to a paid plan'
  ]
} as const;

export function isFreeTrialPlan(
  plan?: { id?: string | null; code?: string | null; billingCycle?: string | null } | null
): boolean {
  if (!plan) return false;
  const id = String(plan.id || '').trim().toLowerCase();
  const code = String(plan.code || '').trim().toUpperCase();
  const cycle = String(plan.billingCycle || '').trim().toUpperCase();
  return id === FREE_TRIAL_PLAN_ID || code === 'FREE_TRIAL' || cycle === 'TRIAL';
}

export const OFFICIAL_PLAN_IDS = new Set([
  FREE_TRIAL_PLAN_ID,
  ...OFFICIAL_PRICING_PLANS.map((p) => p.id)
]);

/**
 * Legacy plans are NEVER deleted from MySQL so existing tenant subscriptions,
 * invoices, and payment history remain intact. They are marked is_active = 0
 * so new purchases use the official v2_2026 catalog (with plan-trial active as 7-day Free Trial).
 */
export const LEGACY_PLAN_IDS = [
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
  if (upper === 'TRIAL') return FREE_TRIAL_DAYS;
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
  if (upper === 'TRIAL') return `Free Trial (${FREE_TRIAL_DAYS} Days)`;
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
