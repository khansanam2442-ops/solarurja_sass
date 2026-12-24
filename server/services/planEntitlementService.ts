import crypto from 'node:crypto';
import type { Response } from 'express';
import { dbManager } from '../mysqlDatabase';
import type { EffectiveSubscriptionInfo } from './saasService';

export type QuotaResource =
  | 'users'
  | 'warehouses'
  | 'branches'
  | 'projects'
  | 'leads'
  | 'storage';

export interface PlanLimitErrorPayload {
  success: false;
  code: string;
  resource: QuotaResource;
  planId: string;
  planName: string;
  planCode: string;
  used: number;
  limit: number;
  requested: number;
  remaining: number;
  upgradeRequired: true;
  error: string;
  message: string;
  // Backward-compatible legacy fields expected by existing callers/tests
  currentUsers?: number;
  maxUsers?: number;
  currentWarehouses?: number;
  maxWarehouses?: number;
  currentBranches?: number;
  maxBranches?: number;
  currentActiveProjects?: number;
  maxActiveProjects?: number;
  currentLeads?: number;
  maxLeads?: number;
  storageUsedMb?: number;
  maxStorageMb?: number;
  requestedCount?: number;
}

export class PlanLimitError extends Error {
  public readonly statusCode = 403;
  public readonly code: string;
  public readonly payload: PlanLimitErrorPayload;

  constructor(payload: PlanLimitErrorPayload) {
    super(payload.message);
    this.name = 'PlanLimitError';
    this.code = payload.code;
    this.payload = payload;
  }
}

export class SubscriptionAccessError extends Error {
  public readonly statusCode = 403;
  public readonly code: string;
  public readonly subscription: EffectiveSubscriptionInfo | null;

  constructor(code: string, message: string, subscription: EffectiveSubscriptionInfo | null = null) {
    super(message);
    this.name = 'SubscriptionAccessError';
    this.code = code;
    this.subscription = subscription;
  }
}

const RESOURCE_META: Record<
  QuotaResource,
  { code: string; singular: string; plural: string; unit?: string }
> = {
  users: { code: 'PLAN_USER_LIMIT_REACHED', singular: 'user', plural: 'users' },
  warehouses: { code: 'PLAN_WAREHOUSE_LIMIT_REACHED', singular: 'warehouse', plural: 'warehouses' },
  branches: { code: 'PLAN_BRANCH_LIMIT_REACHED', singular: 'branch', plural: 'branches' },
  projects: { code: 'PLAN_PROJECT_LIMIT_REACHED', singular: 'active project', plural: 'active projects' },
  leads: { code: 'PLAN_LEAD_LIMIT_REACHED', singular: 'lead', plural: 'leads' },
  storage: { code: 'PLAN_STORAGE_LIMIT_REACHED', singular: 'MB of storage', plural: 'MB of storage', unit: 'MB' }
};

export function assertActiveSubscriptionInfo(
  subscription: EffectiveSubscriptionInfo | null | undefined
): EffectiveSubscriptionInfo {
  if (!subscription || !subscription.accessAllowed) {
    throw new SubscriptionAccessError(
      subscription?.blockCode || 'SUBSCRIPTION_INACTIVE',
      subscription?.blockMessage || 'Your organization subscription is inactive, pending approval, or expired. Please renew or contact support.',
      subscription || null
    );
  }
  return subscription;
}

export function resolveResourceLimit(
  subscription: EffectiveSubscriptionInfo,
  resource: QuotaResource
): number | null {
  const limits = subscription.limits;
  switch (resource) {
    case 'users':
      return Math.max(1, Number(limits.maxUsers || 1));
    case 'warehouses':
      return Math.max(1, Number((limits as any).maxWarehouses || 1));
    case 'branches': {
      const b = limits.maxBranches;
      if (b === null || b === undefined || !Number.isFinite(Number(b)) || Number(b) <= 0) {
        return null;
      }
      return Math.floor(Number(b));
    }
    case 'projects':
      return Math.max(1, Number(limits.maxActiveProjects || 1));
    case 'leads':
      return Math.max(1, Number(limits.maxLeads || 1));
    case 'storage':
      return Math.max(1, Number(limits.maxStorageMb || 50));
  }
}

export function isActiveUserStatus(status: unknown): boolean {
  const st = String(status ?? 'ACTIVE').trim().toUpperCase();
  return !['DISABLED', 'INACTIVE', 'TERMINATED', 'SUSPENDED', 'ARCHIVED', 'DELETED'].includes(st);
}

export function isActiveProjectStatus(status: unknown): boolean {
  const st = String(status ?? 'ACTIVE').trim().toUpperCase();
  return !['COMPLETED', 'CANCELLED', 'CLOSED'].includes(st);
}

