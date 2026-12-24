import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { Request } from 'express';
import { dbManager, DbConnectionError } from '../mysqlDatabase';
import { authService } from './authService';
import { accountingService } from './accountingService';
import {
  isTokenRevoked,
  revokeToken
} from './tokenService';
import {
  DEFAULT_TENANT_ID,
  DEFAULT_TENANT_SUBDOMAIN,
  PortalMode,
  runWithTenantContext
} from '../utils/tenantRequestContext';
import { wrapPoolWithTenantIsolation } from '../utils/tenantSqlProxy';
import { ALL_SOLAR_ERP_TABLES, ensureMultiTenantSchema, ensureOnboardingSchema } from '../migrations/multiTenantMigration';
import { DEFAULT_SYSTEM_ACL_CONFIG } from '../../src/services/aclDefaults';
import {
  isValidTenantSlug,
  normalizeDomainHost,
  OnboardingStatus,
  parseTenantPathFromPathname,
  RESERVED_TENANT_SLUGS,
  slugifyCompanyName,
  TENANT_SLUG_REGEX
} from '../../shared/tenantSlugRules';
import {
  computeSubscriptionPricing,
  getSubscriptionGstRatePercent,
  paymentGatewayService
} from './paymentGatewayService';
import {
  sendOrganizationApprovedEmail,
  sendOrganizationRejectedEmail
} from './platformEmailService';
import {
  addBillingPeriod,
  computeAnnualSaving,
  computeDurationPricing,
  computeMrrContribution,
  deriveRenewalStatus,
  DurationUnit,
  formatDurationLabel,
  FREE_TRIAL_DAYS,
  getBillingCycleDurationDays,
  getBillingPeriodDurationDays,
  getDefaultDurationUnit,
  isFreeTrialPlan,
  normalizeSafeDurationCount,
  normalizeSelectableBillingCycle,
  OFFICIAL_PRICING_VERSION,
  RenewalStatus,
  resolvePlanBasePrice,
  SUBSCRIPTION_MIGRATION_POLICY,
  validateDurationCount
} from '../../shared/pricingCatalog';
import {
  deriveDefaultMenuKeysFromModules,
  deriveEnabledModulesFromMenuKeys,
  normalizeMenuPermissions
} from '../../shared/erpMenuCatalog';

export const ALL_ERP_MODULES = [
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
  'reports',
  'advanced_reports',
  'users',
  'settings',
  'customer_portal',
  'data_export'
] as const;

export type ErpModuleKey = (typeof ALL_ERP_MODULES)[number];

export type BillingCycle = 'TRIAL' | 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'YEARLY' | 'CUSTOM';

export interface SaasOwnerRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  status: string;
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface SubscriptionPlanRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  targetCustomer?: string;
  billingCycle: BillingCycle;
  durationDays: number;
  price: number;
  monthlyPrice?: number | null;
  yearlyPrice?: number | null;
  annualSaving?: number | null;
  sortOrder?: number;
  pricingVersion?: string;
  requiresQuote?: boolean;
  currency: string;
  maxUsers: number;
  maxStorageMb: number;
  maxActiveProjects: number;
  maxLeads: number;
  maxWarehouses: number;
  maxBranches: number | null;
  gracePeriodDays: number;
  enabledModules: string[];
  enabledMenuPermissions: string[];
  features: string[];
  restrictions: string[];
  isActive: boolean;
  isCustom: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantRecord {
  id: string;
  tenantCode: string;
  companyName: string;
  subdomain: string;
  customDomain?: string | null;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  address: string;
  city: string;
  state: string;
  pinCode?: string;
  gstNumber: string;
  industryType?: string;
  logoUrl: string;
  status: 'ACTIVE' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'DEACTIVATED';
  suspensionReason?: string | null;
  onboardingStatus: OnboardingStatus;
  paymentVerified: boolean;
  selectedPlanId?: string | null;
  selectedBillingCycle?: string;
  selectedDurationCount?: number;
  selectedDurationUnit?: DurationUnit;
  selectedQuoteId?: string | null;
  pricingVersion?: string | null;
  selectedPackageAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  lastPaymentOrderId?: string | null;
  currentPlanId: string;
  subscriptionStatus: 'PENDING' | 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  subscriptionStartDate: string;
  subscriptionEndDate: string;
  gracePeriodDays: number;
  userLimitOverride?: number | null;
  storageLimitMbOverride?: number | null;
  activeProjectLimitOverride?: number | null;
  leadLimitOverride?: number | null;
  warehouseLimitOverride?: number | null;
  branchLimitOverride?: number | null;
  enabledModulesOverride?: string[] | null;
  enabledMenuPermissionsOverride?: string[] | null;
  storageUsedBytes: number;
  lastActivityAt?: string | null;
  expiryNotifiedAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveSubscriptionInfo {
  planId: string;
  planName: string;
  planCode: string;
  billingCycle: BillingCycle;
  durationCount?: number;
  durationUnit?: DurationUnit;
  durationLabel?: string;
  tenantStatus: TenantRecord['status'];
  onboardingStatus: OnboardingStatus;
  paymentVerified: boolean;
  rejectionReason?: string | null;
  subscriptionStatus: string;
  effectiveStatus:
    | 'REGISTERED'
    | 'PACKAGE_SELECTED'
    | 'PAYMENT_PENDING'
    | 'PAYMENT_FAILED'
    | 'PAYMENT_VERIFIED'
    | 'PENDING_ADMIN_APPROVAL'
    | 'REJECTED'
    | 'TRIAL'
    | 'ACTIVE'
    | 'GRACE_PERIOD'
    | 'EXPIRED'
    | 'SUSPENDED'
    | 'CANCELLED'
    | 'DEACTIVATED';
  accessAllowed: boolean;
  inGracePeriod: boolean;
  gracePeriodDays: number;
  graceDaysRemaining: number;
  daysUntilExpiry: number;
  startDate: string;
  endDate: string;
  renewalStatus?: RenewalStatus;
  pricingVersion?: string | null;
  blockCode?: string;
  blockMessage?: string;
  restrictions: string[];
  limits: {
    maxUsers: number;
    maxStorageMb: number;
    maxActiveProjects: number;
    maxLeads: number;
    maxWarehouses: number;
    maxBranches: number | null;
    branchesSupported: boolean;
    enabledModules: string[];
    enabledMenuPermissions: string[];
  };
}

export interface PortalResolution {
  portalMode: PortalMode;
  found: boolean;
  mainDomain: string;
  requestedSubdomain?: string;
  subdomain?: string;
  resolvedFromAlias?: string | null;
  tenantId?: string;
  tenant?: TenantRecord | null;
  subscription?: EffectiveSubscriptionInfo | null;
  branding?: {
    companyName: string;
    logoUrl: string;
    companyEmail?: string;
    companyPhone?: string;
  };
}

const RESERVED_SUBDOMAINS = RESERVED_TENANT_SLUGS;
const SUBDOMAIN_REGEX = TENANT_SLUG_REGEX;

const nowIso = () => new Date().toISOString();
const addDaysIso = (baseDate: Date, days: number) =>
  new Date(baseDate.getTime() + Math.max(0, days) * 86400 * 1000).toISOString();

function safeJsonArray(raw: any, fallback: string[] = []): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {}
  }
  return fallback;
}

function toMysqlDatetime(isoOrDate?: string | Date | null): string {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 19).replace('T', ' ');
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

const DEFAULT_PLAN_LIMITS = {
  id: 'plan-starter',
  code: 'STARTER',
  name: 'Starter',
  billingCycle: 'MONTHLY' as BillingCycle,
  maxUsers: 3,
  maxStorageMb: 2048,
  maxActiveProjects: 25,
  maxLeads: 500,
  maxWarehouses: 1,
  maxBranches: null as number | null,
  gracePeriodDays: 7,
  enabledModules: ['dashboard', 'crm', 'projects', 'survey', 'service', 'reports', 'users', 'settings'],
  restrictions: [
    'No live tracking',
    'No inventory or purchase management',
    'No finance or payment management',
    'No HRMS or payroll',
    'No customer portal',
    'Basic service features only (no AMC)'
  ]
};

class SaasService {
  private static instance: SaasService;
  private onboardingSchemaVerified = false;
  private onboardingSchemaPromise: Promise<void> | null = null;

  public static getInstance(): SaasService {
    if (!SaasService.instance) {
      SaasService.instance = new SaasService();
    }
    return SaasService.instance;
  }

  public getMainDomain(): string {
    return normalizeDomainHost(process.env.MAIN_DOMAIN, 'cloud.klyiatechnology.com');
  }

  private async tryGetRawPool(): Promise<mysql.Pool> {
    await dbManager.ensureConnected();
    const pool = dbManager.getRawPool();
    if (!pool) {
      throw new DbConnectionError(
        'MySQL database is unavailable. SaaS platform operations require an active MySQL connection.'
      );
    }
    return pool;
  }

  /**
   * Ensures onboarding tables and saas_tenants columns exist before starting any
   * onboarding transaction (DDL must never execute inside an open MySQL transaction).
   */
  private async ensureOnboardingSchemaReady(pool: mysql.Pool): Promise<void> {
    if (this.onboardingSchemaVerified) return;
    if (!this.onboardingSchemaPromise) {
      this.onboardingSchemaPromise = ensureOnboardingSchema(pool)
        .then(() => {
          this.onboardingSchemaVerified = true;
        })
        .catch((err) => {
          this.onboardingSchemaVerified = false;
          throw err;
        })
        .finally(() => {
          this.onboardingSchemaPromise = null;
        });
    }
    await this.onboardingSchemaPromise;
  }

