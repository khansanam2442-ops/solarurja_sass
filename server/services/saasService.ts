import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { Request } from 'express';
import { dbManager } from '../mysqlDatabase';
import { mockStore } from '../mockStore';
import { authService } from './authService';
import { accountingService } from './accountingService';
import {
  generateToken,
  isOpaqueSessionToken,
  isTokenRevoked,
  revokeToken,
  verifyToken
} from './tokenService';
import {
  DEFAULT_TENANT_ID,
  DEFAULT_TENANT_SUBDOMAIN,
  PortalMode,
  runWithTenantContext
} from '../utils/tenantRequestContext';
import { wrapPoolWithTenantIsolation } from '../utils/tenantSqlProxy';
import { ALL_SOLAR_ERP_TABLES } from '../migrations/multiTenantMigration';
import { DEFAULT_SYSTEM_ACL_CONFIG } from '../../src/services/aclDefaults';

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
  'reports',
  'users',
  'settings',
  'customer_portal'
] as const;

export type ErpModuleKey = (typeof ALL_ERP_MODULES)[number];

export type BillingCycle = 'TRIAL' | 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'CUSTOM';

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
  billingCycle: BillingCycle;
  durationDays: number;
  price: number;
  currency: string;
  maxUsers: number;
  maxStorageMb: number;
  gracePeriodDays: number;
  enabledModules: string[];
  features: string[];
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
  gstNumber: string;
  logoUrl: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  suspensionReason?: string | null;
  currentPlanId: string;
  subscriptionStatus: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  subscriptionStartDate: string;
  subscriptionEndDate: string;
  gracePeriodDays: number;
  userLimitOverride?: number | null;
  storageLimitMbOverride?: number | null;
  enabledModulesOverride?: string[] | null;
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
  tenantStatus: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  subscriptionStatus: string;
  effectiveStatus: 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD' | 'EXPIRED' | 'SUSPENDED' | 'CANCELLED' | 'DEACTIVATED';
  accessAllowed: boolean;
  inGracePeriod: boolean;
  gracePeriodDays: number;
  graceDaysRemaining: number;
  daysUntilExpiry: number;
  startDate: string;
  endDate: string;
  blockCode?: string;
  blockMessage?: string;
  limits: {
    maxUsers: number;
    maxStorageMb: number;
    enabledModules: string[];
  };
}

export interface PortalResolution {
  portalMode: PortalMode;
  found: boolean;
  mainDomain: string;
  requestedSubdomain?: string;
  subdomain?: string;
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

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'admin',
  'saas',
  'api',
  'portal',
  'mail',
  'smtp',
  'cdn',
  'static',
  'assets',
  'owner',
  'root',
  'superadmin'
]);

const SUBDOMAIN_REGEX = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;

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

function seedPlans(): SubscriptionPlanRecord[] {
  const ts = nowIso();
  return [
    {
      id: 'plan-trial',
      code: 'FREE_TRIAL',
      name: 'Free Trial (14 Days)',
      description: 'Full-featured 14-day evaluation plan for solar EPC evaluation',
      billingCycle: 'TRIAL',
      durationDays: 14,
      price: 0,
      currency: 'INR',
      maxUsers: 5,
      maxStorageMb: 512,
      gracePeriodDays: 3,
      enabledModules: ['dashboard', 'crm', 'projects', 'survey', 'inventory', 'finance', 'hrms', 'service', 'reports', 'users', 'settings', 'customer_portal'],
      features: ['Up to 5 team users', '512 MB document storage', 'All core Solar EPC modules', '3-day grace window'],
      isActive: true,
      isCustom: false,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: 'plan-monthly',
      code: 'MONTHLY_PRO',
      name: 'Monthly Standard',
      description: 'Monthly SaaS plan for growing solar EPC contractors',
      billingCycle: 'MONTHLY',
      durationDays: 30,
      price: 4999,
      currency: 'INR',
      maxUsers: 15,
      maxStorageMb: 2048,
      gracePeriodDays: 7,
      enabledModules: [...ALL_ERP_MODULES],
      features: ['Up to 15 team users', '2 GB document storage', 'Live GPS field tracking', 'Full Accounting & GST'],
      isActive: true,
      isCustom: false,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: 'plan-quarterly',
      code: 'QUARTERLY_GROWTH',
      name: 'Quarterly Growth',
      description: 'Quarterly billing with 10% savings and expanded capacity',
      billingCycle: 'QUARTERLY',
      durationDays: 90,
      price: 13499,
      currency: 'INR',
      maxUsers: 25,
      maxStorageMb: 5120,
      gracePeriodDays: 7,
      enabledModules: [...ALL_ERP_MODULES],
      features: ['Up to 25 team users', '5 GB storage', 'Priority ticket support', 'All ERP modules'],
      isActive: true,
      isCustom: false,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: 'plan-half-yearly',
      code: 'HALF_YEARLY_SCALE',
      name: 'Half-Yearly Scale',
      description: '6-month subscription for multi-branch EPC organizations',
      billingCycle: 'HALF_YEARLY',
      durationDays: 180,
      price: 24999,
      currency: 'INR',
      maxUsers: 50,
      maxStorageMb: 10240,
      gracePeriodDays: 10,
      enabledModules: [...ALL_ERP_MODULES],
      features: ['Up to 50 team users', '10 GB storage', '10-day grace period', 'Dedicated onboarding'],
      isActive: true,
      isCustom: false,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: 'plan-annual',
      code: 'ANNUAL_ENTERPRISE',
      name: 'Annual Enterprise',
      description: 'Annual plan with maximum savings, highest limits and priority SLA',
      billingCycle: 'ANNUAL',
      durationDays: 365,
      price: 44999,
      currency: 'INR',
      maxUsers: 100,
      maxStorageMb: 25600,
      gracePeriodDays: 14,
      enabledModules: [...ALL_ERP_MODULES],
      features: ['Up to 100 team users', '25 GB storage', '14-day grace period', 'Full Enterprise ERP'],
      isActive: true,
      isCustom: false,
      createdAt: ts,
      updatedAt: ts
    },
    {
      id: 'plan-custom',
      code: 'CUSTOM_ENTERPRISE',
      name: 'Custom Enterprise',
      description: 'Tailored pricing, limits, and module entitlement bundle',
      billingCycle: 'CUSTOM',
      durationDays: 365,
      price: 0,
      currency: 'INR',
      maxUsers: 250,
      maxStorageMb: 51200,
      gracePeriodDays: 15,
      enabledModules: [...ALL_ERP_MODULES],
      features: ['Custom user & storage quotas', 'Custom contract duration', 'Custom enabled modules'],
      isActive: true,
      isCustom: true,
      createdAt: ts,
      updatedAt: ts
    }
  ];
}

class SaasService {
  private static instance: SaasService;

  // In-memory state mirrors SaaS tables when MySQL is unavailable (e.g. AI Studio preview)
  private memOwners: Array<SaasOwnerRecord & { passwordHash: string; failedLoginAttempts: number }> = [];
  private memOwnerSessions: Map<string, { id: string; ownerId: string; email: string; role: string; expiresAt: number }> = new Map();
  private memPlans: SubscriptionPlanRecord[] = seedPlans();
  private memTenants: TenantRecord[] = [
    {
      id: DEFAULT_TENANT_ID,
      tenantCode: 'TEN-0001',
      companyName: 'Solar Urja ERP',
      subdomain: DEFAULT_TENANT_SUBDOMAIN,
      customDomain: null,
      ownerName: 'Primary Organization Admin',
      ownerEmail: 'admin@solarurja.com',
      ownerPhone: '+91 98250 12345',
      address: 'Primary Operations Center',
      city: 'Bhilai',
      state: 'Chhattisgarh',
      gstNumber: '',
      logoUrl: '/logo-dark.png',
      status: 'ACTIVE',
      suspensionReason: null,
      currentPlanId: 'plan-annual',
      subscriptionStatus: 'ACTIVE',
      subscriptionStartDate: nowIso(),
      subscriptionEndDate: addDaysIso(new Date(), 365),
      gracePeriodDays: 14,
      userLimitOverride: null,
      storageLimitMbOverride: null,
      enabledModulesOverride: null,
      storageUsedBytes: 0,
      lastActivityAt: nowIso(),
      expiryNotifiedAt: null,
      notes: 'Migrated primary production tenant',
      createdAt: nowIso(),
      updatedAt: nowIso()
    }
  ];
  private memSubscriptions: any[] = [
    {
      id: 'tsub-default-init',
      tenantId: DEFAULT_TENANT_ID,
      planId: 'plan-annual',
      planName: 'Annual Enterprise',
      billingCycle: 'ANNUAL',
      actionType: 'MIGRATION',
      amount: 44999,
      currency: 'INR',
      startDate: nowIso(),
      endDate: addDaysIso(new Date(), 365),
      gracePeriodDays: 14,
      maxUsers: 100,
      maxStorageMb: 25600,
      enabledModules: [...ALL_ERP_MODULES],
      status: 'ACTIVE',
      createdBy: 'system',
      notes: 'Initial tenant migration baseline',
      createdAt: nowIso()
    }
  ];
  private memInvoices: any[] = [];
  private memPayments: any[] = [];
  private memAuditLogs: any[] = [];
  private memNotifications: any[] = [];
  private memSupportTickets: any[] = [];