export function evaluateQuotaCheck(params: {
  subscription: EffectiveSubscriptionInfo;
  resource: QuotaResource;
  currentUsed: number;
  additionalCount?: number;
}): {
  allowed: true;
  used: number;
  limit: number;
  remaining: number;
} | {
  allowed: false;
  statusCode: 403;
  payload: PlanLimitErrorPayload;
} {
  const { subscription, resource } = params;
  const used = Math.max(0, Number(params.currentUsed || 0));
  const requested = Math.max(0, Number(params.additionalCount ?? 1));
  const meta = RESOURCE_META[resource];
  const limit = resolveResourceLimit(subscription, resource);

  // Branch management disabled on plans with null maxBranches
  if (limit === null) {
    const message = `Multi-branch management is not included in your active "${subscription.planName}" plan. Upgrade to Professional or higher to add branches.`;
    return {
      allowed: false,
      statusCode: 403,
      payload: {
        success: false,
        code: 'PLAN_BRANCH_NOT_IN_PLAN',
        resource,
        planId: subscription.planId,
        planName: subscription.planName,
        planCode: subscription.planCode,
        used,
        limit: 0,
        requested,
        remaining: 0,
        upgradeRequired: true,
        error: message,
        message,
        currentBranches: used,
        maxBranches: 0,
        requestedCount: requested
      }
    };
  }

  // Always allow no-op updates (0 additional quota consumed)
  if (requested <= 0) {
    return {
      allowed: true,
      used,
      limit,
      remaining: Math.max(0, limit - used)
    };
  }

  const exceeds = resource === 'storage'
    ? Number((used + requested).toFixed(4)) > limit
    : used + requested > limit;

  if (!exceeds) {
    return {
      allowed: true,
      used,
      limit,
      remaining: Math.max(0, Number((limit - used).toFixed(resource === 'storage' ? 2 : 0)))
    };
  }

  const remaining = Math.max(0, Number((limit - used).toFixed(resource === 'storage' ? 2 : 0)));
  const fmtUsed = resource === 'storage' ? `${used.toFixed(2)} MB` : `${used}`;
  const fmtLimit = resource === 'storage' ? `${limit} MB` : `${limit}`;
  const noun = limit === 1 ? meta.singular : meta.plural;

  let message: string;
  if (resource === 'storage') {
    message = `Storage quota exceeded (${fmtUsed} used of ${fmtLimit} allowed on your "${subscription.planName}" plan). Please upgrade your subscription to upload more files.`;
  } else if (used > limit) {
    // Post-downgrade over-quota state: reassure existing data is safe
    message = `${capitalize(meta.singular)} limit reached (${fmtUsed} used of ${fmtLimit} allowed on your "${subscription.planName}" plan). Your existing ${meta.plural} are preserved, but you must upgrade your plan to add new ${meta.plural}.`;
  } else if (requested > 1) {
    message = `Cannot add ${requested} ${meta.plural}: only ${remaining} remaining (${fmtUsed}/${fmtLimit} used on your "${subscription.planName}" plan). Upgrade your subscription for higher limits.`;
  } else {
    message = `${capitalize(meta.singular)} limit reached (${fmtUsed}/${fmtLimit} ${noun} used on your "${subscription.planName}" plan). Please upgrade your subscription to add more ${meta.plural}.`;
  }

  const payload: PlanLimitErrorPayload = {
    success: false,
    code: meta.code,
    resource,
    planId: subscription.planId,
    planName: subscription.planName,
    planCode: subscription.planCode,
    used: resource === 'storage' ? Number(used.toFixed(2)) : used,
    limit,
    requested: resource === 'storage' ? Number(requested.toFixed(2)) : requested,
    remaining,
    upgradeRequired: true,
    error: message,
    message,
    requestedCount: requested
  };

  if (resource === 'users') {
    payload.currentUsers = used;
    payload.maxUsers = limit;
  } else if (resource === 'warehouses') {
    payload.currentWarehouses = used;
    payload.maxWarehouses = limit;
  } else if (resource === 'branches') {
    payload.currentBranches = used;
    payload.maxBranches = limit;
  } else if (resource === 'projects') {
    payload.currentActiveProjects = used;
    payload.maxActiveProjects = limit;
  } else if (resource === 'leads') {
    payload.currentLeads = used;
    payload.maxLeads = limit;
  } else if (resource === 'storage') {
    payload.storageUsedMb = Number(used.toFixed(2));
    payload.maxStorageMb = limit;
  }

  return { allowed: false, statusCode: 403, payload };
}

function capitalize(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// =====================================================================
// CONCURRENCY PROTECTION: Per-tenant serialized mutex + MySQL GET_LOCK
// =====================================================================
const localLocks = new Map<string, Promise<void>>();

async function withInProcessLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = localLocks.get(key) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate);
  localLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (localLocks.get(key) === chained) {
      localLocks.delete(key);
    }
  }
}