  private mapPlanRow(row: any): SubscriptionPlanRecord {
    const isCustom = row.is_custom === 1 || row.is_custom === true;
    const rawMonthly = row.monthly_price !== null && row.monthly_price !== undefined ? Number(row.monthly_price) : null;
    const rawYearly = row.yearly_price !== null && row.yearly_price !== undefined ? Number(row.yearly_price) : null;
    const monthlyPrice = isCustom ? null : (rawMonthly !== null && rawMonthly > 0 ? rawMonthly : (Number(row.price || 0) > 0 && String(row.billing_cycle || '').toUpperCase() === 'MONTHLY' ? Number(row.price) : null));
    const yearlyPrice = isCustom ? null : (rawYearly !== null && rawYearly > 0 ? rawYearly : null);
    const annualSaving = isCustom
      ? null
      : (row.annual_saving !== null && row.annual_saving !== undefined
          ? Number(row.annual_saving)
          : (monthlyPrice && yearlyPrice ? computeAnnualSaving(monthlyPrice, yearlyPrice) : null));

    return {
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      description: String(row.description || ''),
      targetCustomer: row.target_customer ? String(row.target_customer) : '',
      billingCycle: (String(row.billing_cycle || 'MONTHLY').toUpperCase() as BillingCycle),
      durationDays: Number(row.duration_days || 30),
      price: isCustom ? 0 : Number(row.price || 0),
      monthlyPrice,
      yearlyPrice,
      annualSaving,
      sortOrder: Number(row.sort_order ?? 100),
      pricingVersion: row.pricing_version ? String(row.pricing_version) : 'legacy',
      requiresQuote: isCustom,
      currency: String(row.currency || 'INR'),
      maxUsers: Number(row.max_users || 3),
      maxStorageMb: Number(row.max_storage_mb || 2048),
      maxActiveProjects: Number(row.max_active_projects ?? (row.id === 'plan-enterprise' ? 2000 : row.id === 'plan-professional' ? 500 : row.id === 'plan-growth' ? 100 : isCustom ? 5000 : 25)),
      maxLeads: Number(row.max_leads ?? (row.id === 'plan-enterprise' ? 50000 : row.id === 'plan-professional' ? 10000 : row.id === 'plan-growth' ? 2500 : isCustom ? 100000 : 500)),
      maxWarehouses: row.max_warehouses !== null && row.max_warehouses !== undefined && Number(row.max_warehouses) > 0
        ? Math.floor(Number(row.max_warehouses))
        : (row.id === 'plan-enterprise' ? 15 : row.id === 'plan-professional' ? 3 : isCustom ? 50 : 1),
      maxBranches: row.max_branches !== null && row.max_branches !== undefined ? Number(row.max_branches) : null,
      gracePeriodDays: Number(row.grace_period_days ?? 7),
      enabledModules: safeJsonArray(row.enabled_modules_json, [...DEFAULT_PLAN_LIMITS.enabledModules]),
      enabledMenuPermissions: row.enabled_menu_permissions_json
        ? normalizeMenuPermissions(
            safeJsonArray(row.enabled_menu_permissions_json),
            safeJsonArray(row.enabled_modules_json, [...DEFAULT_PLAN_LIMITS.enabledModules]),
            [...ALL_ERP_MODULES]
          )
        : deriveDefaultMenuKeysFromModules(
            safeJsonArray(row.enabled_modules_json, [...DEFAULT_PLAN_LIMITS.enabledModules]),
            [...ALL_ERP_MODULES]
          ),
      features: safeJsonArray(row.features_json, []),
      restrictions: safeJsonArray(row.restrictions_json, []),
      isActive: row.is_active === 1 || row.is_active === true,
      isCustom,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : nowIso(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : nowIso()
    };
  }

  private mapTenantRow(row: any): TenantRecord {
    const rawOnb = String(row.onboarding_status || 'APPROVED').trim().toUpperCase() as OnboardingStatus;
    const rawStatus = String(row.status || 'ACTIVE').trim().toUpperCase() as TenantRecord['status'];
    const paymentVerified = row.payment_verified === undefined || row.payment_verified === null
      ? rawOnb === 'APPROVED'
      : (row.payment_verified === 1 || row.payment_verified === true);
    return {
      id: String(row.id),
      tenantCode: String(row.tenant_code),
      companyName: String(row.company_name),
      subdomain: String(row.subdomain).toLowerCase(),
      customDomain: row.custom_domain || null,
      ownerName: String(row.owner_name || ''),
      ownerEmail: String(row.owner_email || '').toLowerCase(),
      ownerPhone: String(row.owner_phone || ''),
      address: String(row.address || ''),
      city: String(row.city || ''),
      state: String(row.state || ''),
      pinCode: String(row.pin_code || ''),
      gstNumber: String(row.gst_number || ''),
      industryType: String(row.industry_type || 'Solar EPC'),
      logoUrl: row.logo_url ? String(row.logo_url).trim() : '',
      status: rawStatus,
      suspensionReason: row.suspension_reason || null,
      onboardingStatus: rawOnb,
      paymentVerified,
      selectedPlanId: row.selected_plan_id ? String(row.selected_plan_id) : null,
      selectedBillingCycle: row.selected_billing_cycle ? String(row.selected_billing_cycle).toUpperCase() : undefined,
      selectedDurationCount: row.selected_duration_count !== undefined && row.selected_duration_count !== null
        ? Math.max(1, Math.floor(Number(row.selected_duration_count)))
        : 1,
      selectedDurationUnit: row.selected_duration_unit
        ? (String(row.selected_duration_unit).toUpperCase() as DurationUnit)
        : getDefaultDurationUnit(row.selected_billing_cycle),
      selectedQuoteId: row.selected_quote_id ? String(row.selected_quote_id) : null,
      pricingVersion: row.pricing_version ? String(row.pricing_version) : null,
      selectedPackageAt: row.selected_package_at ? new Date(row.selected_package_at).toISOString() : null,
      approvedBy: row.approved_by || null,
      approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
      rejectedBy: row.rejected_by || null,
      rejectedAt: row.rejected_at ? new Date(row.rejected_at).toISOString() : null,
      rejectionReason: row.rejection_reason || null,
      lastPaymentOrderId: row.last_payment_order_id || null,
      currentPlanId: String(row.current_plan_id || 'plan-trial'),
      subscriptionStatus: (String(row.subscription_status || 'ACTIVE').toUpperCase() as any),
      subscriptionStartDate: row.subscription_start_date ? new Date(row.subscription_start_date).toISOString() : nowIso(),
      subscriptionEndDate: row.subscription_end_date ? new Date(row.subscription_end_date).toISOString() : addDaysIso(new Date(), 14),
      gracePeriodDays: Number(row.grace_period_days ?? 7),
      userLimitOverride: row.user_limit_override !== null && row.user_limit_override !== undefined ? Number(row.user_limit_override) : null,
      storageLimitMbOverride: row.storage_limit_mb_override !== null && row.storage_limit_mb_override !== undefined ? Number(row.storage_limit_mb_override) : null,
      activeProjectLimitOverride: row.active_project_limit_override !== null && row.active_project_limit_override !== undefined ? Number(row.active_project_limit_override) : null,
      leadLimitOverride: row.lead_limit_override !== null && row.lead_limit_override !== undefined ? Number(row.lead_limit_override) : null,
      warehouseLimitOverride: row.warehouse_limit_override !== null && row.warehouse_limit_override !== undefined ? Number(row.warehouse_limit_override) : null,
      branchLimitOverride: row.branch_limit_override !== null && row.branch_limit_override !== undefined ? Number(row.branch_limit_override) : null,
      enabledModulesOverride: row.enabled_modules_override_json ? safeJsonArray(row.enabled_modules_override_json) : null,
      enabledMenuPermissionsOverride: row.enabled_menu_permissions_override_json
        ? normalizeMenuPermissions(
            safeJsonArray(row.enabled_menu_permissions_override_json),
            null,
            [...ALL_ERP_MODULES]
          )
        : null,
      storageUsedBytes: Number(row.storage_used_bytes || 0),
      lastActivityAt: row.last_activity_at ? new Date(row.last_activity_at).toISOString() : null,
      expiryNotifiedAt: row.expiry_notified_at ? new Date(row.expiry_notified_at).toISOString() : null,
      notes: row.notes || null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : nowIso(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : nowIso()
    };
  }

  public evaluateSubscription(tenant: TenantRecord, plan?: SubscriptionPlanRecord | null): EffectiveSubscriptionInfo {
    const resolvedPlan = plan || DEFAULT_PLAN_LIMITS;
    const maxUsers = tenant.userLimitOverride !== null && tenant.userLimitOverride !== undefined
      ? Math.max(1, Number(tenant.userLimitOverride))
      : Math.max(1, Number(resolvedPlan?.maxUsers || 3));
    const maxStorageMb = tenant.storageLimitMbOverride !== null && tenant.storageLimitMbOverride !== undefined
      ? Math.max(50, Number(tenant.storageLimitMbOverride))
      : Math.max(50, Number(resolvedPlan?.maxStorageMb || 2048));
    const maxActiveProjects = tenant.activeProjectLimitOverride !== null && tenant.activeProjectLimitOverride !== undefined
      ? Math.max(1, Number(tenant.activeProjectLimitOverride))
      : Math.max(1, Number((resolvedPlan as any)?.maxActiveProjects || 25));
    const maxLeads = tenant.leadLimitOverride !== null && tenant.leadLimitOverride !== undefined
      ? Math.max(1, Number(tenant.leadLimitOverride))
      : Math.max(1, Number((resolvedPlan as any)?.maxLeads || 500));
    const maxWarehouses = tenant.warehouseLimitOverride !== null && tenant.warehouseLimitOverride !== undefined
      ? Math.max(1, Math.floor(Number(tenant.warehouseLimitOverride)))
      : Math.max(1, Math.floor(Number((resolvedPlan as any)?.maxWarehouses || 1)));
    const rawBranchLimit = tenant.branchLimitOverride !== null && tenant.branchLimitOverride !== undefined
      ? Number(tenant.branchLimitOverride)
      : ((resolvedPlan as any)?.maxBranches !== null && (resolvedPlan as any)?.maxBranches !== undefined
          ? Number((resolvedPlan as any).maxBranches)
          : null);
    const maxBranches = rawBranchLimit !== null && Number.isFinite(rawBranchLimit) && rawBranchLimit > 0
      ? Math.floor(rawBranchLimit)
      : null;
    const hasMenuOverride = Array.isArray(tenant.enabledMenuPermissionsOverride);
    const hasPlanMenuPerms = Array.isArray((resolvedPlan as any)?.enabledMenuPermissions);
    const rawEnabledModules = Array.isArray(tenant.enabledModulesOverride) && tenant.enabledModulesOverride.length > 0
      ? tenant.enabledModulesOverride
      : (resolvedPlan?.enabledModules || [...DEFAULT_PLAN_LIMITS.enabledModules]);
    const enabledMenuPermissions = hasMenuOverride
      ? normalizeMenuPermissions(tenant.enabledMenuPermissionsOverride, null, [...ALL_ERP_MODULES])
      : hasPlanMenuPerms
        ? normalizeMenuPermissions((resolvedPlan as any).enabledMenuPermissions, rawEnabledModules, [...ALL_ERP_MODULES])
        : deriveDefaultMenuKeysFromModules(rawEnabledModules, [...ALL_ERP_MODULES]);
    const enabledModules = hasMenuOverride || hasPlanMenuPerms
      ? deriveEnabledModulesFromMenuKeys(enabledMenuPermissions, [...ALL_ERP_MODULES])
      : rawEnabledModules;
    const restrictions = Array.isArray((resolvedPlan as any)?.restrictions) ? [...(resolvedPlan as any).restrictions] : [];

    const gracePeriodDays = Math.max(0, Number(tenant.gracePeriodDays ?? resolvedPlan?.gracePeriodDays ?? 7));
    const nowMs = Date.now();
    const endMs = new Date(tenant.subscriptionEndDate).getTime() || nowMs;
    const graceEndMs = endMs + gracePeriodDays * 86400 * 1000;
    const daysUntilExpiry = Math.ceil((endMs - nowMs) / 86400000);
    const graceDaysRemaining = nowMs > endMs && nowMs <= graceEndMs
      ? Math.max(1, Math.ceil((graceEndMs - nowMs) / 86400000))
      : 0;

    const onboardingStatus: OnboardingStatus = (tenant.onboardingStatus || 'APPROVED') as OnboardingStatus;
    const paymentVerified = Boolean(tenant.paymentVerified);

    let effectiveStatus: EffectiveSubscriptionInfo['effectiveStatus'] = 'ACTIVE';
    let accessAllowed = true;
    let inGracePeriod = false;
    let blockCode: string | undefined;
    let blockMessage: string | undefined;

    if (onboardingStatus === 'REJECTED' || tenant.status === 'REJECTED') {
      effectiveStatus = 'REJECTED';
      accessAllowed = false;
      blockCode = 'ORGANIZATION_REJECTED';
      blockMessage = tenant.rejectionReason
        ? `This organization registration was rejected: ${tenant.rejectionReason}`
        : 'This organization registration was rejected by the platform administrator.';
    } else if (onboardingStatus === 'REGISTERED') {
      effectiveStatus = 'REGISTERED';
      accessAllowed = false;
      blockCode = 'PACKAGE_SELECTION_REQUIRED';
      blockMessage = 'Please complete package selection and payment before accessing the ERP workspace.';
    } else if (onboardingStatus === 'PACKAGE_SELECTED') {
      effectiveStatus = 'PACKAGE_SELECTED';
      accessAllowed = false;
      blockCode = 'PAYMENT_REQUIRED';
      blockMessage = 'Please complete subscription payment for your selected package to proceed to administrator approval.';
    } else if (onboardingStatus === 'PAYMENT_PENDING') {
      effectiveStatus = 'PAYMENT_PENDING';
      accessAllowed = false;
      blockCode = 'PAYMENT_PENDING';
      blockMessage = 'Your subscription payment is still pending server-side verification.';
    } else if (onboardingStatus === 'PAYMENT_FAILED') {
      effectiveStatus = 'PAYMENT_FAILED';
      accessAllowed = false;
      blockCode = 'PAYMENT_FAILED';
      blockMessage = 'Your last subscription payment attempt failed. Please retry payment from the onboarding portal.';
    } else if (onboardingStatus === 'PAYMENT_VERIFIED' || onboardingStatus === 'PENDING_ADMIN_APPROVAL') {
      effectiveStatus = onboardingStatus;
      accessAllowed = false;
      blockCode = 'PENDING_ADMIN_APPROVAL';
      blockMessage = 'Payment verified! Your organization is awaiting Super Admin approval before workspace access is unlocked.';
    } else if (tenant.status === 'DEACTIVATED') {
      effectiveStatus = 'DEACTIVATED';
      accessAllowed = false;
      blockCode = 'TENANT_DEACTIVATED';
      blockMessage = 'This tenant organization has been deactivated. Contact Solar Urja SaaS Support to restore access.';
    } else if (tenant.status === 'SUSPENDED' || tenant.subscriptionStatus === 'SUSPENDED') {
      effectiveStatus = 'SUSPENDED';
      accessAllowed = false;
      blockCode = 'SUBSCRIPTION_SUSPENDED';
      blockMessage = tenant.suspensionReason
        ? `Workspace suspended: ${tenant.suspensionReason}`
        : 'This tenant workspace is currently suspended. All ERP data is safely preserved. Contact Solar Urja billing to reactivate.';
    } else if (tenant.subscriptionStatus === 'CANCELLED') {
      effectiveStatus = 'CANCELLED';
      accessAllowed = false;
      blockCode = 'SUBSCRIPTION_CANCELLED';
      blockMessage = 'This organization subscription has been cancelled. All ERP records remain preserved; contact billing to renew.';
    } else if (tenant.subscriptionStatus === 'PENDING' || !paymentVerified) {
      effectiveStatus = 'PAYMENT_PENDING';
      accessAllowed = false;
      blockCode = 'PAYMENT_VERIFICATION_REQUIRED';
      blockMessage = 'Verified payment and active administrator approval are required to access this workspace.';
    } else if (nowMs <= endMs) {
      effectiveStatus = tenant.subscriptionStatus === 'TRIAL' ? 'TRIAL' : 'ACTIVE';
      accessAllowed = true;
    } else if (gracePeriodDays > 0 && nowMs <= graceEndMs) {
      effectiveStatus = 'GRACE_PERIOD';
      accessAllowed = true;
      inGracePeriod = true;
    } else {
      effectiveStatus = 'EXPIRED';
      accessAllowed = false;
      blockCode = 'SUBSCRIPTION_EXPIRED';
      blockMessage = `Your ${resolvedPlan?.name || 'SaaS'} subscription expired on ${new Date(endMs).toISOString().slice(0, 10)} and the ${gracePeriodDays}-day grace period has ended. Please renew via Solar Urja SaaS Admin.`;
    }

    const effectiveBillingCycle = (
      tenant.selectedBillingCycle
        ? String(tenant.selectedBillingCycle).toUpperCase()
        : (resolvedPlan?.billingCycle || 'MONTHLY')
    ) as BillingCycle;
    const rawDurationCount = tenant.selectedDurationCount && tenant.selectedDurationCount > 0
      ? tenant.selectedDurationCount
      : 1;
    const effectiveDurationUnit: DurationUnit = tenant.selectedDurationUnit
      ? tenant.selectedDurationUnit
      : getDefaultDurationUnit(effectiveBillingCycle);
    const totalSubDays = Math.max(
      1,
      Math.round((endMs - (new Date(tenant.subscriptionStartDate).getTime() || endMs)) / 86400000)
    );
    const durationLabel = formatDurationLabel(rawDurationCount, effectiveDurationUnit, totalSubDays);
    const renewalStatus = deriveRenewalStatus({
      effectiveStatus,
      onboardingStatus,
      daysUntilExpiry
    });

    return {
      planId: resolvedPlan?.id || tenant.currentPlanId,
      planName: resolvedPlan?.name || 'Standard Plan',
      planCode: resolvedPlan?.code || 'STANDARD',
      billingCycle: effectiveBillingCycle,
      durationCount: rawDurationCount,
      durationUnit: effectiveDurationUnit,
      durationLabel,
      tenantStatus: tenant.status,
      onboardingStatus,
      paymentVerified,
      rejectionReason: tenant.rejectionReason || null,
      subscriptionStatus: tenant.subscriptionStatus,
      effectiveStatus,
      accessAllowed,
      inGracePeriod,
      gracePeriodDays,
      graceDaysRemaining,
      daysUntilExpiry,
      startDate: tenant.subscriptionStartDate,
      endDate: tenant.subscriptionEndDate,
      renewalStatus,
      pricingVersion: tenant.pricingVersion || null,
      ...(blockCode ? { blockCode, blockMessage } : {}),
      restrictions,
      limits: {
        maxUsers,
        maxStorageMb,
        maxActiveProjects,
        maxLeads,
        maxWarehouses,
        maxBranches,
        branchesSupported: false,
        enabledModules,
        enabledMenuPermissions
      }
    };
  }

  // ==========================================================
  // PORTAL / SUBDOMAIN RESOLUTION
  // ==========================================================
  public extractHostSubdomain(req: Request): {
    hostSubdomain: string | null;
    overrideSlug: string | null;
    hostName: string;
    mainDomain: string;
  } {
    const mainDomain = this.getMainDomain();
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, '');

    let hostSubdomain: string | null = null;

    if (rawHost && rawHost !== mainDomain && rawHost.endsWith(`.${mainDomain}`)) {
      const subPart = rawHost.slice(0, -(mainDomain.length + 1));
      const firstLabel = subPart.split('.').filter(Boolean)[0] || '';
      if (firstLabel && !RESERVED_SUBDOMAINS.has(firstLabel)) {
        hostSubdomain = firstLabel;
      }
    } else if (rawHost.endsWith('.localhost')) {
      const subPart = rawHost.slice(0, -'.localhost'.length);
      const firstLabel = subPart.split('.').filter(Boolean)[0] || '';
      if (firstLabel && !RESERVED_SUBDOMAINS.has(firstLabel)) {
        hostSubdomain = firstLabel;
      }
    }

    // Header / Query / Explicit Path fallback allowed ONLY when not already bound to a dedicated subdomain host
    let overrideSlug: string | null = null;
    if (!hostSubdomain) {
      const rawHeaderSlug = String(req.headers['x-tenant-slug'] || '').trim().toLowerCase();
      const rawQuerySlug = typeof req.query?.tenant === 'string' ? req.query.tenant.trim().toLowerCase() : '';
      const rawQueryPath =
        typeof req.query?.path === 'string'
          ? req.query.path.trim()
          : String(req.headers['x-tenant-path'] || '').trim();
      const pathSlug = rawQueryPath ? parseTenantPathFromPathname(rawQueryPath).slug : null;
      const candidate = rawHeaderSlug || rawQuerySlug || pathSlug || '';
      if (candidate && /^[a-z0-9][a-z0-9-]{0,62}$/.test(candidate)) {
        overrideSlug = candidate;
      }
    }

    return {
      hostSubdomain,
      overrideSlug,
      hostName: rawHost,
      mainDomain
    };
  }

  public async resolvePortalContext(req: Request): Promise<PortalResolution> {
    const { hostSubdomain, overrideSlug, mainDomain } = this.extractHostSubdomain(req);
    const targetSlug = hostSubdomain || overrideSlug;

    if (!targetSlug) {
      return {
        portalMode: 'SAAS_MAIN',
        found: true,
        mainDomain,
        tenant: null,
        subscription: null,
        branding: {
          companyName: 'SOLAR URJA ERP',
          logoUrl: '/assets/branding/solar-urja-erp-logo.png'
        }
      };
    }

    const tenant = await this.getTenantBySubdomainOrId(targetSlug);
    if (!tenant) {
      return {
        portalMode: 'TENANT',
        found: false,
        mainDomain,
        requestedSubdomain: targetSlug,
        tenant: null,
        subscription: null
      };
    }

    const normalizedTarget = targetSlug.trim().toLowerCase();
    const resolvedFromAlias =
      normalizedTarget !== tenant.subdomain.toLowerCase() &&
      normalizedTarget !== tenant.id.toLowerCase() &&
      normalizedTarget !== String(tenant.customDomain || '').toLowerCase()
        ? normalizedTarget
        : null;

    const plans = await this.listPlans();
    const plan = plans.find((p) => p.id === tenant.currentPlanId) || null;
    const subscription = this.evaluateSubscription(tenant, plan);

    return {
      portalMode: 'TENANT',
      found: true,
      mainDomain,
      subdomain: tenant.subdomain,
      ...(resolvedFromAlias ? { resolvedFromAlias } : {}),
      tenantId: tenant.id,
      tenant,
      subscription,
      branding: {
        companyName: tenant.companyName,
        logoUrl: tenant.logoUrl || '',
        companyEmail: tenant.ownerEmail,
        companyPhone: tenant.ownerPhone
      }
    };
  }

  // ==========================================================
  // SAAS OWNER AUTHENTICATION & ATOMIC INITIALIZATION
  // ==========================================================
  public async getInitializationStatus(): Promise<{
    initialized: boolean;
    allowPublicRegistration: boolean;
  }> {
    const pool = await this.tryGetRawPool();
    let count = 0;
    try {
      const [rows]: any = await pool.query('SELECT COUNT(*) AS cnt FROM `saas_owners`');
      count = Number(rows?.[0]?.cnt || 0);
    } catch (err: any) {
      if (err?.code === 'ER_NO_SUCH_TABLE') {
        await ensureMultiTenantSchema(pool);
        const [rows]: any = await pool.query('SELECT COUNT(*) AS cnt FROM `saas_owners`');
        count = Number(rows?.[0]?.cnt || 0);
      } else {
        throw err;
      }
    }
    return {
      initialized: count > 0,
      allowPublicRegistration: count === 0
    };
  }

  public async getRegistrationStatus(): Promise<{
    initialized: boolean;
    allowPublicRegistration: boolean;
  }> {
    return this.getInitializationStatus();
  }

  public async listOwners(): Promise<SaasOwnerRecord[]> {
    const pool = await this.tryGetRawPool();
    const [rows]: any = await pool.query(
      'SELECT `id`, `name`, `email`, `role`, `phone`, `status`, `last_login_at`, `created_at` FROM `saas_owners` ORDER BY `created_at` ASC'
    );
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: String(r.id),
      name: String(r.name),
      email: String(r.email),
      role: String(r.role || 'SUPER_ADMIN'),
      phone: String(r.phone || ''),
      status: String(r.status || 'ACTIVE'),
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso()
    }));
  }

  public async initializeSuperAdmin(
    data: { name: string; email: string; password: string; confirmPassword?: string; phone?: string },
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ owner: SaasOwnerRecord; sessionToken: string }> {
    return this.createOwnerInternal(
      { ...data, role: 'SUPER_ADMIN' },
      null,
      true,
      clientInfo
    );
  }

  public async registerOwner(
    data: { name: string; email: string; password: string; confirmPassword?: string; phone?: string; role?: string },
    callerOwner?: SaasOwnerRecord | null,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ owner: SaasOwnerRecord; sessionToken: string }> {
    return this.createOwnerInternal(
      data,
      callerOwner || null,
      false,
      clientInfo
    );
  }

  private async createOwnerInternal(
    data: { name: string; email: string; password: string; confirmPassword?: string; phone?: string; role?: string },
    callerOwner: SaasOwnerRecord | null,
    requireInitialSetupOnly: boolean,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ owner: SaasOwnerRecord; sessionToken: string }> {
    const cleanName = String(data.name || '').trim();
    const cleanEmail = String(data.email || '').trim().toLowerCase();
    const cleanPass = String(data.password || '').trim();
    const cleanConfirm = data.confirmPassword !== undefined ? String(data.confirmPassword).trim() : undefined;
    const cleanPhone = String(data.phone || '').trim();

    if (!cleanName || cleanName.length < 2 || cleanName.length > 255) {
      throw Object.assign(new Error('Full name is required (minimum 2 characters).'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!cleanEmail || cleanEmail.length > 191 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw Object.assign(new Error('A valid email address is required.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!cleanPass || cleanPass.length < 8) {
      throw Object.assign(new Error('Password must be at least 8 characters long.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (cleanConfirm !== undefined && cleanConfirm !== cleanPass) {
      throw Object.assign(new Error('Password confirmation does not match.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }

    const pool = await this.tryGetRawPool();
    const conn = await pool.getConnection();
    const lockName = 'solarurja_saas_owner_init';
    let lockAcquired = false;

    try {
      const [lockRows]: any = await conn.query('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
      lockAcquired = Number(lockRows?.[0]?.acquired || 0) === 1;
      if (!lockAcquired) {
        throw Object.assign(
          new Error('Platform Super Administrator initialization is currently in progress. Please retry in a moment.'),
          { statusCode: 409, code: 'INIT_IN_PROGRESS' }
        );
      }

      await conn.beginTransaction();

      let countRows: any;
      try {
        [countRows] = await conn.query('SELECT COUNT(*) AS cnt FROM `saas_owners` FOR UPDATE');
      } catch (tblErr: any) {
        if (tblErr?.code === 'ER_NO_SUCH_TABLE') {
          await ensureMultiTenantSchema(pool);
          [countRows] = await conn.query('SELECT COUNT(*) AS cnt FROM `saas_owners` FOR UPDATE');
        } else {
          throw tblErr;
        }
      }

      const existingCount = Number(countRows?.[0]?.cnt || 0);
      if (existingCount > 0) {
        if (requireInitialSetupOnly) {
          throw Object.assign(
            new Error('Platform Super Administrator is already initialized. Public initialization is permanently disabled.'),
            { statusCode: 403, code: 'PLATFORM_ALREADY_INITIALIZED' }
          );
        }
        if (!callerOwner || callerOwner.role !== 'SUPER_ADMIN' || callerOwner.status !== 'ACTIVE') {
          throw Object.assign(
            new Error('SaaS Owner setup is already completed. Only an active Platform Super Administrator can add platform administrators.'),
            { statusCode: 403, code: 'PLATFORM_ALREADY_INITIALIZED' }
          );
        }
      }

      const [dup]: any = await conn.query('SELECT `id` FROM `saas_owners` WHERE LOWER(`email`) = ? LIMIT 1', [cleanEmail]);
      if (Array.isArray(dup) && dup.length > 0) {
        throw Object.assign(
          new Error('A SaaS Owner account with this email already exists.'),
          { statusCode: 409, code: 'DUPLICATE_EMAIL' }
        );
      }

      const passwordHash = await bcrypt.hash(cleanPass, 12);
      const id = `saas-own-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const assignedRole = existingCount === 0
        ? 'SUPER_ADMIN'
        : (String(data.role || 'SUPER_ADMIN').toUpperCase() === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'SUPER_ADMIN');

      const owner: SaasOwnerRecord = {
        id,
        name: cleanName,
        email: cleanEmail,
        role: assignedRole,
        phone: cleanPhone,
        status: 'ACTIVE',
        lastLoginAt: nowIso(),
        createdAt: nowIso()
      };

      await conn.query(
        'INSERT INTO `saas_owners` (`id`, `name`, `email`, `password_hash`, `role`, `phone`, `status`, `last_login_at`) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())',
        [owner.id, owner.name, owner.email, passwordHash, owner.role, owner.phone, owner.status]
      );

      const sessionToken = crypto.randomBytes(32).toString('hex');
      await conn.query(
        'INSERT INTO `saas_owner_sessions` (`id`, `owner_id`, `email`, `role`, `ip_address`, `user_agent`, `expires_at`) VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 14 DAY))',
        [sessionToken, owner.id, owner.email, owner.role, clientInfo?.ip || null, clientInfo?.userAgent || null]
      );

      await conn.commit();

      console.log(
        `[SaaS Init] ${existingCount === 0 ? 'Initial Platform Super Administrator created' : 'Additional Platform Admin created'} (id=${owner.id}, role=${owner.role})`
      );

      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: callerOwner?.id || owner.id,
        actorEmail: callerOwner?.email || owner.email,
        action: existingCount === 0 ? 'SAAS_SUPER_ADMIN_INITIALIZED' : 'SAAS_OWNER_CREATED',
        resource: 'saas_owners',
        ipAddress: clientInfo?.ip,
        details: { ownerId: owner.id, role: owner.role }
      }).catch(() => {});

      return { owner, sessionToken };
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      if (lockAcquired) {
        await conn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
      }
      conn.release();
    }
  }

  public async loginOwner(
    email: string,
    password: string,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ owner: SaasOwnerRecord; sessionToken: string } | null> {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '').trim();
    if (!cleanEmail || !cleanPass) return null;

    const pool = await this.tryGetRawPool();
    const [rows]: any = await pool.query('SELECT * FROM `saas_owners` WHERE LOWER(`email`) = ? LIMIT 1', [cleanEmail]);
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const row = rows[0];
    if (String(row.status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      throw Object.assign(new Error('This SaaS Owner account is disabled.'), { statusCode: 403, code: 'ACCOUNT_DISABLED' });
    }

    const match = await bcrypt.compare(cleanPass, String(row.password_hash || ''));
    if (!match) {
      await pool.query(
        'UPDATE `saas_owners` SET `failed_login_attempts` = `failed_login_attempts` + 1 WHERE `id` = ?',
        [row.id]
      ).catch(() => {});
      return null;
    }

    await pool.query(
      'UPDATE `saas_owners` SET `failed_login_attempts` = 0, `last_login_at` = NOW() WHERE `id` = ?',
      [row.id]
    ).catch(() => {});

    const owner: SaasOwnerRecord = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role || 'SUPER_ADMIN',
      phone: row.phone || '',
      status: row.status || 'ACTIVE',
      lastLoginAt: nowIso(),
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : nowIso()
    };

    const sessionToken = await this.createOwnerSession(pool, owner, clientInfo);
    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: owner.id,
      actorEmail: owner.email,
      action: 'SAAS_OWNER_LOGIN',
      resource: 'saas_owner_sessions',
      ipAddress: clientInfo?.ip
    }).catch(() => {});
    return { owner, sessionToken };
  }

  private async createOwnerSession(
    pool: mysql.Pool,
    owner: SaasOwnerRecord,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<string> {
    const token = crypto.randomBytes(32).toString('hex');
    await pool.query(
      'INSERT INTO `saas_owner_sessions` (`id`, `owner_id`, `email`, `role`, `ip_address`, `user_agent`, `expires_at`) VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 14 DAY))',
      [token, owner.id, owner.email, owner.role, clientInfo?.ip || null, clientInfo?.userAgent || null]
    );
    return token;
  }

  public async validateOwnerSession(token: string): Promise<{ valid: boolean; owner?: SaasOwnerRecord; reason?: string }> {
    if (!token || isTokenRevoked(token)) return { valid: false, reason: 'REVOKED' };
    const cleanToken = token.trim();
    const pool = await this.tryGetRawPool();

    if (await authService.isTokenRevokedInDb(pool, cleanToken).catch(() => false)) {
      return { valid: false, reason: 'REVOKED' };
    }

    const [rows]: any = await pool.query(
      `SELECT s.*, o.name AS owner_name, o.phone AS owner_phone, o.status AS owner_status, o.created_at AS owner_created_at,
              UNIX_TIMESTAMP(s.expires_at) AS expires_unix, UNIX_TIMESTAMP(NOW()) AS now_unix
       FROM \`saas_owner_sessions\` s
       INNER JOIN \`saas_owners\` o ON o.id = s.owner_id
       WHERE s.id = ? LIMIT 1`,
      [cleanToken]
    );

    if (!Array.isArray(rows) || rows.length === 0) return { valid: false, reason: 'NOT_FOUND' };
    const r = rows[0];
    if (Number(r.expires_unix) > 0 && Number(r.now_unix) > Number(r.expires_unix)) {
      await pool.query('DELETE FROM `saas_owner_sessions` WHERE `id` = ?', [cleanToken]).catch(() => {});
      return { valid: false, reason: 'EXPIRED' };
    }
    if (String(r.owner_status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      return { valid: false, reason: 'DISABLED' };
    }
    await pool.query('UPDATE `saas_owner_sessions` SET `last_active_at` = NOW() WHERE `id` = ?', [cleanToken]).catch(() => {});
    return {
      valid: true,
      owner: {
        id: r.owner_id,
        name: r.owner_name,
        email: r.email,
        role: r.role,
        phone: r.owner_phone || '',
        status: r.owner_status,
        createdAt: r.owner_created_at ? new Date(r.owner_created_at).toISOString() : nowIso()
      }
    };
  }

  public async logoutOwner(token: string): Promise<void> {
    if (!token) return;
    revokeToken(token);
    const cleanToken = token.trim();
    const pool = dbManager.getRawPool();
    if (!pool) return;
    await authService.revokeTokenInDb(pool, token).catch(() => {});
    await pool.query('DELETE FROM `saas_owner_sessions` WHERE `id` = ?', [cleanToken]).catch(() => {});
  }

  // ==========================================================
  // SUBSCRIPTION PLANS
  // ==========================================================
  public async listPublicPlans(): Promise<Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    targetCustomer: string;
    billingCycle: BillingCycle;
    durationDays: number;
    price: number | null;
    monthlyPrice: number | null;
    yearlyPrice: number | null;
    annualSaving: number | null;
    monthlyPricing: { subtotal: number; gstRate: number; gstAmount: number; totalAmount: number; totalAmountSubunits: number } | null;
    yearlyPricing: { subtotal: number; gstRate: number; gstAmount: number; totalAmount: number; totalAmountSubunits: number } | null;
    gstRate: number;
    gstAmount: number;
    totalAmount: number | null;
    currency: string;
    maxUsers: number;
    maxStorageMb: number;
    maxActiveProjects: number;
    maxLeads: number;
    maxWarehouses: number;
    maxBranches: number | null;
    branchesSupported: boolean;
    gracePeriodDays: number;
    sortOrder: number;
    isCustom: boolean;
    requiresQuote: boolean;
    pricingVersion: string;
    enabledModules: string[];
    features: string[];
    restrictions: string[];
  }>> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const [rows]: any = await pool.query(
      'SELECT * FROM `saas_subscription_plans` WHERE `is_active` = 1 ORDER BY `sort_order` ASC, `is_custom` ASC, `price` ASC'
    );
    const gstRateDefault = getSubscriptionGstRatePercent();
    return (Array.isArray(rows) ? rows : []).map((row: any) => {
      const mapped = this.mapPlanRow(row);
      if (mapped.isCustom) {
        return {
          id: mapped.id,
          code: mapped.code,
          name: mapped.name,
          description: mapped.description,
          targetCustomer: mapped.targetCustomer || 'Large or specialized organizations',
          billingCycle: 'CUSTOM' as BillingCycle,
          durationDays: mapped.durationDays,
          price: null,
          monthlyPrice: null,
          yearlyPrice: null,
          annualSaving: null,
          monthlyPricing: null,
          yearlyPricing: null,
          gstRate: gstRateDefault,
          gstAmount: 0,
          totalAmount: null,
          currency: mapped.currency,
          maxUsers: mapped.maxUsers,
          maxStorageMb: mapped.maxStorageMb,
          maxActiveProjects: mapped.maxActiveProjects,
          maxLeads: mapped.maxLeads,
          maxWarehouses: mapped.maxWarehouses,
          maxBranches: mapped.maxBranches,
          branchesSupported: false,
          gracePeriodDays: mapped.gracePeriodDays,
          sortOrder: mapped.sortOrder ?? 5,
          isCustom: true,
          requiresQuote: true,
          pricingVersion: mapped.pricingVersion || OFFICIAL_PRICING_VERSION,
          enabledModules: mapped.enabledModules,
          features: mapped.features,
          restrictions: mapped.restrictions
        };
      }

      if (isFreeTrialPlan(mapped)) {
        return {
          id: mapped.id,
          code: mapped.code,
          name: mapped.name,
          description: mapped.description,
          targetCustomer: mapped.targetCustomer || 'Solar EPC teams evaluating Solar Urja ERP',
          billingCycle: 'TRIAL' as BillingCycle,
          durationDays: FREE_TRIAL_DAYS,
          price: 0,
          monthlyPrice: 0,
          yearlyPrice: 0,
          annualSaving: 0,
          monthlyPricing: null,
          yearlyPricing: null,
          gstRate: 0,
          gstAmount: 0,
          totalAmount: 0,
          currency: mapped.currency,
          maxUsers: mapped.maxUsers,
          maxStorageMb: mapped.maxStorageMb,
          maxActiveProjects: mapped.maxActiveProjects,
          maxLeads: mapped.maxLeads,
          maxWarehouses: mapped.maxWarehouses,
          maxBranches: mapped.maxBranches,
          branchesSupported: false,
          gracePeriodDays: 0,
          sortOrder: mapped.sortOrder ?? 0,
          isCustom: false,
          requiresQuote: false,
          pricingVersion: mapped.pricingVersion || OFFICIAL_PRICING_VERSION,
          enabledModules: mapped.enabledModules,
          features: mapped.features,
          restrictions: mapped.restrictions
        };
      }

      const monthlyBase = mapped.monthlyPrice !== null && mapped.monthlyPrice !== undefined && mapped.monthlyPrice > 0
        ? mapped.monthlyPrice
        : (mapped.price > 0 ? mapped.price : null);
      const yearlyBase = mapped.yearlyPrice !== null && mapped.yearlyPrice !== undefined && mapped.yearlyPrice > 0
        ? mapped.yearlyPrice
        : null;
      const monthlyPricing = monthlyBase ? computeSubscriptionPricing(monthlyBase) : null;
      const yearlyPricing = yearlyBase ? computeSubscriptionPricing(yearlyBase) : null;
      const saving = monthlyBase && yearlyBase ? computeAnnualSaving(monthlyBase, yearlyBase) : null;
      const defaultPricing = monthlyPricing || yearlyPricing;

      return {
        id: mapped.id,
        code: mapped.code,
        name: mapped.name,
        description: mapped.description,
        targetCustomer: mapped.targetCustomer || '',
        billingCycle: mapped.billingCycle,
        durationDays: mapped.durationDays,
        price: defaultPricing ? defaultPricing.subtotal : null,
        monthlyPrice: monthlyBase,
        yearlyPrice: yearlyBase,
        annualSaving: saving,
        monthlyPricing,
        yearlyPricing,
        gstRate: defaultPricing ? defaultPricing.gstRate : gstRateDefault,
        gstAmount: defaultPricing ? defaultPricing.gstAmount : 0,
        totalAmount: defaultPricing ? defaultPricing.totalAmount : null,
        currency: mapped.currency,
        maxUsers: mapped.maxUsers,
        maxStorageMb: mapped.maxStorageMb,
        maxActiveProjects: mapped.maxActiveProjects,
        maxLeads: mapped.maxLeads,
        maxWarehouses: mapped.maxWarehouses,
        maxBranches: mapped.maxBranches,
        branchesSupported: false,
        gracePeriodDays: mapped.gracePeriodDays,
        sortOrder: mapped.sortOrder ?? 100,
        isCustom: false,
        requiresQuote: false,
        pricingVersion: mapped.pricingVersion || OFFICIAL_PRICING_VERSION,
        enabledModules: mapped.enabledModules,
        features: mapped.features,
        restrictions: mapped.restrictions
      };
    });
  }

  public async listPlans(): Promise<SubscriptionPlanRecord[]> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const [rows]: any = await pool.query(
      'SELECT * FROM `saas_subscription_plans` ORDER BY `is_active` DESC, `sort_order` ASC, `price` ASC, `duration_days` ASC'
    );
    return Array.isArray(rows) ? rows.map((r) => this.mapPlanRow(r)) : [];
  }

  public async savePlan(input: Partial<SubscriptionPlanRecord>, actor?: SaasOwnerRecord): Promise<SubscriptionPlanRecord> {
    const name = String(input.name || '').trim();
    if (!name) throw Object.assign(new Error('Plan name is required.'), { statusCode: 400 });
    const billingCycle = (String(input.billingCycle || 'MONTHLY').toUpperCase() as BillingCycle);
    const code = String(input.code || name).trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_');
    const isCustom = billingCycle === 'CUSTOM' || Boolean(input.isCustom);
    const durationDays = Math.max(1, Number(input.durationDays || (billingCycle === 'YEARLY' || billingCycle === 'ANNUAL' ? 365 : 30)));
    const monthlyPrice = isCustom
      ? null
      : (input.monthlyPrice !== undefined && input.monthlyPrice !== null && String(input.monthlyPrice) !== ''
          ? Math.max(0, Number(input.monthlyPrice))
          : (Math.max(0, Number(input.price || 0)) || null));
    const yearlyPrice = isCustom
      ? null
      : (input.yearlyPrice !== undefined && input.yearlyPrice !== null && String(input.yearlyPrice) !== ''
          ? Math.max(0, Number(input.yearlyPrice))
          : null);
    const annualSaving = isCustom
      ? null
      : (monthlyPrice && yearlyPrice ? computeAnnualSaving(monthlyPrice, yearlyPrice) : null);
    const price = isCustom ? 0 : Number((monthlyPrice ?? input.price ?? 0) || 0);
    if (!isCustom && price <= 0 && !yearlyPrice) {
      throw Object.assign(new Error('Standard plans require a positive monthly or yearly price.'), { statusCode: 400 });
    }
    const maxUsers = Math.max(1, Number(input.maxUsers || 3));
    const maxStorageMb = Math.max(50, Number(input.maxStorageMb || 2048));
    const maxActiveProjects = Math.max(1, Number(input.maxActiveProjects || 25));
    const maxLeads = Math.max(1, Number(input.maxLeads || 500));
    const maxWarehouses = Math.max(1, Math.floor(Number(input.maxWarehouses || 1)));
    const maxBranches = input.maxBranches !== undefined && input.maxBranches !== null && String(input.maxBranches) !== ''
      ? Math.max(1, Math.floor(Number(input.maxBranches)))
      : null;
    const gracePeriodDays = Math.max(0, Number(input.gracePeriodDays ?? 7));
    const sortOrder = Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : (isCustom ? 5 : 50);
    const targetCustomer = String(input.targetCustomer || '').trim().slice(0, 191);
    const hasExplicitMenuPerms = Array.isArray(input.enabledMenuPermissions);
    const fallbackModules = Array.isArray(input.enabledModules) && input.enabledModules.length > 0
      ? input.enabledModules.filter((m) => (ALL_ERP_MODULES as readonly string[]).includes(m))
      : [...DEFAULT_PLAN_LIMITS.enabledModules];
    const enabledMenuPermissions = hasExplicitMenuPerms
      ? normalizeMenuPermissions(input.enabledMenuPermissions, null, [...ALL_ERP_MODULES])
      : deriveDefaultMenuKeysFromModules(fallbackModules, [...ALL_ERP_MODULES]);
    const enabledModules = hasExplicitMenuPerms
      ? deriveEnabledModulesFromMenuKeys(enabledMenuPermissions, [...ALL_ERP_MODULES])
      : fallbackModules;
    const features = Array.isArray(input.features) ? input.features.map(String) : [];
    const restrictions = Array.isArray(input.restrictions) ? input.restrictions.map(String) : [];
    const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
    const id = input.id ? String(input.id).trim() : `plan-${code.toLowerCase()}-${Date.now().toString(36)}`;

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);

    await pool.query(
      `INSERT INTO \`saas_subscription_plans\`
       (\`id\`, \`code\`, \`name\`, \`description\`, \`target_customer\`, \`billing_cycle\`, \`duration_days\`, \`price\`,
        \`monthly_price\`, \`yearly_price\`, \`annual_saving\`, \`sort_order\`, \`pricing_version\`, \`currency\`,
        \`max_users\`, \`max_storage_mb\`, \`max_active_projects\`, \`max_leads\`, \`max_warehouses\`, \`max_branches\`,
        \`grace_period_days\`, \`enabled_modules_json\`, \`enabled_menu_permissions_json\`, \`features_json\`, \`restrictions_json\`, \`is_active\`, \`is_custom\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         \`code\` = VALUES(\`code\`),
         \`name\` = VALUES(\`name\`),
         \`description\` = VALUES(\`description\`),
         \`target_customer\` = VALUES(\`target_customer\`),
         \`billing_cycle\` = VALUES(\`billing_cycle\`),
         \`duration_days\` = VALUES(\`duration_days\`),
         \`price\` = VALUES(\`price\`),
         \`monthly_price\` = VALUES(\`monthly_price\`),
         \`yearly_price\` = VALUES(\`yearly_price\`),
         \`annual_saving\` = VALUES(\`annual_saving\`),
         \`sort_order\` = VALUES(\`sort_order\`),
         \`pricing_version\` = VALUES(\`pricing_version\`),
         \`max_users\` = VALUES(\`max_users\`),
         \`max_storage_mb\` = VALUES(\`max_storage_mb\`),
         \`max_active_projects\` = VALUES(\`max_active_projects\`),
         \`max_leads\` = VALUES(\`max_leads\`),
         \`max_warehouses\` = VALUES(\`max_warehouses\`),
         \`max_branches\` = VALUES(\`max_branches\`),
         \`grace_period_days\` = VALUES(\`grace_period_days\`),
         \`enabled_modules_json\` = VALUES(\`enabled_modules_json\`),
         \`enabled_menu_permissions_json\` = VALUES(\`enabled_menu_permissions_json\`),
         \`features_json\` = VALUES(\`features_json\`),
         \`restrictions_json\` = VALUES(\`restrictions_json\`),
         \`is_active\` = VALUES(\`is_active\`),
         \`is_custom\` = VALUES(\`is_custom\`)`,
      [
        id, code, name, String(input.description || ''), targetCustomer, billingCycle, durationDays, price,
        monthlyPrice, yearlyPrice, annualSaving, sortOrder, input.pricingVersion || OFFICIAL_PRICING_VERSION,
        String(input.currency || 'INR'), maxUsers, maxStorageMb, maxActiveProjects, maxLeads, maxWarehouses, maxBranches,
        gracePeriodDays, JSON.stringify(enabledModules), JSON.stringify(enabledMenuPermissions), JSON.stringify(features), JSON.stringify(restrictions),
        isActive ? 1 : 0, isCustom ? 1 : 0
      ]
    );
    const [rows]: any = await pool.query('SELECT * FROM `saas_subscription_plans` WHERE `id` = ? LIMIT 1', [id]);
    const saved = this.mapPlanRow(rows[0]);
    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'PLAN_SAVED',
        resource: 'saas_subscription_plans',
        details: {
          planId: saved.id,
          code: saved.code,
          monthlyPrice: saved.monthlyPrice,
          yearlyPrice: saved.yearlyPrice,
          annualSaving: saved.annualSaving,
          isCustom: saved.isCustom
        }
      });
    }
    return saved;
  }

  public async deletePlan(planId: string, actor?: SaasOwnerRecord): Promise<boolean> {
    const tenants = await this.listTenants();
    if (tenants.some((t) => t.currentPlanId === planId)) {
      throw Object.assign(new Error('Cannot delete a plan currently assigned to existing tenants. Deactivate it instead.'), { statusCode: 400 });
    }
    const pool = await this.tryGetRawPool();
    await pool.query('DELETE FROM `saas_subscription_plans` WHERE `id` = ?', [planId]);
    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'PLAN_DELETED',
        resource: 'saas_subscription_plans',
        details: { planId }
      });
    }
    return true;
  }

  // ==========================================================
  // TENANTS & ATOMIC PROVISIONING
  // ==========================================================
  public async getTenantBySubdomainOrId(slugOrId: string): Promise<TenantRecord | null> {
    const clean = String(slugOrId || '').trim().toLowerCase();
    if (!clean) return null;
    const pool = await this.tryGetRawPool();
    const [rows]: any = await pool.query(
      'SELECT * FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? OR LOWER(`id`) = ? OR LOWER(`custom_domain`) = ? LIMIT 1',
      [clean, clean, clean]
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return this.mapTenantRow(rows[0]);
    }

    // Backward-compatible alias resolution for previously issued/renamed slugs
    try {
      const [aliasRows]: any = await pool.query(
        `SELECT t.* FROM \`saas_tenant_slug_aliases\` a
         INNER JOIN \`saas_tenants\` t ON t.\`id\` = a.\`tenant_id\`
         WHERE LOWER(a.\`slug\`) = ?
         LIMIT 1`,
        [clean]
      );
      if (Array.isArray(aliasRows) && aliasRows.length > 0) {
        return this.mapTenantRow(aliasRows[0]);
      }
    } catch {
      // Alias table may not exist in older fixtures; fail gracefully
    }
    return null;
  }

  public async isSlugClaimedByOther(
    slug: string,
    excludeTenantId?: string,
    connOrPool?: mysql.Pool | mysql.PoolConnection
  ): Promise<boolean> {
    const clean = String(slug || '').trim().toLowerCase();
    if (!clean) return false;
    if (RESERVED_SUBDOMAINS.has(clean)) return true;
    const db = connOrPool || (await this.tryGetRawPool());

    const [tRows]: any = await db.query(
      excludeTenantId
        ? 'SELECT `id` FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? AND `id` <> ? LIMIT 1'
        : 'SELECT `id` FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? LIMIT 1',
      excludeTenantId ? [clean, excludeTenantId] : [clean]
    );
    if (Array.isArray(tRows) && tRows.length > 0) return true;

    try {
      const [aRows]: any = await db.query(
        excludeTenantId
          ? 'SELECT `tenant_id` FROM `saas_tenant_slug_aliases` WHERE LOWER(`slug`) = ? AND `tenant_id` <> ? LIMIT 1'
          : 'SELECT `tenant_id` FROM `saas_tenant_slug_aliases` WHERE LOWER(`slug`) = ? LIMIT 1',
        excludeTenantId ? [clean, excludeTenantId] : [clean]
      );
      if (Array.isArray(aRows) && aRows.length > 0) return true;
    } catch {}
    return false;
  }

  public async generateUniqueSlug(companyName: string, excludeTenantId?: string): Promise<string> {
    const base = slugifyCompanyName(companyName || 'solar-tenant');
    let candidate = base;
    let suffix = 2;
    while (
      (!isValidTenantSlug(candidate) || (await this.isSlugClaimedByOther(candidate, excludeTenantId))) &&
      suffix < 1000
    ) {
      const trimmedBase = base.slice(0, Math.max(3, 49 - String(suffix).length)).replace(/-+$/g, '');
      candidate = `${trimmedBase}-${suffix}`;
      suffix++;
    }
    if (!isValidTenantSlug(candidate)) {
      return `tenant-${crypto.randomBytes(3).toString('hex')}`;
    }
    return candidate;
  }

  public async checkSlugAvailability(params: {
    slug?: string;
    companyName?: string;
    excludeTenantId?: string;
  }): Promise<{
    requestedSlug: string;
    normalizedSlug: string;
    valid: boolean;
    available: boolean;
    reserved: boolean;
    reason?: string;
    suggestedSlug: string;
    tenantUrl: string;
  }> {
    const mainDomain = this.getMainDomain();
    const rawSlug = String(params.slug || '').trim().toLowerCase();
    const companyName = String(params.companyName || '').trim();
    const normalizedSlug = rawSlug
      ? rawSlug.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-')
      : '';

    const suggestedSlug = await this.generateUniqueSlug(companyName || normalizedSlug || 'solar-tenant', params.excludeTenantId);

    if (!normalizedSlug) {
      return {
        requestedSlug: rawSlug,
        normalizedSlug: suggestedSlug,
        valid: isValidTenantSlug(suggestedSlug),
        available: true,
        reserved: false,
        suggestedSlug,
        tenantUrl: `https://${mainDomain}/${suggestedSlug}`
      };
    }

    const reserved = RESERVED_SUBDOMAINS.has(normalizedSlug);
    const formatOk = SUBDOMAIN_REGEX.test(normalizedSlug);
    if (!formatOk) {
      return {
        requestedSlug: rawSlug,
        normalizedSlug,
        valid: false,
        available: false,
        reserved,
        reason: 'Slug must be 3–50 lowercase letters, numbers, or hyphens (cannot start or end with a hyphen).',
        suggestedSlug,
        tenantUrl: `https://${mainDomain}/${suggestedSlug}`
      };
    }
    if (reserved) {
      return {
        requestedSlug: rawSlug,
        normalizedSlug,
        valid: false,
        available: false,
        reserved: true,
        reason: `"${normalizedSlug}" is a reserved platform route and cannot be used as a tenant URL.`,
        suggestedSlug,
        tenantUrl: `https://${mainDomain}/${suggestedSlug}`
      };
    }

    const claimed = await this.isSlugClaimedByOther(normalizedSlug, params.excludeTenantId);
    if (claimed) {
      const altFromRequested = await this.generateUniqueSlug(normalizedSlug, params.excludeTenantId);
      return {
        requestedSlug: rawSlug,
        normalizedSlug,
        valid: true,
        available: false,
        reserved: false,
        reason: `"/${normalizedSlug}" is already assigned to another tenant workspace.`,
        suggestedSlug: altFromRequested,
        tenantUrl: `https://${mainDomain}/${altFromRequested}`
      };
    }

    return {
      requestedSlug: rawSlug,
      normalizedSlug,
      valid: true,
      available: true,
      reserved: false,
      suggestedSlug: normalizedSlug,
      tenantUrl: `https://${mainDomain}/${normalizedSlug}`
    };
  }

  public async listTenants(): Promise<Array<TenantRecord & {
    subscription: EffectiveSubscriptionInfo;
    lastPaymentAmount: number | null;
    lastPaymentStatus: string | null;
    lastPaymentDate: string | null;
    usage: { usersCount: number; storageUsedMb: number; customersCount: number; projectsCount: number; invoicesCount: number };
  }>> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const plans = await this.listPlans();
    const [rows]: any = await pool.query('SELECT * FROM `saas_tenants` ORDER BY `created_at` DESC');
    const tenants: TenantRecord[] = Array.isArray(rows) ? rows.map((r) => this.mapTenantRow(r)) : [];

    // Fetch latest verified payment amounts per tenant non-destructively
    const latestInvoiceByTenant = new Map<string, { amount: number; status: string; date: string | null }>();
    try {
      const [invRows]: any = await pool.query(
        'SELECT `tenant_id`, `total_amount`, `paid_amount`, `status`, `paid_at`, `issued_at` FROM `saas_subscription_invoices` ORDER BY COALESCE(`paid_at`, `issued_at`) DESC, `created_at` DESC'
      );
      if (Array.isArray(invRows)) {
        for (const r of invRows) {
          const tId = String(r.tenant_id);
          if (!latestInvoiceByTenant.has(tId)) {
            latestInvoiceByTenant.set(tId, {
              amount: Number(r.total_amount ?? r.paid_amount ?? 0),
              status: String(r.status || 'UNPAID'),
              date: r.paid_at
                ? new Date(r.paid_at).toISOString()
                : (r.issued_at ? new Date(r.issued_at).toISOString() : null)
            });
          }
        }
      }
    } catch {
      // Non-fatal enrichment
    }

    const enriched = await Promise.all(
      tenants.map(async (t) => {
        const plan = plans.find((p) => p.id === t.currentPlanId) || null;
        const subscription = this.evaluateSubscription(t, plan);
        const usage = await this.getTenantUsageStats(t.id);
        const latestInv = latestInvoiceByTenant.get(t.id);
        return {
          ...t,
          subscription,
          lastPaymentAmount: latestInv ? latestInv.amount : null,
          lastPaymentStatus: latestInv ? latestInv.status : null,
          lastPaymentDate: latestInv ? latestInv.date : null,
          usage: {
            usersCount: usage.usersCount,
            storageUsedMb: usage.storageUsedMb,
            customersCount: usage.customersCount,
            projectsCount: usage.projectsCount,
            invoicesCount: usage.invoicesCount
          }
        };
      })
    );
    return enriched;
  }

  public async createTenant(
    input: {
      companyName: string;
      subdomain?: string;
      ownerName: string;
      ownerEmail: string;
      ownerPhone?: string;
      adminPassword: string;
      planId: string;
      billingCycle?: 'MONTHLY' | 'YEARLY' | 'ANNUAL' | 'CUSTOM';
      durationCount?: number;
      address?: string;
      city?: string;
      state?: string;
      gstNumber?: string;
      logoUrl?: string;
      customPrice?: number;
      customDurationDays?: number;
      userLimitOverride?: number | null;
      storageLimitMbOverride?: number | null;
      enabledModulesOverride?: string[] | null;
      enabledMenuPermissionsOverride?: string[] | null;
      gracePeriodDays?: number;
      markPaid?: boolean;
      paymentMode?: string;
      transactionRef?: string;
      notes?: string;
    },
    actor?: SaasOwnerRecord | null
  ): Promise<{ tenant: TenantRecord; subscription: EffectiveSubscriptionInfo; invoice: any }> {
    const companyName = String(input.companyName || '').trim();
    const rawRequestedSlug = String(input.subdomain || '').trim().toLowerCase();
    const subdomain = rawRequestedSlug || (await this.generateUniqueSlug(companyName));
    const ownerName = String(input.ownerName || '').trim();
    const ownerEmail = String(input.ownerEmail || '').trim().toLowerCase();
    const adminPassword = String(input.adminPassword || '').trim();

    if (!companyName) throw Object.assign(new Error('Company name is required.'), { statusCode: 400 });
    if (!SUBDOMAIN_REGEX.test(subdomain) || RESERVED_SUBDOMAINS.has(subdomain)) {
      throw Object.assign(new Error('Tenant URL slug must be 3–50 lowercase alphanumeric/hyphen characters and cannot match a reserved platform route.'), { statusCode: 400, code: 'INVALID_TENANT_SLUG' });
    }
    if (!ownerName) throw Object.assign(new Error('Tenant owner/admin name is required.'), { statusCode: 400 });
    if (!ownerEmail || !ownerEmail.includes('@')) throw Object.assign(new Error('Valid tenant admin email is required.'), { statusCode: 400 });
    if (!adminPassword || adminPassword.length < 8) {
      throw Object.assign(new Error('Initial Tenant Admin password must be at least 8 characters.'), {
        statusCode: 400,
        code: 'VALIDATION_ERROR'
      });
    }

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const plans = await this.listPlans();
    const plan = plans.find((p) => p.id === input.planId) || plans.find((p) => p.isActive && !p.isCustom) || plans[0];
    if (!plan) throw Object.assign(new Error('Selected subscription plan does not exist.'), { statusCode: 400 });

    const effectiveBillingCycle: BillingCycle = plan.isCustom
      ? 'CUSTOM'
      : normalizeSelectableBillingCycle(input.billingCycle || plan.billingCycle);
    const hasCustomDuration = Boolean(input.customDurationDays && Number(input.customDurationDays) > 0);
    const durationValidation = !plan.isCustom && !hasCustomDuration
      ? validateDurationCount(effectiveBillingCycle, input.durationCount)
      : { valid: true, count: 1, unit: (plan.isCustom || hasCustomDuration ? 'DAYS' : getDefaultDurationUnit(effectiveBillingCycle)) as DurationUnit };
    if (!durationValidation.valid) {
      throw Object.assign(new Error(durationValidation.error || 'Invalid subscription duration.'), {
        statusCode: 400,
        code: 'INVALID_DURATION'
      });
    }
    const effectiveDurationCount = durationValidation.count;
    const effectiveDurationUnit: DurationUnit = hasCustomDuration ? 'DAYS' : durationValidation.unit;
    const durationLabel = formatDurationLabel(
      effectiveDurationCount,
      effectiveDurationUnit,
      hasCustomDuration ? Number(input.customDurationDays) : plan.durationDays
    );
    const resolvedBasePrice = (() => {
      if (input.customPrice !== undefined && input.customPrice !== null && String(input.customPrice) !== '') {
        return Math.max(0, Number(input.customPrice));
      }
      if (plan.isCustom) {
        throw Object.assign(
          new Error('Custom Enterprise requires an explicitly agreed price configured by Super Admin.'),
          { statusCode: 400, code: 'CUSTOM_PRICE_REQUIRED' }
        );
      }
      const fromCatalog = resolvePlanBasePrice(plan, effectiveBillingCycle);
      if (fromCatalog === null) {
        throw Object.assign(
          new Error(`Selected plan "${plan.name}" does not have a valid ${effectiveBillingCycle} price configured.`),
          { statusCode: 400, code: 'INVALID_PLAN_PRICE' }
        );
      }
      return Number((fromCatalog * (hasCustomDuration ? 1 : effectiveDurationCount)).toFixed(2));
    })();

    const tenantId = `ten-${crypto.randomBytes(6).toString('hex')}`;
    const tenantCode = `TEN-${Math.floor(1000 + Math.random() * 9000)}`;
    const startDate = new Date();
    const endDate = hasCustomDuration
      ? new Date(startDate.getTime() + Math.max(1, Number(input.customDurationDays)) * 86400 * 1000)
      : addBillingPeriod(startDate, effectiveBillingCycle, plan.durationDays, effectiveDurationCount);
    const durationDays = hasCustomDuration
      ? Math.max(1, Number(input.customDurationDays))
      : Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400000));
    const gracePeriodDays = Math.max(0, Number(input.gracePeriodDays ?? plan.gracePeriodDays ?? 7));
    const subStatus = plan.billingCycle === 'TRIAL' ? 'TRIAL' : 'ACTIVE';

    const tenant: TenantRecord = {
      id: tenantId,
      tenantCode,
      companyName,
      subdomain,
      customDomain: null,
      ownerName,
      ownerEmail,
      ownerPhone: String(input.ownerPhone || ''),
      address: String(input.address || ''),
      city: String(input.city || ''),
      state: String(input.state || ''),
      gstNumber: String(input.gstNumber || ''),
      logoUrl: String(input.logoUrl || '').trim(),
      status: 'ACTIVE',
      suspensionReason: null,
      onboardingStatus: 'APPROVED',
      paymentVerified: true,
      selectedPlanId: plan.id,
      selectedBillingCycle: effectiveBillingCycle,
      selectedDurationCount: effectiveDurationCount,
      selectedDurationUnit: effectiveDurationUnit,
      selectedQuoteId: null,
      pricingVersion: plan.pricingVersion || OFFICIAL_PRICING_VERSION,
      selectedPackageAt: startDate.toISOString(),
      approvedBy: actor?.email || 'saas-admin',
      approvedAt: startDate.toISOString(),
      currentPlanId: plan.id,
      subscriptionStatus: subStatus,
      subscriptionStartDate: startDate.toISOString(),
      subscriptionEndDate: endDate.toISOString(),
      gracePeriodDays,
      userLimitOverride: input.userLimitOverride ?? null,
      storageLimitMbOverride: input.storageLimitMbOverride ?? null,
      enabledModulesOverride: Array.isArray(input.enabledModulesOverride) && input.enabledModulesOverride.length > 0
        ? input.enabledModulesOverride
        : null,
      enabledMenuPermissionsOverride: Array.isArray(input.enabledMenuPermissionsOverride)
        ? normalizeMenuPermissions(input.enabledMenuPermissionsOverride, null, [...ALL_ERP_MODULES])
        : null,
      storageUsedBytes: 0,
      lastActivityAt: nowIso(),
      expiryNotifiedAt: null,
      notes: input.notes || null,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    const pricing = computeSubscriptionPricing(resolvedBasePrice);
    const planPrice = pricing.subtotal;
    const gstRate = pricing.gstRate;
    const gstAmount = pricing.gstAmount;
    const totalAmount = pricing.totalAmount;
    const markPaid = Boolean(input.markPaid) || totalAmount === 0;

    const subId = `tsub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invId = `sinv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invNumber = `SU-INV-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const invoiceStatus = totalAmount === 0 ? 'PAID' : (markPaid ? 'PAID' : 'UNPAID');

    const invoice = {
      id: invId,
      invoiceNumber: invNumber,
      tenantId,
      subscriptionId: subId,
      planName: plan.name,
      billingCycle: effectiveBillingCycle,
      subtotal: planPrice,
      gstRate,
      gstAmount,
      totalAmount,
      paidAmount: markPaid ? totalAmount : 0,
      currency: plan.currency,
      status: invoiceStatus,
      issuedAt: startDate.toISOString(),
      dueDate: addDaysIso(startDate, 7),
      paidAt: markPaid ? startDate.toISOString() : null,
      notes: `Initial ${plan.name} (${effectiveBillingCycle}, ${durationLabel}) subscription for ${companyName}`
    };

    const subscriptionRow = {
      id: subId,
      tenantId,
      planId: plan.id,
      planName: plan.name,
      billingCycle: effectiveBillingCycle,
      actionType: 'NEW',
      amount: totalAmount,
      currency: plan.currency,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      gracePeriodDays,
      maxUsers: tenant.userLimitOverride ?? plan.maxUsers,
      maxStorageMb: tenant.storageLimitMbOverride ?? plan.maxStorageMb,
      enabledModules: tenant.enabledModulesOverride ?? plan.enabledModules,
      enabledMenuPermissions: tenant.enabledMenuPermissionsOverride ?? plan.enabledMenuPermissions,
      status: 'ACTIVE',
      createdBy: actor?.email || 'saas-admin',
      notes: input.notes || 'Initial provisioning',
      createdAt: nowIso()
    };

    const conn = await pool.getConnection();
    let txStarted = false;
    try {
      await conn.beginTransaction();
      txStarted = true;

      const [existingRows]: any = await conn.query(
        'SELECT `id` FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? LIMIT 1 FOR UPDATE',
        [subdomain]
      );
      if (Array.isArray(existingRows) && existingRows.length > 0) {
        throw Object.assign(new Error(`Tenant URL slug "${subdomain}" is already registered to another tenant.`), { statusCode: 409, code: 'DUPLICATE_TENANT_SLUG' });
      }
      const [existingAliasRows]: any = await conn.query(
        'SELECT `tenant_id` FROM `saas_tenant_slug_aliases` WHERE LOWER(`slug`) = ? LIMIT 1 FOR UPDATE',
        [subdomain]
      ).catch(() => [[]]);
      if (Array.isArray(existingAliasRows) && existingAliasRows.length > 0) {
        throw Object.assign(new Error(`Tenant URL slug "${subdomain}" was previously assigned to another tenant and cannot be reused.`), { statusCode: 409, code: 'DUPLICATE_TENANT_SLUG' });
      }

      await conn.query(
        `INSERT INTO \`saas_tenants\`
         (\`id\`, \`tenant_code\`, \`company_name\`, \`subdomain\`, \`owner_name\`, \`owner_email\`, \`owner_phone\`, \`address\`, \`city\`, \`state\`, \`gst_number\`, \`logo_url\`, \`status\`, \`current_plan_id\`, \`selected_plan_id\`, \`selected_billing_cycle\`, \`selected_duration_count\`, \`selected_duration_unit\`, \`pricing_version\`, \`subscription_status\`, \`subscription_start_date\`, \`subscription_end_date\`, \`grace_period_days\`, \`user_limit_override\`, \`storage_limit_mb_override\`, \`enabled_modules_override_json\`, \`last_activity_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [
          tenant.id, tenant.tenantCode, tenant.companyName, tenant.subdomain, tenant.ownerName,
          tenant.ownerEmail, tenant.ownerPhone, tenant.address, tenant.city, tenant.state,
          tenant.gstNumber, tenant.logoUrl, tenant.currentPlanId, tenant.selectedPlanId,
          effectiveBillingCycle, effectiveDurationCount, effectiveDurationUnit, tenant.pricingVersion, tenant.subscriptionStatus,
          toMysqlDatetime(tenant.subscriptionStartDate), toMysqlDatetime(tenant.subscriptionEndDate),
          tenant.gracePeriodDays, tenant.userLimitOverride, tenant.storageLimitMbOverride,
          tenant.enabledModulesOverride ? JSON.stringify(tenant.enabledModulesOverride) : null,
          tenant.notes
        ]
      );

      await conn.query(
        `INSERT INTO \`saas_tenant_slug_aliases\` (\`slug\`, \`tenant_id\`, \`is_primary\`, \`created_by\`)
         VALUES (?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE \`is_primary\` = 1`,
        [tenant.subdomain, tenant.id, actor?.email || 'saas-admin']
      ).catch(() => {});

      await conn.query(
        `INSERT INTO \`saas_tenant_subscriptions\`
         (\`id\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`, \`billing_cycle\`, \`action_type\`, \`amount\`, \`currency\`, \`start_date\`, \`end_date\`, \`grace_period_days\`, \`max_users\`, \`max_storage_mb\`, \`enabled_modules_json\`, \`enabled_menu_permissions_json\`, \`status\`, \`created_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        [
          subId, tenantId, plan.id, plan.name, effectiveBillingCycle, totalAmount, plan.currency,
          toMysqlDatetime(subscriptionRow.startDate), toMysqlDatetime(subscriptionRow.endDate),
          gracePeriodDays, subscriptionRow.maxUsers, subscriptionRow.maxStorageMb,
          JSON.stringify(subscriptionRow.enabledModules), JSON.stringify(subscriptionRow.enabledMenuPermissions),
          subscriptionRow.createdBy, subscriptionRow.notes
        ]
      );

      await conn.query(
        `INSERT INTO \`saas_subscription_invoices\`
         (\`id\`, \`invoice_number\`, \`tenant_id\`, \`subscription_id\`, \`plan_name\`, \`billing_cycle\`, \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`, \`paid_amount\`, \`currency\`, \`status\`, \`issued_at\`, \`due_date\`, \`paid_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invId, invNumber, tenantId, subId, plan.name, effectiveBillingCycle, planPrice, gstRate, gstAmount,
          totalAmount, invoice.paidAmount, plan.currency, invoiceStatus,
          toMysqlDatetime(invoice.issuedAt), toMysqlDatetime(invoice.dueDate),
          invoice.paidAt ? toMysqlDatetime(invoice.paidAt) : null, invoice.notes
        ]
      );

      if (markPaid && totalAmount > 0) {
        await this.recordInvoicePayment({
          invoiceId: invId,
          amount: totalAmount,
          paymentMode: input.paymentMode || 'UPI',
          transactionRef: input.transactionRef || `TXN-${Date.now()}`,
          notes: 'Initial subscription payment'
        }, actor, conn);
      }

      // Provision isolated ERP workspace in MySQL under tenantId inside same transaction
      await this.provisionMysqlTenantWorkspace(conn, tenant, adminPassword);

      await conn.commit();
      txStarted = false;
    } catch (err) {
      if (txStarted) {
        await conn.rollback().catch(() => {});
      }
      throw err;
    } finally {
      conn.release();
    }

    // Run DDL accounting schema verification outside transaction so MySQL doesn't implicitly commit early
    const scopedPool = wrapPoolWithTenantIsolation(pool);
    await runWithTenantContext({ tenantId: tenant.id, subdomain: tenant.subdomain, portalMode: 'TENANT' }, async () => {
      await accountingService.ensureAccountingSchema(scopedPool).catch(() => {});
    });

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || `system@${this.getMainDomain()}`,
      tenantId: tenant.id,
      action: 'TENANT_CREATED',
      resource: 'saas_tenants',
      details: { subdomain: tenant.subdomain, tenantUrl: `https://${this.getMainDomain()}/${tenant.subdomain}`, planId: plan.id, companyName: tenant.companyName }
    });

    await this.createSaasNotification({
      tenantId: tenant.id,
      type: 'TENANT_ONBOARDED',
      severity: 'INFO',
      title: `New Tenant Provisioned: ${tenant.companyName}`,
      message: `Workspace https://${this.getMainDomain()}/${tenant.subdomain} provisioned on ${plan.name}.`
    });

    return {
      tenant,
      subscription: this.evaluateSubscription(tenant, plan),
      invoice
    };
  }

  private async provisionMysqlTenantWorkspace(
    db: mysql.Pool | mysql.PoolConnection,
    tenant: TenantRecord,
    adminPassword: string
  ): Promise<void> {
    await runWithTenantContext({ tenantId: tenant.id, subdomain: tenant.subdomain, portalMode: 'TENANT' }, async () => {
      const initialSettings = {
        companyName: tenant.companyName,
        companyAddress: tenant.address || '',
        companyPhone: tenant.ownerPhone || '',
        companyEmail: tenant.ownerEmail,
        companyGst: tenant.gstNumber || '',
        logoUrl: tenant.logoUrl || '',
        currencySymbol: '₹',
        taxRatePercent: 18,
        tallyCompany: `${tenant.companyName} 2026-27`
      };
      await db.query(
        `INSERT INTO \`solar_system_settings\` (\`tenant_id\`, \`setting_key\`, \`setting_value\`)
         VALUES (?, 'global_settings', ?)
         ON DUPLICATE KEY UPDATE \`setting_value\` = VALUES(\`setting_value\`)`,
        [tenant.id, JSON.stringify(initialSettings)]
      );

      await db.query(
        `INSERT IGNORE INTO \`solar_acl_config\` (\`tenant_id\`, \`id\`, \`config_json\`) VALUES (?, 'default', ?)`,
        [tenant.id, JSON.stringify(DEFAULT_SYSTEM_ACL_CONFIG)]
      );

      const userId = `usr-admin-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const empCode = `EMP-ADM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const hashedPassword = await authService.hashPassword(adminPassword);

      await db.query(
        `INSERT INTO \`solar_users\` (\`tenant_id\`, \`id\`, \`name\`, \`email\`, \`password\`, \`role\`, \`phone\`, \`department\`, \`designation\`, \`employee_id\`, \`is_field_worker\`, \`status\`)
         VALUES (?, ?, ?, ?, ?, 'Admin', ?, 'Administration', 'Tenant Administrator', ?, 0, 'ACTIVE')`,
        [tenant.id, userId, tenant.ownerName, tenant.ownerEmail, hashedPassword, tenant.ownerPhone || '', empCode]
      );

      await db.query(
        `INSERT INTO \`solar_employee\` (\`tenant_id\`, \`id\`, \`employee_code\`, \`name\`, \`email\`, \`phone\`, \`department\`, \`designation\`, \`system_role\`, \`assigned_role\`, \`login_enabled\`, \`auth_uid\`, \`account_status\`, \`status\`)
         VALUES (?, ?, ?, ?, ?, ?, 'Administration', 'Tenant Administrator', 'Admin', 'Admin', 1, ?, 'ACTIVE', 'ACTIVE')`,
        [tenant.id, userId, empCode, tenant.ownerName, tenant.ownerEmail, tenant.ownerPhone || '', userId]
      ).catch((empErr: any) => {
        console.warn('[Tenant Provisioning] Notice inserting admin into solar_employee:', empErr?.code || 'ERR', empErr?.sqlMessage || empErr?.message || empErr);
      });

      await authService.setCredential(db as any, {
        tenantId: tenant.id,
        userId,
        email: tenant.ownerEmail,
        password: hashedPassword,
        role: 'Admin',
        accountType: 'ADMIN',
        linkedEntityId: userId,
        status: 'ACTIVE'
      });
    });
  }

  public async changeTenantSlug(
    tenantId: string,
    rawNewSlug: string,
    actor?: SaasOwnerRecord | null
  ): Promise<{ tenant: TenantRecord; previousSlug: string; newSlug: string }> {
    const pool = await this.tryGetRawPool();
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    const newSlug = String(rawNewSlug || '').trim().toLowerCase();
    if (!SUBDOMAIN_REGEX.test(newSlug) || RESERVED_SUBDOMAINS.has(newSlug)) {
      throw Object.assign(
        new Error('Tenant URL slug must be 3–50 lowercase letters, numbers, or hyphens and cannot match a reserved platform route.'),
        { statusCode: 400, code: 'INVALID_TENANT_SLUG' }
      );
    }

    const previousSlug = existing.subdomain;
    if (newSlug === previousSlug) {
      return { tenant: existing, previousSlug, newSlug };
    }

    const conn = await pool.getConnection();
    let txStarted = false;
    try {
      await conn.beginTransaction();
      txStarted = true;

      const [tConflict]: any = await conn.query(
        'SELECT `id` FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? AND `id` <> ? LIMIT 1 FOR UPDATE',
        [newSlug, existing.id]
      );
      if (Array.isArray(tConflict) && tConflict.length > 0) {
        throw Object.assign(new Error(`Tenant URL slug "/${newSlug}" is already assigned to another workspace.`), {
          statusCode: 409,
          code: 'DUPLICATE_TENANT_SLUG'
        });
      }

      const [aConflict]: any = await conn.query(
        'SELECT `tenant_id` FROM `saas_tenant_slug_aliases` WHERE LOWER(`slug`) = ? AND `tenant_id` <> ? LIMIT 1 FOR UPDATE',
        [newSlug, existing.id]
      ).catch(() => [[]]);
      if (Array.isArray(aConflict) && aConflict.length > 0) {
        throw Object.assign(new Error(`Tenant URL slug "/${newSlug}" is reserved by another workspace's URL history.`), {
          statusCode: 409,
          code: 'DUPLICATE_TENANT_SLUG'
        });
      }

      await conn.query(
        'UPDATE `saas_tenants` SET `subdomain` = ? WHERE `id` = ?',
        [newSlug, existing.id]
      );

      try {
        await conn.query('UPDATE `saas_tenant_slug_aliases` SET `is_primary` = 0 WHERE `tenant_id` = ?', [existing.id]);
        await conn.query(
          'INSERT IGNORE INTO `saas_tenant_slug_aliases` (`slug`, `tenant_id`, `is_primary`, `created_by`) VALUES (?, ?, 0, ?)',
          [previousSlug, existing.id, actor?.email || 'saas-admin']
        );
        await conn.query(
          `INSERT INTO \`saas_tenant_slug_aliases\` (\`slug\`, \`tenant_id\`, \`is_primary\`, \`created_by\`)
           VALUES (?, ?, 1, ?)
           ON DUPLICATE KEY UPDATE \`tenant_id\` = VALUES(\`tenant_id\`), \`is_primary\` = 1`,
          [newSlug, existing.id, actor?.email || 'saas-admin']
        );
      } catch {}

      await conn.commit();
      txStarted = false;
    } catch (err) {
      if (txStarted) await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }

    const updatedTenant = (await this.getTenantBySubdomainOrId(existing.id)) || { ...existing, subdomain: newSlug, updatedAt: nowIso() };
    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || `system@${this.getMainDomain()}`,
      tenantId: existing.id,
      action: 'TENANT_SLUG_CHANGED',
      resource: 'saas_tenants',
      details: { previousSlug, newSlug, canonicalUrl: `https://${this.getMainDomain()}/${newSlug}` }
    }).catch(() => {});

    return { tenant: updatedTenant, previousSlug, newSlug };
  }

  public async updateTenant(
    tenantId: string,
    updates: Partial<TenantRecord> & { confirmSlugChange?: boolean },
    actor?: SaasOwnerRecord | null
  ): Promise<TenantRecord> {
    const pool = await this.tryGetRawPool();
    let existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    let nextSubdomain = existing.subdomain;
    if (updates.subdomain && updates.subdomain.trim().toLowerCase() !== existing.subdomain) {
      if (updates.confirmSlugChange !== true) {
        throw Object.assign(
          new Error('Tenant URL slug is immutable by default. Confirm controlled slug change to rename a workspace URL safely.'),
          { statusCode: 400, code: 'SLUG_IMMUTABLE' }
        );
      }
      const renamed = await this.changeTenantSlug(existing.id, updates.subdomain, actor);
      existing = renamed.tenant;
      nextSubdomain = renamed.newSlug;
    }

    const updated: TenantRecord = {
      ...existing,
      companyName: updates.companyName !== undefined ? String(updates.companyName).trim() : existing.companyName,
      subdomain: nextSubdomain,
      customDomain: updates.customDomain !== undefined ? (updates.customDomain ? String(updates.customDomain).trim().toLowerCase() : null) : existing.customDomain,
      ownerName: updates.ownerName !== undefined ? String(updates.ownerName).trim() : existing.ownerName,
      ownerEmail: updates.ownerEmail !== undefined ? String(updates.ownerEmail).trim().toLowerCase() : existing.ownerEmail,
      ownerPhone: updates.ownerPhone !== undefined ? String(updates.ownerPhone).trim() : existing.ownerPhone,
      address: updates.address !== undefined ? String(updates.address) : existing.address,
      city: updates.city !== undefined ? String(updates.city) : existing.city,
      state: updates.state !== undefined ? String(updates.state) : existing.state,
      gstNumber: updates.gstNumber !== undefined ? String(updates.gstNumber) : existing.gstNumber,
      logoUrl: updates.logoUrl !== undefined ? String(updates.logoUrl || '').trim() : existing.logoUrl,
      gracePeriodDays: updates.gracePeriodDays !== undefined ? Math.max(0, Number(updates.gracePeriodDays)) : existing.gracePeriodDays,
      userLimitOverride: updates.userLimitOverride !== undefined ? updates.userLimitOverride : existing.userLimitOverride,
      storageLimitMbOverride: updates.storageLimitMbOverride !== undefined ? updates.storageLimitMbOverride : existing.storageLimitMbOverride,
      activeProjectLimitOverride: updates.activeProjectLimitOverride !== undefined ? updates.activeProjectLimitOverride : existing.activeProjectLimitOverride,
      leadLimitOverride: updates.leadLimitOverride !== undefined ? updates.leadLimitOverride : existing.leadLimitOverride,
      warehouseLimitOverride: updates.warehouseLimitOverride !== undefined ? updates.warehouseLimitOverride : existing.warehouseLimitOverride,
      branchLimitOverride: updates.branchLimitOverride !== undefined ? updates.branchLimitOverride : existing.branchLimitOverride,
      enabledModulesOverride: updates.enabledModulesOverride !== undefined ? updates.enabledModulesOverride : existing.enabledModulesOverride,
      enabledMenuPermissionsOverride: updates.enabledMenuPermissionsOverride !== undefined
        ? (Array.isArray(updates.enabledMenuPermissionsOverride)
            ? normalizeMenuPermissions(updates.enabledMenuPermissionsOverride, null, [...ALL_ERP_MODULES])
            : null)
        : existing.enabledMenuPermissionsOverride,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      updatedAt: nowIso()
    };

    await pool.query(
      `UPDATE \`saas_tenants\`
       SET \`company_name\` = ?, \`subdomain\` = ?, \`custom_domain\` = ?, \`owner_name\` = ?, \`owner_email\` = ?, \`owner_phone\` = ?,
           \`address\` = ?, \`city\` = ?, \`state\` = ?, \`gst_number\` = ?, \`logo_url\` = ?, \`grace_period_days\` = ?,
           \`user_limit_override\` = ?, \`storage_limit_mb_override\` = ?, \`active_project_limit_override\` = ?,
           \`lead_limit_override\` = ?, \`warehouse_limit_override\` = ?, \`branch_limit_override\` = ?, \`enabled_modules_override_json\` = ?, \`enabled_menu_permissions_override_json\` = ?, \`notes\` = ?
       WHERE \`id\` = ?`,
      [
        updated.companyName, updated.subdomain, updated.customDomain, updated.ownerName, updated.ownerEmail, updated.ownerPhone,
        updated.address, updated.city, updated.state, updated.gstNumber, updated.logoUrl, updated.gracePeriodDays,
        updated.userLimitOverride, updated.storageLimitMbOverride, updated.activeProjectLimitOverride,
        updated.leadLimitOverride, updated.warehouseLimitOverride, updated.branchLimitOverride,
        updated.enabledModulesOverride ? JSON.stringify(updated.enabledModulesOverride) : null,
        updated.enabledMenuPermissionsOverride ? JSON.stringify(updated.enabledMenuPermissionsOverride) : null,
        updated.notes, updated.id
      ]
    );
    try {
      const [sRows]: any = await pool.query(
        `SELECT \`setting_value\` FROM \`solar_system_settings\` WHERE \`tenant_id\` = ? AND \`setting_key\` = 'global_settings' LIMIT 1`,
        [updated.id]
      );
      let curSettings: Record<string, any> = {};
      if (Array.isArray(sRows) && sRows.length > 0 && sRows[0].setting_value) {
        try {
          curSettings = JSON.parse(sRows[0].setting_value) || {};
        } catch {}
      }
      const nextSettings = {
        ...curSettings,
        companyName: updated.companyName,
        companyEmail: updated.ownerEmail,
        companyPhone: updated.ownerPhone,
        companyAddress: updated.address,
        companyGst: updated.gstNumber,
        logoUrl: updated.logoUrl
      };
      await pool.query(
        `INSERT INTO \`solar_system_settings\` (\`tenant_id\`, \`setting_key\`, \`setting_value\`)
         VALUES (?, 'global_settings', ?)
         ON DUPLICATE KEY UPDATE \`setting_value\` = VALUES(\`setting_value\`)`,
        [updated.id, JSON.stringify(nextSettings)]
      );
    } catch {}

    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        tenantId: updated.id,
        action: 'TENANT_UPDATED',
        resource: 'saas_tenants',
        details: { companyName: updated.companyName, subdomain: updated.subdomain }
      });
    }
    return updated;
  }

  public async updateTenantStatus(
    tenantId: string,
    status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED',
    reason?: string,
    actor?: SaasOwnerRecord | null
  ): Promise<TenantRecord> {
    const pool = await this.tryGetRawPool();
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    if (
      status === 'ACTIVE' &&
      existing.onboardingStatus &&
      existing.onboardingStatus !== 'APPROVED'
    ) {
      throw Object.assign(
        new Error(
          `Cannot directly activate an organization in "${existing.onboardingStatus}" status. Verify payment and use the Approve Organization action instead.`
        ),
        { statusCode: 400, code: 'APPROVAL_REQUIRED' }
      );
    }

    const nextSubStatus = status === 'SUSPENDED'
      ? 'SUSPENDED'
      : (status === 'ACTIVE' && existing.subscriptionStatus === 'SUSPENDED' ? 'ACTIVE' : existing.subscriptionStatus);

    const updated: TenantRecord = {
      ...existing,
      status,
      subscriptionStatus: nextSubStatus,
      suspensionReason: status === 'ACTIVE' ? null : (reason || existing.suspensionReason || 'Administrative action'),
      updatedAt: nowIso()
    };

    await pool.query(
      'UPDATE `saas_tenants` SET `status` = ?, `subscription_status` = ?, `suspension_reason` = ? WHERE `id` = ?',
      [updated.status, updated.subscriptionStatus, updated.suspensionReason, updated.id]
    );

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || `system@${this.getMainDomain()}`,
      tenantId: updated.id,
      action: `TENANT_${status}`,
      resource: 'saas_tenants',
      details: { status, reason: updated.suspensionReason || null }
    });

    return updated;
  }

  // ==========================================================
  // SUBSCRIPTION CHANGES (RENEW, UPGRADE, DOWNGRADE, CANCEL)
  // ==========================================================
  public async changeTenantSubscription(
    tenantId: string,
    params: {
      planId: string;
      billingCycle?: 'MONTHLY' | 'YEARLY' | 'ANNUAL' | 'CUSTOM';
      durationCount?: number;
      actionType?: 'RENEWAL' | 'UPGRADE' | 'DOWNGRADE' | 'CUSTOM' | 'CUSTOM_OVERRIDE';
      customDurationDays?: number;
      customPrice?: number;
      gracePeriodDays?: number;
      userLimitOverride?: number | null;
      storageLimitMbOverride?: number | null;
      activeProjectLimitOverride?: number | null;
      leadLimitOverride?: number | null;
      warehouseLimitOverride?: number | null;
      branchLimitOverride?: number | null;
      enabledModulesOverride?: string[] | null;
      enabledMenuPermissionsOverride?: string[] | null;
      markPaid?: boolean;
      paymentMode?: string;
      transactionRef?: string;
      notes?: string;
    },
    actor?: SaasOwnerRecord | null
  ): Promise<{ tenant: TenantRecord; subscription: EffectiveSubscriptionInfo; invoice: any }> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    const plans = await this.listPlans();
    const plan = plans.find((p) => p.id === params.planId);
    if (!plan) throw Object.assign(new Error('Target subscription plan not found.'), { statusCode: 404 });

    const effectiveBillingCycle: BillingCycle = plan.isCustom
      ? 'CUSTOM'
      : (params.billingCycle
          ? normalizeSelectableBillingCycle(params.billingCycle)
          : (tenant.selectedBillingCycle && (tenant.selectedBillingCycle === 'YEARLY' || tenant.selectedBillingCycle === 'MONTHLY')
              ? (tenant.selectedBillingCycle as BillingCycle)
              : (plan.billingCycle === 'ANNUAL' ? 'YEARLY' : plan.billingCycle)));

    const actionType = params.actionType || (plan.id === tenant.currentPlanId ? 'RENEWAL' : 'UPGRADE');
    const now = new Date();
    const currentEnd = new Date(tenant.subscriptionEndDate);
    const startBase = actionType === 'RENEWAL' && currentEnd.getTime() > now.getTime() ? currentEnd : now;
    const hasCustomDuration = Boolean(params.customDurationDays && Number(params.customDurationDays) > 0);
    const durationValidation = !plan.isCustom && !hasCustomDuration
      ? validateDurationCount(effectiveBillingCycle, params.durationCount)
      : { valid: true, count: 1, unit: (plan.isCustom || hasCustomDuration ? 'DAYS' : getDefaultDurationUnit(effectiveBillingCycle)) as DurationUnit };
    if (!durationValidation.valid) {
      throw Object.assign(new Error(durationValidation.error || 'Invalid subscription duration.'), {
        statusCode: 400,
        code: 'INVALID_DURATION'
      });
    }
    const effectiveDurationCount = durationValidation.count;
    const effectiveDurationUnit: DurationUnit = hasCustomDuration ? 'DAYS' : durationValidation.unit;
    const durationLabel = formatDurationLabel(
      effectiveDurationCount,
      effectiveDurationUnit,
      hasCustomDuration ? Number(params.customDurationDays) : plan.durationDays
    );
    const nextEnd = hasCustomDuration
      ? new Date(startBase.getTime() + Math.max(1, Number(params.customDurationDays)) * 86400 * 1000)
      : addBillingPeriod(startBase, effectiveBillingCycle, plan.durationDays, effectiveDurationCount);
    const durationDays = hasCustomDuration
      ? Math.max(1, Number(params.customDurationDays))
      : Math.max(1, Math.round((nextEnd.getTime() - startBase.getTime()) / 86400000));
    const nextStart = actionType === 'RENEWAL' ? tenant.subscriptionStartDate : now.toISOString();
    const nextGrace = params.gracePeriodDays !== undefined ? Math.max(0, Number(params.gracePeriodDays)) : plan.gracePeriodDays;

    const resolvedBasePrice = (() => {
      if (params.customPrice !== undefined && params.customPrice !== null && String(params.customPrice) !== '') {
        return Math.max(0, Number(params.customPrice));
      }
      if (plan.isCustom) {
        throw Object.assign(
          new Error('Custom Enterprise renewals require an explicitly agreed price configured by Super Admin.'),
          { statusCode: 400, code: 'CUSTOM_PRICE_REQUIRED' }
        );
      }
      const catalogPrice = resolvePlanBasePrice(plan, effectiveBillingCycle);
      if (catalogPrice !== null) {
        return Number((catalogPrice * (hasCustomDuration ? 1 : effectiveDurationCount)).toFixed(2));
      }
      return Math.max(0, Number((Number(plan.price || 0) * (hasCustomDuration ? 1 : effectiveDurationCount)).toFixed(2)));
    })();

    const pricing = computeSubscriptionPricing(resolvedBasePrice);
    const basePrice = pricing.subtotal;
    const gstRate = pricing.gstRate;
    const gstAmount = pricing.gstAmount;
    const totalAmount = pricing.totalAmount;
    const markPaid = Boolean(params.markPaid) || totalAmount === 0;

    const updatedTenant: TenantRecord = {
      ...tenant,
      status: 'ACTIVE',
      suspensionReason: null,
      currentPlanId: plan.id,
      selectedPlanId: plan.id,
      selectedBillingCycle: effectiveBillingCycle,
      selectedDurationCount: effectiveDurationCount,
      selectedDurationUnit: effectiveDurationUnit,
      pricingVersion: plan.pricingVersion || OFFICIAL_PRICING_VERSION,
      subscriptionStatus: plan.billingCycle === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
      subscriptionStartDate: nextStart,
      subscriptionEndDate: nextEnd.toISOString(),
      gracePeriodDays: nextGrace,
      userLimitOverride: params.userLimitOverride !== undefined
        ? params.userLimitOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.userLimitOverride : null),
      storageLimitMbOverride: params.storageLimitMbOverride !== undefined
        ? params.storageLimitMbOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.storageLimitMbOverride : null),
      activeProjectLimitOverride: params.activeProjectLimitOverride !== undefined
        ? params.activeProjectLimitOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.activeProjectLimitOverride : null),
      leadLimitOverride: params.leadLimitOverride !== undefined
        ? params.leadLimitOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.leadLimitOverride : null),
      warehouseLimitOverride: params.warehouseLimitOverride !== undefined
        ? params.warehouseLimitOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.warehouseLimitOverride : null),
      branchLimitOverride: params.branchLimitOverride !== undefined
        ? params.branchLimitOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.branchLimitOverride : null),
      enabledModulesOverride: params.enabledModulesOverride !== undefined
        ? params.enabledModulesOverride
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.enabledModulesOverride : null),
      enabledMenuPermissionsOverride: params.enabledMenuPermissionsOverride !== undefined
        ? (Array.isArray(params.enabledMenuPermissionsOverride)
            ? normalizeMenuPermissions(params.enabledMenuPermissionsOverride, null, [...ALL_ERP_MODULES])
            : null)
        : (actionType === 'RENEWAL' && tenant.currentPlanId === plan.id ? tenant.enabledMenuPermissionsOverride : null),
      updatedAt: nowIso()
    };

    const subId = `tsub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invId = `sinv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invNumber = `SU-INV-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    const invoice = {
      id: invId,
      invoiceNumber: invNumber,
      tenantId: tenant.id,
      subscriptionId: subId,
      planName: plan.name,
      billingCycle: effectiveBillingCycle,
      subtotal: basePrice,
      gstRate,
      gstAmount,
      totalAmount,
      paidAmount: markPaid ? totalAmount : 0,
      currency: plan.currency,
      status: totalAmount === 0 || markPaid ? 'PAID' : 'UNPAID',
      issuedAt: now.toISOString(),
      dueDate: addDaysIso(now, 7),
      paidAt: markPaid ? now.toISOString() : null,
      notes: params.notes || `${actionType} to ${plan.name} (${effectiveBillingCycle}, ${durationLabel})`
    };

    const subRecord = {
      id: subId,
      tenantId: tenant.id,
      planId: plan.id,
      planName: plan.name,
      billingCycle: effectiveBillingCycle,
      actionType,
      amount: totalAmount,
      currency: plan.currency,
      startDate: nextStart,
      endDate: nextEnd.toISOString(),
      gracePeriodDays: nextGrace,
      maxUsers: updatedTenant.userLimitOverride ?? plan.maxUsers,
      maxStorageMb: updatedTenant.storageLimitMbOverride ?? plan.maxStorageMb,
      enabledModules: updatedTenant.enabledModulesOverride ?? plan.enabledModules,
      enabledMenuPermissions: updatedTenant.enabledMenuPermissionsOverride ?? plan.enabledMenuPermissions,
      status: 'ACTIVE',
      createdBy: actor?.email || 'saas-admin',
      notes: params.notes || `${actionType} applied (${effectiveBillingCycle})`,
      createdAt: nowIso()
    };

    const conn = await pool.getConnection();
    let txStarted = false;
    try {
      await conn.beginTransaction();
      txStarted = true;

      await conn.query(
        `UPDATE \`saas_tenants\`
         SET \`status\` = 'ACTIVE', \`suspension_reason\` = NULL, \`current_plan_id\` = ?, \`selected_plan_id\` = ?,
             \`selected_billing_cycle\` = ?, \`selected_duration_count\` = ?, \`selected_duration_unit\` = ?,
             \`pricing_version\` = ?, \`subscription_status\` = ?,
             \`subscription_start_date\` = ?, \`subscription_end_date\` = ?, \`grace_period_days\` = ?,
             \`user_limit_override\` = ?, \`storage_limit_mb_override\` = ?, \`active_project_limit_override\` = ?,
             \`lead_limit_override\` = ?, \`warehouse_limit_override\` = ?, \`branch_limit_override\` = ?, \`enabled_modules_override_json\` = ?, \`enabled_menu_permissions_override_json\` = ?
         WHERE \`id\` = ?`,
        [
          updatedTenant.currentPlanId, updatedTenant.selectedPlanId,
          effectiveBillingCycle, effectiveDurationCount, effectiveDurationUnit,
          updatedTenant.pricingVersion, updatedTenant.subscriptionStatus,
          toMysqlDatetime(updatedTenant.subscriptionStartDate), toMysqlDatetime(updatedTenant.subscriptionEndDate),
          updatedTenant.gracePeriodDays, updatedTenant.userLimitOverride, updatedTenant.storageLimitMbOverride,
          updatedTenant.activeProjectLimitOverride, updatedTenant.leadLimitOverride, updatedTenant.warehouseLimitOverride, updatedTenant.branchLimitOverride,
          updatedTenant.enabledModulesOverride ? JSON.stringify(updatedTenant.enabledModulesOverride) : null,
          updatedTenant.enabledMenuPermissionsOverride ? JSON.stringify(updatedTenant.enabledMenuPermissionsOverride) : null,
          updatedTenant.id
        ]
      );
      await conn.query(
        `INSERT INTO \`saas_tenant_subscriptions\`
         (\`id\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`, \`billing_cycle\`, \`action_type\`, \`amount\`, \`currency\`, \`start_date\`, \`end_date\`, \`grace_period_days\`, \`max_users\`, \`max_storage_mb\`, \`enabled_modules_json\`, \`enabled_menu_permissions_json\`, \`status\`, \`created_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        [
          subId, tenant.id, plan.id, plan.name, effectiveBillingCycle, actionType, totalAmount, plan.currency,
          toMysqlDatetime(subRecord.startDate), toMysqlDatetime(subRecord.endDate), nextGrace,
          subRecord.maxUsers, subRecord.maxStorageMb, JSON.stringify(subRecord.enabledModules),
          JSON.stringify(subRecord.enabledMenuPermissions),
          subRecord.createdBy, subRecord.notes
        ]
      );
      await conn.query(
        `INSERT INTO \`saas_subscription_invoices\`
         (\`id\`, \`invoice_number\`, \`tenant_id\`, \`subscription_id\`, \`plan_name\`, \`billing_cycle\`, \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`, \`paid_amount\`, \`currency\`, \`status\`, \`issued_at\`, \`due_date\`, \`paid_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invId, invNumber, tenant.id, subId, plan.name, effectiveBillingCycle, basePrice, gstRate, gstAmount,
          totalAmount, invoice.paidAmount, plan.currency, invoice.status,
          toMysqlDatetime(invoice.issuedAt), toMysqlDatetime(invoice.dueDate),
          invoice.paidAt ? toMysqlDatetime(invoice.paidAt) : null, invoice.notes
        ]
      );
      if (markPaid && totalAmount > 0) {
        await this.recordInvoicePayment({
          invoiceId: invId,
          amount: totalAmount,
          paymentMode: params.paymentMode || 'UPI',
          transactionRef: params.transactionRef || `TXN-${Date.now()}`,
          notes: `${actionType} payment`
        }, actor, conn);
      }

      await conn.commit();
      txStarted = false;
    } catch (err) {
      if (txStarted) {
        await conn.rollback().catch(() => {});
      }
      throw err;
    } finally {
      conn.release();
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || `system@${this.getMainDomain()}`,
      tenantId: tenant.id,
      action: `SUBSCRIPTION_${actionType}`,
      resource: 'saas_tenant_subscriptions',
      details: { planId: plan.id, planName: plan.name, billingCycle: effectiveBillingCycle, durationCount: effectiveDurationCount, durationUnit: effectiveDurationUnit, durationLabel, durationDays, endDate: updatedTenant.subscriptionEndDate, totalAmount }
    });

    return { tenant: updatedTenant, subscription: this.evaluateSubscription(updatedTenant, plan), invoice };
  }

  public async cancelTenantSubscription(tenantId: string, reason?: string, actor?: SaasOwnerRecord | null): Promise<TenantRecord> {
    const pool = await this.tryGetRawPool();
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    const updated: TenantRecord = {
      ...existing,
      subscriptionStatus: 'CANCELLED',
      suspensionReason: reason || 'Subscription cancelled by SaaS Administrator',
      updatedAt: nowIso()
    };

    await pool.query(
      `UPDATE \`saas_tenants\` SET \`subscription_status\` = 'CANCELLED', \`suspension_reason\` = ? WHERE \`id\` = ?`,
      [updated.suspensionReason, updated.id]
    );

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || `system@${this.getMainDomain()}`,
      tenantId: updated.id,
      action: 'SUBSCRIPTION_CANCELLED',
      resource: 'saas_tenants',
      details: { reason: updated.suspensionReason }
    });
    return updated;
  }

  // ==========================================================
  // INVOICES, PAYMENTS, NOTIFICATIONS & DASHBOARD ANALYTICS
  // ==========================================================
  public async listInvoices(tenantId?: string): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    const sql = tenantId
      ? `SELECT i.*, t.company_name, t.subdomain FROM \`saas_subscription_invoices\` i LEFT JOIN \`saas_tenants\` t ON t.id = i.tenant_id WHERE i.tenant_id = ? ORDER BY i.issued_at DESC`
      : `SELECT i.*, t.company_name, t.subdomain FROM \`saas_subscription_invoices\` i LEFT JOIN \`saas_tenants\` t ON t.id = i.tenant_id ORDER BY i.issued_at DESC`;
    const [rows]: any = await pool.query(sql, tenantId ? [tenantId] : []);
    return (rows || []).map((r: any) => ({
      id: r.id,
      invoiceNumber: r.invoice_number,
      tenantId: r.tenant_id,
      companyName: r.company_name || '',
      subdomain: r.subdomain || '',
      subscriptionId: r.subscription_id,
      planName: r.plan_name,
      billingCycle: r.billing_cycle,
      subtotal: Number(r.subtotal || 0),
      gstRate: Number(r.gst_rate || 0),
      gstAmount: Number(r.gst_amount || 0),
      totalAmount: Number(r.total_amount || 0),
      paidAmount: Number(r.paid_amount || 0),
      currency: r.currency || 'INR',
      status: r.status,
      issuedAt: r.issued_at ? new Date(r.issued_at).toISOString() : nowIso(),
      dueDate: r.due_date ? new Date(r.due_date).toISOString() : nowIso(),
      paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
      notes: r.notes || ''
    }));
  }

  public async listPayments(tenantId?: string): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    const sql = tenantId
      ? `SELECT p.*, t.company_name, i.invoice_number FROM \`saas_subscription_payments\` p LEFT JOIN \`saas_tenants\` t ON t.id = p.tenant_id LEFT JOIN \`saas_subscription_invoices\` i ON i.id = p.invoice_id WHERE p.tenant_id = ? ORDER BY p.payment_date DESC`
      : `SELECT p.*, t.company_name, i.invoice_number FROM \`saas_subscription_payments\` p LEFT JOIN \`saas_tenants\` t ON t.id = p.tenant_id LEFT JOIN \`saas_subscription_invoices\` i ON i.id = p.invoice_id ORDER BY p.payment_date DESC`;
    const [rows]: any = await pool.query(sql, tenantId ? [tenantId] : []);
    return (rows || []).map((r: any) => ({
      id: r.id,
      invoiceId: r.invoice_id,
      invoiceNumber: r.invoice_number || '',
      tenantId: r.tenant_id,
      companyName: r.company_name || '',
      amount: Number(r.amount || 0),
      paymentMode: r.payment_mode,
      transactionRef: r.transaction_ref || '',
      paymentDate: r.payment_date ? new Date(r.payment_date).toISOString() : nowIso(),
      recordedBy: r.recorded_by || '',
      notes: r.notes || ''
    }));
  }

  public async recordInvoicePayment(
    input: { invoiceId: string; amount: number; paymentMode?: string; transactionRef?: string; notes?: string },
    actor?: SaasOwnerRecord | null,
    existingConn?: mysql.PoolConnection
  ): Promise<{ invoice: any; payment: any }> {
    const amount = Number(input.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw Object.assign(new Error('Valid positive payment amount is required.'), { statusCode: 400 });
    }
    const activePool = existingConn ? null : await this.tryGetRawPool();
    const conn = existingConn || await activePool!.getConnection();
    const ownTx = !existingConn;
    let txStarted = false;
    let payment: any;
    let tenantIdForInv = '';

    try {
      if (ownTx) {
        await conn.beginTransaction();
        txStarted = true;
      }

      const [invRows]: any = await conn.query(
        'SELECT * FROM `saas_subscription_invoices` WHERE `id` = ? LIMIT 1 FOR UPDATE',
        [input.invoiceId]
      );
      const inv = Array.isArray(invRows) && invRows.length > 0 ? invRows[0] : null;
      if (!inv) {
        throw Object.assign(new Error('SaaS invoice not found.'), { statusCode: 404 });
      }
      tenantIdForInv = inv.tenant_id;

      const paymentId = `spmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      payment = {
        id: paymentId,
        invoiceId: inv.id,
        tenantId: inv.tenant_id,
        amount,
        paymentMode: String(input.paymentMode || 'UPI'),
        transactionRef: String(input.transactionRef || ''),
        paymentDate: nowIso(),
        recordedBy: actor?.email || 'saas-admin',
        notes: String(input.notes || '')
      };

      const nextPaid = Number((Number(inv.paid_amount || 0) + amount).toFixed(2));
      const nextStatus = nextPaid >= Number(inv.total_amount || 0) ? 'PAID' : 'PARTIAL';

      await conn.query(
        `INSERT INTO \`saas_subscription_payments\` (\`id\`, \`invoice_id\`, \`tenant_id\`, \`amount\`, \`payment_mode\`, \`transaction_ref\`, \`payment_date\`, \`recorded_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [payment.id, payment.invoiceId, payment.tenantId, payment.amount, payment.paymentMode, payment.transactionRef, toMysqlDatetime(payment.paymentDate), payment.recordedBy, payment.notes]
      );
      await conn.query(
        `UPDATE \`saas_subscription_invoices\` SET \`paid_amount\` = ?, \`status\` = ?, \`paid_at\` = ? WHERE \`id\` = ?`,
        [nextPaid, nextStatus, nextStatus === 'PAID' ? toMysqlDatetime() : null, inv.id]
      );

      if (ownTx) {
        await conn.commit();
        txStarted = false;
      }
    } catch (err) {
      if (ownTx && txStarted) {
        await conn.rollback().catch(() => {});
      }
      throw err;
    } finally {
      if (ownTx) {
        conn.release();
      }
    }

    if (!existingConn) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor?.id || 'system',
        actorEmail: actor?.email || `system@${this.getMainDomain()}`,
        tenantId: tenantIdForInv,
        action: 'SUBSCRIPTION_PAYMENT_RECORDED',
        resource: 'saas_subscription_payments',
        details: { invoiceId: input.invoiceId, amount, paymentMode: payment.paymentMode }
      });
    }

    if (existingConn) {
      return { invoice: { id: input.invoiceId, tenantId: tenantIdForInv }, payment };
    }
    const updatedInvoices = await this.listInvoices(tenantIdForInv);
    return { invoice: updatedInvoices.find((i) => i.id === input.invoiceId) || { id: input.invoiceId, tenantId: tenantIdForInv }, payment };
  }

  public async getTenantUsageStats(tenantId: string): Promise<{
    usersCount: number;
    employeesCount: number;
    customersCount: number;
    projectsCount: number;
    activeProjectsCount: number;
    leadsCount: number;
    warehousesCount: number;
    branchesCount: number;
    invoicesCount: number;
    storageUsedBytes: number;
    storageUsedMb: number;
  }> {
    const uploadsBase = path.resolve(process.cwd(), 'uploads', 'tenants', tenantId);
    let uploadBytes = 0;
    try {
      if (fs.existsSync(uploadsBase)) {
        const walk = (dir: string) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(p);
            else uploadBytes += fs.statSync(p).size;
          }
        };
        walk(uploadsBase);
      }
    } catch {}

    const pool = await this.tryGetRawPool();

    const countQuery = async (table: string, extraWhere = ''): Promise<number> => {
      try {
        const [rows]: any = await pool.query(
          `SELECT COUNT(*) AS cnt FROM \`${table}\` WHERE \`tenant_id\` = ? ${extraWhere}`,
          [tenantId]
        );
        return Number(rows?.[0]?.cnt || 0);
      } catch (err: any) {
        if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') {
          return 0;
        }
        throw err;
      }
    };

    const countActiveProjects = async (fallbackTotal: number): Promise<number> => {
      try {
        const [rows]: any = await pool.query(
          `SELECT COUNT(*) AS cnt FROM \`solar_projects\`
           WHERE \`tenant_id\` = ? AND UPPER(COALESCE(\`status\`, '')) NOT IN ('COMPLETED', 'CANCELLED', 'CLOSED')`,
          [tenantId]
        );
        return Number(rows?.[0]?.cnt || 0);
      } catch (err: any) {
        if (err?.code === 'ER_NO_SUCH_TABLE') return 0;
        if (err?.code === 'ER_BAD_FIELD_ERROR') return fallbackTotal;
        throw err;
      }
    };

    const [usersCount, employeesCount, customersCount, projectsCount, leadsCount, warehousesCount, branchesCount, invoicesCount] = await Promise.all([
      countQuery('solar_users', "AND UPPER(COALESCE(`status`, 'ACTIVE')) NOT IN ('DISABLED', 'INACTIVE', 'TERMINATED', 'SUSPENDED', 'ARCHIVED', 'DELETED')"),
      countQuery('solar_employee'),
      countQuery('solar_customers'),
      countQuery('solar_projects'),
      countQuery('solar_leads'),
      countQuery('solar_warehouses'),
      countQuery('solar_branches'),
      countQuery('solar_sales_invoices')
    ]);
    const activeProjectsCount = await countActiveProjects(projectsCount);

    const totalRecords = usersCount + employeesCount + customersCount + projectsCount + leadsCount + warehousesCount + invoicesCount;
    const estimatedBytes = uploadBytes + totalRecords * 4096;
    return {
      usersCount,
      employeesCount,
      customersCount,
      projectsCount,
      activeProjectsCount,
      leadsCount,
      warehousesCount,
      branchesCount,
      invoicesCount,
      storageUsedBytes: estimatedBytes,
      storageUsedMb: Number((estimatedBytes / (1024 * 1024)).toFixed(2))
    };
  }

  public async tenantHasUser(tenantId: string, userId?: string, email?: string): Promise<boolean> {
    const cleanId = String(userId || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanId && !cleanEmail) return false;
    const pool = await this.tryGetRawPool();
    const [rows]: any = await pool.query(
      'SELECT `id` FROM `solar_users` WHERE `tenant_id` = ? AND (`id` = ? OR LOWER(`email`) = ?) LIMIT 1',
      [tenantId, cleanId || '__none__', cleanEmail || '__none__']
    );
    return Array.isArray(rows) && rows.length > 0;
  }

  public async runExpiryNotificationScan(): Promise<{ notificationsCreated: number; expiringSoon: number; expired: number }> {
    const pool = await this.tryGetRawPool();
    const tenants = await this.listTenants();
    const existingNotifications = await this.listNotifications();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const seenToday = new Set(
      existingNotifications
        .filter((n) => String(n.createdAt || '').slice(0, 10) === todayPrefix)
        .map((n) => `${n.tenantId}:${n.notificationType}`)
    );

    let notificationsCreated = 0;
    let expiringSoon = 0;
    let expired = 0;

    for (const t of tenants) {
      if (t.status === 'DEACTIVATED') continue;
      if (t.subscription.effectiveStatus === 'EXPIRED' || t.subscription.effectiveStatus === 'GRACE_PERIOD') {
        expired++;
        const notifType = t.subscription.effectiveStatus === 'GRACE_PERIOD' ? 'GRACE_PERIOD_ALERT' : 'SUBSCRIPTION_EXPIRED';
        const dedupKey = `${t.id}:${notifType}`;
        if (!seenToday.has(dedupKey)) {
          await this.createSaasNotification({
            tenantId: t.id,
            type: notifType,
            severity: t.subscription.effectiveStatus === 'EXPIRED' ? 'CRITICAL' : 'WARNING',
            title: t.subscription.effectiveStatus === 'GRACE_PERIOD'
              ? `Grace Period Active: ${t.companyName}`
              : `Subscription Expired: ${t.companyName}`,
            message: t.subscription.effectiveStatus === 'GRACE_PERIOD'
              ? `${t.companyName} (${t.subdomain}) is in grace period (${t.subscription.graceDaysRemaining} day(s) remaining).`
              : `${t.companyName} (${t.subdomain}) subscription expired and ERP access is now suspended pending renewal.`
          });
          seenToday.add(dedupKey);
          notificationsCreated++;
          await pool.query('UPDATE `saas_tenants` SET `expiry_notified_at` = NOW() WHERE `id` = ?', [t.id]).catch(() => {});
        }
      } else if (t.subscription.daysUntilExpiry <= 7 && t.subscription.daysUntilExpiry >= 0) {
        expiringSoon++;
        const dedupKey = `${t.id}:EXPIRY_REMINDER`;
        if (!seenToday.has(dedupKey)) {
          await this.createSaasNotification({
            tenantId: t.id,
            type: 'EXPIRY_REMINDER',
            severity: 'WARNING',
            title: `Renewal Due in ${t.subscription.daysUntilExpiry} Day(s): ${t.companyName}`,
            message: `${t.companyName} (${t.subscription.planName}) renews on ${t.subscriptionEndDate.slice(0, 10)}.`
          });
          seenToday.add(dedupKey);
          notificationsCreated++;
          await pool.query('UPDATE `saas_tenants` SET `expiry_notified_at` = NOW() WHERE `id` = ?', [t.id]).catch(() => {});
        }
      }
    }
    return { notificationsCreated, expiringSoon, expired };
  }

  public async exportTenantBackup(
    tenantId: string,
    actor?: SaasOwnerRecord | null
  ): Promise<Record<string, any>> {
    const pool = await this.tryGetRawPool();
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) {
      throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });
    }

    const tables: Record<string, any[]> = {};
    const tableCounts: Record<string, number> = {};
    let totalRecords = 0;

    for (const tableName of ALL_SOLAR_ERP_TABLES) {
      if (tableName === 'solar_auth_sessions') continue;
      try {
        const [rows]: any = await pool.query(
          `SELECT * FROM \`${tableName}\` WHERE \`tenant_id\` = ?`,
          [tenant.id]
        );
        const list = Array.isArray(rows) ? rows : [];
        tables[tableName] = list;
        tableCounts[tableName] = list.length;
        totalRecords += list.length;
      } catch (err: any) {
        if (err?.code !== 'ER_NO_SUCH_TABLE' && err?.code !== 'ER_BAD_FIELD_ERROR') {
          throw err;
        }
      }
    }

    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        tenantId: tenant.id,
        action: 'TENANT_BACKUP_EXPORTED',
        resource: 'tenant_backups',
        details: { totalRecords, tablesExported: Object.keys(tables).length }
      });
    }

    return {
      format: 'solar-urja-tenant-backup-v1',
      engine: 'mysql',
      exportedAt: nowIso(),
      tenant: {
        id: tenant.id,
        tenantCode: tenant.tenantCode,
        companyName: tenant.companyName,
        subdomain: tenant.subdomain
      },
      tableCounts,
      totalRecords,
      tables
    };
  }

  public async restoreTenantBackup(
    tenantId: string,
    payload: any,
    actor?: SaasOwnerRecord | null
  ): Promise<{ restoredTables: number; totalRecords: number }> {
    const pool = await this.tryGetRawPool();
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) {
      throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });
    }
    if (!payload || payload.format !== 'solar-urja-tenant-backup-v1' || !payload.tables || typeof payload.tables !== 'object') {
      throw Object.assign(new Error('Invalid backup format. Expected solar-urja-tenant-backup-v1 JSON with tables map.'), { statusCode: 400 });
    }

    let restoredTables = 0;
    let totalRecords = 0;
    const allowedSet = new Set(ALL_SOLAR_ERP_TABLES);
    const colRegex = /^[a-zA-Z0-9_]+$/;

    const conn = await pool.getConnection();
    let txStarted = false;
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      await conn.beginTransaction();
      txStarted = true;

      for (const tableName of ALL_SOLAR_ERP_TABLES) {
        if (tableName === 'solar_auth_sessions' || !allowedSet.has(tableName)) continue;
        const rows = payload.tables[tableName];
        if (!Array.isArray(rows)) continue;

        await conn.query(`DELETE FROM \`${tableName}\` WHERE \`tenant_id\` = ?`, [tenant.id]).catch(() => {});
        restoredTables++;

        for (const rawRow of rows) {
          if (!rawRow || typeof rawRow !== 'object') continue;
          const forcedRow: Record<string, any> = { ...rawRow, tenant_id: tenant.id };
          const cols = Object.keys(forcedRow).filter((c) => colRegex.test(c));
          if (cols.length === 0) continue;

          const placeholders = cols.map(() => '?').join(', ');
          const colSql = cols.map((c) => `\`${c}\``).join(', ');
          const vals = cols.map((c) => {
            const v = forcedRow[c];
            if (v === undefined) return null;
            if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
              return toMysqlDatetime(v);
            }
            if (v && typeof v === 'object' && !Buffer.isBuffer(v)) {
              return JSON.stringify(v);
            }
            return v;
          });

          await conn.query(
            `INSERT INTO \`${tableName}\` (${colSql}) VALUES (${placeholders})`,
            vals
          );
          totalRecords++;
        }
      }

      await conn.commit();
      txStarted = false;
    } catch (err) {
      if (txStarted) {
        await conn.rollback().catch(() => {});
      }
      throw err;
    } finally {
      await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
      conn.release();
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || `system@${this.getMainDomain()}`,
      tenantId: tenant.id,
      action: 'TENANT_BACKUP_RESTORED',
      resource: 'tenant_backups',
      details: { restoredTables, totalRecords }
    });

    return { restoredTables, totalRecords };
  }

  public async getDashboardSummary(): Promise<any> {
    const [tenants, plans, invoices, payments, notifications, tickets] = await Promise.all([
      this.listTenants(),
      this.listPlans(),
      this.listInvoices(),
      this.listPayments(),
      this.listNotifications(),
      this.listSupportTickets()
    ]);

    const totalRevenue = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const pendingReceivables = invoices
      .filter((i) => i.status !== 'PAID')
      .reduce((sum, i) => sum + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)), 0);

    let estimatedMrr = 0;
    for (const t of tenants) {
      if (!t.subscription.accessAllowed) continue;
      const plan = plans.find((p) => p.id === t.currentPlanId);
      const billingCycle = t.subscription.billingCycle || plan?.billingCycle || 'MONTHLY';
      let baseForMrr = 0;
      if (plan && !plan.isCustom) {
        baseForMrr = resolvePlanBasePrice(plan, billingCycle) ?? Number(plan.price || 0);
      } else if (t.lastPaymentAmount && t.lastPaymentAmount > 0) {
        baseForMrr = Number((t.lastPaymentAmount / 1.18).toFixed(2));
      }
      if (baseForMrr <= 0) continue;
      estimatedMrr += computeMrrContribution({
        amountPaidOrBase: baseForMrr,
        billingCycle,
        durationDays: plan?.durationDays
      });
    }

    const activeCount = tenants.filter((t) => t.subscription.effectiveStatus === 'ACTIVE').length;
    const trialCount = tenants.filter((t) => t.subscription.effectiveStatus === 'TRIAL').length;
    const graceCount = tenants.filter((t) => t.subscription.effectiveStatus === 'GRACE_PERIOD').length;
    const pendingApprovalCount = tenants.filter((t) =>
      ['PENDING_ADMIN_APPROVAL', 'PAYMENT_VERIFIED'].includes(t.onboardingStatus)
    ).length;
    const onboardingCount = tenants.filter((t) =>
      ['REGISTERED', 'PACKAGE_SELECTED', 'PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(t.onboardingStatus)
    ).length;
    const rejectedCount = tenants.filter((t) => t.onboardingStatus === 'REJECTED' || t.status === 'REJECTED').length;
    const suspendedCount = tenants.filter((t) => ['SUSPENDED', 'DEACTIVATED', 'CANCELLED'].includes(t.subscription.effectiveStatus)).length;
    const expiredCount = tenants.filter((t) => t.subscription.effectiveStatus === 'EXPIRED').length;
    const upcomingRenewals = tenants
      .filter((t) => t.onboardingStatus === 'APPROVED' && t.subscription.daysUntilExpiry <= 15 && t.subscription.daysUntilExpiry >= -7)
      .slice(0, 10);

    return {
      metrics: {
        totalTenants: tenants.length,
        activeTenants: activeCount,
        trialTenants: trialCount,
        gracePeriodTenants: graceCount,
        pendingApprovalTenants: pendingApprovalCount,
        onboardingTenants: onboardingCount,
        rejectedTenants: rejectedCount,
        suspendedTenants: suspendedCount,
        expiredTenants: expiredCount,
        inactiveTenants: suspendedCount + expiredCount,
        totalCollectedRevenue: Number(totalRevenue.toFixed(2)),
        pendingReceivables: Number(pendingReceivables.toFixed(2)),
        estimatedMrr: Number(estimatedMrr.toFixed(2)),
        openSupportTickets: tickets.filter((tk) => tk.status !== 'RESOLVED' && tk.status !== 'CLOSED').length,
        unreadNotifications: notifications.filter((n) => !n.isRead).length
      },
      upcomingRenewals,
      recentInvoices: invoices.slice(0, 8),
      recentNotifications: notifications.slice(0, 10),
      plansCount: plans.length
    };
  }

  public async appendAuditLog(entry: {
    actorScope: 'SAAS_OWNER' | 'TENANT_USER';
    actorId: string;
    actorEmail: string;
    tenantId?: string | null;
    action: string;
    resource: string;
    details?: any;
    ipAddress?: string;
  }): Promise<void> {
    const id = `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const pool = dbManager.getRawPool();
    if (!pool) {
      return;
    }
    const detailsJson = entry.details ? JSON.stringify(entry.details) : null;
    await pool.query(
      `INSERT INTO \`saas_tenant_audit_logs\` (\`id\`, \`actor_scope\`, \`actor_id\`, \`actor_email\`, \`tenant_id\`, \`action\`, \`resource\`, \`details_json\`, \`ip_address\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, entry.actorScope, entry.actorId, entry.actorEmail, entry.tenantId || null, entry.action, entry.resource, detailsJson, entry.ipAddress || null]
    ).catch(() => {});
  }

  public async listAuditLogs(tenantId?: string, limit = 100): Promise<any[]> {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const pool = await this.tryGetRawPool();
    const sql = tenantId
      ? 'SELECT * FROM `saas_tenant_audit_logs` WHERE `tenant_id` = ? ORDER BY `created_at` DESC LIMIT ?'
      : 'SELECT * FROM `saas_tenant_audit_logs` ORDER BY `created_at` DESC LIMIT ?';
    const [rows]: any = await pool.query(sql, tenantId ? [tenantId, safeLimit] : [safeLimit]);
    return (rows || []).map((r: any) => ({
      id: r.id,
      actorScope: r.actor_scope,
      actorId: r.actor_id,
      actorEmail: r.actor_email,
      tenantId: r.tenant_id,
      action: r.action,
      resource: r.resource,
      details: r.details_json ? (() => { try { return JSON.parse(r.details_json); } catch { return r.details_json; } })() : null,
      ipAddress: r.ip_address,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso()
    }));
  }

  public async createSaasNotification(input: { tenantId: string; type: string; severity?: string; title: string; message: string }): Promise<any> {
    const pool = await this.tryGetRawPool();
    const notif = {
      id: `sntf-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      tenantId: input.tenantId,
      notificationType: input.type,
      severity: input.severity || 'INFO',
      title: input.title,
      message: input.message,
      isRead: false,
      createdAt: nowIso()
    };
    await pool.query(
      'INSERT INTO `saas_notifications` (`id`, `tenant_id`, `notification_type`, `severity`, `title`, `message`, `is_read`) VALUES (?, ?, ?, ?, ?, ?, 0)',
      [notif.id, notif.tenantId, notif.notificationType, notif.severity, notif.title, notif.message]
    ).catch(() => {});
    return notif;
  }

  public async listNotifications(): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    const [rows]: any = await pool.query(
      'SELECT n.*, t.company_name, t.subdomain FROM `saas_notifications` n LEFT JOIN `saas_tenants` t ON t.id = n.tenant_id ORDER BY n.created_at DESC LIMIT 100'
    );
    return (rows || []).map((r: any) => ({
      id: r.id,
      tenantId: r.tenant_id,
      companyName: r.company_name || '',
      subdomain: r.subdomain || '',
      notificationType: r.notification_type,
      severity: r.severity,
      title: r.title,
      message: r.message,
      isRead: r.is_read === 1 || r.is_read === true,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso()
    }));
  }

  public async markNotificationRead(id: string): Promise<void> {
    const pool = await this.tryGetRawPool();
    await pool.query('UPDATE `saas_notifications` SET `is_read` = 1 WHERE `id` = ?', [id]);
  }

  // ==========================================================
  // CENTRALIZED SUPPORT TICKETS (TENANT <-> SAAS OWNER)
  // ==========================================================
  public async listSupportTickets(tenantId?: string): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    const sql = tenantId
      ? 'SELECT * FROM `saas_support_tickets` WHERE `tenant_id` = ? ORDER BY `created_at` DESC'
      : 'SELECT * FROM `saas_support_tickets` ORDER BY `created_at` DESC';
    const [rows]: any = await pool.query(sql, tenantId ? [tenantId] : []);
    return (rows || []).map((r: any) => ({
      id: r.id,
      ticketCode: r.ticket_code,
      tenantId: r.tenant_id,
      companyName: r.company_name,
      raisedByName: r.raised_by_name,
      raisedByEmail: r.raised_by_email,
      subject: r.subject,
      description: r.description,
      category: r.category,
      priority: r.priority,
      status: r.status,
      adminNotes: r.admin_notes || '',
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso(),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso()
    }));
  }

  public async createSupportTicket(input: {
    tenantId: string;
    raisedByName: string;
    raisedByEmail: string;
    subject: string;
    description: string;
    category?: string;
    priority?: string;
  }): Promise<any> {
    const pool = await this.tryGetRawPool();
    const subject = String(input.subject || '').trim();
    const description = String(input.description || '').trim();
    if (!subject || !description) {
      throw Object.assign(new Error('Ticket subject and description are required.'), { statusCode: 400 });
    }
    const tenant = await this.getTenantBySubdomainOrId(input.tenantId);
    const ticket = {
      id: `stkt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      ticketCode: `SUP-${Math.floor(10000 + Math.random() * 90000)}`,
      tenantId: input.tenantId,
      companyName: tenant?.companyName || '',
      raisedByName: String(input.raisedByName || 'Tenant Admin'),
      raisedByEmail: String(input.raisedByEmail || ''),
      subject,
      description,
      category: String(input.category || 'GENERAL').toUpperCase(),
      priority: String(input.priority || 'MEDIUM').toUpperCase(),
      status: 'OPEN',
      adminNotes: '',
      resolvedAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    await pool.query(
      `INSERT INTO \`saas_support_tickets\` (\`id\`, \`ticket_code\`, \`tenant_id\`, \`company_name\`, \`raised_by_name\`, \`raised_by_email\`, \`subject\`, \`description\`, \`category\`, \`priority\`, \`status\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
      [ticket.id, ticket.ticketCode, ticket.tenantId, ticket.companyName, ticket.raisedByName, ticket.raisedByEmail, ticket.subject, ticket.description, ticket.category, ticket.priority]
    );
    return ticket;
  }

  public async updateSupportTicket(id: string, updates: { status?: string; adminNotes?: string; priority?: string }, actor?: SaasOwnerRecord): Promise<any> {
    const pool = await this.tryGetRawPool();
    const tickets = await this.listSupportTickets();
    const existing = tickets.find((t) => t.id === id);
    if (!existing) throw Object.assign(new Error('Support ticket not found.'), { statusCode: 404 });

    const nextStatus = updates.status ? String(updates.status).toUpperCase() : existing.status;
    const resolvedAt = nextStatus === 'RESOLVED' || nextStatus === 'CLOSED' ? nowIso() : existing.resolvedAt;
    const updated = {
      ...existing,
      status: nextStatus,
      priority: updates.priority ? String(updates.priority).toUpperCase() : existing.priority,
      adminNotes: updates.adminNotes !== undefined ? String(updates.adminNotes) : existing.adminNotes,
      resolvedAt,
      updatedAt: nowIso()
    };

    await pool.query(
      'UPDATE `saas_support_tickets` SET `status` = ?, `priority` = ?, `admin_notes` = ?, `resolved_at` = ? WHERE `id` = ?',
      [updated.status, updated.priority, updated.adminNotes, updated.resolvedAt ? toMysqlDatetime(updated.resolvedAt) : null, updated.id]
    );

    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        tenantId: updated.tenantId,
        action: 'SUPPORT_TICKET_UPDATED',
        resource: 'saas_support_tickets',
        details: { ticketCode: updated.ticketCode, status: updated.status }
      });
    }
    return updated;
  }

  public async listSubscriptionsHistory(tenantId?: string): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    const sql = tenantId
      ? 'SELECT * FROM `saas_tenant_subscriptions` WHERE `tenant_id` = ? ORDER BY `created_at` DESC'
      : 'SELECT * FROM `saas_tenant_subscriptions` ORDER BY `created_at` DESC LIMIT 200';
    const [rows]: any = await pool.query(sql, tenantId ? [tenantId] : []);
    return (rows || []).map((r: any) => ({
      id: r.id,
      tenantId: r.tenant_id,
      planId: r.plan_id,
      planName: r.plan_name,
      billingCycle: r.billing_cycle,
      actionType: r.action_type,
      amount: Number(r.amount || 0),
      currency: r.currency || 'INR',
      startDate: r.start_date ? new Date(r.start_date).toISOString() : nowIso(),
      endDate: r.end_date ? new Date(r.end_date).toISOString() : nowIso(),
      gracePeriodDays: Number(r.grace_period_days ?? 7),
      maxUsers: Number(r.max_users || 15),
      maxStorageMb: Number(r.max_storage_mb || 2048),
      enabledModules: safeJsonArray(r.enabled_modules_json, [...ALL_ERP_MODULES]),
      status: r.status,
      createdBy: r.created_by || '',
      notes: r.notes || '',
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso()
    }));
  }

  // ==========================================================
  // SELF-SERVICE ORGANIZATION REGISTRATION & APPROVAL WORKFLOW
  // ==========================================================
  private mapPaymentOrderRow(r: any) {
    const billingCycle = String(r.billing_cycle || 'MONTHLY');
    const durationDays = Number(r.duration_days || 30);
    const durationCount = r.duration_count !== undefined && r.duration_count !== null
      ? Math.max(1, Math.floor(Number(r.duration_count)))
      : 1;
    const durationUnit = (r.duration_unit
      ? String(r.duration_unit).toUpperCase()
      : getDefaultDurationUnit(billingCycle)) as DurationUnit;
    return {
      id: String(r.id),
      orderRef: String(r.order_ref),
      idempotencyKey: String(r.idempotency_key),
      tenantId: String(r.tenant_id),
      planId: String(r.plan_id),
      planName: String(r.plan_name),
      billingCycle,
      durationDays,
      durationCount,
      durationUnit,
      durationLabel: formatDurationLabel(durationCount, durationUnit, durationDays),
      quoteId: r.quote_id ? String(r.quote_id) : null,
      annualSaving: Number(r.annual_saving || 0),
      subtotal: Number(r.subtotal || 0),
      gstRate: Number(r.gst_rate || 0),
      gstAmount: Number(r.gst_amount || 0),
      totalAmount: Number(r.total_amount || 0),
      amountSubunits: Math.round(Number(r.total_amount || 0) * 100),
      currency: String(r.currency || 'INR'),
      provider: String(r.provider || 'RAZORPAY'),
      gatewayOrderId: r.gateway_order_id ? String(r.gateway_order_id) : null,
      gatewayPaymentId: r.gateway_payment_id ? String(r.gateway_payment_id) : null,
      status: String(r.status || 'CREATED'),
      invoiceId: r.invoice_id ? String(r.invoice_id) : null,
      receiptNumber: r.receipt_number ? String(r.receipt_number) : null,
      failureReason: r.failure_reason ? String(r.failure_reason) : null,
      verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso(),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso()
    };
  }

  private mapCustomQuoteRow(r: any) {
    return {
      id: String(r.id),
      quoteNumber: String(r.quote_number),
      tenantId: String(r.tenant_id),
      companyName: r.company_name ? String(r.company_name) : undefined,
      subdomain: r.subdomain ? String(r.subdomain) : undefined,
      planId: String(r.plan_id || 'plan-custom'),
      billingCycle: String(r.billing_cycle || 'CUSTOM').toUpperCase(),
      durationDays: Number(r.duration_days || 365),
      agreedPrice: Number(r.agreed_price || 0),
      gstRate: Number(r.gst_rate ?? 18),
      gstAmount: Number(r.gst_amount || 0),
      totalAmount: Number(r.total_amount || 0),
      totalAmountSubunits: Math.round(Number(r.total_amount || 0) * 100),
      currency: String(r.currency || 'INR'),
      maxUsers: Number(r.max_users || 250),
      maxStorageMb: Number(r.max_storage_mb || 102400),
      maxActiveProjects: Number(r.max_active_projects ?? 5000),
      maxLeads: Number(r.max_leads ?? 100000),
      maxWarehouses: r.max_warehouses !== null && r.max_warehouses !== undefined && Number(r.max_warehouses) > 0
        ? Math.floor(Number(r.max_warehouses))
        : 50,
      maxBranches: r.max_branches !== null && r.max_branches !== undefined ? Number(r.max_branches) : null,
      gracePeriodDays: Number(r.grace_period_days ?? 15),
      enabledModules: safeJsonArray(r.enabled_modules_json, [...ALL_ERP_MODULES]),
      notes: r.notes ? String(r.notes) : '',
      status: String(r.status || 'DRAFT').toUpperCase(),
      validUntil: r.valid_until ? new Date(r.valid_until).toISOString() : null,
      createdBy: r.created_by ? String(r.created_by) : null,
      approvedBy: r.approved_by ? String(r.approved_by) : null,
      approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
      paidOrderId: r.paid_order_id ? String(r.paid_order_id) : null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : nowIso(),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso()
    };
  }

  public async listCustomQuotes(tenantId?: string): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const sql = tenantId
      ? `SELECT q.*, t.company_name, t.subdomain FROM \`saas_custom_quotes\` q
         LEFT JOIN \`saas_tenants\` t ON t.id = q.tenant_id
         WHERE q.tenant_id = ? ORDER BY q.created_at DESC`
      : `SELECT q.*, t.company_name, t.subdomain FROM \`saas_custom_quotes\` q
         LEFT JOIN \`saas_tenants\` t ON t.id = q.tenant_id
         ORDER BY q.created_at DESC LIMIT 200`;
    const [rows]: any = await pool.query(sql, tenantId ? [tenantId] : []);
    return Array.isArray(rows) ? rows.map((r) => this.mapCustomQuoteRow(r)) : [];
  }

  public async getTenantActiveApprovedQuote(tenantId: string, quoteId?: string | null): Promise<any | null> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const params: any[] = [tenantId];
    let whereExtra = '';
    if (quoteId) {
      whereExtra = ' AND `id` = ?';
      params.push(quoteId);
    }
    const [rows]: any = await pool.query(
      `SELECT * FROM \`saas_custom_quotes\`
       WHERE \`tenant_id\` = ? AND \`status\` = 'APPROVED'
         AND (\`valid_until\` IS NULL OR \`valid_until\` >= NOW())${whereExtra}
       ORDER BY \`approved_at\` DESC, \`created_at\` DESC LIMIT 1`,
      params
    );
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return this.mapCustomQuoteRow(rows[0]);
  }

  public async createCustomQuote(
    input: {
      tenantId: string;
      agreedPrice: number;
      billingCycle?: string;
      durationDays?: number;
      maxUsers?: number;
      maxStorageMb?: number;
      maxActiveProjects?: number;
      maxLeads?: number;
      maxWarehouses?: number;
      maxBranches?: number | null;
      gracePeriodDays?: number;
      enabledModules?: string[];
      validUntil?: string | null;
      notes?: string;
      approveImmediately?: boolean;
    },
    actor: SaasOwnerRecord
  ): Promise<any> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const tenant = await this.getTenantBySubdomainOrId(String(input.tenantId || '').trim());
    if (!tenant) {
      throw Object.assign(new Error('Target organization not found for Custom Enterprise quote.'), { statusCode: 404 });
    }
    const agreedPrice = Number(input.agreedPrice);
    if (!Number.isFinite(agreedPrice) || agreedPrice <= 0) {
      throw Object.assign(new Error('Agreed Custom Enterprise price must be greater than zero.'), {
        statusCode: 400,
        code: 'INVALID_QUOTE_PRICE'
      });
    }
    const billingCycle = normalizeSelectableBillingCycle(input.billingCycle || 'CUSTOM');
    const durationDays = Math.max(1, Number(input.durationDays || getBillingCycleDurationDays(billingCycle, 365)));
    const pricing = computeSubscriptionPricing(agreedPrice);
    const maxUsers = Math.max(1, Number(input.maxUsers || 250));
    const maxStorageMb = Math.max(100, Number(input.maxStorageMb || 102400));
    const maxActiveProjects = Math.max(1, Number(input.maxActiveProjects || 5000));
    const maxLeads = Math.max(1, Number(input.maxLeads || 100000));
    const maxWarehouses = Math.max(1, Math.floor(Number(input.maxWarehouses || 50)));
    const maxBranches = input.maxBranches !== undefined && input.maxBranches !== null && String(input.maxBranches) !== ''
      ? Math.max(1, Math.floor(Number(input.maxBranches)))
      : 25;
    const gracePeriodDays = Math.max(0, Number(input.gracePeriodDays ?? 15));
    const enabledModules = Array.isArray(input.enabledModules) && input.enabledModules.length > 0
      ? input.enabledModules.filter((m) => (ALL_ERP_MODULES as readonly string[]).includes(m))
      : [...ALL_ERP_MODULES];
    const validUntil = input.validUntil
      ? toMysqlDatetime(input.validUntil)
      : toMysqlDatetime(addDaysIso(new Date(), 30));
    const approveNow = Boolean(input.approveImmediately);
    const id = `cq-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const quoteNumber = `SU-QTN-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    await pool.query(
      `INSERT INTO \`saas_custom_quotes\`
       (\`id\`, \`quote_number\`, \`tenant_id\`, \`plan_id\`, \`billing_cycle\`, \`duration_days\`,
        \`agreed_price\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`, \`currency\`,
        \`max_users\`, \`max_storage_mb\`, \`max_active_projects\`, \`max_leads\`, \`max_warehouses\`, \`max_branches\`,
        \`grace_period_days\`, \`enabled_modules_json\`,
        \`notes\`, \`status\`, \`valid_until\`, \`created_by\`, \`approved_by\`, \`approved_at\`)
       VALUES (?, ?, ?, 'plan-custom', ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, quoteNumber, tenant.id, billingCycle, durationDays,
        pricing.subtotal, pricing.gstRate, pricing.gstAmount, pricing.totalAmount,
        maxUsers, maxStorageMb, maxActiveProjects, maxLeads, maxWarehouses, maxBranches,
        gracePeriodDays, JSON.stringify(enabledModules),
        String(input.notes || '').trim(),
        approveNow ? 'APPROVED' : 'DRAFT',
        validUntil,
        actor.email,
        approveNow ? actor.email : null,
        approveNow ? toMysqlDatetime() : null
      ]
    );

    const [rows]: any = await pool.query(
      `SELECT q.*, t.company_name, t.subdomain FROM \`saas_custom_quotes\` q
       LEFT JOIN \`saas_tenants\` t ON t.id = q.tenant_id WHERE q.id = ? LIMIT 1`,
      [id]
    );
    const saved = this.mapCustomQuoteRow(rows[0]);
    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor.id,
      actorEmail: actor.email,
      tenantId: tenant.id,
      action: approveNow ? 'CUSTOM_QUOTE_CREATED_AND_APPROVED' : 'CUSTOM_QUOTE_CREATED',
      resource: 'saas_custom_quotes',
      details: { quoteId: saved.id, quoteNumber: saved.quoteNumber, agreedPrice: saved.agreedPrice, totalAmount: saved.totalAmount }
    }).catch(() => {});
    return saved;
  }

  public async approveCustomQuote(quoteId: string, actor: SaasOwnerRecord): Promise<any> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const [existingRows]: any = await pool.query(
      'SELECT * FROM `saas_custom_quotes` WHERE `id` = ? LIMIT 1',
      [quoteId]
    );
    if (!Array.isArray(existingRows) || existingRows.length === 0) {
      throw Object.assign(new Error('Custom Enterprise quotation not found.'), { statusCode: 404 });
    }
    const existing = existingRows[0];
    if (String(existing.status).toUpperCase() === 'PAID') {
      throw Object.assign(new Error('This quotation has already been paid.'), { statusCode: 409 });
    }
    if (Number(existing.agreed_price || 0) <= 0) {
      throw Object.assign(new Error('Cannot approve a quotation without a positive agreed price.'), { statusCode: 400 });
    }
    await pool.query(
      `UPDATE \`saas_custom_quotes\`
       SET \`status\` = 'APPROVED', \`approved_by\` = ?, \`approved_at\` = NOW()
       WHERE \`id\` = ?`,
      [actor.email, quoteId]
    );
    const [rows]: any = await pool.query(
      `SELECT q.*, t.company_name, t.subdomain FROM \`saas_custom_quotes\` q
       LEFT JOIN \`saas_tenants\` t ON t.id = q.tenant_id WHERE q.id = ? LIMIT 1`,
      [quoteId]
    );
    const updated = this.mapCustomQuoteRow(rows[0]);
    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor.id,
      actorEmail: actor.email,
      tenantId: updated.tenantId,
      action: 'CUSTOM_QUOTE_APPROVED',
      resource: 'saas_custom_quotes',
      details: { quoteId: updated.id, quoteNumber: updated.quoteNumber, totalAmount: updated.totalAmount }
    }).catch(() => {});
    return updated;
  }

  public async rejectCustomQuote(quoteId: string, reason: string, actor: SaasOwnerRecord): Promise<any> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const [existingRows]: any = await pool.query(
      'SELECT * FROM `saas_custom_quotes` WHERE `id` = ? LIMIT 1',
      [quoteId]
    );
    if (!Array.isArray(existingRows) || existingRows.length === 0) {
      throw Object.assign(new Error('Custom Enterprise quotation not found.'), { statusCode: 404 });
    }
    if (String(existingRows[0].status).toUpperCase() === 'PAID') {
      throw Object.assign(new Error('Cannot reject a quotation that has already been paid.'), { statusCode: 409 });
    }
    const cleanReason = String(reason || '').trim();
    await pool.query(
      `UPDATE \`saas_custom_quotes\`
       SET \`status\` = 'REJECTED', \`notes\` = CONCAT(COALESCE(\`notes\`, ''), ?)
       WHERE \`id\` = ?`,
      [cleanReason ? `\n[Rejected by ${actor.email}]: ${cleanReason}` : '', quoteId]
    );
    const [rows]: any = await pool.query(
      `SELECT q.*, t.company_name, t.subdomain FROM \`saas_custom_quotes\` q
       LEFT JOIN \`saas_tenants\` t ON t.id = q.tenant_id WHERE q.id = ? LIMIT 1`,
      [quoteId]
    );
    return this.mapCustomQuoteRow(rows[0]);
  }

  public async listPaymentOrders(tenantId?: string): Promise<any[]> {
    const pool = await this.tryGetRawPool();
    try {
      const sql = tenantId
        ? 'SELECT * FROM `saas_payment_orders` WHERE `tenant_id` = ? ORDER BY `created_at` DESC'
        : 'SELECT * FROM `saas_payment_orders` ORDER BY `created_at` DESC LIMIT 200';
      const [rows]: any = await pool.query(sql, tenantId ? [tenantId] : []);
      return (Array.isArray(rows) ? rows : []).map((r: any) => this.mapPaymentOrderRow(r));
    } catch (err: any) {
      if (err?.code === 'ER_NO_SUCH_TABLE') return [];
      throw err;
    }
  }

  public async registerOrganization(
    input: {
      companyName: string;
      ownerName: string;
      ownerEmail: string;
      ownerPhone: string;
      address: string;
      city: string;
      state: string;
      pinCode: string;
      gstNumber?: string;
      industryType: string;
      password: string;
      confirmPassword: string;
      subdomain: string;
    },
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ tenant: TenantRecord; onboardingToken: string }> {
    const companyName = String(input.companyName || '').trim();
    const ownerName = String(input.ownerName || '').trim();
    const ownerEmail = String(input.ownerEmail || '').trim().toLowerCase();
    const ownerPhone = String(input.ownerPhone || '').trim();
    const address = String(input.address || '').trim();
    const city = String(input.city || '').trim();
    const state = String(input.state || '').trim();
    const pinCode = String(input.pinCode || '').trim();
    const gstNumber = String(input.gstNumber || '').trim().toUpperCase();
    const industryType = String(input.industryType || '').trim();
    const password = String(input.password || '');
    const confirmPassword = String(input.confirmPassword || '');
    const subdomain = String(input.subdomain || '').trim().toLowerCase();

    if (!companyName || companyName.length < 2 || companyName.length > 200) {
      throw Object.assign(new Error('Organization/company name is required (2–200 characters).'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!ownerName || ownerName.length < 2 || ownerName.length > 150) {
      throw Object.assign(new Error('Owner or authorized person name is required.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!ownerEmail || ownerEmail.length > 191 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      throw Object.assign(new Error('Please enter a valid business email address.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    const phoneDigits = ownerPhone.replace(/\D+/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      throw Object.assign(new Error('Please enter a valid mobile number (10–15 digits).'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!address || address.length < 5) {
      throw Object.assign(new Error('Please enter the complete business address.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!city || city.length < 2) {
      throw Object.assign(new Error('City is required.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!state || state.length < 2) {
      throw Object.assign(new Error('State is required.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!/^[1-9][0-9]{5}$/.test(pinCode)) {
      throw Object.assign(new Error('Please enter a valid 6-digit Indian PIN code.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (gstNumber && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstNumber)) {
      throw Object.assign(new Error('GSTIN format is invalid (expected 15-character GSTIN, e.g., 22AAAAA0000A1Z5).'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!industryType || industryType.length < 2) {
      throw Object.assign(new Error('Please select or enter your industry/business type.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (password.trim().length < 8) {
      throw Object.assign(new Error('Password must be at least 8 characters long.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (password !== confirmPassword) {
      throw Object.assign(new Error('Password and confirm password do not match.'), { statusCode: 400, code: 'VALIDATION_ERROR' });
    }
    if (!SUBDOMAIN_REGEX.test(subdomain) || RESERVED_SUBDOMAINS.has(subdomain)) {
      throw Object.assign(
        new Error('Organization URL slug must be 3–50 lowercase letters, numbers, or hyphens and cannot use a reserved platform route.'),
        { statusCode: 400, code: 'INVALID_TENANT_SLUG' }
      );
    }

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const plans = await this.listPlans();
    const defaultPlan = plans.find((p) => p.isActive && !p.isCustom) || plans[0];
    if (!defaultPlan) {
      throw Object.assign(new Error('No subscription plans are currently configured. Please contact support.'), { statusCode: 503, code: 'PLANS_UNAVAILABLE' });
    }

    const tenantId = `ten-${crypto.randomBytes(6).toString('hex')}`;
    const tenantCode = `TEN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date();
    const onboardingToken = crypto.randomBytes(32).toString('hex');

    const tenant: TenantRecord = {
      id: tenantId,
      tenantCode,
      companyName,
      subdomain,
      customDomain: null,
      ownerName,
      ownerEmail,
      ownerPhone,
      address,
      city,
      state,
      pinCode,
      gstNumber,
      industryType,
      logoUrl: '',
      status: 'PENDING',
      suspensionReason: null,
      onboardingStatus: 'REGISTERED',
      paymentVerified: false,
      selectedPlanId: null,
      selectedPackageAt: null,
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectedAt: null,
      rejectionReason: null,
      lastPaymentOrderId: null,
      currentPlanId: defaultPlan.id,
      subscriptionStatus: 'PENDING',
      subscriptionStartDate: now.toISOString(),
      subscriptionEndDate: now.toISOString(),
      gracePeriodDays: defaultPlan.gracePeriodDays,
      userLimitOverride: null,
      storageLimitMbOverride: null,
      enabledModulesOverride: null,
      storageUsedBytes: 0,
      lastActivityAt: now.toISOString(),
      expiryNotifiedAt: null,
      notes: 'Self-service organization registration',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };

    const conn = await pool.getConnection();
    let txStarted = false;
    try {
      await conn.beginTransaction();
      txStarted = true;

      const [dupSlug]: any = await conn.query(
        'SELECT `id` FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? LIMIT 1 FOR UPDATE',
        [subdomain]
      );
      if (Array.isArray(dupSlug) && dupSlug.length > 0) {
        throw Object.assign(new Error(`Organization slug "/${subdomain}" is already taken. Please choose another.`), {
          statusCode: 409,
          code: 'DUPLICATE_TENANT_SLUG'
        });
      }
      const [dupAlias]: any = await conn.query(
        'SELECT `tenant_id` FROM `saas_tenant_slug_aliases` WHERE LOWER(`slug`) = ? LIMIT 1 FOR UPDATE',
        [subdomain]
      );
      if (Array.isArray(dupAlias) && dupAlias.length > 0) {
        throw Object.assign(new Error(`Organization slug "/${subdomain}" is reserved by another workspace.`), {
          statusCode: 409,
          code: 'DUPLICATE_TENANT_SLUG'
        });
      }
      const [dupCompany]: any = await conn.query(
        'SELECT `id` FROM `saas_tenants` WHERE LOWER(`company_name`) = ? LIMIT 1 FOR UPDATE',
        [companyName.toLowerCase()]
      );
      if (Array.isArray(dupCompany) && dupCompany.length > 0) {
        throw Object.assign(new Error('An organization with this company name is already registered.'), {
          statusCode: 409,
          code: 'DUPLICATE_ORGANIZATION'
        });
      }
      const [dupEmail]: any = await conn.query(
        'SELECT `id` FROM `saas_tenants` WHERE LOWER(`owner_email`) = ? LIMIT 1 FOR UPDATE',
        [ownerEmail]
      );
      if (Array.isArray(dupEmail) && dupEmail.length > 0) {
        throw Object.assign(new Error('This business email is already registered with an organization. Sign in to check your application status.'), {
          statusCode: 409,
          code: 'DUPLICATE_EMAIL'
        });
      }

      await conn.query(
        `INSERT INTO \`saas_tenants\`
         (\`id\`, \`tenant_code\`, \`company_name\`, \`subdomain\`, \`owner_name\`, \`owner_email\`, \`owner_phone\`,
          \`address\`, \`city\`, \`state\`, \`pin_code\`, \`gst_number\`, \`industry_type\`, \`logo_url\`,
          \`status\`, \`onboarding_status\`, \`payment_verified\`, \`current_plan_id\`, \`subscription_status\`,
          \`subscription_start_date\`, \`subscription_end_date\`, \`grace_period_days\`, \`last_activity_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'REGISTERED', 0, ?, 'PENDING', NOW(), NOW(), ?, NOW(), ?)`,
        [
          tenant.id, tenant.tenantCode, tenant.companyName, tenant.subdomain,
          tenant.ownerName, tenant.ownerEmail, tenant.ownerPhone,
          tenant.address, tenant.city, tenant.state, tenant.pinCode, tenant.gstNumber, tenant.industryType, tenant.logoUrl,
          tenant.currentPlanId, tenant.gracePeriodDays, tenant.notes
        ]
      );

      await conn.query(
        `INSERT INTO \`saas_tenant_slug_aliases\` (\`slug\`, \`tenant_id\`, \`is_primary\`, \`created_by\`)
         VALUES (?, ?, 1, 'self-registration')`,
        [tenant.subdomain, tenant.id]
      );

      await this.provisionMysqlTenantWorkspace(conn, tenant, password);

      await conn.query(
        `INSERT INTO \`saas_onboarding_sessions\` (\`id\`, \`tenant_id\`, \`email\`, \`ip_address\`, \`user_agent\`, \`expires_at\`)
         VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
        [onboardingToken, tenant.id, tenant.ownerEmail, clientInfo?.ip || null, clientInfo?.userAgent || null]
      );

      await conn.commit();
      txStarted = false;
    } catch (err: any) {
      if (txStarted) await conn.rollback().catch(() => {});
      const errCode = String(err?.code || '').toUpperCase();
      if (errCode === 'ER_BAD_FIELD_ERROR' || errCode === 'ER_NO_SUCH_TABLE') {
        this.onboardingSchemaVerified = false;
      }
      if (errCode === 'ER_DUP_ENTRY') {
        const msg = String(err?.sqlMessage || err?.message || '').toLowerCase();
        if (msg.includes('subdomain') || msg.includes('saas_tenant_slug_aliases') || msg.includes('primary') && msg.includes('slug')) {
          throw Object.assign(new Error(`Organization slug "/${subdomain}" is already taken. Please choose another.`), {
            statusCode: 409,
            code: 'DUPLICATE_TENANT_SLUG'
          });
        }
        if (msg.includes('email')) {
          throw Object.assign(new Error('This business email is already registered with an organization or user account.'), {
            statusCode: 409,
            code: 'DUPLICATE_EMAIL'
          });
        }
        if (msg.includes('company_name')) {
          throw Object.assign(new Error('An organization with this company name is already registered.'), {
            statusCode: 409,
            code: 'DUPLICATE_ORGANIZATION'
          });
        }
        throw Object.assign(new Error('An organization with one of these details is already registered. Please review and retry.'), {
          statusCode: 409,
          code: 'DUPLICATE_RECORD'
        });
      }
      throw err;
    } finally {
      conn.release();
    }

    const scopedPool = wrapPoolWithTenantIsolation(pool);
    await runWithTenantContext({ tenantId: tenant.id, subdomain: tenant.subdomain, portalMode: 'TENANT' }, async () => {
      await accountingService.ensureAccountingSchema(scopedPool).catch(() => {});
    });

    await this.appendAuditLog({
      actorScope: 'TENANT_USER',
      actorId: tenant.id,
      actorEmail: tenant.ownerEmail,
      tenantId: tenant.id,
      action: 'ORG_REGISTERED',
      resource: 'saas_tenants',
      ipAddress: clientInfo?.ip,
      details: { companyName: tenant.companyName, subdomain: tenant.subdomain, industryType: tenant.industryType }
    }).catch(() => {});

    return { tenant, onboardingToken };
  }

  public async loginOnboardingApplicant(
    email: string,
    password: string,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ tenant: TenantRecord; onboardingToken: string } | null> {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) return null;

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const [tenantRows]: any = await pool.query(
      'SELECT * FROM `saas_tenants` WHERE LOWER(`owner_email`) = ? ORDER BY `created_at` DESC LIMIT 1',
      [cleanEmail]
    );
    if (!Array.isArray(tenantRows) || tenantRows.length === 0) return null;
    const tenant = this.mapTenantRow(tenantRows[0]);

    // Verify password against bcrypt hash in tenant's solar_auth_credentials or solar_users
    let passwordHash = '';
    const [credRows]: any = await pool.query(
      'SELECT `password_hash` FROM `solar_auth_credentials` WHERE `tenant_id` = ? AND LOWER(`email`) = ? LIMIT 1',
      [tenant.id, cleanEmail]
    ).catch(() => [[]]);
    if (Array.isArray(credRows) && credRows.length > 0 && credRows[0].password_hash) {
      passwordHash = String(credRows[0].password_hash);
    } else {
      const [userRows]: any = await pool.query(
        'SELECT `password` FROM `solar_users` WHERE `tenant_id` = ? AND LOWER(`email`) = ? LIMIT 1',
        [tenant.id, cleanEmail]
      ).catch(() => [[]]);
      if (Array.isArray(userRows) && userRows.length > 0 && userRows[0].password) {
        passwordHash = String(userRows[0].password);
      }
    }

    if (!passwordHash) return null;
    const valid = await authService.verifyPassword(cleanPass, passwordHash);
    if (!valid) return null;

    const onboardingToken = crypto.randomBytes(32).toString('hex');
    await pool.query(
      `INSERT INTO \`saas_onboarding_sessions\` (\`id\`, \`tenant_id\`, \`email\`, \`ip_address\`, \`user_agent\`, \`expires_at\`)
       VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [onboardingToken, tenant.id, cleanEmail, clientInfo?.ip || null, clientInfo?.userAgent || null]
    );

    return { tenant, onboardingToken };
  }

  public async validateOnboardingSession(token: string): Promise<{ valid: boolean; tenant?: TenantRecord; email?: string }> {
    const clean = String(token || '').trim();
    if (!clean || isTokenRevoked(clean)) return { valid: false };
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    try {
      const [rows]: any = await pool.query(
        `SELECT s.tenant_id, s.email, UNIX_TIMESTAMP(s.expires_at) AS expires_unix, UNIX_TIMESTAMP(NOW()) AS now_unix
         FROM \`saas_onboarding_sessions\` s
         WHERE s.id = ? LIMIT 1`,
        [clean]
      );
      if (!Array.isArray(rows) || rows.length === 0) return { valid: false };
      const r = rows[0];
      if (Number(r.expires_unix) > 0 && Number(r.now_unix) > Number(r.expires_unix)) {
        await pool.query('DELETE FROM `saas_onboarding_sessions` WHERE `id` = ?', [clean]).catch(() => {});
        return { valid: false };
      }
      const tenant = await this.getTenantBySubdomainOrId(String(r.tenant_id));
      if (!tenant) return { valid: false };
      await pool.query('UPDATE `saas_onboarding_sessions` SET `last_active_at` = NOW() WHERE `id` = ?', [clean]).catch(() => {});
      return { valid: true, tenant, email: String(r.email) };
    } catch (err: any) {
      if (err?.code === 'ER_NO_SUCH_TABLE') return { valid: false };
      throw err;
    }
  }

  public async logoutOnboardingSession(token: string): Promise<void> {
    const clean = String(token || '').trim();
    if (!clean) return;
    revokeToken(clean);
    const pool = dbManager.getRawPool();
    if (!pool) return;
    await pool.query('DELETE FROM `saas_onboarding_sessions` WHERE `id` = ?', [clean]).catch(() => {});
  }

  public async getOnboardingContext(tenantId: string): Promise<any> {
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) throw Object.assign(new Error('Organization not found.'), { statusCode: 404 });
    const [plans, orders, invoices, approvedCustomQuote] = await Promise.all([
      this.listPublicPlans(),
      this.listPaymentOrders(tenant.id),
      this.listInvoices(tenant.id),
      this.getTenantActiveApprovedQuote(tenant.id, tenant.selectedQuoteId || null)
    ]);
    const selectedPlan = tenant.selectedPlanId
      ? plans.find((p) => p.id === tenant.selectedPlanId) || null
      : null;
    const isSelectedTrial =
      isFreeTrialPlan(selectedPlan) ||
      String(tenant.selectedBillingCycle || '').toUpperCase() === 'TRIAL';
    const selectedBillingCycle: string = isSelectedTrial
      ? 'TRIAL'
      : tenant.selectedBillingCycle
        ? normalizeSelectableBillingCycle(tenant.selectedBillingCycle)
        : (selectedPlan?.isCustom ? 'CUSTOM' : 'MONTHLY');
    const safeDur = isSelectedTrial
      ? { count: FREE_TRIAL_DAYS, unit: 'DAYS' as DurationUnit }
      : normalizeSafeDurationCount(selectedBillingCycle, tenant.selectedDurationCount);
    const selectedDurationCount = isSelectedTrial
      ? FREE_TRIAL_DAYS
      : selectedPlan?.isCustom
        ? 1
        : safeDur.count;
    const selectedDurationUnit: DurationUnit = isSelectedTrial || selectedPlan?.isCustom ? 'DAYS' : safeDur.unit;

    let paymentSummary: {
      billingCycle: string;
      durationCount: number;
      durationUnit: DurationUnit;
      durationLabel: string;
      durationDays: number;
      unitPrice: number;
      subtotal: number;
      gstRate: number;
      gstAmount: number;
      totalAmount: number;
      totalAmountSubunits: number;
      annualSaving: number;
      quoteNumber?: string | null;
      quoteId?: string | null;
    } | null = null;

    if (selectedPlan) {
      if (isSelectedTrial) {
        paymentSummary = {
          billingCycle: 'TRIAL',
          durationCount: FREE_TRIAL_DAYS,
          durationUnit: 'DAYS',
          durationLabel: `${FREE_TRIAL_DAYS} Days`,
          durationDays: FREE_TRIAL_DAYS,
          unitPrice: 0,
          subtotal: 0,
          gstRate: 0,
          gstAmount: 0,
          totalAmount: 0,
          totalAmountSubunits: 0,
          annualSaving: 0
        };
      } else if (selectedPlan.isCustom) {
        if (approvedCustomQuote && approvedCustomQuote.agreedPrice > 0) {
          const qp = computeSubscriptionPricing(approvedCustomQuote.agreedPrice);
          const qDays = Math.max(1, Number(approvedCustomQuote.durationDays || 365));
          paymentSummary = {
            billingCycle: approvedCustomQuote.billingCycle || 'CUSTOM',
            durationCount: qDays,
            durationUnit: 'DAYS',
            durationLabel: formatDurationLabel(qDays, 'DAYS', qDays),
            durationDays: qDays,
            unitPrice: qp.subtotal,
            subtotal: qp.subtotal,
            gstRate: qp.gstRate,
            gstAmount: qp.gstAmount,
            totalAmount: qp.totalAmount,
            totalAmountSubunits: qp.totalAmountSubunits,
            annualSaving: 0,
            quoteId: approvedCustomQuote.id,
            quoteNumber: approvedCustomQuote.quoteNumber
          };
        }
      } else {
        const unitBase = resolvePlanBasePrice(selectedPlan, selectedBillingCycle);
        if (unitBase !== null) {
          const annualSavingPerYear = selectedBillingCycle === 'YEARLY'
            ? Number(selectedPlan.annualSaving ?? computeAnnualSaving(selectedPlan.monthlyPrice, selectedPlan.yearlyPrice))
            : 0;
          const dp = computeDurationPricing({
            unitPrice: unitBase,
            billingCycle: selectedBillingCycle,
            durationCount: selectedDurationCount,
            annualSavingPerYear,
            gstRatePercent: getSubscriptionGstRatePercent()
          });
          paymentSummary = {
            billingCycle: selectedBillingCycle,
            durationCount: dp.durationCount,
            durationUnit: dp.durationUnit,
            durationLabel: dp.durationLabel,
            durationDays: getBillingPeriodDurationDays(new Date(), selectedBillingCycle, selectedPlan.durationDays, dp.durationCount),
            unitPrice: dp.unitPrice,
            subtotal: dp.subtotal,
            gstRate: dp.gstRate,
            gstAmount: dp.gstAmount,
            totalAmount: dp.totalAmount,
            totalAmountSubunits: dp.totalAmountSubunits,
            annualSaving: dp.annualSavingTotal
          };
        }
      }
    }

    const latestOrder = orders[0] || null;
    const verifiedInvoice = invoices.find((i) => i.status === 'PAID') || null;
    const allPlans = await this.listPlans();
    const rawPlan = allPlans.find((p) => p.id === tenant.currentPlanId) || null;
    const subscription = this.evaluateSubscription(tenant, rawPlan);
    const mainDomain = this.getMainDomain();

    return {
      organization: {
        id: tenant.id,
        tenantCode: tenant.tenantCode,
        companyName: tenant.companyName,
        subdomain: tenant.subdomain,
        workspaceUrl: `https://${mainDomain}/${tenant.subdomain}`,
        loginUrl: `https://${mainDomain}/${tenant.subdomain}/login`,
        ownerName: tenant.ownerName,
        ownerEmail: tenant.ownerEmail,
        ownerPhone: tenant.ownerPhone,
        address: tenant.address,
        city: tenant.city,
        state: tenant.state,
        pinCode: tenant.pinCode || '',
        gstNumber: tenant.gstNumber || '',
        industryType: tenant.industryType || 'Solar EPC',
        status: tenant.status,
        onboardingStatus: tenant.onboardingStatus,
        paymentVerified: tenant.paymentVerified,
        selectedPlanId: tenant.selectedPlanId || null,
        selectedBillingCycle,
        selectedDurationCount,
        selectedDurationUnit,
        durationLabel: paymentSummary?.durationLabel || formatDurationLabel(selectedDurationCount, selectedDurationUnit),
        selectedQuoteId: tenant.selectedQuoteId || null,
        selectedPackageAt: tenant.selectedPackageAt || null,
        rejectionReason: tenant.rejectionReason || null,
        approvedAt: tenant.approvedAt || null,
        rejectedAt: tenant.rejectedAt || null,
        suspensionReason: tenant.suspensionReason || null,
        subscriptionEndDate: tenant.subscriptionEndDate
      },
      subscription,
      selectedPlan,
      approvedCustomQuote,
      paymentSummary,
      latestOrder,
      paymentOrders: orders,
      receipt: verifiedInvoice,
      plans,
      gateway: paymentGatewayService.getPublicGatewayConfig(),
      gstRatePercent: getSubscriptionGstRatePercent(),
      pricingVersion: OFFICIAL_PRICING_VERSION,
      migrationPolicy: SUBSCRIPTION_MIGRATION_POLICY
    };
  }

  public async selectOnboardingPackage(
    tenantId: string,
    planId: string,
    actorEmail: string,
    billingCycle?: string,
    quoteId?: string,
    durationCount?: unknown
  ): Promise<any> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) throw Object.assign(new Error('Organization not found.'), { statusCode: 404 });

    const allowedStates: OnboardingStatus[] = ['REGISTERED', 'PACKAGE_SELECTED', 'PAYMENT_FAILED', 'PAYMENT_PENDING'];
    if (!allowedStates.includes(tenant.onboardingStatus)) {
      throw Object.assign(
        new Error(`Package cannot be changed while organization status is "${tenant.onboardingStatus}".`),
        { statusCode: 409, code: 'INVALID_ONBOARDING_STATE' }
      );
    }

    const plans = await this.listPlans();
    const plan = plans.find((p) => (p.id === planId || p.code === planId) && p.isActive);
    if (!plan) {
      throw Object.assign(new Error('Selected subscription package is not available.'), {
        statusCode: 400,
        code: 'INVALID_PLAN'
      });
    }

    let selectedBillingCycle: string = isFreeTrialPlan(plan)
      ? 'TRIAL'
      : normalizeSelectableBillingCycle(billingCycle || 'MONTHLY');
    let selectedDurationCount = isFreeTrialPlan(plan) ? FREE_TRIAL_DAYS : 1;
    let selectedDurationUnit: DurationUnit = isFreeTrialPlan(plan)
      ? 'DAYS'
      : getDefaultDurationUnit(selectedBillingCycle);
    let resolvedQuoteId: string | null = null;
    let pricingAudit: any;

    if (isFreeTrialPlan(plan)) {
      const [priorTrials]: any = await pool.query(
        `SELECT \`id\` FROM \`saas_payment_orders\`
         WHERE \`tenant_id\` = ? AND (\`provider\` = 'FREE_TRIAL' OR \`status\` = 'TRIAL_NO_PAYMENT')
         LIMIT 1`,
        [tenant.id]
      );
      if (Array.isArray(priorTrials) && priorTrials.length > 0) {
        throw Object.assign(
          new Error('This organization has already used its one-time 7-day free trial. Please select a paid subscription plan.'),
          { statusCode: 409, code: 'FREE_TRIAL_ALREADY_USED' }
        );
      }
      selectedBillingCycle = 'TRIAL';
      selectedDurationCount = FREE_TRIAL_DAYS;
      selectedDurationUnit = 'DAYS';
      pricingAudit = {
        unitPrice: 0,
        subtotal: 0,
        gstRate: 0,
        gstAmount: 0,
        totalAmount: 0,
        totalAmountSubunits: 0,
        billingCycle: 'TRIAL',
        durationCount: FREE_TRIAL_DAYS,
        durationUnit: 'DAYS',
        durationLabel: `${FREE_TRIAL_DAYS} Days`,
        durationDays: FREE_TRIAL_DAYS,
        annualSaving: 0
      };
    } else if (plan.isCustom) {
      const approvedQuote = await this.getTenantActiveApprovedQuote(tenant.id, quoteId || null);
      if (!approvedQuote || approvedQuote.agreedPrice <= 0) {
        throw Object.assign(
          new Error('Custom Enterprise checkout requires a Super Admin-approved quotation with an agreed price. Please contact our sales team to request a quotation.'),
          { statusCode: 403, code: 'CUSTOM_QUOTE_REQUIRED' }
        );
      }
      selectedBillingCycle = normalizeSelectableBillingCycle(approvedQuote.billingCycle || 'CUSTOM');
      selectedDurationCount = 1;
      selectedDurationUnit = 'DAYS';
      resolvedQuoteId = approvedQuote.id;
      pricingAudit = {
        ...computeSubscriptionPricing(approvedQuote.agreedPrice),
        billingCycle: selectedBillingCycle,
        durationCount: selectedDurationCount,
        durationUnit: selectedDurationUnit,
        durationDays: Number(approvedQuote.durationDays || 365),
        quoteId: approvedQuote.id,
        quoteNumber: approvedQuote.quoteNumber
      };
    } else {
      if (selectedBillingCycle === 'CUSTOM') selectedBillingCycle = 'MONTHLY';
      const durCheck = validateDurationCount(selectedBillingCycle, durationCount);
      if (!durCheck.valid) {
        throw Object.assign(
          new Error(durCheck.error || 'Invalid subscription duration selected.'),
          { statusCode: 400, code: 'INVALID_DURATION' }
        );
      }
      selectedDurationCount = durCheck.count;
      selectedDurationUnit = durCheck.unit;
      const unitBasePrice = resolvePlanBasePrice(plan, selectedBillingCycle);
      if (unitBasePrice === null || unitBasePrice <= 0) {
        throw Object.assign(
          new Error(`Selected package "${plan.name}" does not have a valid ${selectedBillingCycle} price configured.`),
          { statusCode: 400, code: 'INVALID_PLAN_PRICE' }
        );
      }
      const annualSavingPerYear = selectedBillingCycle === 'YEARLY'
        ? computeAnnualSaving(plan.monthlyPrice, plan.yearlyPrice)
        : 0;
      const dp = computeDurationPricing({
        unitPrice: unitBasePrice,
        billingCycle: selectedBillingCycle,
        durationCount: selectedDurationCount,
        annualSavingPerYear,
        gstRatePercent: getSubscriptionGstRatePercent()
      });
      pricingAudit = {
        unitPrice: dp.unitPrice,
        subtotal: dp.subtotal,
        gstRate: dp.gstRate,
        gstAmount: dp.gstAmount,
        totalAmount: dp.totalAmount,
        totalAmountSubunits: dp.totalAmountSubunits,
        billingCycle: selectedBillingCycle,
        durationCount: dp.durationCount,
        durationUnit: dp.durationUnit,
        durationLabel: dp.durationLabel,
        annualSaving: dp.annualSavingTotal
      };
    }

    await pool.query(
      `UPDATE \`saas_tenants\`
       SET \`current_plan_id\` = ?, \`selected_plan_id\` = ?, \`selected_billing_cycle\` = ?,
           \`selected_duration_count\` = ?, \`selected_duration_unit\` = ?,
           \`selected_quote_id\` = ?, \`pricing_version\` = ?, \`selected_package_at\` = NOW(),
           \`onboarding_status\` = 'PACKAGE_SELECTED', \`rejection_reason\` = NULL
       WHERE \`id\` = ?`,
      [plan.id, plan.id, selectedBillingCycle, selectedDurationCount, selectedDurationUnit, resolvedQuoteId, OFFICIAL_PRICING_VERSION, tenant.id]
    );

    await this.appendAuditLog({
      actorScope: 'TENANT_USER',
      actorId: tenant.id,
      actorEmail: actorEmail || tenant.ownerEmail,
      tenantId: tenant.id,
      action: 'ORG_PACKAGE_SELECTED',
      resource: 'saas_tenants',
      details: { planId: plan.id, planName: plan.name, ...pricingAudit }
    }).catch(() => {});

    return this.getOnboardingContext(tenant.id);
  }

  private async settlePaymentOrderInTransaction(
    conn: mysql.PoolConnection,
    params: {
      orderRow: any;
      gatewayPaymentId: string;
      gatewaySignature: string;
      source: 'CALLBACK' | 'WEBHOOK' | 'FREE_TRIAL';
      actorEmail: string;
    }
  ): Promise<{ alreadySettled: boolean; order: any; invoice: any }> {
    const order = params.orderRow;
    const orderStatusUpper = String(order.status || '').toUpperCase();
    if (orderStatusUpper === 'VERIFIED' || orderStatusUpper === 'TRIAL_NO_PAYMENT') {
      if (
        params.gatewayPaymentId &&
        order.gateway_payment_id &&
        String(order.gateway_payment_id) !== String(params.gatewayPaymentId)
      ) {
        throw Object.assign(new Error('Payment order is already linked to a different transaction reference.'), {
          statusCode: 409,
          code: 'PAYMENT_CONFLICT'
        });
      }
      const [invRows]: any = await conn.query(
        'SELECT * FROM `saas_subscription_invoices` WHERE `id` = ? LIMIT 1',
        [order.invoice_id]
      );
      return {
        alreadySettled: true,
        order: this.mapPaymentOrderRow(order),
        invoice: Array.isArray(invRows) && invRows[0] ? invRows[0] : null
      };
    }

    if (
      params.gatewayPaymentId &&
      order.gateway_payment_id &&
      String(order.gateway_payment_id) !== String(params.gatewayPaymentId)
    ) {
      throw Object.assign(new Error('Payment order is already linked to a different transaction reference.'), {
        statusCode: 409,
        code: 'PAYMENT_CONFLICT'
      });
    }

    const invId = `sinv-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const receiptNumber = `RCPT-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const totalAmount = Number(order.total_amount || 0);
    const subtotal = Number(order.subtotal || 0);
    const gstRate = Number(order.gst_rate || 0);
    const gstAmount = Number(order.gst_amount || 0);
    const nowSql = toMysqlDatetime();

    await conn.query(
      `INSERT INTO \`saas_subscription_invoices\`
       (\`id\`, \`invoice_number\`, \`tenant_id\`, \`subscription_id\`, \`plan_name\`, \`billing_cycle\`,
        \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`, \`paid_amount\`, \`currency\`,
        \`status\`, \`issued_at\`, \`due_date\`, \`paid_at\`, \`notes\`)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID', ?, ?, ?, ?)`,
      [
        invId,
        receiptNumber,
        order.tenant_id,
        order.plan_name,
        order.billing_cycle,
        subtotal,
        gstRate,
        gstAmount,
        totalAmount,
        totalAmount,
        order.currency || 'INR',
        nowSql,
        nowSql,
        nowSql,
        params.source === 'FREE_TRIAL'
          ? `Free trial activation request (${order.order_ref})`
          : `Online payment verified via ${order.provider} (${params.gatewayPaymentId})`
      ]
    );

    if (totalAmount > 0) {
      const paymentId = `spmt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      await conn.query(
        `INSERT INTO \`saas_subscription_payments\`
         (\`id\`, \`invoice_id\`, \`tenant_id\`, \`amount\`, \`payment_mode\`, \`transaction_ref\`, \`payment_date\`, \`recorded_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          paymentId,
          invId,
          order.tenant_id,
          totalAmount,
          order.provider || 'RAZORPAY',
          params.gatewayPaymentId,
          nowSql,
          `gateway:${params.source.toLowerCase()}`,
          `Order ${order.order_ref} verified via ${params.source}`
        ]
      );
    }

    const isTrialOrder =
      params.source === 'FREE_TRIAL' ||
      String(order.billing_cycle || '').toUpperCase() === 'TRIAL';
    const nextOrderStatus = isTrialOrder ? 'TRIAL_NO_PAYMENT' : 'VERIFIED';
    await conn.query(
      `UPDATE \`saas_payment_orders\`
       SET \`status\` = ?, \`gateway_payment_id\` = ?, \`gateway_signature\` = ?,
           \`invoice_id\` = ?, \`receipt_number\` = ?, \`failure_reason\` = NULL, \`verified_at\` = NOW()
       WHERE \`id\` = ?`,
      [nextOrderStatus, params.gatewayPaymentId || null, params.gatewaySignature || null, invId, receiptNumber, order.id]
    );

    // Move tenant state: PAYMENT_VERIFIED -> PENDING_ADMIN_APPROVAL atomically inside same tx
    await conn.query(
      `UPDATE \`saas_tenants\`
       SET \`payment_verified\` = 1, \`onboarding_status\` = 'PENDING_ADMIN_APPROVAL',
           \`status\` = 'PENDING', \`current_plan_id\` = ?, \`selected_billing_cycle\` = ?,
           \`selected_duration_count\` = ?, \`selected_duration_unit\` = ?,
           \`last_payment_order_id\` = ?, \`rejection_reason\` = NULL
       WHERE \`id\` = ? AND \`onboarding_status\` NOT IN ('APPROVED', 'SUSPENDED', 'DEACTIVATED')`,
      [
        order.plan_id,
        isTrialOrder ? 'TRIAL' : (order.billing_cycle || 'MONTHLY'),
        isTrialOrder
          ? FREE_TRIAL_DAYS
          : Math.max(1, Math.floor(Number(order.duration_count || 1))),
        isTrialOrder
          ? 'DAYS'
          : String(order.duration_unit || getDefaultDurationUnit(order.billing_cycle || 'MONTHLY')).toUpperCase(),
        order.id,
        order.tenant_id
      ]
    );

    // If this payment settled a Custom Enterprise quotation, mark quote PAID atomically
    if (order.quote_id) {
      await conn.query(
        `UPDATE \`saas_custom_quotes\`
         SET \`status\` = 'PAID', \`paid_order_id\` = ?
         WHERE \`id\` = ? AND \`tenant_id\` = ?`,
        [order.id, order.quote_id, order.tenant_id]
      );
    }

    const [updatedOrderRows]: any = await conn.query(
      'SELECT * FROM `saas_payment_orders` WHERE `id` = ? LIMIT 1',
      [order.id]
    );
    const [invoiceRows]: any = await conn.query(
      'SELECT * FROM `saas_subscription_invoices` WHERE `id` = ? LIMIT 1',
      [invId]
    );

    return {
      alreadySettled: false,
      order: updatedOrderRows?.[0] ? this.mapPaymentOrderRow(updatedOrderRows[0]) : this.mapPaymentOrderRow(order),
      invoice: invoiceRows?.[0] || null
    };
  }

  public async createOnboardingPaymentOrder(
    tenantId: string,
    idempotencyKey: string,
    actorEmail: string
  ): Promise<{
    order: any;
    gateway: any;
    context: any;
    freeTrialSubmitted?: boolean;
    reused?: boolean;
    alreadyVerified?: boolean;
  }> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);

    // Serialize order creation per tenant to eliminate duplicate Razorpay orders from concurrent clicks
    const lockConn = await pool.getConnection();
    const lockName = `onb_po_${crypto.createHash('sha256').update(String(tenantId)).digest('hex').slice(0, 32)}`;
    let lockAcquired = false;

    try {
      const [lockRows]: any = await lockConn.query('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
      lockAcquired = Number(lockRows?.[0]?.acquired || 0) === 1;
      if (!lockAcquired) {
        throw Object.assign(
          new Error('A payment order request is already being processed for your organization. Please wait a moment.'),
          { statusCode: 409, code: 'PAYMENT_ORDER_IN_PROGRESS' }
        );
      }

      const tenant = await this.getTenantBySubdomainOrId(tenantId);
      if (!tenant) throw Object.assign(new Error('Organization not found.'), { statusCode: 404 });

      if (['PENDING_ADMIN_APPROVAL', 'PAYMENT_VERIFIED'].includes(tenant.onboardingStatus) && tenant.paymentVerified) {
        const orders = await this.listPaymentOrders(tenant.id);
        const verifiedOrder = orders.find((o) => o.status === 'VERIFIED' || o.status === 'TRIAL_NO_PAYMENT') || orders[0] || null;
        return {
          order: verifiedOrder,
          gateway: paymentGatewayService.getPublicGatewayConfig(),
          context: await this.getOnboardingContext(tenant.id),
          reused: true,
          alreadyVerified: true
        };
      }

      if (!tenant.selectedPlanId) {
        throw Object.assign(new Error('Please select a subscription package before proceeding to payment.'), {
          statusCode: 400,
          code: 'PACKAGE_SELECTION_REQUIRED'
        });
      }

      const allowedStates: OnboardingStatus[] = ['PACKAGE_SELECTED', 'PAYMENT_FAILED', 'PAYMENT_PENDING'];
      if (!allowedStates.includes(tenant.onboardingStatus)) {
        throw Object.assign(
          new Error(`Payment order cannot be created in current status "${tenant.onboardingStatus}".`),
          { statusCode: 409, code: 'INVALID_ONBOARDING_STATE' }
        );
      }

      const plans = await this.listPlans();
      const plan = plans.find((p) => p.id === tenant.selectedPlanId && p.isActive);
      if (!plan) {
        throw Object.assign(new Error('Selected subscription package is no longer active.'), {
          statusCode: 400,
          code: 'INVALID_PLAN'
        });
      }

      const planCurrency = String(plan.currency || 'INR').trim().toUpperCase();
      if (planCurrency !== 'INR') {
        throw Object.assign(new Error('Subscription payment currency must be INR for Razorpay checkout.'), {
          statusCode: 400,
          code: 'INVALID_PAYMENT_CURRENCY'
        });
      }

      // Compute authoritative payable amount strictly from MySQL plan or approved Custom Enterprise quotation
      const isTrialPlan = isFreeTrialPlan(plan);
      let orderBillingCycle: string = isTrialPlan
        ? 'TRIAL'
        : normalizeSelectableBillingCycle(tenant.selectedBillingCycle || 'MONTHLY');
      let orderDurationCount = isTrialPlan ? FREE_TRIAL_DAYS : 1;
      let orderDurationUnit: DurationUnit = isTrialPlan
        ? 'DAYS'
        : getDefaultDurationUnit(orderBillingCycle);
      let orderDurationDays = isTrialPlan
        ? FREE_TRIAL_DAYS
        : getBillingCycleDurationDays(orderBillingCycle, plan.durationDays);
      let orderAnnualSaving = 0;
      let orderQuoteId: string | null = null;
      let authoritativeBasePrice: number | null = null;

      if (isTrialPlan) {
        orderBillingCycle = 'TRIAL';
        orderDurationCount = FREE_TRIAL_DAYS;
        orderDurationUnit = 'DAYS';
        orderDurationDays = FREE_TRIAL_DAYS;
        orderAnnualSaving = 0;
        authoritativeBasePrice = 0;
      } else if (plan.isCustom) {
        const quote = await this.getTenantActiveApprovedQuote(tenant.id, tenant.selectedQuoteId || null);
        if (!quote || quote.agreedPrice <= 0) {
          throw Object.assign(
            new Error('Custom Enterprise payment cannot proceed without an approved, unexpired Super Admin quotation.'),
            { statusCode: 403, code: 'CUSTOM_QUOTE_REQUIRED' }
          );
        }
        orderBillingCycle = normalizeSelectableBillingCycle(quote.billingCycle || 'CUSTOM');
        orderDurationCount = 1;
        orderDurationUnit = 'DAYS';
        orderDurationDays = Math.max(1, Number(quote.durationDays || 365));
        orderQuoteId = quote.id;
        authoritativeBasePrice = quote.agreedPrice;
      } else {
        if (orderBillingCycle === 'CUSTOM') orderBillingCycle = 'MONTHLY';
        const durCheck = validateDurationCount(orderBillingCycle, tenant.selectedDurationCount ?? 1);
        if (!durCheck.valid) {
          throw Object.assign(
            new Error(durCheck.error || 'Invalid subscription duration.'),
            { statusCode: 400, code: 'INVALID_DURATION' }
          );
        }
        orderDurationCount = durCheck.count;
        orderDurationUnit = durCheck.unit;
        const unitBasePrice = resolvePlanBasePrice(plan, orderBillingCycle);
        authoritativeBasePrice = unitBasePrice !== null
          ? Number((unitBasePrice * orderDurationCount).toFixed(2))
          : null;
        orderDurationDays = getBillingPeriodDurationDays(new Date(), orderBillingCycle, plan.durationDays, orderDurationCount);
        orderAnnualSaving = orderBillingCycle === 'YEARLY'
          ? Number((computeAnnualSaving(plan.monthlyPrice, plan.yearlyPrice) * orderDurationCount).toFixed(2))
          : 0;
      }

      if (authoritativeBasePrice === null || !Number.isFinite(authoritativeBasePrice) || authoritativeBasePrice < 0) {
        throw Object.assign(
          new Error(`Package "${plan.name}" does not have a valid ${orderBillingCycle} price configured.`),
          { statusCode: 400, code: 'INVALID_PLAN_PRICE' }
        );
      }

      const pricing = computeSubscriptionPricing(authoritativeBasePrice);
      const orderDurationLabel = formatDurationLabel(orderDurationCount, orderDurationUnit, orderDurationDays);
      const cleanIdemp = String(idempotencyKey || `idemp-${tenant.id}-${plan.id}-${orderBillingCycle}-${orderDurationCount}-${crypto.randomBytes(8).toString('hex')}`)
        .trim()
        .replace(/[^a-zA-Z0-9._:-]/g, '')
        .slice(0, 128);

      // 1. Check caller-supplied idempotency key (global uniqueness guard)
      const [existingByKey]: any = await lockConn.query(
        'SELECT * FROM `saas_payment_orders` WHERE `idempotency_key` = ? LIMIT 1',
        [cleanIdemp]
      );
      if (Array.isArray(existingByKey) && existingByKey.length > 0) {
        const existingRow = existingByKey[0];
        if (String(existingRow.tenant_id) !== tenant.id) {
          throw Object.assign(new Error('Idempotency key conflicts with another payment order.'), {
            statusCode: 409,
            code: 'IDEMPOTENCY_KEY_CONFLICT'
          });
        }
        const existingStatus = String(existingRow.status || '').toUpperCase();
        const existingSubunits = Math.round(Number(existingRow.total_amount || 0) * 100);
        const existingCurrency = String(existingRow.currency || 'INR').trim().toUpperCase();
        const existingCycle = String(existingRow.billing_cycle || '').toUpperCase();
        const existingDurCount = Math.max(1, Math.floor(Number(existingRow.duration_count || 1)));
        const existingDurUnit = String(existingRow.duration_unit || getDefaultDurationUnit(existingCycle)).toUpperCase();
        const matchesSelection =
          String(existingRow.plan_id) === plan.id &&
          existingCycle === orderBillingCycle &&
          existingDurCount === orderDurationCount &&
          existingDurUnit === orderDurationUnit &&
          existingSubunits === pricing.totalAmountSubunits &&
          existingCurrency === planCurrency;

        if (!matchesSelection) {
          throw Object.assign(
            new Error('Payment request key does not match the currently selected package, billing cycle, duration, or amount. Please retry.'),
            { statusCode: 409, code: 'IDEMPOTENCY_KEY_CONFLICT' }
          );
        }

        if (existingStatus === 'VERIFIED' || existingStatus === 'TRIAL_NO_PAYMENT') {
          return {
            order: this.mapPaymentOrderRow(existingRow),
            gateway: paymentGatewayService.getPublicGatewayConfig(),
            context: await this.getOnboardingContext(tenant.id),
            reused: true,
            alreadyVerified: true
          };
        }

        if (existingStatus === 'PAYMENT_PENDING' && existingRow.gateway_order_id) {
          return {
            order: this.mapPaymentOrderRow(existingRow),
            gateway: paymentGatewayService.getPublicGatewayConfig(),
            context: await this.getOnboardingContext(tenant.id),
            reused: true
          };
        }

        if (existingStatus === 'FAILED') {
          throw Object.assign(
            new Error('The previous payment attempt failed. Please click Retry Payment to start a new order.'),
            { statusCode: 409, code: 'IDEMPOTENCY_ORDER_FAILED' }
          );
        }
      }

      // 2. Reuse active PAYMENT_PENDING order for identical tenant + plan + billing_cycle + duration + amount + currency
      //    so refreshes, double-clicks, or network drops never create duplicate gateway orders.
      if (pricing.totalAmount > 0 && tenant.onboardingStatus !== 'PAYMENT_FAILED') {
        const [activePendingRows]: any = await lockConn.query(
          `SELECT * FROM \`saas_payment_orders\`
           WHERE \`tenant_id\` = ? AND \`plan_id\` = ? AND \`billing_cycle\` = ?
             AND \`duration_count\` = ? AND \`duration_unit\` = ?
             AND \`provider\` = 'RAZORPAY'
             AND \`status\` = 'PAYMENT_PENDING' AND \`gateway_order_id\` IS NOT NULL
             AND \`created_at\` >= DATE_SUB(NOW(), INTERVAL 6 HOUR)
           ORDER BY \`created_at\` DESC LIMIT 1`,
          [tenant.id, plan.id, orderBillingCycle, orderDurationCount, orderDurationUnit]
        );
        if (Array.isArray(activePendingRows) && activePendingRows.length > 0) {
          const pendingRow = activePendingRows[0];
          const pendingSubunits = Math.round(Number(pendingRow.total_amount || 0) * 100);
          const pendingCurrency = String(pendingRow.currency || 'INR').trim().toUpperCase();
          if (pendingSubunits === pricing.totalAmountSubunits && pendingCurrency === planCurrency) {
            return {
              order: this.mapPaymentOrderRow(pendingRow),
              gateway: paymentGatewayService.getPublicGatewayConfig(),
              context: await this.getOnboardingContext(tenant.id),
              reused: true
            };
          }
        }
      }

      const orderId = `po-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const orderRef = `SU-ORD-${new Date().getFullYear()}-${Date.now().toString(36).toUpperCase().slice(-6)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      // Free Trial (server-confirmed price === 0): enforces exact FREE_TRIAL_DAYS (7 days) & PENDING_ADMIN_APPROVAL
      if (pricing.totalAmount === 0) {
        const [priorTrialRows]: any = await lockConn.query(
          `SELECT \`id\` FROM \`saas_payment_orders\`
           WHERE \`tenant_id\` = ? AND (\`provider\` = 'FREE_TRIAL' OR \`status\` = 'TRIAL_NO_PAYMENT')
           LIMIT 1`,
          [tenant.id]
        );
        if (Array.isArray(priorTrialRows) && priorTrialRows.length > 0) {
          throw Object.assign(
            new Error('This organization has already submitted or used its one-time 7-day free trial. Please choose a paid plan.'),
            { statusCode: 409, code: 'FREE_TRIAL_ALREADY_USED' }
          );
        }
        let txStarted = false;
        try {
          await lockConn.beginTransaction();
          txStarted = true;
          await lockConn.query(
            `INSERT INTO \`saas_payment_orders\`
             (\`id\`, \`order_ref\`, \`idempotency_key\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`,
              \`billing_cycle\`, \`duration_days\`, \`duration_count\`, \`duration_unit\`,
              \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`,
              \`currency\`, \`provider\`, \`status\`, \`metadata_json\`)
             VALUES (?, ?, ?, ?, ?, ?, 'TRIAL', ?, ?, 'DAYS', 0, 0, 0, 0, ?, 'FREE_TRIAL', 'CREATED', ?)`,
            [
              orderId,
              orderRef,
              cleanIdemp,
              tenant.id,
              plan.id,
              plan.name,
              FREE_TRIAL_DAYS,
              FREE_TRIAL_DAYS,
              planCurrency,
              JSON.stringify({ source: 'FREE_TRIAL', enforcedDurationDays: FREE_TRIAL_DAYS })
            ]
          );
          const [orderRows]: any = await lockConn.query(
            'SELECT * FROM `saas_payment_orders` WHERE `id` = ? LIMIT 1 FOR UPDATE',
            [orderId]
          );
          const settled = await this.settlePaymentOrderInTransaction(lockConn, {
            orderRow: orderRows[0],
            gatewayPaymentId: `TRIAL-${orderRef}`,
            gatewaySignature: '',
            source: 'FREE_TRIAL',
            actorEmail
          });
          await lockConn.commit();
          txStarted = false;

          await this.appendAuditLog({
            actorScope: 'TENANT_USER',
            actorId: tenant.id,
            actorEmail: actorEmail || tenant.ownerEmail,
            tenantId: tenant.id,
            action: 'ORG_FREE_TRIAL_SUBMITTED_FOR_APPROVAL',
            resource: 'saas_payment_orders',
            details: { orderRef, planName: plan.name, durationDays: FREE_TRIAL_DAYS }
          }).catch(() => {});

          await this.createSaasNotification({
            tenantId: tenant.id,
            type: 'ORG_APPROVAL_PENDING',
            severity: 'INFO',
            title: `Approval Needed: ${tenant.companyName}`,
            message: `${FREE_TRIAL_DAYS}-day free trial registration (${plan.name}) submitted and awaiting Super Admin approval.`
          }).catch(() => {});

          return {
            order: settled.order,
            gateway: paymentGatewayService.getPublicGatewayConfig(),
            context: await this.getOnboardingContext(tenant.id),
            freeTrialSubmitted: true
          };
        } catch (err) {
          if (txStarted) await lockConn.rollback().catch(() => {});
          throw err;
        }
      }

      // Paid package: create order exclusively server-side with trusted package pricing
      let gatewayOrder;
      try {
        gatewayOrder = await paymentGatewayService.createGatewayOrder({
          amountInr: pricing.totalAmount,
          amountSubunits: pricing.totalAmountSubunits,
          currency: planCurrency,
          receipt: orderRef,
          notes: {
            tenantId: tenant.id,
            companyName: String(tenant.companyName || '').slice(0, 80),
            planId: plan.id,
            planCode: plan.code,
            billingCycle: orderBillingCycle,
            durationCount: String(orderDurationCount),
            durationUnit: orderDurationUnit,
            durationLabel: orderDurationLabel,
            ...(orderQuoteId ? { quoteId: orderQuoteId } : {}),
            orderRef
          }
        });
      } catch (gwErr: any) {
        const failureReason = String(gwErr?.safeMessage || gwErr?.message || 'Gateway order creation failed').slice(0, 450);
        const failureMeta = JSON.stringify({
          origin: gwErr?.origin || 'BACKEND',
          code: gwErr?.code || 'PAYMENT_GATEWAY_ORDER_FAILED',
          gatewayStatus: gwErr?.gatewayStatus || null,
          gatewayError: gwErr?.gatewayError || null,
          gatewayRequest: gwErr?.gatewayRequest || null
        });
        try {
          await lockConn.query(
            `INSERT INTO \`saas_payment_orders\`
             (\`id\`, \`order_ref\`, \`idempotency_key\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`,
              \`billing_cycle\`, \`duration_days\`, \`duration_count\`, \`duration_unit\`, \`quote_id\`, \`annual_saving\`, \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`,
              \`currency\`, \`provider\`, \`gateway_order_id\`, \`status\`, \`failure_reason\`, \`metadata_json\`)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RAZORPAY', NULL, 'FAILED', ?, ?)`,
            [
              orderId,
              orderRef,
              cleanIdemp,
              tenant.id,
              plan.id,
              plan.name,
              orderBillingCycle,
              orderDurationDays,
              orderDurationCount,
              orderDurationUnit,
              orderQuoteId,
              orderAnnualSaving,
              pricing.subtotal,
              pricing.gstRate,
              pricing.gstAmount,
              pricing.totalAmount,
              planCurrency,
              failureReason,
              failureMeta
            ]
          );
        } catch (persistErr: any) {
          if (String(persistErr?.code || '').toUpperCase() !== 'ER_DUP_ENTRY') {
            console.warn('[Payment Order] Could not persist failed gateway attempt:', persistErr?.message || persistErr);
          }
        }
        await this.appendAuditLog({
          actorScope: 'TENANT_USER',
          actorId: tenant.id,
          actorEmail: actorEmail || tenant.ownerEmail,
          tenantId: tenant.id,
          action: 'ORG_PAYMENT_ORDER_FAILED',
          resource: 'saas_payment_orders',
          details: {
            orderRef,
            billingCycle: orderBillingCycle,
            durationCount: orderDurationCount,
            durationUnit: orderDurationUnit,
            origin: gwErr?.origin || 'BACKEND',
            code: gwErr?.code || 'PAYMENT_GATEWAY_ORDER_FAILED',
            gatewayStatus: gwErr?.gatewayStatus || null,
            gatewayError: gwErr?.gatewayError || null
          }
        }).catch(() => {});
        throw gwErr;
      }

      const orderMetadata = JSON.stringify({
        gatewayMode: gatewayOrder.mode,
        gatewayStatus: gatewayOrder.status,
        amountSubunits: gatewayOrder.amountSubunits,
        billingCycle: orderBillingCycle,
        durationCount: orderDurationCount,
        durationUnit: orderDurationUnit,
        durationLabel: orderDurationLabel,
        annualSaving: orderAnnualSaving,
        quoteId: orderQuoteId
      });

      let txStarted = false;
      try {
        await lockConn.beginTransaction();
        txStarted = true;
        await lockConn.query(
          `INSERT INTO \`saas_payment_orders\`
           (\`id\`, \`order_ref\`, \`idempotency_key\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`,
            \`billing_cycle\`, \`duration_days\`, \`duration_count\`, \`duration_unit\`, \`quote_id\`, \`annual_saving\`, \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`,
            \`currency\`, \`provider\`, \`gateway_order_id\`, \`status\`, \`metadata_json\`)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAYMENT_PENDING', ?)`,
          [
            orderId,
            orderRef,
            cleanIdemp,
            tenant.id,
            plan.id,
            plan.name,
            orderBillingCycle,
            orderDurationDays,
            orderDurationCount,
            orderDurationUnit,
            orderQuoteId,
            orderAnnualSaving,
            pricing.subtotal,
            pricing.gstRate,
            pricing.gstAmount,
            pricing.totalAmount,
            gatewayOrder.currency,
            gatewayOrder.provider,
            gatewayOrder.gatewayOrderId,
            orderMetadata
          ]
        );

        await lockConn.query(
          `UPDATE \`saas_tenants\`
           SET \`onboarding_status\` = 'PAYMENT_PENDING', \`last_payment_order_id\` = ?
           WHERE \`id\` = ? AND \`onboarding_status\` IN ('PACKAGE_SELECTED', 'PAYMENT_FAILED', 'PAYMENT_PENDING')`,
          [orderId, tenant.id]
        );

        await lockConn.commit();
        txStarted = false;
      } catch (dbErr: any) {
        if (txStarted) await lockConn.rollback().catch(() => {});
        if (String(dbErr?.code || '').toUpperCase() === 'ER_DUP_ENTRY') {
          const [winnerRows]: any = await lockConn.query(
            'SELECT * FROM `saas_payment_orders` WHERE `idempotency_key` = ? AND `tenant_id` = ? LIMIT 1',
            [cleanIdemp, tenant.id]
          );
          if (Array.isArray(winnerRows) && winnerRows[0]) {
            return {
              order: this.mapPaymentOrderRow(winnerRows[0]),
              gateway: paymentGatewayService.getPublicGatewayConfig(),
              context: await this.getOnboardingContext(tenant.id),
              reused: true
            };
          }
        }
        throw dbErr;
      }

      await this.appendAuditLog({
        actorScope: 'TENANT_USER',
        actorId: tenant.id,
        actorEmail: actorEmail || tenant.ownerEmail,
        tenantId: tenant.id,
        action: 'ORG_PAYMENT_ORDER_CREATED',
        resource: 'saas_payment_orders',
        details: {
          orderRef,
          gatewayOrderId: gatewayOrder.gatewayOrderId,
          gatewayMode: gatewayOrder.mode,
          totalAmount: pricing.totalAmount,
          currency: gatewayOrder.currency
        }
      }).catch(() => {});

      const [createdRows]: any = await lockConn.query(
        'SELECT * FROM `saas_payment_orders` WHERE `id` = ? LIMIT 1',
        [orderId]
      );
      return {
        order: createdRows?.[0] ? this.mapPaymentOrderRow(createdRows[0]) : null,
        gateway: paymentGatewayService.getPublicGatewayConfig(),
        context: await this.getOnboardingContext(tenant.id),
        reused: false
      };
    } finally {
      if (lockAcquired) {
        await lockConn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
      }
      lockConn.release();
    }
  }

  public async verifyOnboardingPaymentCallback(
    tenantId: string,
    payload: {
      orderRef?: string;
      gatewayOrderId: string;
      gatewayPaymentId: string;
      gatewaySignature: string;
    },
    actorEmail: string
  ): Promise<{ verified: boolean; alreadyProcessed: boolean; order: any; context: any }> {
    const gatewayOrderId = String(payload.gatewayOrderId || '').trim();
    const gatewayPaymentId = String(payload.gatewayPaymentId || '').trim();
    const gatewaySignature = String(payload.gatewaySignature || '').trim();

    if (!gatewayOrderId || !gatewayPaymentId || !gatewaySignature) {
      throw Object.assign(new Error('Missing payment verification parameters.'), {
        statusCode: 400,
        code: 'MISSING_PAYMENT_PROOF'
      });
    }

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);

    // Pre-verify order & signature before opening a write lock, and optionally cross-check Razorpay payment details
    const [preOrderRows]: any = await pool.query(
      'SELECT * FROM `saas_payment_orders` WHERE `tenant_id` = ? AND `gateway_order_id` = ? LIMIT 1',
      [tenantId, gatewayOrderId]
    );
    if (!Array.isArray(preOrderRows) || preOrderRows.length === 0) {
      throw Object.assign(new Error('Payment order not found for this organization.'), {
        statusCode: 404,
        code: 'PAYMENT_ORDER_NOT_FOUND'
      });
    }
    const preOrderRow = preOrderRows[0];

    if (payload.orderRef && String(payload.orderRef).trim() && String(payload.orderRef).trim() !== String(preOrderRow.order_ref)) {
      throw Object.assign(new Error('Payment order reference does not match the gateway order.'), {
        statusCode: 400,
        code: 'PAYMENT_ORDER_MISMATCH'
      });
    }

    if (String(preOrderRow.status).toUpperCase() === 'TRIAL_NO_PAYMENT') {
      throw Object.assign(new Error('Free trial order does not accept gateway payment callbacks.'), {
        statusCode: 409,
        code: 'INVALID_PAYMENT_ORDER_STATE'
      });
    }

    const sigValidPre = paymentGatewayService.verifyPaymentSignature({
      gatewayOrderId,
      gatewayPaymentId,
      gatewaySignature
    });

    // Defense-in-depth: confirm amount, currency, order ID, and status with Razorpay API outside DB row lock
    if (sigValidPre && String(preOrderRow.status).toUpperCase() !== 'VERIFIED' && paymentGatewayService.isConfigured()) {
      const expectedSubunits = Math.round(Number(preOrderRow.total_amount || 0) * 100);
      const expectedCurrency = String(preOrderRow.currency || 'INR').trim().toUpperCase();
      try {
        const fetchedPayment = await paymentGatewayService.fetchGatewayPayment(gatewayPaymentId);
        if (fetchedPayment.orderId && fetchedPayment.orderId !== gatewayOrderId) {
          throw Object.assign(new Error('Payment transaction does not belong to this order.'), {
            statusCode: 400,
            code: 'PAYMENT_ORDER_MISMATCH'
          });
        }
        if (fetchedPayment.currency && fetchedPayment.currency !== expectedCurrency) {
          throw Object.assign(new Error('Payment currency does not match the order currency.'), {
            statusCode: 400,
            code: 'PAYMENT_CURRENCY_MISMATCH'
          });
        }
        if (Number.isFinite(fetchedPayment.amountSubunits) && fetchedPayment.amountSubunits !== expectedSubunits) {
          throw Object.assign(new Error('Payment amount does not match the calculated order total.'), {
            statusCode: 400,
            code: 'PAYMENT_AMOUNT_MISMATCH'
          });
        }
        if (!['captured', 'authorized'].includes(fetchedPayment.status)) {
          throw Object.assign(
            new Error(`Payment was not completed at the gateway (status: ${fetchedPayment.status || 'unknown'}).`),
            { statusCode: 400, code: 'PAYMENT_NOT_CAPTURED' }
          );
        }
      } catch (lookupErr: any) {
        if (lookupErr?.isGatewayError) {
          // If gateway lookup is temporarily unreachable or timed out after valid HMAC-SHA256 proof,
          // log and proceed using cryptographic proof; reject explicit 400/404 mismatches.
          if (lookupErr.statusCode === 400 || lookupErr.statusCode === 404) {
            throw lookupErr;
          }
          console.warn(
            `[Payment Verification] Razorpay payment lookup skipped due to transient gateway error (${lookupErr.code}):`,
            lookupErr.message
          );
        } else {
          throw lookupErr;
        }
      }
    }

    const conn = await pool.getConnection();
    let txStarted = false;
    let settledResult: { alreadySettled: boolean; order: any; invoice: any } | null = null;

    try {
      await conn.beginTransaction();
      txStarted = true;

      const [orderRows]: any = await conn.query(
        'SELECT * FROM `saas_payment_orders` WHERE `tenant_id` = ? AND `gateway_order_id` = ? LIMIT 1 FOR UPDATE',
        [tenantId, gatewayOrderId]
      );
      if (!Array.isArray(orderRows) || orderRows.length === 0) {
        throw Object.assign(new Error('Payment order not found for this organization.'), {
          statusCode: 404,
          code: 'PAYMENT_ORDER_NOT_FOUND'
        });
      }
      const orderRow = orderRows[0];

      // Prevent replay across another order
      if (orderRow.gateway_payment_id && orderRow.gateway_payment_id !== gatewayPaymentId) {
        throw Object.assign(new Error('Payment order is already linked to a different transaction reference.'), {
          statusCode: 409,
          code: 'PAYMENT_CONFLICT'
        });
      }

      if (!sigValidPre) {
        const currentStatus = String(orderRow.status).toUpperCase();
        if (currentStatus !== 'VERIFIED' && currentStatus !== 'TRIAL_NO_PAYMENT') {
          await conn.query(
            `UPDATE \`saas_payment_orders\` SET \`status\` = 'FAILED', \`failure_reason\` = 'Invalid payment signature' WHERE \`id\` = ?`,
            [orderRow.id]
          );
          await conn.query(
            `UPDATE \`saas_tenants\` SET \`onboarding_status\` = 'PAYMENT_FAILED' WHERE \`id\` = ? AND \`onboarding_status\` = 'PAYMENT_PENDING'`,
            [tenantId]
          );
        }
        await conn.commit();
        txStarted = false;
        throw Object.assign(new Error('Payment signature verification failed. Transaction was not accepted.'), {
          statusCode: 400,
          code: 'INVALID_PAYMENT_SIGNATURE'
        });
      }

      settledResult = await this.settlePaymentOrderInTransaction(conn, {
        orderRow,
        gatewayPaymentId,
        gatewaySignature,
        source: 'CALLBACK',
        actorEmail
      });

      await conn.commit();
      txStarted = false;
    } catch (err) {
      if (txStarted) await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }

    if (settledResult && !settledResult.alreadySettled) {
      const tenant = await this.getTenantBySubdomainOrId(tenantId);
      await this.appendAuditLog({
        actorScope: 'TENANT_USER',
        actorId: tenantId,
        actorEmail: actorEmail || tenant?.ownerEmail || '',
        tenantId,
        action: 'ORG_PAYMENT_VERIFIED',
        resource: 'saas_payment_orders',
        details: {
          orderRef: settledResult.order.orderRef,
          gatewayOrderId,
          gatewayPaymentId,
          receiptNumber: settledResult.order.receiptNumber,
          totalAmount: settledResult.order.totalAmount
        }
      }).catch(() => {});

      await this.createSaasNotification({
        tenantId,
        type: 'ORG_APPROVAL_PENDING',
        severity: 'WARNING',
        title: `Payment Verified — Approval Needed: ${tenant?.companyName || tenantId}`,
        message: `Verified ₹${Number(settledResult.order.totalAmount || 0).toFixed(2)} for ${settledResult.order.planName} (Ref: ${gatewayPaymentId}).`
      }).catch(() => {});
    }

    return {
      verified: true,
      alreadyProcessed: Boolean(settledResult?.alreadySettled),
      order: settledResult?.order,
      context: await this.getOnboardingContext(tenantId)
    };
  }

  public async markOnboardingPaymentFailed(
    tenantId: string,
    orderRefOrGatewayOrderId: string,
    reason: string,
    actorEmail: string
  ): Promise<any> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const ref = String(orderRefOrGatewayOrderId || '').trim();
    const safeReason = String(reason || 'Payment cancelled or failed during checkout').slice(0, 400);

    const [rows]: any = await pool.query(
      'SELECT * FROM `saas_payment_orders` WHERE `tenant_id` = ? AND (`order_ref` = ? OR `gateway_order_id` = ? OR `id` = ?) LIMIT 1',
      [tenantId, ref, ref, ref]
    );
    if (Array.isArray(rows) && rows.length > 0) {
      const orderRow = rows[0];
      // Never downgrade an already verified payment
      if (['VERIFIED', 'TRIAL_NO_PAYMENT'].includes(String(orderRow.status).toUpperCase())) {
        return this.getOnboardingContext(tenantId);
      }
      await pool.query(
        `UPDATE \`saas_payment_orders\` SET \`status\` = 'FAILED', \`failure_reason\` = ? WHERE \`id\` = ?`,
        [safeReason, orderRow.id]
      );
      await pool.query(
        `UPDATE \`saas_tenants\` SET \`onboarding_status\` = 'PAYMENT_FAILED' WHERE \`id\` = ? AND \`onboarding_status\` IN ('PAYMENT_PENDING', 'PACKAGE_SELECTED')`,
        [tenantId]
      );
      await this.appendAuditLog({
        actorScope: 'TENANT_USER',
        actorId: tenantId,
        actorEmail,
        tenantId,
        action: 'ORG_PAYMENT_FAILED',
        resource: 'saas_payment_orders',
        details: { orderRef: orderRow.order_ref, reason: safeReason }
      }).catch(() => {});
    }

    return this.getOnboardingContext(tenantId);
  }

  public async processPaymentWebhookEvent(params: {
    provider: string;
    rawBody: Buffer | string;
    signatureHeader: string;
    eventIdHeader?: string;
    payload: any;
  }): Promise<{ accepted: boolean; duplicate?: boolean; action: string }> {
    const provider = String(params.provider || '').trim().toUpperCase();
    if (provider !== 'RAZORPAY') {
      throw Object.assign(new Error('Unsupported payment webhook provider.'), { statusCode: 400, code: 'UNSUPPORTED_PROVIDER' });
    }

    if (!paymentGatewayService.isWebhookConfigured()) {
      throw Object.assign(
        new Error('Payment webhook secret is not configured on this server. Set RAZORPAY_WEBHOOK_SECRET in server environment variables.'),
        { statusCode: 503, code: 'WEBHOOK_SECRET_NOT_CONFIGURED' }
      );
    }

    const valid = paymentGatewayService.verifyWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader
    });
    if (!valid) {
      throw Object.assign(new Error('Invalid webhook signature.'), { statusCode: 401, code: 'INVALID_WEBHOOK_SIGNATURE' });
    }

    const eventType = String(params.payload?.event || '').trim();
    const paymentEntity = params.payload?.payload?.payment?.entity || null;
    const orderEntity = params.payload?.payload?.order?.entity || null;
    const gatewayOrderId = String(paymentEntity?.order_id || orderEntity?.id || '').trim();
    const gatewayPaymentId = String(paymentEntity?.id || '').trim();
    const rawEventId =
      String(params.eventIdHeader || '').trim().slice(0, 191) ||
      `${provider}:${eventType}:${gatewayOrderId || 'no-ord'}:${gatewayPaymentId || 'no-pmt'}`.slice(0, 191);

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const conn = await pool.getConnection();
    let txStarted = false;
    let newlySettledTenantId: string | null = null;
    let settledOrderSummary: any = null;
    let action = 'IGNORED';

    try {
      await conn.beginTransaction();
      txStarted = true;

      // Deduplicate webhook events strictly inside DB transaction
      const [existingEvent]: any = await conn.query(
        'SELECT `event_id` FROM `saas_payment_webhook_events` WHERE `event_id` = ? LIMIT 1 FOR UPDATE',
        [rawEventId]
      );
      if (Array.isArray(existingEvent) && existingEvent.length > 0) {
        await conn.commit();
        txStarted = false;
        return { accepted: true, duplicate: true, action: 'DUPLICATE_SKIPPED' };
      }

      if (gatewayOrderId) {
        const [orderRows]: any = await conn.query(
          'SELECT * FROM `saas_payment_orders` WHERE `gateway_order_id` = ? LIMIT 1 FOR UPDATE',
          [gatewayOrderId]
        );
        const orderRow = Array.isArray(orderRows) && orderRows[0] ? orderRows[0] : null;

        if (orderRow) {
          const expectedSubunits = Math.round(Number(orderRow.total_amount || 0) * 100);
          const expectedCurrency = String(orderRow.currency || 'INR').trim().toUpperCase();

          if (eventType === 'payment.captured' || eventType === 'order.paid') {
            const reportedAmountRaw =
              paymentEntity?.amount !== undefined
                ? paymentEntity.amount
                : orderEntity?.amount_paid !== undefined
                  ? orderEntity.amount_paid
                  : orderEntity?.amount;
            const reportedCurrency = String(paymentEntity?.currency || orderEntity?.currency || expectedCurrency)
              .trim()
              .toUpperCase();

            if (paymentEntity?.status && String(paymentEntity.status).toLowerCase() === 'failed') {
              action = 'IGNORED_FAILED_ENTITY';
            } else if (reportedAmountRaw !== undefined && Number(reportedAmountRaw) !== expectedSubunits) {
              action = 'AMOUNT_MISMATCH_REJECTED';
              console.error('[Payment Webhook] Amount mismatch rejected', {
                eventId: rawEventId,
                gatewayOrderId,
                expectedSubunits,
                reportedAmount: Number(reportedAmountRaw)
              });
            } else if (reportedCurrency !== expectedCurrency) {
              action = 'CURRENCY_MISMATCH_REJECTED';
              console.error('[Payment Webhook] Currency mismatch rejected', {
                eventId: rawEventId,
                gatewayOrderId,
                expectedCurrency,
                reportedCurrency
              });
            } else {
              const effectivePaymentId = gatewayPaymentId || `wh-${gatewayOrderId}`;
              if (orderRow.gateway_payment_id && String(orderRow.gateway_payment_id) !== effectivePaymentId) {
                action = 'PAYMENT_CONFLICT_REJECTED';
              } else {
                const settled = await this.settlePaymentOrderInTransaction(conn, {
                  orderRow,
                  gatewayPaymentId: effectivePaymentId,
                  gatewaySignature: String(params.signatureHeader || '').slice(0, 250),
                  source: 'WEBHOOK',
                  actorEmail: 'razorpay-webhook'
                });
                action = settled.alreadySettled ? 'ALREADY_VERIFIED' : 'PAYMENT_VERIFIED_VIA_WEBHOOK';
                if (!settled.alreadySettled) {
                  newlySettledTenantId = String(orderRow.tenant_id);
                  settledOrderSummary = settled.order;
                }
              }
            }
          } else if (eventType === 'payment.failed') {
            if (!['VERIFIED', 'TRIAL_NO_PAYMENT'].includes(String(orderRow.status).toUpperCase())) {
              const reason = String(paymentEntity?.error_description || paymentEntity?.error_reason || 'Payment failed at gateway').slice(0, 400);
              await conn.query(
                `UPDATE \`saas_payment_orders\` SET \`status\` = 'FAILED', \`failure_reason\` = ?, \`gateway_payment_id\` = COALESCE(\`gateway_payment_id\`, ?) WHERE \`id\` = ?`,
                [reason, gatewayPaymentId || null, orderRow.id]
              );
              await conn.query(
                `UPDATE \`saas_tenants\` SET \`onboarding_status\` = 'PAYMENT_FAILED' WHERE \`id\` = ? AND \`onboarding_status\` IN ('PAYMENT_PENDING', 'PACKAGE_SELECTED')`,
                [orderRow.tenant_id]
              );
              action = 'PAYMENT_MARKED_FAILED';
            } else {
              action = 'IGNORED_ALREADY_VERIFIED';
            }
          }
        }
      }

      await conn.query(
        `INSERT INTO \`saas_payment_webhook_events\` (\`event_id\`, \`provider\`, \`event_type\`, \`gateway_order_id\`, \`gateway_payment_id\`, \`payload_json\`, \`processing_status\`)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          rawEventId,
          provider,
          eventType || 'unknown',
          gatewayOrderId || null,
          gatewayPaymentId || null,
          JSON.stringify(params.payload || {}).slice(0, 16000),
          action
        ]
      );

      await conn.commit();
      txStarted = false;
    } catch (err: any) {
      if (txStarted) await conn.rollback().catch(() => {});
      if (String(err?.code || '').toUpperCase() === 'ER_DUP_ENTRY') {
        return { accepted: true, duplicate: true, action: 'DUPLICATE_SKIPPED' };
      }
      throw err;
    } finally {
      conn.release();
    }

    if (newlySettledTenantId && settledOrderSummary) {
      const tenant = await this.getTenantBySubdomainOrId(newlySettledTenantId);
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: 'webhook:razorpay',
        actorEmail: 'webhook@razorpay',
        tenantId: newlySettledTenantId,
        action: 'ORG_PAYMENT_VERIFIED_WEBHOOK',
        resource: 'saas_payment_orders',
        details: { orderRef: settledOrderSummary.orderRef, gatewayOrderId, gatewayPaymentId }
      }).catch(() => {});
      await this.createSaasNotification({
        tenantId: newlySettledTenantId,
        type: 'ORG_APPROVAL_PENDING',
        severity: 'WARNING',
        title: `Payment Verified (Webhook): ${tenant?.companyName || newlySettledTenantId}`,
        message: `₹${Number(settledOrderSummary.totalAmount || 0).toFixed(2)} verified via webhook. Organization ready for Super Admin approval.`
      }).catch(() => {});
    }

    return { accepted: true, action };
  }

  public async approveOrganization(
    tenantId: string,
    actor: SaasOwnerRecord
  ): Promise<{ tenant: TenantRecord; subscription: EffectiveSubscriptionInfo; emailResult: any }> {
    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const conn = await pool.getConnection();
    let txStarted = false;
    let plan: SubscriptionPlanRecord | null = null;
    let startIso = nowIso();
    let endIso = nowIso();

    try {
      await conn.beginTransaction();
      txStarted = true;

      const [tRows]: any = await conn.query(
        'SELECT * FROM `saas_tenants` WHERE `id` = ? OR LOWER(`subdomain`) = ? LIMIT 1 FOR UPDATE',
        [tenantId, String(tenantId).toLowerCase()]
      );
      if (!Array.isArray(tRows) || tRows.length === 0) {
        throw Object.assign(new Error('Organization not found.'), { statusCode: 404 });
      }
      const tenant = this.mapTenantRow(tRows[0]);

      if (tenant.onboardingStatus === 'APPROVED' && tenant.status === 'ACTIVE') {
        throw Object.assign(new Error('Organization is already approved and active.'), {
          statusCode: 409,
          code: 'ALREADY_APPROVED'
        });
      }
      if (!['PENDING_ADMIN_APPROVAL', 'PAYMENT_VERIFIED'].includes(tenant.onboardingStatus)) {
        throw Object.assign(
          new Error(`Cannot approve organization in "${tenant.onboardingStatus}" status. Verified payment or trial submission is required first.`),
          { statusCode: 400, code: 'PAYMENT_NOT_VERIFIED' }
        );
      }

      const [pRows]: any = await conn.query(
        'SELECT * FROM `saas_subscription_plans` WHERE `id` = ? LIMIT 1',
        [tenant.selectedPlanId || tenant.currentPlanId]
      );
      if (!Array.isArray(pRows) || pRows.length === 0) {
        throw Object.assign(new Error('Selected subscription plan not found.'), { statusCode: 400 });
      }
      plan = this.mapPlanRow(pRows[0]);

      // Resolve verified payment order so approval locks in the exact paid billing cycle, duration, amount & custom quote limits
      const [poRows]: any = await conn.query(
        `SELECT * FROM \`saas_payment_orders\`
         WHERE \`tenant_id\` = ? AND \`status\` IN ('VERIFIED', 'TRIAL_NO_PAYMENT')
         ORDER BY \`verified_at\` DESC, \`created_at\` DESC LIMIT 1`,
        [tenant.id]
      );
      const verifiedOrder = Array.isArray(poRows) && poRows[0] ? poRows[0] : null;

      // Double-check verified payment record exists server-side (unless free trial price === 0)
      if (!verifiedOrder && !tenant.paymentVerified && Number(plan.price) > 0) {
        throw Object.assign(new Error('Verified payment record not found. Cannot approve an unpaid organization.'), {
          statusCode: 400,
          code: 'PAYMENT_NOT_VERIFIED'
        });
      }

      const isTrialApproval =
        isFreeTrialPlan(plan) ||
        String(verifiedOrder?.billing_cycle || tenant.selectedBillingCycle || '').toUpperCase() === 'TRIAL' ||
        String(verifiedOrder?.provider || '').toUpperCase() === 'FREE_TRIAL';
      const paidBillingCycle = (
        isTrialApproval
          ? 'TRIAL'
          : String(verifiedOrder?.billing_cycle || tenant.selectedBillingCycle || plan.billingCycle || 'MONTHLY').toUpperCase()
      ) as BillingCycle;
      const now = new Date();
      const isCustomQuoteOrder = !isTrialApproval && Boolean(verifiedOrder?.quote_id || tenant.selectedQuoteId || paidBillingCycle === 'CUSTOM');
      const paidDurationCount = isTrialApproval
        ? FREE_TRIAL_DAYS
        : isCustomQuoteOrder
          ? 1
          : Math.max(1, Math.floor(Number(verifiedOrder?.duration_count ?? tenant.selectedDurationCount ?? 1)));
      const paidDurationUnit: DurationUnit = isTrialApproval || isCustomQuoteOrder
        ? 'DAYS'
        : (String(verifiedOrder?.duration_unit || tenant.selectedDurationUnit || getDefaultDurationUnit(paidBillingCycle)).toUpperCase() as DurationUnit);
      const paidDurationLabel = isTrialApproval
        ? `${FREE_TRIAL_DAYS} Days`
        : formatDurationLabel(
            paidDurationCount,
            paidDurationUnit,
            verifiedOrder?.duration_days || getBillingCycleDurationDays(paidBillingCycle, plan.durationDays)
          );
      const endDate = isTrialApproval
        ? addBillingPeriod(now, 'TRIAL', FREE_TRIAL_DAYS, 1)
        : isCustomQuoteOrder
          ? new Date(now.getTime() + Math.max(1, Number(verifiedOrder?.duration_days || getBillingCycleDurationDays(paidBillingCycle, plan.durationDays))) * 86400 * 1000)
          : addBillingPeriod(now, paidBillingCycle, plan.durationDays, paidDurationCount);
      startIso = now.toISOString();
      endIso = endDate.toISOString();
      const nextSubStatus = isTrialApproval ? 'TRIAL' : 'ACTIVE';

      let effectiveMaxUsers = plan.maxUsers;
      let effectiveMaxStorageMb = plan.maxStorageMb;
      let effectiveMaxActiveProjects = plan.maxActiveProjects;
      let effectiveMaxLeads = plan.maxLeads;
      let effectiveMaxWarehouses = plan.maxWarehouses;
      let effectiveMaxBranches = plan.maxBranches;
      let effectiveGraceDays = isTrialApproval ? 0 : plan.gracePeriodDays;
      let effectiveModules = plan.enabledModules;
      let effectiveMenuPermissions = plan.enabledMenuPermissions;

      if (verifiedOrder?.quote_id || tenant.selectedQuoteId) {
        const [qRows]: any = await conn.query(
          'SELECT * FROM `saas_custom_quotes` WHERE `id` = ? AND `tenant_id` = ? LIMIT 1',
          [verifiedOrder?.quote_id || tenant.selectedQuoteId, tenant.id]
        );
        if (Array.isArray(qRows) && qRows[0]) {
          const q = qRows[0];
          effectiveMaxUsers = Number(q.max_users || effectiveMaxUsers);
          effectiveMaxStorageMb = Number(q.max_storage_mb || effectiveMaxStorageMb);
          effectiveMaxActiveProjects = Number(q.max_active_projects || effectiveMaxActiveProjects);
          effectiveMaxLeads = Number(q.max_leads || effectiveMaxLeads);
          effectiveMaxWarehouses = q.max_warehouses !== null && q.max_warehouses !== undefined && Number(q.max_warehouses) > 0
            ? Math.floor(Number(q.max_warehouses))
            : effectiveMaxWarehouses;
          effectiveMaxBranches = q.max_branches !== null && q.max_branches !== undefined ? Number(q.max_branches) : effectiveMaxBranches;
          effectiveGraceDays = Number(q.grace_period_days ?? effectiveGraceDays);
          effectiveModules = safeJsonArray(q.enabled_modules_json, effectiveModules);
          effectiveMenuPermissions = q.enabled_menu_permissions_json
            ? normalizeMenuPermissions(safeJsonArray(q.enabled_menu_permissions_json), effectiveModules, [...ALL_ERP_MODULES])
            : deriveDefaultMenuKeysFromModules(effectiveModules, [...ALL_ERP_MODULES]);
        }
      }

      const verifiedAmount = verifiedOrder
        ? Number(verifiedOrder.total_amount || 0)
        : computeSubscriptionPricing(
            Number(((resolvePlanBasePrice(plan, paidBillingCycle) ?? plan.price) * paidDurationCount).toFixed(2))
          ).totalAmount;

      await conn.query(
        `UPDATE \`saas_tenants\`
         SET \`status\` = 'ACTIVE', \`onboarding_status\` = 'APPROVED', \`subscription_status\` = ?,
             \`current_plan_id\` = ?, \`selected_billing_cycle\` = ?,
             \`selected_duration_count\` = ?, \`selected_duration_unit\` = ?,
             \`pricing_version\` = ?,
             \`subscription_start_date\` = ?, \`subscription_end_date\` = ?,
             \`grace_period_days\` = ?, \`user_limit_override\` = ?, \`storage_limit_mb_override\` = ?,
             \`active_project_limit_override\` = ?, \`lead_limit_override\` = ?, \`warehouse_limit_override\` = ?, \`branch_limit_override\` = ?,
             \`enabled_modules_override_json\` = ?, \`enabled_menu_permissions_override_json\` = ?, \`approved_by\` = ?, \`approved_at\` = NOW(),
             \`suspension_reason\` = NULL, \`rejection_reason\` = NULL
         WHERE \`id\` = ?`,
        [
          nextSubStatus,
          plan.id,
          paidBillingCycle,
          paidDurationCount,
          paidDurationUnit,
          plan.pricingVersion || OFFICIAL_PRICING_VERSION,
          toMysqlDatetime(startIso),
          toMysqlDatetime(endIso),
          effectiveGraceDays,
          verifiedOrder?.quote_id ? effectiveMaxUsers : null,
          verifiedOrder?.quote_id ? effectiveMaxStorageMb : null,
          verifiedOrder?.quote_id ? effectiveMaxActiveProjects : null,
          verifiedOrder?.quote_id ? effectiveMaxLeads : null,
          verifiedOrder?.quote_id ? effectiveMaxWarehouses : null,
          verifiedOrder?.quote_id ? effectiveMaxBranches : null,
          verifiedOrder?.quote_id ? JSON.stringify(effectiveModules) : null,
          verifiedOrder?.quote_id ? JSON.stringify(effectiveMenuPermissions) : null,
          actor.email,
          tenant.id
        ]
      );

      const subId = `tsub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      await conn.query(
        `INSERT INTO \`saas_tenant_subscriptions\`
         (\`id\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`, \`billing_cycle\`, \`action_type\`, \`amount\`,
          \`currency\`, \`start_date\`, \`end_date\`, \`grace_period_days\`, \`max_users\`, \`max_storage_mb\`,
          \`enabled_modules_json\`, \`enabled_menu_permissions_json\`, \`status\`, \`created_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        [
          subId, tenant.id, plan.id, plan.name, paidBillingCycle, verifiedAmount, plan.currency,
          toMysqlDatetime(startIso), toMysqlDatetime(endIso), effectiveGraceDays,
          effectiveMaxUsers, effectiveMaxStorageMb, JSON.stringify(effectiveModules),
          JSON.stringify(effectiveMenuPermissions),
          actor.email,
          verifiedOrder?.quote_id
            ? `Approved after verified Custom Enterprise quote payment (${verifiedOrder.order_ref})`
            : `Approved after verified payment (${paidBillingCycle}, ${paidDurationLabel})`
        ]
      );

      await conn.commit();
      txStarted = false;
    } catch (err) {
      if (txStarted) await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }

    const updatedTenant = (await this.getTenantBySubdomainOrId(tenantId))!;
    const mainDomain = this.getMainDomain();
    const loginUrl = `https://${mainDomain}/${updatedTenant.subdomain}/login`;

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor.id,
      actorEmail: actor.email,
      tenantId: updatedTenant.id,
      action: 'ORG_APPROVED',
      resource: 'saas_tenants',
      details: { planName: plan?.name, startDate: startIso, endDate: endIso, loginUrl }
    }).catch(() => {});

    await this.createSaasNotification({
      tenantId: updatedTenant.id,
      type: 'ORG_APPROVED',
      severity: 'INFO',
      title: `Organization Approved: ${updatedTenant.companyName}`,
      message: `Approved by ${actor.email}. Active workspace: ${loginUrl}`
    }).catch(() => {});

    const emailResult = await sendOrganizationApprovedEmail({
      to: updatedTenant.ownerEmail,
      ownerName: updatedTenant.ownerName,
      companyName: updatedTenant.companyName,
      planName: plan?.name || 'Subscription Plan',
      loginUrl,
      subscriptionEndDate: endIso
    });

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor.id,
      actorEmail: actor.email,
      tenantId: updatedTenant.id,
      action: emailResult.sent ? 'ORG_APPROVAL_EMAIL_SENT' : 'ORG_APPROVAL_EMAIL_SKIPPED',
      resource: 'email',
      details: { to: updatedTenant.ownerEmail, ...emailResult }
    }).catch(() => {});

    return {
      tenant: updatedTenant,
      subscription: this.evaluateSubscription(updatedTenant, plan),
      emailResult
    };
  }

  public async rejectOrganization(
    tenantId: string,
    reason: string,
    actor: SaasOwnerRecord
  ): Promise<{ tenant: TenantRecord; emailResult: any }> {
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 5) {
      throw Object.assign(new Error('A clear rejection reason (minimum 5 characters) is mandatory.'), {
        statusCode: 400,
        code: 'REJECTION_REASON_REQUIRED'
      });
    }

    const pool = await this.tryGetRawPool();
    await this.ensureOnboardingSchemaReady(pool);
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Organization not found.'), { statusCode: 404 });

    if (existing.onboardingStatus === 'APPROVED' && existing.status === 'ACTIVE') {
      throw Object.assign(new Error('Approved active organizations should be suspended rather than rejected.'), {
        statusCode: 400,
        code: 'CANNOT_REJECT_ACTIVE'
      });
    }

    await pool.query(
      `UPDATE \`saas_tenants\`
       SET \`status\` = 'REJECTED', \`onboarding_status\` = 'REJECTED',
           \`rejected_by\` = ?, \`rejected_at\` = NOW(), \`rejection_reason\` = ?
       WHERE \`id\` = ?`,
      [actor.email, cleanReason, existing.id]
    );

    // Revoke any active onboarding sessions? Keep read-only status accessible if they log in, so don't wipe status access.
    const updatedTenant = (await this.getTenantBySubdomainOrId(existing.id))!;
    const mainDomain = this.getMainDomain();
    const statusUrl = `https://${mainDomain}/onboarding`;

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor.id,
      actorEmail: actor.email,
      tenantId: updatedTenant.id,
      action: 'ORG_REJECTED',
      resource: 'saas_tenants',
      details: { reason: cleanReason }
    }).catch(() => {});

    await this.createSaasNotification({
      tenantId: updatedTenant.id,
      type: 'ORG_REJECTED',
      severity: 'WARNING',
      title: `Organization Rejected: ${updatedTenant.companyName}`,
      message: `Rejected by ${actor.email}. Reason: ${cleanReason}`
    }).catch(() => {});

    const emailResult = await sendOrganizationRejectedEmail({
      to: updatedTenant.ownerEmail,
      ownerName: updatedTenant.ownerName,
      companyName: updatedTenant.companyName,
      reason: cleanReason,
      statusUrl
    });

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor.id,
      actorEmail: actor.email,
      tenantId: updatedTenant.id,
      action: emailResult.sent ? 'ORG_REJECTION_EMAIL_SENT' : 'ORG_REJECTION_EMAIL_SKIPPED',
      resource: 'email',
      details: { to: updatedTenant.ownerEmail, ...emailResult }
    }).catch(() => {});

    return { tenant: updatedTenant, emailResult };
  }
}

export const saasService = SaasService.getInstance();