  public static getInstance(): SaasService {
    if (!SaasService.instance) {
      SaasService.instance = new SaasService();
    }
    return SaasService.instance;
  }

  public getMainDomain(): string {
    return String(process.env.MAIN_DOMAIN || 'solarurja.com').trim().toLowerCase().replace(/:\d+$/, '');
  }

  private getRawPool(): mysql.Pool | null {
    return dbManager.getRawPool();
  }

  private mapPlanRow(row: any): SubscriptionPlanRecord {
    return {
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      description: String(row.description || ''),
      billingCycle: (String(row.billing_cycle || 'MONTHLY').toUpperCase() as BillingCycle),
      durationDays: Number(row.duration_days || 30),
      price: Number(row.price || 0),
      currency: String(row.currency || 'INR'),
      maxUsers: Number(row.max_users || 15),
      maxStorageMb: Number(row.max_storage_mb || 2048),
      gracePeriodDays: Number(row.grace_period_days ?? 7),
      enabledModules: safeJsonArray(row.enabled_modules_json, [...ALL_ERP_MODULES]),
      features: safeJsonArray(row.features_json, []),
      isActive: row.is_active === 1 || row.is_active === true,
      isCustom: row.is_custom === 1 || row.is_custom === true,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : nowIso(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : nowIso()
    };
  }

  private mapTenantRow(row: any): TenantRecord {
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
      gstNumber: String(row.gst_number || ''),
      logoUrl: String(row.logo_url || '/logo-dark.png'),
      status: (String(row.status || 'ACTIVE').toUpperCase() as 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED'),
      suspensionReason: row.suspension_reason || null,
      currentPlanId: String(row.current_plan_id || 'plan-trial'),
      subscriptionStatus: (String(row.subscription_status || 'ACTIVE').toUpperCase() as any),
      subscriptionStartDate: row.subscription_start_date ? new Date(row.subscription_start_date).toISOString() : nowIso(),
      subscriptionEndDate: row.subscription_end_date ? new Date(row.subscription_end_date).toISOString() : addDaysIso(new Date(), 14),
      gracePeriodDays: Number(row.grace_period_days ?? 7),
      userLimitOverride: row.user_limit_override !== null && row.user_limit_override !== undefined ? Number(row.user_limit_override) : null,
      storageLimitMbOverride: row.storage_limit_mb_override !== null && row.storage_limit_mb_override !== undefined ? Number(row.storage_limit_mb_override) : null,
      enabledModulesOverride: row.enabled_modules_override_json ? safeJsonArray(row.enabled_modules_override_json) : null,
      storageUsedBytes: Number(row.storage_used_bytes || 0),
      lastActivityAt: row.last_activity_at ? new Date(row.last_activity_at).toISOString() : null,
      expiryNotifiedAt: row.expiry_notified_at ? new Date(row.expiry_notified_at).toISOString() : null,
      notes: row.notes || null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : nowIso(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : nowIso()
    };
  }

  public evaluateSubscription(tenant: TenantRecord, plan?: SubscriptionPlanRecord | null): EffectiveSubscriptionInfo {
    const resolvedPlan = plan || this.memPlans.find((p) => p.id === tenant.currentPlanId) || this.memPlans[0];
    const maxUsers = tenant.userLimitOverride !== null && tenant.userLimitOverride !== undefined
      ? Math.max(1, Number(tenant.userLimitOverride))
      : Math.max(1, Number(resolvedPlan?.maxUsers || 15));
    const maxStorageMb = tenant.storageLimitMbOverride !== null && tenant.storageLimitMbOverride !== undefined
      ? Math.max(50, Number(tenant.storageLimitMbOverride))
      : Math.max(50, Number(resolvedPlan?.maxStorageMb || 2048));
    const enabledModules = Array.isArray(tenant.enabledModulesOverride) && tenant.enabledModulesOverride.length > 0
      ? tenant.enabledModulesOverride
      : (resolvedPlan?.enabledModules || [...ALL_ERP_MODULES]);

    const gracePeriodDays = Math.max(0, Number(tenant.gracePeriodDays ?? resolvedPlan?.gracePeriodDays ?? 7));
    const nowMs = Date.now();
    const endMs = new Date(tenant.subscriptionEndDate).getTime() || nowMs;
    const graceEndMs = endMs + gracePeriodDays * 86400 * 1000;
    const daysUntilExpiry = Math.ceil((endMs - nowMs) / 86400000);
    const graceDaysRemaining = nowMs > endMs && nowMs <= graceEndMs
      ? Math.max(1, Math.ceil((graceEndMs - nowMs) / 86400000))
      : 0;

    let effectiveStatus: EffectiveSubscriptionInfo['effectiveStatus'] = 'ACTIVE';
    let accessAllowed = true;
    let inGracePeriod = false;
    let blockCode: string | undefined;
    let blockMessage: string | undefined;

    if (tenant.status === 'DEACTIVATED') {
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

    return {
      planId: resolvedPlan?.id || tenant.currentPlanId,
      planName: resolvedPlan?.name || 'Standard Plan',
      planCode: resolvedPlan?.code || 'STANDARD',
      billingCycle: resolvedPlan?.billingCycle || 'MONTHLY',
      tenantStatus: tenant.status,
      subscriptionStatus: tenant.subscriptionStatus,
      effectiveStatus,
      accessAllowed,
      inGracePeriod,
      gracePeriodDays,
      graceDaysRemaining,
      daysUntilExpiry,
      startDate: tenant.subscriptionStartDate,
      endDate: tenant.subscriptionEndDate,
      ...(blockCode ? { blockCode, blockMessage } : {}),
      limits: {
        maxUsers,
        maxStorageMb,
        enabledModules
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

    // Header / Query fallback allowed ONLY when not already bound to a dedicated subdomain host
    let overrideSlug: string | null = null;
    if (!hostSubdomain) {
      const rawHeaderSlug = String(req.headers['x-tenant-slug'] || '').trim().toLowerCase();
      const rawQuerySlug = typeof req.query?.tenant === 'string' ? req.query.tenant.trim().toLowerCase() : '';
      const candidate = rawHeaderSlug || rawQuerySlug;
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
          companyName: 'Solar Urja ERP — SaaS Control Plane',
          logoUrl: '/logo-dark.png'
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

    const plans = await this.listPlans();
    const plan = plans.find((p) => p.id === tenant.currentPlanId) || null;
    const subscription = this.evaluateSubscription(tenant, plan);

    return {
      portalMode: 'TENANT',
      found: true,
      mainDomain,
      subdomain: tenant.subdomain,
      tenantId: tenant.id,
      tenant,
      subscription,
      branding: {
        companyName: tenant.companyName,
        logoUrl: tenant.logoUrl || '/logo-dark.png',
        companyEmail: tenant.ownerEmail,
        companyPhone: tenant.ownerPhone
      }
    };
  }

  // ==========================================================
  // SAAS OWNER AUTHENTICATION (SEPARATE FROM TENANT USERS)
  // ==========================================================
  public async getRegistrationStatus(): Promise<{ allowPublicRegistration: boolean; ownerCount: number }> {
    const pool = this.getRawPool();
    if (pool) {
      const [rows]: any = await pool.query("SELECT COUNT(*) AS cnt FROM `saas_owners` WHERE `status` = 'ACTIVE'");
      const count = Number(rows?.[0]?.cnt || 0);
      return { allowPublicRegistration: count === 0, ownerCount: count };
    }
    const activeCount = this.memOwners.filter((o) => o.status === 'ACTIVE').length;
    return { allowPublicRegistration: activeCount === 0, ownerCount: activeCount };
  }

  public async registerOwner(
    data: { name: string; email: string; password: string; phone?: string },
    callerOwner?: SaasOwnerRecord | null,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ owner: SaasOwnerRecord; sessionToken: string }> {
    const cleanName = String(data.name || '').trim();
    const cleanEmail = String(data.email || '').trim().toLowerCase();
    const cleanPass = String(data.password || '').trim();
    const cleanPhone = String(data.phone || '').trim();

    if (!cleanName) throw Object.assign(new Error('Full name is required.'), { statusCode: 400 });
    if (!cleanEmail || !cleanEmail.includes('@')) throw Object.assign(new Error('Valid email is required.'), { statusCode: 400 });
    if (!cleanPass || cleanPass.length < 6) throw Object.assign(new Error('Password must be at least 6 characters.'), { statusCode: 400 });

    const regStatus = await this.getRegistrationStatus();
    if (!regStatus.allowPublicRegistration && (!callerOwner || callerOwner.role !== 'SUPER_ADMIN')) {
      throw Object.assign(new Error('SaaS Owner setup is already completed. Only an active SaaS Super Admin can invite additional platform administrators.'), { statusCode: 403 });
    }

    const passwordHash = await bcrypt.hash(cleanPass, 10);
    const id = `saas-own-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const owner: SaasOwnerRecord = {
      id,
      name: cleanName,
      email: cleanEmail,
      role: 'SUPER_ADMIN',
      phone: cleanPhone,
      status: 'ACTIVE',
      lastLoginAt: nowIso(),
      createdAt: nowIso()
    };

    const pool = this.getRawPool();
    if (pool) {
      const [dup]: any = await pool.query('SELECT id FROM `saas_owners` WHERE LOWER(`email`) = ? LIMIT 1', [cleanEmail]);
      if (Array.isArray(dup) && dup.length > 0) {
        throw Object.assign(new Error('A SaaS Owner account with this email already exists.'), { statusCode: 409 });
      }
      await pool.query(
        'INSERT INTO `saas_owners` (`id`, `name`, `email`, `password_hash`, `role`, `phone`, `status`, `last_login_at`) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())',
        [owner.id, owner.name, owner.email, passwordHash, owner.role, owner.phone, owner.status]
      );
      const sessionToken = await this.createOwnerSession(owner, clientInfo);
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: owner.id,
        actorEmail: owner.email,
        action: 'SAAS_OWNER_REGISTERED',
        resource: 'saas_owners',
        details: { ownerId: owner.id, email: owner.email }
      });
      return { owner, sessionToken };
    }

    if (this.memOwners.some((o) => o.email === cleanEmail)) {
      throw Object.assign(new Error('A SaaS Owner account with this email already exists.'), { statusCode: 409 });
    }
    this.memOwners.push({ ...owner, passwordHash, failedLoginAttempts: 0 });
    const sessionToken = await this.createOwnerSession(owner, clientInfo);
    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: owner.id,
      actorEmail: owner.email,
      action: 'SAAS_OWNER_REGISTERED',
      resource: 'saas_owners',
      details: { ownerId: owner.id, email: owner.email }
    });
    return { owner, sessionToken };
  }

  public async loginOwner(
    email: string,
    password: string,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<{ owner: SaasOwnerRecord; sessionToken: string } | null> {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '').trim();
    if (!cleanEmail || !cleanPass) return null;

    const pool = this.getRawPool();
    if (pool) {
      const [rows]: any = await pool.query('SELECT * FROM `saas_owners` WHERE LOWER(`email`) = ? LIMIT 1', [cleanEmail]);
      if (!Array.isArray(rows) || rows.length === 0) return null;
      const row = rows[0];
      if (String(row.status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
        throw Object.assign(new Error('This SaaS Owner account is disabled.'), { statusCode: 403 });
      }
      const match = await bcrypt.compare(cleanPass, String(row.password_hash || ''));
      if (!match) {
        await pool.query('UPDATE `saas_owners` SET `failed_login_attempts` = `failed_login_attempts` + 1 WHERE `id` = ?', [row.id]).catch(() => {});
        return null;
      }
      await pool.query('UPDATE `saas_owners` SET `failed_login_attempts` = 0, `last_login_at` = NOW() WHERE `id` = ?', [row.id]).catch(() => {});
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
      const sessionToken = await this.createOwnerSession(owner, clientInfo);
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: owner.id,
        actorEmail: owner.email,
        action: 'SAAS_OWNER_LOGIN',
        resource: 'saas_owner_sessions',
        ipAddress: clientInfo?.ip
      });
      return { owner, sessionToken };
    }

    const found = this.memOwners.find((o) => o.email === cleanEmail);
    if (!found) return null;
    if (found.status !== 'ACTIVE') {
      throw Object.assign(new Error('This SaaS Owner account is disabled.'), { statusCode: 403 });
    }
    const ok = await bcrypt.compare(cleanPass, found.passwordHash);
    if (!ok) {
      found.failedLoginAttempts += 1;
      return null;
    }
    found.failedLoginAttempts = 0;
    found.lastLoginAt = nowIso();
    const { passwordHash: _ph, failedLoginAttempts: _fa, ...owner } = found;
    const sessionToken = await this.createOwnerSession(owner, clientInfo);
    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: owner.id,
      actorEmail: owner.email,
      action: 'SAAS_OWNER_LOGIN',
      resource: 'saas_owner_sessions',
      ipAddress: clientInfo?.ip
    });
    return { owner, sessionToken };
  }

  private async createOwnerSession(
    owner: SaasOwnerRecord,
    clientInfo?: { ip?: string; userAgent?: string }
  ): Promise<string> {
    const pool = this.getRawPool();
    if (pool) {
      const token = crypto.randomBytes(32).toString('hex');
      await pool.query(
        'INSERT INTO `saas_owner_sessions` (`id`, `owner_id`, `email`, `role`, `ip_address`, `user_agent`, `expires_at`) VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 14 DAY))',
        [token, owner.id, owner.email, owner.role, clientInfo?.ip || null, clientInfo?.userAgent || null]
      );
      return token;
    }

    const jwtToken = generateToken({
      id: owner.id,
      email: owner.email,
      role: owner.role,
      name: owner.name,
      scope: 'SAAS_OWNER'
    });
    this.memOwnerSessions.set(jwtToken, {
      id: jwtToken,
      ownerId: owner.id,
      email: owner.email,
      role: owner.role,
      expiresAt: Date.now() + 14 * 24 * 3600 * 1000
    });
    return jwtToken;
  }

  public async validateOwnerSession(token: string): Promise<{ valid: boolean; owner?: SaasOwnerRecord; reason?: string }> {
    if (!token || isTokenRevoked(token)) return { valid: false, reason: 'REVOKED' };
    const cleanToken = token.trim();
    const pool = this.getRawPool();
    if (pool) {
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

    const sess = this.memOwnerSessions.get(cleanToken);
    if (sess) {
      if (Date.now() > sess.expiresAt) {
        this.memOwnerSessions.delete(cleanToken);
        return { valid: false, reason: 'EXPIRED' };
      }
      const found = this.memOwners.find((o) => o.id === sess.ownerId);
      if (!found || found.status !== 'ACTIVE') return { valid: false, reason: 'DISABLED' };
      const { passwordHash: _ph, failedLoginAttempts: _fa, ...owner } = found;
      return { valid: true, owner };
    }

    if (!isOpaqueSessionToken(cleanToken)) {
      const jwtVal = verifyToken(cleanToken);
      if (jwtVal.valid && jwtVal.payload?.scope === 'SAAS_OWNER') {
        const found = this.memOwners.find((o) => o.id === jwtVal.payload?.sub || o.email === jwtVal.payload?.email);
        if (found && found.status === 'ACTIVE') {
          const { passwordHash: _ph, failedLoginAttempts: _fa, ...owner } = found;
          return { valid: true, owner };
        }
      }
    }
    return { valid: false, reason: 'NOT_FOUND' };
  }

  public async logoutOwner(token: string): Promise<void> {
    if (!token) return;
    revokeToken(token);
    this.memOwnerSessions.delete(token.trim());
    const pool = this.getRawPool();
    if (pool) {
      await authService.revokeTokenInDb(pool, token).catch(() => {});
      await pool.query('DELETE FROM `saas_owner_sessions` WHERE `id` = ?', [token.trim()]).catch(() => {});
    }
  }

  // ==========================================================
  // SUBSCRIPTION PLANS
  // ==========================================================
  public async listPlans(): Promise<SubscriptionPlanRecord[]> {
    const pool = this.getRawPool();
    if (pool) {
      const [rows]: any = await pool.query('SELECT * FROM `saas_subscription_plans` ORDER BY `price` ASC, `duration_days` ASC');
      return Array.isArray(rows) ? rows.map((r) => this.mapPlanRow(r)) : [];
    }
    return [...this.memPlans].sort((a, b) => a.price - b.price || a.durationDays - b.durationDays);
  }

  public async savePlan(input: Partial<SubscriptionPlanRecord>, actor?: SaasOwnerRecord): Promise<SubscriptionPlanRecord> {
    const name = String(input.name || '').trim();
    if (!name) throw Object.assign(new Error('Plan name is required.'), { statusCode: 400 });
    const billingCycle = (String(input.billingCycle || 'MONTHLY').toUpperCase() as BillingCycle);
    const code = String(input.code || name).trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_');
    const durationDays = Math.max(1, Number(input.durationDays || 30));
    const price = Math.max(0, Number(input.price || 0));
    const maxUsers = Math.max(1, Number(input.maxUsers || 15));
    const maxStorageMb = Math.max(50, Number(input.maxStorageMb || 2048));
    const gracePeriodDays = Math.max(0, Number(input.gracePeriodDays ?? 7));
    const enabledModules = Array.isArray(input.enabledModules) && input.enabledModules.length > 0
      ? input.enabledModules.filter((m) => (ALL_ERP_MODULES as readonly string[]).includes(m))
      : [...ALL_ERP_MODULES];
    const features = Array.isArray(input.features) ? input.features.map(String) : [];
    const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
    const isCustom = billingCycle === 'CUSTOM' || Boolean(input.isCustom);
    const id = input.id ? String(input.id).trim() : `plan-${code.toLowerCase()}-${Date.now().toString(36)}`;

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `INSERT INTO \`saas_subscription_plans\`
         (\`id\`, \`code\`, \`name\`, \`description\`, \`billing_cycle\`, \`duration_days\`, \`price\`, \`currency\`, \`max_users\`, \`max_storage_mb\`, \`grace_period_days\`, \`enabled_modules_json\`, \`features_json\`, \`is_active\`, \`is_custom\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           \`code\` = VALUES(\`code\`),
           \`name\` = VALUES(\`name\`),
           \`description\` = VALUES(\`description\`),
           \`billing_cycle\` = VALUES(\`billing_cycle\`),
           \`duration_days\` = VALUES(\`duration_days\`),
           \`price\` = VALUES(\`price\`),
           \`max_users\` = VALUES(\`max_users\`),
           \`max_storage_mb\` = VALUES(\`max_storage_mb\`),
           \`grace_period_days\` = VALUES(\`grace_period_days\`),
           \`enabled_modules_json\` = VALUES(\`enabled_modules_json\`),
           \`features_json\` = VALUES(\`features_json\`),
           \`is_active\` = VALUES(\`is_active\`),
           \`is_custom\` = VALUES(\`is_custom\`)`,
        [
          id, code, name, String(input.description || ''), billingCycle, durationDays, price,
          String(input.currency || 'INR'), maxUsers, maxStorageMb, gracePeriodDays,
          JSON.stringify(enabledModules), JSON.stringify(features), isActive ? 1 : 0, isCustom ? 1 : 0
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
          details: { planId: saved.id, code: saved.code, price: saved.price }
        });
      }
      return saved;
    }

    const idx = this.memPlans.findIndex((p) => p.id === id);
    const saved: SubscriptionPlanRecord = {
      id,
      code,
      name,
      description: String(input.description || ''),
      billingCycle,
      durationDays,
      price,
      currency: String(input.currency || 'INR'),
      maxUsers,
      maxStorageMb,
      gracePeriodDays,
      enabledModules,
      features,
      isActive,
      isCustom,
      createdAt: idx >= 0 ? this.memPlans[idx].createdAt : nowIso(),
      updatedAt: nowIso()
    };
    if (idx >= 0) this.memPlans[idx] = saved;
    else this.memPlans.push(saved);

    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'PLAN_SAVED',
        resource: 'saas_subscription_plans',
        details: { planId: saved.id, code: saved.code, price: saved.price }
      });
    }
    return saved;
  }

