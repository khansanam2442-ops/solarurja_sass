import { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_TENANT_ID,
  runWithTenantContext
} from '../utils/tenantRequestContext';
import { PortalResolution, SaasOwnerRecord, saasService } from '../services/saasService';

export interface RequestWithTenant extends Request {
  portalContext?: PortalResolution;
  saasOwner?: SaasOwnerRecord;
}

function isValidTokenCandidate(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return Boolean(trimmed && trimmed !== 'null' && trimmed !== 'undefined');
}

function readRawCookieValues(cookieHeader: string | undefined, key: string): string[] {
  if (!cookieHeader) return [];
  const results: string[] = [];
  const regex = new RegExp(`(?:^|;\\s*)${key}=([^;]*)`, 'g');
  let m: RegExpExecArray | null;
  while ((m = regex.exec(cookieHeader)) !== null) {
    if (m[1]) {
      try {
        const dec = decodeURIComponent(m[1].trim());
        if (isValidTokenCandidate(dec)) results.push(dec);
      } catch {
        const raw = m[1].trim();
        if (isValidTokenCandidate(raw)) results.push(raw);
      }
    }
  }
  return results;
}

export function extractSaasOwnerTokens(req: Request): string[] {
  const seen = new Set<string>();
  const add = (val: unknown) => {
    if (isValidTokenCandidate(val)) {
      seen.add(val.trim());
    }
  };

  // Explicit header token (for programmatic / post-login in-memory calls)
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    add(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader);
  }
  add(req.headers['x-saas-token']);

  // First-party Lax cookie preferred over legacy/partitioned cookie, then raw Cookie header fallback
  add(req.cookies?.solarurja_saas_session_lax);
  add(req.cookies?.solarurja_saas_session);
  for (const v of readRawCookieValues(req.headers.cookie, 'solarurja_saas_session_lax')) add(v);
  for (const v of readRawCookieValues(req.headers.cookie, 'solarurja_saas_session')) add(v);

  return Array.from(seen);
}

export function extractSaasOwnerToken(req: Request): string | null {
  return extractSaasOwnerTokens(req)[0] || null;
}

export function extractTenantTokens(req: Request): string[] {
  const seen = new Set<string>();
  const add = (val: unknown) => {
    if (isValidTokenCandidate(val)) {
      seen.add(val.trim());
    }
  };

  // Explicit Bearer / header token if supplied by API client
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string') {
    add(authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader);
  }
  add(req.headers['x-auth-token']);
  add(req.headers['x-session-token']);

  // HttpOnly session cookies (essential on page refresh when JS memory token is null)
  const cookieKeys = [
    'solarurja_tenant_session_lax',
    'solarurja_tenant_session',
    'rejoysolar_session_lax',
    'rejoysolar_session'
  ];
  for (const key of cookieKeys) {
    add(req.cookies?.[key]);
  }
  for (const key of [...cookieKeys, 'rejoysolar_auth_token']) {
    for (const v of readRawCookieValues(req.headers.cookie, key)) {
      add(v);
    }
  }

  return Array.from(seen);
}

export function extractTenantToken(req: Request): string | null {
  return extractTenantTokens(req)[0] || null;
}

/**
 * Resolves the active portal (SAAS_MAIN vs TENANT) from Host subdomain or preview slug,
 * and binds all downstream async operations inside AsyncLocalStorage tenant context.
 */