function makeMysqlLockName(tenantId: string, resource: QuotaResource): string {
  const hash = crypto.createHash('sha1').update(`${tenantId}:${resource}`).digest('hex').slice(0, 24);
  return `su_q_${hash}`;
}

/**
 * Serializes quota-checked mutations per (tenantId, resource) using both an
 * in-process async mutex queue AND a MySQL named advisory lock (GET_LOCK)
 * so concurrent requests (same process or multi-instance) cannot race past
 * plan limits via TOCTOU.
 */
export async function withTenantQuotaLock<T>(
  tenantId: string,
  resource: QuotaResource,
  fn: () => Promise<T>
): Promise<T> {
  const cleanTenant = String(tenantId || 'default').trim() || 'default';
  const localKey = `${cleanTenant}:${resource}`;

  return withInProcessLock(localKey, async () => {
    const rawPool = dbManager.getRawPool();
    if (!rawPool) {
      return fn();
    }

    const lockName = makeMysqlLockName(cleanTenant, resource);
    let conn: any = null;
    let acquired = false;
    try {
      conn = await rawPool.getConnection();
      const [rows]: any = await conn.query('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
      acquired = Number(rows?.[0]?.acquired) === 1;
      if (!acquired) {
        const err: any = new Error('Another quota-consuming operation is currently in progress. Please retry in a moment.');
        err.statusCode = 409;
        err.code = 'QUOTA_LOCK_BUSY';
        throw err;
      }
      return await fn();
    } catch (err: any) {
      // If advisory lock API is unavailable on a restricted MySQL proxy, still allow in-process serialized execution
      if (err?.code === 'ER_SPECIFIC_ACCESS_DENIED_ERROR' || err?.code === 'ER_PARSE_ERROR') {
        return fn();
      }
      throw err;
    } finally {
      if (conn) {
        if (acquired) {
          await conn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
        }
        try {
          conn.release();
        } catch {}
      }
    }
  });
}

// =====================================================================
// LIVE TENANT-SCOPED MYSQL USAGE COUNTERS (parameterized queries)
// =====================================================================
export async function countTenantWarehouses(tenantId: string): Promise<number> {
  const rawPool = dbManager.getRawPool();
  if (!rawPool) return 0;
  try {
    const [rows]: any = await rawPool.query(
      'SELECT COUNT(*) AS cnt FROM `solar_warehouses` WHERE `tenant_id` = ?',
      [tenantId]
    );
    return Number(rows?.[0]?.cnt || 0);
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return 0;
    throw err;
  }
}

export async function getTenantWarehouseIds(tenantId: string): Promise<Set<string>> {
  const rawPool = dbManager.getRawPool();
  if (!rawPool) return new Set();
  try {
    const [rows]: any = await rawPool.query(
      'SELECT `id` FROM `solar_warehouses` WHERE `tenant_id` = ?',
      [tenantId]
    );
    return new Set((Array.isArray(rows) ? rows : []).map((r: any) => String(r.id || '').trim()).filter(Boolean));
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return new Set();
    throw err;
  }
}

export async function countTenantBranches(tenantId: string): Promise<number> {
  const rawPool = dbManager.getRawPool();
  if (!rawPool) return 0;
  try {
    const [rows]: any = await rawPool.query(
      'SELECT COUNT(*) AS cnt FROM `solar_branches` WHERE `tenant_id` = ?',
      [tenantId]
    );
    return Number(rows?.[0]?.cnt || 0);
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return 0;
    throw err;
  }
}

export async function getTenantUserMap(tenantId: string): Promise<Map<string, { id: string; email: string; status: string }>> {
  const rawPool = dbManager.getRawPool();
  const map = new Map<string, { id: string; email: string; status: string }>();
  if (!rawPool) return map;
  try {
    const [rows]: any = await rawPool.query(
      'SELECT `id`, `email`, `status` FROM `solar_users` WHERE `tenant_id` = ?',
      [tenantId]
    );
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = String(r.id || '').trim();
      const email = String(r.email || '').trim().toLowerCase();
      const entry = { id, email, status: String(r.status || 'ACTIVE').trim().toUpperCase() };
      if (id) map.set(`id:${id}`, entry);
      if (email) map.set(`email:${email}`, entry);
    }
    return map;
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return map;
    throw err;
  }
}

export async function getTenantProjectStatusMap(tenantId: string): Promise<Map<string, string>> {
  const rawPool = dbManager.getRawPool();
  const map = new Map<string, string>();
  if (!rawPool) return map;
  try {
    const [rows]: any = await rawPool.query(
      'SELECT `id`, `status` FROM `solar_projects` WHERE `tenant_id` = ?',
      [tenantId]
    );
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = String(r.id || '').trim();
      if (id) map.set(id, String(r.status || 'ACTIVE').trim().toUpperCase());
    }
    return map;
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return map;
    throw err;
  }
}