  public async deletePlan(planId: string, actor?: SaasOwnerRecord): Promise<boolean> {
    const tenants = await this.listTenants();
    if (tenants.some((t) => t.currentPlanId === planId)) {
      throw Object.assign(new Error('Cannot delete a plan currently assigned to existing tenants. Deactivate it instead.'), { statusCode: 400 });
    }
    const pool = this.getRawPool();
    if (pool) {
      await pool.query('DELETE FROM `saas_subscription_plans` WHERE `id` = ?', [planId]);
    } else {
      this.memPlans = this.memPlans.filter((p) => p.id !== planId);
    }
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
    const pool = this.getRawPool();
    if (pool) {
      const [rows]: any = await pool.query(
        'SELECT * FROM `saas_tenants` WHERE LOWER(`subdomain`) = ? OR LOWER(`id`) = ? OR LOWER(`custom_domain`) = ? LIMIT 1',
        [clean, clean, clean]
      );
      if (!Array.isArray(rows) || rows.length === 0) return null;
      return this.mapTenantRow(rows[0]);
    }
    return this.memTenants.find(
      (t) => t.subdomain.toLowerCase() === clean || t.id.toLowerCase() === clean || (t.customDomain && t.customDomain.toLowerCase() === clean)
    ) || null;
  }

  public async listTenants(): Promise<Array<TenantRecord & { subscription: EffectiveSubscriptionInfo; usage: { usersCount: number; storageUsedMb: number; customersCount: number; projectsCount: number; invoicesCount: number } }>> {
    const plans = await this.listPlans();
    let tenants: TenantRecord[] = [];
    const pool = this.getRawPool();
    if (pool) {
      const [rows]: any = await pool.query('SELECT * FROM `saas_tenants` ORDER BY `created_at` DESC');
      tenants = Array.isArray(rows) ? rows.map((r) => this.mapTenantRow(r)) : [];
    } else {
      tenants = [...this.memTenants];
    }

    const enriched = await Promise.all(
      tenants.map(async (t) => {
        const plan = plans.find((p) => p.id === t.currentPlanId) || null;
        const subscription = this.evaluateSubscription(t, plan);
        const usage = await this.getTenantUsageStats(t.id);
        return {
          ...t,
          subscription,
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
      subdomain: string;
      ownerName: string;
      ownerEmail: string;
      ownerPhone?: string;
      adminPassword: string;
      planId: string;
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
      gracePeriodDays?: number;
      markPaid?: boolean;
      paymentMode?: string;
      transactionRef?: string;
      notes?: string;
    },
    actor?: SaasOwnerRecord | null
  ): Promise<{ tenant: TenantRecord; subscription: EffectiveSubscriptionInfo; invoice: any }> {
    const companyName = String(input.companyName || '').trim();
    const subdomain = String(input.subdomain || '').trim().toLowerCase();
    const ownerName = String(input.ownerName || '').trim();
    const ownerEmail = String(input.ownerEmail || '').trim().toLowerCase();
    const adminPassword = String(input.adminPassword || '').trim();

    if (!companyName) throw Object.assign(new Error('Company name is required.'), { statusCode: 400 });
    if (!SUBDOMAIN_REGEX.test(subdomain) || RESERVED_SUBDOMAINS.has(subdomain)) {
      throw Object.assign(new Error('Subdomain must be 3–50 lowercase alphanumeric/hyphen characters and not a reserved prefix.'), { statusCode: 400 });
    }
    if (!ownerName) throw Object.assign(new Error('Tenant owner/admin name is required.'), { statusCode: 400 });
    if (!ownerEmail || !ownerEmail.includes('@')) throw Object.assign(new Error('Valid tenant admin email is required.'), { statusCode: 400 });
    if (!adminPassword || adminPassword.length < 6) throw Object.assign(new Error('Initial Tenant Admin password must be at least 6 characters.'), { statusCode: 400 });

    const existing = await this.getTenantBySubdomainOrId(subdomain);
    if (existing) {
      throw Object.assign(new Error(`Subdomain "${subdomain}" is already registered to another tenant.`), { statusCode: 409 });
    }

    const plans = await this.listPlans();
    const plan = plans.find((p) => p.id === input.planId) || plans[0];
    if (!plan) throw Object.assign(new Error('Selected subscription plan does not exist.'), { statusCode: 400 });

    const tenantId = `ten-${crypto.randomBytes(6).toString('hex')}`;
    const tenantCode = `TEN-${Math.floor(1000 + Math.random() * 9000)}`;
    const startDate = new Date();
    const durationDays = Math.max(1, Number(input.customDurationDays || plan.durationDays || 30));
    const endDate = new Date(startDate.getTime() + durationDays * 86400 * 1000);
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
      logoUrl: String(input.logoUrl || '/logo-dark.png'),
      status: 'ACTIVE',
      suspensionReason: null,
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
      storageUsedBytes: 0,
      lastActivityAt: nowIso(),
      expiryNotifiedAt: null,
      notes: input.notes || null,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    const planPrice = input.customPrice !== undefined && input.customPrice !== null
      ? Math.max(0, Number(input.customPrice))
      : Math.max(0, Number(plan.price));
    const gstRate = planPrice > 0 ? 18 : 0;
    const gstAmount = Number(((planPrice * gstRate) / 100).toFixed(2));
    const totalAmount = Number((planPrice + gstAmount).toFixed(2));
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
      billingCycle: plan.billingCycle,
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
      notes: `Initial ${plan.name} subscription for ${companyName}`
    };

    const subscriptionRow = {
      id: subId,
      tenantId,
      planId: plan.id,
      planName: plan.name,
      billingCycle: plan.billingCycle,
      actionType: 'NEW',
      amount: totalAmount,
      currency: plan.currency,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      gracePeriodDays,
      maxUsers: tenant.userLimitOverride ?? plan.maxUsers,
      maxStorageMb: tenant.storageLimitMbOverride ?? plan.maxStorageMb,
      enabledModules: tenant.enabledModulesOverride ?? plan.enabledModules,
      status: 'ACTIVE',
      createdBy: actor?.email || 'saas-admin',
      notes: input.notes || 'Initial provisioning'
    };

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `INSERT INTO \`saas_tenants\`
         (\`id\`, \`tenant_code\`, \`company_name\`, \`subdomain\`, \`owner_name\`, \`owner_email\`, \`owner_phone\`, \`address\`, \`city\`, \`state\`, \`gst_number\`, \`logo_url\`, \`status\`, \`current_plan_id\`, \`subscription_status\`, \`subscription_start_date\`, \`subscription_end_date\`, \`grace_period_days\`, \`user_limit_override\`, \`storage_limit_mb_override\`, \`enabled_modules_override_json\`, \`last_activity_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [
          tenant.id, tenant.tenantCode, tenant.companyName, tenant.subdomain, tenant.ownerName,
          tenant.ownerEmail, tenant.ownerPhone, tenant.address, tenant.city, tenant.state,
          tenant.gstNumber, tenant.logoUrl, tenant.currentPlanId, tenant.subscriptionStatus,
          toMysqlDatetime(tenant.subscriptionStartDate), toMysqlDatetime(tenant.subscriptionEndDate),
          tenant.gracePeriodDays, tenant.userLimitOverride, tenant.storageLimitMbOverride,
          tenant.enabledModulesOverride ? JSON.stringify(tenant.enabledModulesOverride) : null,
          tenant.notes
        ]
      );

      await pool.query(
        `INSERT INTO \`saas_tenant_subscriptions\`
         (\`id\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`, \`billing_cycle\`, \`action_type\`, \`amount\`, \`currency\`, \`start_date\`, \`end_date\`, \`grace_period_days\`, \`max_users\`, \`max_storage_mb\`, \`enabled_modules_json\`, \`status\`, \`created_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        [
          subId, tenantId, plan.id, plan.name, plan.billingCycle, totalAmount, plan.currency,
          toMysqlDatetime(subscriptionRow.startDate), toMysqlDatetime(subscriptionRow.endDate),
          gracePeriodDays, subscriptionRow.maxUsers, subscriptionRow.maxStorageMb,
          JSON.stringify(subscriptionRow.enabledModules), subscriptionRow.createdBy, subscriptionRow.notes
        ]
      );

      await pool.query(
        `INSERT INTO \`saas_subscription_invoices\`
         (\`id\`, \`invoice_number\`, \`tenant_id\`, \`subscription_id\`, \`plan_name\`, \`billing_cycle\`, \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`, \`paid_amount\`, \`currency\`, \`status\`, \`issued_at\`, \`due_date\`, \`paid_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invId, invNumber, tenantId, subId, plan.name, plan.billingCycle, planPrice, gstRate, gstAmount,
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
        }, actor);
      }

      // Provision isolated ERP workspace in MySQL under tenantId
      await this.provisionMysqlTenantWorkspace(pool, tenant, adminPassword);
    } else {
      this.memTenants.unshift(tenant);
      this.memSubscriptions.unshift(subscriptionRow);
      this.memInvoices.unshift(invoice);
      if (markPaid && totalAmount > 0) {
        this.memPayments.unshift({
          id: `spmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          invoiceId: invId,
          tenantId,
          amount: totalAmount,
          paymentMode: input.paymentMode || 'UPI',
          transactionRef: input.transactionRef || `TXN-${Date.now()}`,
          paymentDate: nowIso(),
          recordedBy: actor?.email || 'saas-admin',
          notes: 'Initial subscription payment'
        });
      }