export async function portalContextMiddleware(req: RequestWithTenant, res: Response, next: NextFunction): Promise<void> {
  try {
    const portalContext = await saasService.resolvePortalContext(req);
    req.portalContext = portalContext;
    res.setHeader('X-SolarUrja-Portal', portalContext.portalMode);

    const boundTenantId = portalContext.portalMode === 'TENANT' && portalContext.found && portalContext.tenantId
      ? portalContext.tenantId
      : DEFAULT_TENANT_ID;

    runWithTenantContext(
      {
        tenantId: boundTenantId,
        subdomain: portalContext.subdomain,
        portalMode: portalContext.portalMode
      },
      () => next()
    );
  } catch (err: any) {
    const url = String(req.originalUrl || req.url || '');
    const isHealthOrSpa =
      url.startsWith('/api/health') ||
      url.startsWith('/api/status') ||
      (!url.startsWith('/api') && !url.startsWith('/auth') && !url.startsWith('/accounting') && !url.startsWith('/uploads'));

    if (isHealthOrSpa) {
      req.portalContext = {
        portalMode: 'SAAS_MAIN',
        found: true,
        mainDomain: saasService.getMainDomain(),
        subdomain: 'saas'
      };
      runWithTenantContext(
        {
          tenantId: DEFAULT_TENANT_ID,
          subdomain: 'saas',
          portalMode: 'SAAS_MAIN'
        },
        () => next()
      );
      return;
    }
    next(err);
  }
}

export async function requireSaasOwner(req: RequestWithTenant, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.portalContext?.portalMode === 'TENANT') {
      res.status(403).json({
        success: false,
        code: 'SAAS_PORTAL_ONLY',
        message: 'Central SaaS administration APIs are restricted to the main Solar Urja SaaS domain.'
      });
      return;
    }

    const tokens = extractSaasOwnerTokens(req);
    if (tokens.length === 0) {
      res.status(401).json({
        success: false,
        code: 'SAAS_AUTH_REQUIRED',
        message: 'SaaS Owner authentication required.'
      });
      return;
    }

    for (const token of tokens) {
      const check = await saasService.validateOwnerSession(token);
      if (check.valid && check.owner) {
        req.saasOwner = check.owner;
        next();
        return;
      }
    }

    res.status(401).json({
      success: false,
      code: 'SAAS_SESSION_INVALID',
      message: 'SaaS Owner session expired or invalid.'
    });
    return;
  } catch (err: any) {
    const errCode = String(err?.code || '').toUpperCase();
    const isUnavailable =
      errCode === 'DB_UNAVAILABLE' ||
      err?.statusCode === 503 ||
      err?.name === 'DbConnectionError' ||
      ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'PROTOCOL_CONNECTION_LOST'].includes(errCode);
    res.status(isUnavailable ? 503 : 500).json({
      success: false,
      code: isUnavailable ? 'DB_UNAVAILABLE' : 'SAAS_AUTH_ERROR',
      message: isUnavailable
        ? 'MySQL database connection is unavailable.'
        : 'Failed to validate SaaS Owner session.'
    });
  }
}

export function assertValidTenantPortal(req: RequestWithTenant, res: Response): boolean {
  const ctx = req.portalContext;
  if (!ctx || ctx.portalMode !== 'TENANT') {
    res.status(403).json({
      success: false,
      code: 'TENANT_SUBDOMAIN_REQUIRED',
      message: 'This ERP endpoint must be accessed from an active tenant subdomain workspace.'
    });
    return false;
  }
  if (!ctx.found || !ctx.tenant) {
    res.status(404).json({
      success: false,
      code: 'TENANT_NOT_FOUND',
      message: `No Solar Urja ERP workspace exists for "${ctx.requestedSubdomain || 'unknown'}".`
    });
    return false;
  }
  return true;
}

export function assertActiveTenantSubscription(req: RequestWithTenant, res: Response): boolean {
  if (!assertValidTenantPortal(req, res)) return false;
  const sub = req.portalContext?.subscription;
  if (!sub || !sub.accessAllowed) {
    res.status(403).json({
      success: false,
      code: sub?.blockCode || 'SUBSCRIPTION_INACTIVE',
      message: sub?.blockMessage || 'Tenant subscription is inactive or expired.',
      subscription: sub || null
    });
    return false;
  }
  return true;
}

export function requireActiveTenantSubscription(req: RequestWithTenant, res: Response, next: NextFunction): void {
  if (!assertActiveTenantSubscription(req, res)) return;
  next();
}