export async function getTenantLeadIds(tenantId: string): Promise<Set<string>> {
  const rawPool = dbManager.getRawPool();
  if (!rawPool) return new Set();
  try {
    const [rows]: any = await rawPool.query(
      'SELECT `id` FROM `solar_leads` WHERE `tenant_id` = ?',
      [tenantId]
    );
    return new Set((Array.isArray(rows) ? rows : []).map((r: any) => String(r.id || '').trim()).filter(Boolean));
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') return new Set();
    throw err;
  }
}

/**
 * Counts how many net-new ACTIVE user seats a batch of candidate user payloads will consume
 * (counting both brand-new active users AND existing disabled/inactive users being reactivated).
 */
export function computeNetNewActiveUsers(
  existingUserMap: Map<string, { id: string; email: string; status: string }>,
  candidates: Array<any>
): number {
  let delta = 0;
  const seenNewKeys = new Set<string>();
  const countedReactivations = new Set<string>();

  for (const c of candidates) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.id || '').trim();
    const email = String(c.email || '').trim().toLowerCase();
    const existing = (id && existingUserMap.get(`id:${id}`)) || (email && existingUserMap.get(`email:${email}`)) || null;
    const nextIsActive = isActiveUserStatus(c.status);

    if (!existing) {
      if (!nextIsActive) continue;
      const dedupKey = email ? `email:${email}` : (id ? `id:${id}` : `anon:${delta}`);
      if (!seenNewKeys.has(dedupKey)) {
        seenNewKeys.add(dedupKey);
        delta += 1;
      }
    } else {
      const wasActive = isActiveUserStatus(existing.status);
      // Only count reactivation if status is explicitly provided as active
      if (!wasActive && c.status !== undefined && nextIsActive && !countedReactivations.has(existing.id)) {
        countedReactivations.add(existing.id);
        delta += 1;
      }
    }
  }
  return delta;
}

/**
 * Counts how many net-new ACTIVE projects a batch of candidate project payloads will consume
 * (counting both brand-new active projects AND completed/cancelled/closed projects flipped back to active).
 */
export function computeNetNewActiveProjects(
  existingProjectMap: Map<string, string>,
  candidates: Array<any>
): number {
  let delta = 0;
  const seenNewIds = new Set<string>();
  const countedReactivations = new Set<string>();

  for (const c of candidates) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.id || '').trim();
    const existingStatus = id ? existingProjectMap.get(id) : undefined;
    const nextIsActive = isActiveProjectStatus(c.status);

    if (existingStatus === undefined) {
      if (!nextIsActive) continue;
      const dedupKey = id || `anon:${delta}`;
      if (!seenNewIds.has(dedupKey)) {
        seenNewIds.add(dedupKey);
        delta += 1;
      }
    } else {
      const wasActive = isActiveProjectStatus(existingStatus);
      if (!wasActive && c.status !== undefined && nextIsActive && !countedReactivations.has(id)) {
        countedReactivations.add(id);
        delta += 1;
      }
    }
  }
  return delta;
}

/**
 * Counts how many net-new records (warehouses or leads) a batch of payloads will create.
 */
export function computeNetNewRecords(existingIds: Set<string>, candidates: Array<any>): number {
  let delta = 0;
  const seenNewIds = new Set<string>();
  for (const c of candidates) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.id || '').trim();
    if (id && existingIds.has(id)) continue;
    const dedupKey = id || `anon:${delta}`;
    if (!seenNewIds.has(dedupKey)) {
      seenNewIds.add(dedupKey);
      delta += 1;
    }
  }
  return delta;
}

export function assertQuotaOrThrow(
  subscription: EffectiveSubscriptionInfo | null | undefined,
  resource: QuotaResource,
  currentUsed: number,
  additionalCount = 1
): void {
  const activeSub = assertActiveSubscriptionInfo(subscription);
  const check = evaluateQuotaCheck({
    subscription: activeSub,
    resource,
    currentUsed,
    additionalCount
  });
  if ('payload' in check) {
    throw new PlanLimitError(check.payload);
  }
}

export function sendPlanErrorResponse(res: Response, err: unknown): boolean {
  if (err instanceof PlanLimitError) {
    res.status(err.statusCode).json(err.payload);
    return true;
  }
  if (err instanceof SubscriptionAccessError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
      message: err.message,
      upgradeRequired: true,
      subscription: err.subscription
    });
    return true;
  }
  if (err && typeof err === 'object' && (err as any).payload?.upgradeRequired === true) {
    res.status(Number((err as any).statusCode) || 403).json((err as any).payload);
    return true;
  }
  return false;
}