      mockStore.provisionTenantWorkspace(tenantId, {
        companyName: tenant.companyName,
        companyEmail: tenant.ownerEmail,
        companyPhone: tenant.ownerPhone,
        companyAddress: tenant.address,
        companyGst: tenant.gstNumber,
        logoUrl: tenant.logoUrl
      });
      await runWithTenantContext({ tenantId, subdomain: tenant.subdomain, portalMode: 'TENANT' }, async () => {
        await mockStore.registerAdmin({
          name: tenant.ownerName,
          email: tenant.ownerEmail,
          password: adminPassword,
          phone: tenant.ownerPhone,
          department: 'Administration',
          designation: 'Tenant Administrator'
        }, true);
      });
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system@solarurja.com',
      tenantId: tenant.id,
      action: 'TENANT_CREATED',
      resource: 'saas_tenants',
      details: { subdomain: tenant.subdomain, planId: plan.id, companyName: tenant.companyName }
    });

    await this.createSaasNotification({
      tenantId: tenant.id,
      type: 'TENANT_ONBOARDED',
      severity: 'INFO',
      title: `New Tenant Provisioned: ${tenant.companyName}`,
      message: `Subdomain ${tenant.subdomain}.${this.getMainDomain()} provisioned on ${plan.name}.`
    });

    return {
      tenant,
      subscription: this.evaluateSubscription(tenant, plan),
      invoice
    };
  }

  private async provisionMysqlTenantWorkspace(rawPool: mysql.Pool, tenant: TenantRecord, adminPassword: string): Promise<void> {
    const scopedPool = wrapPoolWithTenantIsolation(rawPool);
    await runWithTenantContext({ tenantId: tenant.id, subdomain: tenant.subdomain, portalMode: 'TENANT' }, async () => {
      await rawPool.query(
        `INSERT INTO \`solar_system_settings\` (\`tenant_id\`, \`id\`, \`company_name\`, \`company_address\`, \`company_phone\`, \`company_email\`, \`company_gst\`, \`logo_url\`, \`currency_symbol\`, \`tax_rate_percent\`, \`tally_company\`)
         VALUES (?, 'default', ?, ?, ?, ?, ?, ?, '₹', 18.00, ?)
         ON DUPLICATE KEY UPDATE
           \`company_name\` = VALUES(\`company_name\`),
           \`company_email\` = VALUES(\`company_email\`),
           \`logo_url\` = VALUES(\`logo_url\`)`,
        [
          tenant.id,
          tenant.companyName,
          tenant.address || '',
          tenant.ownerPhone || '',
          tenant.ownerEmail,
          tenant.gstNumber || '',
          tenant.logoUrl || '/logo-dark.png',
          `${tenant.companyName} 2026-27`
        ]
      );

      await rawPool.query(
        `INSERT IGNORE INTO \`solar_acl_config\` (\`tenant_id\`, \`id\`, \`config_json\`) VALUES (?, 'default', ?)`,
        [tenant.id, JSON.stringify(DEFAULT_SYSTEM_ACL_CONFIG)]
      );

      const userId = `usr-admin-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const empCode = `EMP-ADM-${Math.floor(100 + Math.random() * 900)}`;
      const hashedPassword = await bcrypt.hash(adminPassword, 10);

      await rawPool.query(
        `INSERT INTO \`solar_users\` (\`tenant_id\`, \`id\`, \`name\`, \`email\`, \`password\`, \`role\`, \`phone\`, \`department\`, \`designation\`, \`employee_id\`, \`is_field_worker\`, \`status\`)
         VALUES (?, ?, ?, ?, ?, 'Admin', ?, 'Administration', 'Tenant Administrator', ?, 0, 'ACTIVE')`,
        [tenant.id, userId, tenant.ownerName, tenant.ownerEmail, hashedPassword, tenant.ownerPhone || '', empCode]
      );

      await rawPool.query(
        `INSERT INTO \`solar_employee\` (\`tenant_id\`, \`id\`, \`employee_code\`, \`name\`, \`email\`, \`phone\`, \`department\`, \`designation\`, \`system_role\`, \`assigned_role\`, \`login_enabled\`, \`auth_uid\`, \`account_status\`, \`status\`)
         VALUES (?, ?, ?, ?, ?, ?, 'Administration', 'Tenant Administrator', 'Admin', 'Admin', 1, ?, 'ACTIVE', 'ACTIVE')`,
        [tenant.id, userId, empCode, tenant.ownerName, tenant.ownerEmail, tenant.ownerPhone || '', userId]
      ).catch(() => {});

      await authService.setCredential(rawPool, {
        tenantId: tenant.id,
        userId,
        email: tenant.ownerEmail,
        password: adminPassword,
        role: 'Admin',
        accountType: 'ADMIN',
        linkedEntityId: userId,
        status: 'ACTIVE'
      });

      await accountingService.ensureAccountingSchema(scopedPool).catch(() => {});
    });
  }

  public async updateTenant(
    tenantId: string,
    updates: Partial<TenantRecord>,
    actor?: SaasOwnerRecord | null
  ): Promise<TenantRecord> {
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    let nextSubdomain = existing.subdomain;
    if (updates.subdomain && updates.subdomain.trim().toLowerCase() !== existing.subdomain) {
      const cand = updates.subdomain.trim().toLowerCase();
      if (!SUBDOMAIN_REGEX.test(cand) || RESERVED_SUBDOMAINS.has(cand)) {
        throw Object.assign(new Error('Invalid or reserved subdomain.'), { statusCode: 400 });
      }
      const conflict = await this.getTenantBySubdomainOrId(cand);
      if (conflict && conflict.id !== existing.id) {
        throw Object.assign(new Error(`Subdomain "${cand}" is already assigned.`), { statusCode: 409 });
      }
      nextSubdomain = cand;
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
      logoUrl: updates.logoUrl !== undefined ? String(updates.logoUrl || '/logo-dark.png') : existing.logoUrl,
      gracePeriodDays: updates.gracePeriodDays !== undefined ? Math.max(0, Number(updates.gracePeriodDays)) : existing.gracePeriodDays,
      userLimitOverride: updates.userLimitOverride !== undefined ? updates.userLimitOverride : existing.userLimitOverride,
      storageLimitMbOverride: updates.storageLimitMbOverride !== undefined ? updates.storageLimitMbOverride : existing.storageLimitMbOverride,
      enabledModulesOverride: updates.enabledModulesOverride !== undefined ? updates.enabledModulesOverride : existing.enabledModulesOverride,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      updatedAt: nowIso()
    };

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `UPDATE \`saas_tenants\`
         SET \`company_name\` = ?, \`subdomain\` = ?, \`custom_domain\` = ?, \`owner_name\` = ?, \`owner_email\` = ?, \`owner_phone\` = ?,
             \`address\` = ?, \`city\` = ?, \`state\` = ?, \`gst_number\` = ?, \`logo_url\` = ?, \`grace_period_days\` = ?,
             \`user_limit_override\` = ?, \`storage_limit_mb_override\` = ?, \`enabled_modules_override_json\` = ?, \`notes\` = ?
         WHERE \`id\` = ?`,
        [
          updated.companyName, updated.subdomain, updated.customDomain, updated.ownerName, updated.ownerEmail, updated.ownerPhone,
          updated.address, updated.city, updated.state, updated.gstNumber, updated.logoUrl, updated.gracePeriodDays,
          updated.userLimitOverride, updated.storageLimitMbOverride,
          updated.enabledModulesOverride ? JSON.stringify(updated.enabledModulesOverride) : null,
          updated.notes, updated.id
        ]
      );
      await pool.query(
        `UPDATE \`solar_system_settings\` SET \`company_name\` = ?, \`logo_url\` = ? WHERE \`tenant_id\` = ? AND \`id\` = 'default'`,
        [updated.companyName, updated.logoUrl, updated.id]
      ).catch(() => {});
    } else {
      const idx = this.memTenants.findIndex((t) => t.id === existing.id);
      if (idx >= 0) this.memTenants[idx] = updated;
      mockStore.provisionTenantWorkspace(updated.id, {
        companyName: updated.companyName,
        companyEmail: updated.ownerEmail,
        companyPhone: updated.ownerPhone,
        companyAddress: updated.address,
        companyGst: updated.gstNumber,
        logoUrl: updated.logoUrl
      });
    }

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
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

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

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        'UPDATE `saas_tenants` SET `status` = ?, `subscription_status` = ?, `suspension_reason` = ? WHERE `id` = ?',
        [updated.status, updated.subscriptionStatus, updated.suspensionReason, updated.id]
      );
    } else {
      const idx = this.memTenants.findIndex((t) => t.id === existing.id);
      if (idx >= 0) this.memTenants[idx] = updated;
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system@solarurja.com',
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
      actionType?: 'RENEWAL' | 'UPGRADE' | 'DOWNGRADE' | 'CUSTOM';
      customDurationDays?: number;
      customPrice?: number;
      gracePeriodDays?: number;
      userLimitOverride?: number | null;
      storageLimitMbOverride?: number | null;
      enabledModulesOverride?: string[] | null;
      markPaid?: boolean;
      paymentMode?: string;
      transactionRef?: string;
      notes?: string;
    },
    actor?: SaasOwnerRecord | null
  ): Promise<{ tenant: TenantRecord; subscription: EffectiveSubscriptionInfo; invoice: any }> {
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    const plans = await this.listPlans();
    const plan = plans.find((p) => p.id === params.planId);
    if (!plan) throw Object.assign(new Error('Target subscription plan not found.'), { statusCode: 404 });

    const actionType = params.actionType || (plan.id === tenant.currentPlanId ? 'RENEWAL' : 'UPGRADE');
    const now = new Date();
    const currentEnd = new Date(tenant.subscriptionEndDate);
    const startBase = actionType === 'RENEWAL' && currentEnd.getTime() > now.getTime() ? currentEnd : now;
    const durationDays = Math.max(1, Number(params.customDurationDays || plan.durationDays || 30));
    const nextEnd = new Date(startBase.getTime() + durationDays * 86400 * 1000);
    const nextStart = actionType === 'RENEWAL' ? tenant.subscriptionStartDate : now.toISOString();
    const nextGrace = params.gracePeriodDays !== undefined ? Math.max(0, Number(params.gracePeriodDays)) : plan.gracePeriodDays;

    const updatedTenant: TenantRecord = {
      ...tenant,
      status: 'ACTIVE',
      suspensionReason: null,
      currentPlanId: plan.id,
      subscriptionStatus: plan.billingCycle === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
      subscriptionStartDate: nextStart,
      subscriptionEndDate: nextEnd.toISOString(),
      gracePeriodDays: nextGrace,
      userLimitOverride: params.userLimitOverride !== undefined ? params.userLimitOverride : tenant.userLimitOverride,
      storageLimitMbOverride: params.storageLimitMbOverride !== undefined ? params.storageLimitMbOverride : tenant.storageLimitMbOverride,
      enabledModulesOverride: params.enabledModulesOverride !== undefined ? params.enabledModulesOverride : tenant.enabledModulesOverride,
      updatedAt: nowIso()
    };

    const basePrice = params.customPrice !== undefined && params.customPrice !== null ? Math.max(0, Number(params.customPrice)) : Number(plan.price || 0);
    const gstRate = basePrice > 0 ? 18 : 0;
    const gstAmount = Number(((basePrice * gstRate) / 100).toFixed(2));
    const totalAmount = Number((basePrice + gstAmount).toFixed(2));
    const markPaid = Boolean(params.markPaid) || totalAmount === 0;

    const subId = `tsub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invId = `sinv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invNumber = `SU-INV-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    const invoice = {
      id: invId,
      invoiceNumber: invNumber,
      tenantId: tenant.id,
      subscriptionId: subId,
      planName: plan.name,
      billingCycle: plan.billingCycle,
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
      notes: params.notes || `${actionType} to ${plan.name}`
    };

    const subRecord = {
      id: subId,
      tenantId: tenant.id,
      planId: plan.id,
      planName: plan.name,
      billingCycle: plan.billingCycle,
      actionType,
      amount: totalAmount,
      currency: plan.currency,
      startDate: nextStart,
      endDate: nextEnd.toISOString(),
      gracePeriodDays: nextGrace,
      maxUsers: updatedTenant.userLimitOverride ?? plan.maxUsers,
      maxStorageMb: updatedTenant.storageLimitMbOverride ?? plan.maxStorageMb,
      enabledModules: updatedTenant.enabledModulesOverride ?? plan.enabledModules,
      status: 'ACTIVE',
      createdBy: actor?.email || 'saas-admin',
      notes: params.notes || `${actionType} applied`,
      createdAt: nowIso()
    };

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `UPDATE \`saas_tenants\`
         SET \`status\` = 'ACTIVE', \`suspension_reason\` = NULL, \`current_plan_id\` = ?, \`subscription_status\` = ?,
             \`subscription_start_date\` = ?, \`subscription_end_date\` = ?, \`grace_period_days\` = ?,
             \`user_limit_override\` = ?, \`storage_limit_mb_override\` = ?, \`enabled_modules_override_json\` = ?
         WHERE \`id\` = ?`,
        [
          updatedTenant.currentPlanId, updatedTenant.subscriptionStatus,
          toMysqlDatetime(updatedTenant.subscriptionStartDate), toMysqlDatetime(updatedTenant.subscriptionEndDate),
          updatedTenant.gracePeriodDays, updatedTenant.userLimitOverride, updatedTenant.storageLimitMbOverride,
          updatedTenant.enabledModulesOverride ? JSON.stringify(updatedTenant.enabledModulesOverride) : null,
          updatedTenant.id
        ]
      );
      await pool.query(
        `INSERT INTO \`saas_tenant_subscriptions\`
         (\`id\`, \`tenant_id\`, \`plan_id\`, \`plan_name\`, \`billing_cycle\`, \`action_type\`, \`amount\`, \`currency\`, \`start_date\`, \`end_date\`, \`grace_period_days\`, \`max_users\`, \`max_storage_mb\`, \`enabled_modules_json\`, \`status\`, \`created_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        [
          subId, tenant.id, plan.id, plan.name, plan.billingCycle, actionType, totalAmount, plan.currency,
          toMysqlDatetime(subRecord.startDate), toMysqlDatetime(subRecord.endDate), nextGrace,
          subRecord.maxUsers, subRecord.maxStorageMb, JSON.stringify(subRecord.enabledModules),
          subRecord.createdBy, subRecord.notes
        ]
      );
      await pool.query(
        `INSERT INTO \`saas_subscription_invoices\`
         (\`id\`, \`invoice_number\`, \`tenant_id\`, \`subscription_id\`, \`plan_name\`, \`billing_cycle\`, \`subtotal\`, \`gst_rate\`, \`gst_amount\`, \`total_amount\`, \`paid_amount\`, \`currency\`, \`status\`, \`issued_at\`, \`due_date\`, \`paid_at\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invId, invNumber, tenant.id, subId, plan.name, plan.billingCycle, basePrice, gstRate, gstAmount,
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
        }, actor);
      }
    } else {
      const idx = this.memTenants.findIndex((t) => t.id === tenant.id);
      if (idx >= 0) this.memTenants[idx] = updatedTenant;
      this.memSubscriptions.unshift(subRecord);
      this.memInvoices.unshift(invoice);
      if (markPaid && totalAmount > 0) {
        this.memPayments.unshift({
          id: `spmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          invoiceId: invId,
          tenantId: tenant.id,
          amount: totalAmount,
          paymentMode: params.paymentMode || 'UPI',
          transactionRef: params.transactionRef || `TXN-${Date.now()}`,
          paymentDate: nowIso(),
          recordedBy: actor?.email || 'saas-admin',
          notes: `${actionType} payment`
        });
      }
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system@solarurja.com',
      tenantId: tenant.id,
      action: `SUBSCRIPTION_${actionType}`,
      resource: 'saas_tenant_subscriptions',
      details: { planId: plan.id, planName: plan.name, endDate: updatedTenant.subscriptionEndDate, totalAmount }
    });

    return { tenant: updatedTenant, subscription: this.evaluateSubscription(updatedTenant, plan), invoice };
  }

  public async cancelTenantSubscription(tenantId: string, reason?: string, actor?: SaasOwnerRecord | null): Promise<TenantRecord> {
    const existing = await this.getTenantBySubdomainOrId(tenantId);
    if (!existing) throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });

    const updated: TenantRecord = {
      ...existing,
      subscriptionStatus: 'CANCELLED',
      suspensionReason: reason || 'Subscription cancelled by SaaS Administrator',
      updatedAt: nowIso()
    };

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `UPDATE \`saas_tenants\` SET \`subscription_status\` = 'CANCELLED', \`suspension_reason\` = ? WHERE \`id\` = ?`,
        [updated.suspensionReason, updated.id]
      );
    } else {
      const idx = this.memTenants.findIndex((t) => t.id === existing.id);
      if (idx >= 0) this.memTenants[idx] = updated;
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system@solarurja.com',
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
    const pool = this.getRawPool();
    if (pool) {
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
    const list = tenantId ? this.memInvoices.filter((i) => i.tenantId === tenantId) : this.memInvoices;
    return list.map((inv) => {
      const t = this.memTenants.find((x) => x.id === inv.tenantId);
      return { ...inv, companyName: t?.companyName || '', subdomain: t?.subdomain || '' };
    });
  }

  public async listPayments(tenantId?: string): Promise<any[]> {
    const pool = this.getRawPool();
    if (pool) {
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
    const list = tenantId ? this.memPayments.filter((p) => p.tenantId === tenantId) : this.memPayments;
    return list.map((pmt) => {
      const t = this.memTenants.find((x) => x.id === pmt.tenantId);
      const inv = this.memInvoices.find((x) => x.id === pmt.invoiceId);
      return { ...pmt, companyName: t?.companyName || '', invoiceNumber: inv?.invoiceNumber || '' };
    });
  }

  public async recordInvoicePayment(
    input: { invoiceId: string; amount: number; paymentMode?: string; transactionRef?: string; notes?: string },
    actor?: SaasOwnerRecord | null
  ): Promise<{ invoice: any; payment: any }> {
    const amount = Number(input.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw Object.assign(new Error('Valid positive payment amount is required.'), { statusCode: 400 });
    }
    const invoices = await this.listInvoices();
    const inv = invoices.find((i) => i.id === input.invoiceId);
    if (!inv) throw Object.assign(new Error('SaaS invoice not found.'), { statusCode: 404 });

    const paymentId = `spmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const payment = {
      id: paymentId,
      invoiceId: inv.id,
      tenantId: inv.tenantId,
      amount,
      paymentMode: String(input.paymentMode || 'UPI'),
      transactionRef: String(input.transactionRef || ''),
      paymentDate: nowIso(),
      recordedBy: actor?.email || 'saas-admin',
      notes: String(input.notes || '')
    };

    const nextPaid = Number((Number(inv.paidAmount || 0) + amount).toFixed(2));
    const nextStatus = nextPaid >= Number(inv.totalAmount || 0) ? 'PAID' : 'PARTIAL';

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `INSERT INTO \`saas_subscription_payments\` (\`id\`, \`invoice_id\`, \`tenant_id\`, \`amount\`, \`payment_mode\`, \`transaction_ref\`, \`payment_date\`, \`recorded_by\`, \`notes\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [payment.id, payment.invoiceId, payment.tenantId, payment.amount, payment.paymentMode, payment.transactionRef, toMysqlDatetime(payment.paymentDate), payment.recordedBy, payment.notes]
      );
      await pool.query(
        `UPDATE \`saas_subscription_invoices\` SET \`paid_amount\` = ?, \`status\` = ?, \`paid_at\` = ? WHERE \`id\` = ?`,
        [nextPaid, nextStatus, nextStatus === 'PAID' ? toMysqlDatetime() : null, inv.id]
      );
    } else {
      this.memPayments.unshift(payment);
      const idx = this.memInvoices.findIndex((i) => i.id === inv.id);
      if (idx >= 0) {
        this.memInvoices[idx] = { ...this.memInvoices[idx], paidAmount: nextPaid, status: nextStatus, paidAt: nextStatus === 'PAID' ? nowIso() : null };
      }
    }

    await this.appendAuditLog({
      actorScope: 'SAAS_OWNER',
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system@solarurja.com',
      tenantId: inv.tenantId,
      action: 'SUBSCRIPTION_PAYMENT_RECORDED',
      resource: 'saas_subscription_payments',
      details: { invoiceId: inv.id, amount, paymentMode: payment.paymentMode }
    });

    const updatedInvoices = await this.listInvoices(inv.tenantId);
    return { invoice: updatedInvoices.find((i) => i.id === inv.id) || inv, payment };
  }

  public async getTenantUsageStats(tenantId: string): Promise<{
    usersCount: number;
    employeesCount: number;
    customersCount: number;
    projectsCount: number;
    leadsCount: number;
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

    const pool = this.getRawPool();
    if (pool) {
      const countQuery = async (table: string, extraWhere = ''): Promise<number> => {
        try {
          const [rows]: any = await pool.query(
            `SELECT COUNT(*) AS cnt FROM \`${table}\` WHERE \`tenant_id\` = ? ${extraWhere}`,
            [tenantId]
          );
          return Number(rows?.[0]?.cnt || 0);
        } catch {
          return 0;
        }
      };

      const [usersCount, employeesCount, customersCount, projectsCount, leadsCount, invoicesCount] = await Promise.all([
        countQuery('solar_users', "AND `status` = 'ACTIVE'"),
        countQuery('solar_employee'),
        countQuery('solar_customers'),
        countQuery('solar_projects'),
        countQuery('solar_leads'),
        countQuery('solar_sales_invoices')
      ]);

      const totalRecords = usersCount + employeesCount + customersCount + projectsCount + leadsCount + invoicesCount;
      const estimatedBytes = uploadBytes + totalRecords * 4096;
      return {
        usersCount,
        employeesCount,
        customersCount,
        projectsCount,
        leadsCount,
        invoicesCount,
        storageUsedBytes: estimatedBytes,
        storageUsedMb: Number((estimatedBytes / (1024 * 1024)).toFixed(2))
      };
    }

    const metrics = mockStore.getTenantUsageMetrics(tenantId);
    const totalBytes = uploadBytes + metrics.estimatedRecordBytes;
    return {
      usersCount: metrics.usersCount,
      employeesCount: metrics.employeesCount,
      customersCount: metrics.customersCount,
      projectsCount: metrics.projectsCount,
      leadsCount: metrics.leadsCount,
      invoicesCount: metrics.invoicesCount,
      storageUsedBytes: totalBytes,
      storageUsedMb: Number((totalBytes / (1024 * 1024)).toFixed(2))
    };
  }

  public async tenantHasUser(tenantId: string, userId?: string, email?: string): Promise<boolean> {
    const cleanId = String(userId || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanId && !cleanEmail) return false;
    const pool = this.getRawPool();
    if (pool) {
      try {
        const [rows]: any = await pool.query(
          'SELECT `id` FROM `solar_users` WHERE `tenant_id` = ? AND (`id` = ? OR LOWER(`email`) = ?) LIMIT 1',
          [tenantId, cleanId || '__none__', cleanEmail || '__none__']
        );
        return Array.isArray(rows) && rows.length > 0;
      } catch {
        return false;
      }
    }
    const ws = mockStore.getWorkspace(tenantId);
    return ws.users.some(
      (u) => (cleanId && String(u.id || '').trim() === cleanId) || (cleanEmail && String(u.email || '').trim().toLowerCase() === cleanEmail)
    );
  }

  public async runExpiryNotificationScan(): Promise<{ notificationsCreated: number; expiringSoon: number; expired: number }> {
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
    const pool = this.getRawPool();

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
          if (pool) {
            await pool.query('UPDATE `saas_tenants` SET `expiry_notified_at` = NOW() WHERE `id` = ?', [t.id]).catch(() => {});
          } else {
            const mem = this.memTenants.find((x) => x.id === t.id);
            if (mem) mem.expiryNotifiedAt = nowIso();
          }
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
          if (pool) {
            await pool.query('UPDATE `saas_tenants` SET `expiry_notified_at` = NOW() WHERE `id` = ?', [t.id]).catch(() => {});
          } else {
            const mem = this.memTenants.find((x) => x.id === t.id);
            if (mem) mem.expiryNotifiedAt = nowIso();
          }
        }
      }
    }
    return { notificationsCreated, expiringSoon, expired };
  }

  public async exportTenantBackup(
    tenantId: string,
    actor?: SaasOwnerRecord | null
  ): Promise<Record<string, any>> {
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) {
      throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });
    }

    const pool = this.getRawPool();
    if (pool) {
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
        } catch {
          // Table may not exist on older installations before optional modules are used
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

    const workspace = mockStore.exportWorkspaceBackup(tenant.id);
    const totalRecords = Object.values(workspace).reduce((acc, v) => {
      if (Array.isArray(v)) return acc + v.length;
      if (v && typeof v === 'object') return acc + Object.keys(v).length;
      return acc;
    }, 0);

    if (actor) {
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor.id,
        actorEmail: actor.email,
        tenantId: tenant.id,
        action: 'TENANT_BACKUP_EXPORTED',
        resource: 'tenant_backups',
        details: { engine: 'memory', totalRecords }
      });
    }

    return {
      format: 'solar-urja-tenant-backup-v1',
      engine: 'memory',
      exportedAt: nowIso(),
      tenant: {
        id: tenant.id,
        tenantCode: tenant.tenantCode,
        companyName: tenant.companyName,
        subdomain: tenant.subdomain
      },
      totalRecords,
      workspace
    };
  }

  public async restoreTenantBackup(
    tenantId: string,
    payload: any,
    actor?: SaasOwnerRecord | null
  ): Promise<{ restoredTables: number; totalRecords: number }> {
    const tenant = await this.getTenantBySubdomainOrId(tenantId);
    if (!tenant) {
      throw Object.assign(new Error('Tenant not found.'), { statusCode: 404 });
    }
    if (!payload || payload.format !== 'solar-urja-tenant-backup-v1') {
      throw Object.assign(new Error('Invalid backup format. Expected solar-urja-tenant-backup-v1 JSON.'), { statusCode: 400 });
    }

    const pool = this.getRawPool();
    if (pool && payload.tables && typeof payload.tables === 'object') {
      let restoredTables = 0;
      let totalRecords = 0;
      const allowedSet = new Set(ALL_SOLAR_ERP_TABLES);
      const colRegex = /^[a-zA-Z0-9_]+$/;

      await pool.query('SET FOREIGN_KEY_CHECKS = 0');
      try {
        for (const tableName of ALL_SOLAR_ERP_TABLES) {
          if (tableName === 'solar_auth_sessions' || !allowedSet.has(tableName)) continue;
          const rows = payload.tables[tableName];
          if (!Array.isArray(rows)) continue;

          await pool.query(`DELETE FROM \`${tableName}\` WHERE \`tenant_id\` = ?`, [tenant.id]).catch(() => {});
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

            await pool.query(
              `INSERT INTO \`${tableName}\` (${colSql}) VALUES (${placeholders})`,
              vals
            );
            totalRecords++;
          }
        }
      } finally {
        await pool.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
      }

      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor?.id || 'system',
        actorEmail: actor?.email || 'system@solarurja.com',
        tenantId: tenant.id,
        action: 'TENANT_BACKUP_RESTORED',
        resource: 'tenant_backups',
        details: { restoredTables, totalRecords }
      });

      return { restoredTables, totalRecords };
    }

    if (payload.workspace && typeof payload.workspace === 'object') {
      const res = mockStore.restoreWorkspaceBackup(tenant.id, payload.workspace);
      await this.appendAuditLog({
        actorScope: 'SAAS_OWNER',
        actorId: actor?.id || 'system',
        actorEmail: actor?.email || 'system@solarurja.com',
        tenantId: tenant.id,
        action: 'TENANT_BACKUP_RESTORED',
        resource: 'tenant_backups',
        details: res
      });
      return { restoredTables: res.restoredCollections, totalRecords: res.totalRecords };
    }

    throw Object.assign(new Error('Backup payload does not match active persistence engine.'), { statusCode: 400 });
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
      if (!plan || plan.price <= 0) continue;
      const months = Math.max(1, Math.round(plan.durationDays / 30));
      estimatedMrr += plan.price / months;
    }

    const activeCount = tenants.filter((t) => t.subscription.effectiveStatus === 'ACTIVE').length;
    const trialCount = tenants.filter((t) => t.subscription.effectiveStatus === 'TRIAL').length;
    const graceCount = tenants.filter((t) => t.subscription.effectiveStatus === 'GRACE_PERIOD').length;
    const suspendedCount = tenants.filter((t) => ['SUSPENDED', 'DEACTIVATED', 'CANCELLED'].includes(t.subscription.effectiveStatus)).length;
    const expiredCount = tenants.filter((t) => t.subscription.effectiveStatus === 'EXPIRED').length;
    const upcomingRenewals = tenants
      .filter((t) => t.subscription.daysUntilExpiry <= 15 && t.subscription.daysUntilExpiry >= -7)
      .slice(0, 10);

    return {
      metrics: {
        totalTenants: tenants.length,
        activeTenants: activeCount,
        trialTenants: trialCount,
        gracePeriodTenants: graceCount,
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
    const detailsJson = entry.details ? JSON.stringify(entry.details) : null;
    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `INSERT INTO \`saas_tenant_audit_logs\` (\`id\`, \`actor_scope\`, \`actor_id\`, \`actor_email\`, \`tenant_id\`, \`action\`, \`resource\`, \`details_json\`, \`ip_address\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, entry.actorScope, entry.actorId, entry.actorEmail, entry.tenantId || null, entry.action, entry.resource, detailsJson, entry.ipAddress || null]
      ).catch(() => {});
      return;
    }
    this.memAuditLogs.unshift({
      id,
      actorScope: entry.actorScope,
      actorId: entry.actorId,
      actorEmail: entry.actorEmail,
      tenantId: entry.tenantId || null,
      action: entry.action,
      resource: entry.resource,
      details: entry.details || null,
      ipAddress: entry.ipAddress || null,
      createdAt: nowIso()
    });
    if (this.memAuditLogs.length > 500) this.memAuditLogs.length = 500;
  }

  public async listAuditLogs(tenantId?: string, limit = 100): Promise<any[]> {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const pool = this.getRawPool();
    if (pool) {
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
    const list = tenantId ? this.memAuditLogs.filter((l) => l.tenantId === tenantId) : this.memAuditLogs;
    return list.slice(0, safeLimit);
  }

  public async createSaasNotification(input: { tenantId: string; type: string; severity?: string; title: string; message: string }): Promise<any> {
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
    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        'INSERT INTO `saas_notifications` (`id`, `tenant_id`, `notification_type`, `severity`, `title`, `message`, `is_read`) VALUES (?, ?, ?, ?, ?, ?, 0)',
        [notif.id, notif.tenantId, notif.notificationType, notif.severity, notif.title, notif.message]
      ).catch(() => {});
      return notif;
    }
    this.memNotifications.unshift(notif);
    return notif;
  }

  public async listNotifications(): Promise<any[]> {
    const pool = this.getRawPool();
    if (pool) {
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
    return this.memNotifications.map((n) => {
      const t = this.memTenants.find((x) => x.id === n.tenantId);
      return { ...n, companyName: t?.companyName || '', subdomain: t?.subdomain || '' };
    });
  }

  public async markNotificationRead(id: string): Promise<void> {
    const pool = this.getRawPool();
    if (pool) {
      await pool.query('UPDATE `saas_notifications` SET `is_read` = 1 WHERE `id` = ?', [id]).catch(() => {});
      return;
    }
    const found = this.memNotifications.find((n) => n.id === id);
    if (found) found.isRead = true;
  }

  // ==========================================================
  // CENTRALIZED SUPPORT TICKETS (TENANT <-> SAAS OWNER)
  // ==========================================================
  public async listSupportTickets(tenantId?: string): Promise<any[]> {
    const pool = this.getRawPool();
    if (pool) {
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
    return tenantId ? this.memSupportTickets.filter((t) => t.tenantId === tenantId) : [...this.memSupportTickets];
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

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        `INSERT INTO \`saas_support_tickets\` (\`id\`, \`ticket_code\`, \`tenant_id\`, \`company_name\`, \`raised_by_name\`, \`raised_by_email\`, \`subject\`, \`description\`, \`category\`, \`priority\`, \`status\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
        [ticket.id, ticket.ticketCode, ticket.tenantId, ticket.companyName, ticket.raisedByName, ticket.raisedByEmail, ticket.subject, ticket.description, ticket.category, ticket.priority]
      );
    } else {
      this.memSupportTickets.unshift(ticket);
    }
    return ticket;
  }

  public async updateSupportTicket(id: string, updates: { status?: string; adminNotes?: string; priority?: string }, actor?: SaasOwnerRecord): Promise<any> {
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

    const pool = this.getRawPool();
    if (pool) {
      await pool.query(
        'UPDATE `saas_support_tickets` SET `status` = ?, `priority` = ?, `admin_notes` = ?, `resolved_at` = ? WHERE `id` = ?',
        [updated.status, updated.priority, updated.adminNotes, updated.resolvedAt ? toMysqlDatetime(updated.resolvedAt) : null, updated.id]
      );
    } else {
      const idx = this.memSupportTickets.findIndex((t) => t.id === id);
      if (idx >= 0) this.memSupportTickets[idx] = updated;
    }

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
    const pool = this.getRawPool();
    if (pool) {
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
    return tenantId ? this.memSubscriptions.filter((s) => s.tenantId === tenantId) : [...this.memSubscriptions];
  }
}

export const saasService = SaasService.getInstance();