export function requireModuleAccess(moduleKey: string | string[]) {
  return (req: RequestWithTenant, res: Response, next: NextFunction): void => {
    const sub = req.portalContext?.subscription;
    if (!sub || !sub.accessAllowed) {
      res.status(403).json({
        success: false,
        code: sub?.blockCode || 'SUBSCRIPTION_INACTIVE',
        message: sub?.blockMessage || 'Subscription inactive.'
      });
      return;
    }
    const enabled = Array.isArray(sub.limits?.enabledModules) ? sub.limits.enabledModules : [];
    const requiredList = Array.isArray(moduleKey) ? moduleKey : [moduleKey];
    const allowed = requiredList.some((key) => enabled.includes(key));
    if (!allowed) {
      res.status(403).json({
        success: false,
        code: 'MODULE_NOT_IN_PLAN',
        module: requiredList.length === 1 ? requiredList[0] : requiredList,
        message: `The "${requiredList.join(' / ')}" ERP module is not included in your active "${sub.planName}" subscription plan.`
      });
      return;
    }
    next();
  };
}

export function requireSubmenuAccess(submenuKeys: string | string[]) {
  return (req: RequestWithTenant, res: Response, next: NextFunction): void => {
    const sub = req.portalContext?.subscription;
    if (!sub || !sub.accessAllowed) {
      res.status(403).json({
        success: false,
        code: sub?.blockCode || 'SUBSCRIPTION_INACTIVE',
        message: sub?.blockMessage || 'Subscription inactive.'
      });
      return;
    }
    const menuPerms = sub.limits?.enabledMenuPermissions;
    if (!Array.isArray(menuPerms)) {
      next();
      return;
    }
    const allowedSet = new Set(menuPerms.map((k) => String(k || '').trim().toLowerCase()));
    const requiredList = Array.isArray(submenuKeys) ? submenuKeys : [submenuKeys];
    const allowed = requiredList.some((key) => allowedSet.has(String(key || '').trim().toLowerCase()));
    if (!allowed) {
      res.status(403).json({
        success: false,
        code: 'SUBMENU_NOT_IN_PLAN',
        submenu: requiredList.length === 1 ? requiredList[0] : requiredList,
        message: `This feature is not enabled in your active "${sub.planName}" subscription package.`
      });
      return;
    }
    next();
  };
}

export async function enforceTenantUserLimit(req: RequestWithTenant, res: Response, next: NextFunction): Promise<void> {
  try {
    const ctx = req.portalContext;
    if (!ctx || ctx.portalMode !== 'TENANT' || !ctx.tenantId || !ctx.subscription) {
      next();
      return;
    }
    // Updates to existing users in this tenant do not consume a new seat
    let isCreate = req.method === 'POST';
    if (req.method !== 'POST' && req.body?.id) {
      isCreate = false;
    } else if (req.body?.id) {
      const alreadyExists = await saasService.tenantHasUser(ctx.tenantId, String(req.body.id), req.body?.email ? String(req.body.email) : undefined);
      if (alreadyExists) isCreate = false;
    }
    if (!isCreate) {
      next();
      return;
    }
    const maxUsers = Math.max(1, Number(ctx.subscription.limits.maxUsers || 15));
    const stats = await saasService.getTenantUsageStats(ctx.tenantId);
    if (stats.usersCount >= maxUsers) {
      res.status(403).json({
        success: false,
        code: 'PLAN_USER_LIMIT_REACHED',
        currentUsers: stats.usersCount,
        maxUsers,
        message: `User limit reached (${stats.usersCount}/${maxUsers}) on your "${ctx.subscription.planName}" plan. Upgrade your subscription to add more users.`
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function assertTenantStorageLimit(tenantId: string, additionalBytes = 0): Promise<void> {
  const tenant = await saasService.getTenantBySubdomainOrId(tenantId);
  if (!tenant) return;
  const plans = await saasService.listPlans();
  const plan = plans.find((p) => p.id === tenant.currentPlanId) || null;
  const sub = saasService.evaluateSubscription(tenant, plan);
  const maxBytes = Math.max(50, Number(sub.limits.maxStorageMb || 2048)) * 1024 * 1024;
  const usage = await saasService.getTenantUsageStats(tenantId);
  if (usage.storageUsedBytes + Math.max(0, additionalBytes) > maxBytes) {
    throw Object.assign(
      new Error(`Tenant storage quota exceeded (${usage.storageUsedMb} MB / ${sub.limits.maxStorageMb} MB on ${sub.planName}). Upgrade your plan to upload more files.`),
      { statusCode: 403, code: 'PLAN_STORAGE_LIMIT_REACHED' }
    );
  }
}

export async function enforceTenantProjectLimit(req: RequestWithTenant, res: Response, next: NextFunction): Promise<void> {
  try {
    const ctx = req.portalContext;
    if (!ctx || ctx.portalMode !== 'TENANT' || !ctx.tenantId || !ctx.subscription) {
      next();
      return;
    }
    const maxActiveProjects = Math.max(1, Number(ctx.subscription.limits.maxActiveProjects || 25));
    const isBatchImport = req.path.toLowerCase().includes('/import');
    let additionalCount = 1;
    if (isBatchImport) {
      const body = req.body || {};
      const list = Array.isArray(body.projects) ? body.projects : (Array.isArray(body.rows) ? body.rows : (Array.isArray(body) ? body : []));
      additionalCount = list.filter((p: any) => {
        const st = String(p?.status || '').trim().toUpperCase();
        return !['COMPLETED', 'CANCELLED', 'CLOSED'].includes(st);
      }).length;
      if (additionalCount <= 0) {
        next();
        return;
      }
    } else {
      const reqStatus = String(req.body?.status || '').trim().toUpperCase();
      if (['COMPLETED', 'CANCELLED', 'CLOSED'].includes(reqStatus)) {
        next();
        return;
      }
    }
    const stats = await saasService.getTenantUsageStats(ctx.tenantId);
    const currentActive = Number(stats.activeProjectsCount ?? stats.projectsCount ?? 0);
    if (currentActive + additionalCount > maxActiveProjects) {
      res.status(403).json({
        success: false,
        code: 'PLAN_PROJECT_LIMIT_REACHED',
        currentActiveProjects: currentActive,
        requestedCount: additionalCount,
        maxActiveProjects,
        message: `Active project limit reached (${currentActive}/${maxActiveProjects}) on your "${ctx.subscription.planName}" plan. Upgrade your subscription to add more active projects.`
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function enforceTenantLeadLimit(req: RequestWithTenant, res: Response, next: NextFunction): Promise<void> {
  try {
    const ctx = req.portalContext;
    if (!ctx || ctx.portalMode !== 'TENANT' || !ctx.tenantId || !ctx.subscription) {
      next();
      return;
    }
    const maxLeads = Math.max(1, Number(ctx.subscription.limits.maxLeads || 500));
    const isBatchImport = req.path.toLowerCase().includes('/import');
    let additionalCount = 1;
    if (isBatchImport) {
      const body = req.body || {};
      const list = Array.isArray(body.leads) ? body.leads : (Array.isArray(body.rows) ? body.rows : (Array.isArray(body) ? body : []));
      additionalCount = list.length;
      if (additionalCount <= 0) {
        next();
        return;
      }
    }
    const stats = await saasService.getTenantUsageStats(ctx.tenantId);
    if (stats.leadsCount + additionalCount > maxLeads) {
      res.status(403).json({
        success: false,
        code: 'PLAN_LEAD_LIMIT_REACHED',
        currentLeads: stats.leadsCount,
        requestedCount: additionalCount,
        maxLeads,
        message: `Lead limit reached (${stats.leadsCount}/${maxLeads}) on your "${ctx.subscription.planName}" plan. Upgrade your subscription to add more leads.`
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

