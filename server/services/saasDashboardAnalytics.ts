import { computeMrrContribution, resolvePlanBasePrice } from '../../shared/pricingCatalog';

export interface SaasDashboardFilterOptions {
  range?: string | null;
  planId?: string | null;
  now?: Date;
}

export interface SaasAnalyticsInputs {
  tenants: any[];
  plans: any[];
  invoices: any[];
  payments: any[];
  notifications: any[];
  tickets: any[];
  subscriptionHistory: any[];
  paymentOrders: any[];
}

const KNOWN_RANGE_DAYS: Record<string, number | null> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '12m': 365,
  'all': null
};

export function normalizeDashboardRange(raw?: string | null): { key: '7d' | '30d' | '90d' | '12m' | 'all'; days: number | null } {
  const clean = String(raw || 'all').trim().toLowerCase();
  if (clean === '7d' || clean === '30d' || clean === '90d' || clean === '12m' || clean === 'all') {
    return { key: clean, days: KNOWN_RANGE_DAYS[clean] };
  }
  return { key: 'all', days: null };
}

function parseDateMs(value: any): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function isWithinRange(value: any, cutoffMs: number | null, nowMs: number): boolean {
  if (cutoffMs === null) return true;
  const ms = parseDateMs(value);
  if (ms === null) return false;
  return ms >= cutoffMs && ms <= nowMs + 60_000;
}

function monthKeyFromDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function monthLabelFromDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function buildMonthBuckets(monthsCount: number, now: Date): Array<{ monthKey: string; label: string }> {
  const buckets: Array<{ monthKey: string; label: string }> = [];
  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      monthKey: monthKeyFromDate(d),
      label: monthLabelFromDate(d)
    });
  }
  return buckets;
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function isTrialPlanOrCycle(plan?: any, billingCycle?: string | null): boolean {
  const code = String(plan?.code || '').toUpperCase();
  const id = String(plan?.id || '').toLowerCase();
  const cycle = String(billingCycle || plan?.billingCycle || '').toUpperCase();
  return cycle === 'TRIAL' || code === 'FREE_TRIAL' || code === 'TRIAL' || id === 'plan-trial';
}

function normalizeCycleBucket(plan?: any, billingCycle?: string | null): 'MONTHLY' | 'ANNUAL' | 'TRIAL' | 'CUSTOM' | 'OTHER' {
  if (isTrialPlanOrCycle(plan, billingCycle)) return 'TRIAL';
  const cycle = String(billingCycle || plan?.billingCycle || '').toUpperCase();
  if (cycle === 'MONTHLY') return 'MONTHLY';
  if (cycle === 'ANNUAL' || cycle === 'YEARLY') return 'ANNUAL';
  if (cycle === 'CUSTOM' || plan?.isCustom) return 'CUSTOM';
  return 'OTHER';
}

function computeTenantMrr(tenant: any, planById: Map<string, any>): number {
  if (!tenant?.subscription?.accessAllowed) return 0;
  if (tenant.subscription.effectiveStatus === 'TRIAL') return 0;
  const plan = planById.get(tenant.currentPlanId);
  const billingCycle = tenant.subscription?.billingCycle || plan?.billingCycle || 'MONTHLY';
  if (isTrialPlanOrCycle(plan, billingCycle)) return 0;

  let baseForMrr = 0;
  if (plan && !plan.isCustom) {
    baseForMrr = resolvePlanBasePrice(plan, billingCycle) ?? Number(plan.price || 0);
  } else if (tenant.lastPaymentAmount && Number(tenant.lastPaymentAmount) > 0) {
    baseForMrr = round2(Number(tenant.lastPaymentAmount) / 1.18);
  }
  if (baseForMrr <= 0) return 0;
  return computeMrrContribution({
    amountPaidOrBase: baseForMrr,
    billingCycle,
    durationDays: plan?.durationDays
  });
}

function safeLimitNumber(value: any): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function computeSaasDashboardAnalytics(
  inputs: SaasAnalyticsInputs,
  options: SaasDashboardFilterOptions = {}
) {
  const now = options.now ? new Date(options.now) : new Date();
  const nowMs = now.getTime();
  const { key: rangeKey, days: rangeDays } = normalizeDashboardRange(options.range);
  const cutoffMs = rangeDays !== null ? nowMs - rangeDays * 86_400_000 : null;
  const selectedPlanId = options.planId && options.planId !== 'ALL' ? String(options.planId) : null;

  const planById = new Map<string, any>();
  for (const p of inputs.plans || []) {
    if (p?.id) planById.set(String(p.id), p);
  }

  const allTenants = Array.isArray(inputs.tenants) ? inputs.tenants : [];
  const filteredTenants = selectedPlanId
    ? allTenants.filter((t) => t.currentPlanId === selectedPlanId || t.selectedPlanId === selectedPlanId)
    : allTenants;

  const tenantIdSet = new Set(filteredTenants.map((t) => String(t.id)));
  const scopeByPlan = Boolean(selectedPlanId);

  const scopedInvoices = (inputs.invoices || []).filter((inv) => {
    if (scopeByPlan && !tenantIdSet.has(String(inv.tenantId))) return false;
    return isWithinRange(inv.issuedAt, cutoffMs, nowMs);
  });

  const scopedPayments = (inputs.payments || []).filter((p) => {
    if (scopeByPlan && !tenantIdSet.has(String(p.tenantId))) return false;
    return isWithinRange(p.paymentDate, cutoffMs, nowMs);
  });

  const scopedPaymentOrders = (inputs.paymentOrders || []).filter((o) => {
    if (scopeByPlan && !tenantIdSet.has(String(o.tenantId))) return false;
    return isWithinRange(o.createdAt, cutoffMs, nowMs);
  });

  const scopedSubHistory = (inputs.subscriptionHistory || []).filter((s) => {
    if (scopeByPlan && !tenantIdSet.has(String(s.tenantId))) return false;
    return isWithinRange(s.createdAt, cutoffMs, nowMs);
  });

  const allHistoryByTenant = new Map<string, any[]>();
  for (const s of inputs.subscriptionHistory || []) {
    const tid = String(s.tenantId || '');
    if (!tid) continue;
    const arr = allHistoryByTenant.get(tid) || [];
    arr.push(s);
    allHistoryByTenant.set(tid, arr);
  }

  // ---- Revenue & MRR/ARR (never double-count) ----
  const totalCollectedRevenue = round2(
    scopedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
  );
  const currentMonthKey = monthKeyFromDate(now);
  const monthlyCollectedRevenue = round2(
    (inputs.payments || [])
      .filter((p) => {
        if (scopeByPlan && !tenantIdSet.has(String(p.tenantId))) return false;
        const ms = parseDateMs(p.paymentDate);
        return ms !== null && monthKeyFromDate(new Date(ms)) === currentMonthKey;
      })
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
  );

  const unpaidInvoices = scopedInvoices.filter((i) => i.status !== 'PAID');
  const pendingReceivables = round2(
    unpaidInvoices.reduce(
      (sum, i) => sum + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
      0
    )
  );

  const failedOrders = scopedPaymentOrders.filter((o) => String(o.status || '').toUpperCase() === 'FAILED');
  const failedPaymentAmount = round2(
    failedOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  );
  const pendingOrders = scopedPaymentOrders.filter((o) =>
    ['PENDING', 'CREATED', 'INITIATED'].includes(String(o.status || '').toUpperCase())
  );
  const pendingOrderAmount = round2(
    pendingOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  );

  let estimatedMrr = 0;
  for (const t of filteredTenants) {
    estimatedMrr += computeTenantMrr(t, planById);
  }
  estimatedMrr = round2(estimatedMrr);
  const arr = round2(estimatedMrr * 12);

  // ---- Tenant & Subscription Counts ----
  const activeCount = filteredTenants.filter((t) => t.subscription?.effectiveStatus === 'ACTIVE').length;
  const trialCount = filteredTenants.filter((t) => t.subscription?.effectiveStatus === 'TRIAL').length;
  const graceCount = filteredTenants.filter((t) => t.subscription?.effectiveStatus === 'GRACE_PERIOD').length;
  const activeSubscriptionsCount = filteredTenants.filter((t) => {
    const st = t.subscription?.effectiveStatus;
    if (st === 'ACTIVE') return true;
    if (st === 'GRACE_PERIOD') {
      const plan = planById.get(t.currentPlanId);
      return !isTrialPlanOrCycle(plan, t.subscription?.billingCycle);
    }
    return false;
  }).length;

  const pendingApprovalCount = filteredTenants.filter((t) =>
    ['PENDING_ADMIN_APPROVAL', 'PAYMENT_VERIFIED'].includes(String(t.onboardingStatus || ''))
  ).length;
  const onboardingCount = filteredTenants.filter((t) =>
    ['REGISTERED', 'PACKAGE_SELECTED', 'PAYMENT_PENDING', 'PAYMENT_FAILED'].includes(String(t.onboardingStatus || ''))
  ).length;
  const rejectedCount = filteredTenants.filter(
    (t) => t.onboardingStatus === 'REJECTED' || t.status === 'REJECTED'
  ).length;
  const cancelledCount = filteredTenants.filter(
    (t) => t.subscription?.effectiveStatus === 'CANCELLED' || t.subscriptionStatus === 'CANCELLED'
  ).length;
  const suspendedCount = filteredTenants.filter((t) =>
    ['SUSPENDED', 'DEACTIVATED', 'CANCELLED'].includes(String(t.subscription?.effectiveStatus || ''))
  ).length;
  const expiredCount = filteredTenants.filter((t) => t.subscription?.effectiveStatus === 'EXPIRED').length;

  const renewalsCount = scopedSubHistory.filter((s) => String(s.actionType || '').toUpperCase() === 'RENEWAL').length;
  const cancellationsCount = Math.max(
    scopedSubHistory.filter((s) => String(s.status || '').toUpperCase() === 'CANCELLED').length,
    rangeDays === null ? cancelledCount : 0
  );

  // ---- Trial Management ----
  let convertedTrialsCount = 0;
  const activeTrialsList: any[] = [];
  const expiringTrialsList: any[] = [];
  let expiredTrialsCount = 0;

  for (const t of filteredTenants) {
    const plan = planById.get(t.currentPlanId);
    const currentlyTrial =
      t.subscription?.effectiveStatus === 'TRIAL' ||
      isTrialPlanOrCycle(plan, t.subscription?.billingCycle);
    const history = allHistoryByTenant.get(String(t.id)) || [];
    const everHadTrial = history.some((h) => {
      const hPlan = planById.get(h.planId);
      return isTrialPlanOrCycle(hPlan, h.billingCycle);
    });
    const isActivePaid =
      t.subscription?.effectiveStatus === 'ACTIVE' && !isTrialPlanOrCycle(plan, t.subscription?.billingCycle);

    if (everHadTrial && isActivePaid) {
      convertedTrialsCount += 1;
    }

    if (t.subscription?.effectiveStatus === 'TRIAL') {
      const daysLeft = Number(t.subscription?.daysUntilExpiry ?? 0);
      const item = {
        id: t.id,
        companyName: t.companyName,
        subdomain: t.subdomain,
        ownerEmail: t.ownerEmail,
        planName: t.subscription?.planName || plan?.name || 'Free Trial',
        daysUntilExpiry: daysLeft,
        endDate: t.subscription?.endDate || t.subscriptionEndDate,
        effectiveStatus: t.subscription?.effectiveStatus || 'TRIAL'
      };
      activeTrialsList.push(item);
      if (daysLeft >= 0 && daysLeft <= 7) {
        expiringTrialsList.push(item);
      }
    } else if (currentlyTrial && (t.subscription?.effectiveStatus === 'EXPIRED' || t.subscription?.effectiveStatus === 'GRACE_PERIOD')) {
      expiredTrialsCount += 1;
    }
  }

  activeTrialsList.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
  expiringTrialsList.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  // ---- Plan Distribution & Billing Cycle Breakdown ----
  const planStatsMap = new Map<string, {
    planId: string;
    planCode: string;
    planName: string;
    count: number;
    activeCount: number;
    trialCount: number;
    expiredCount: number;
    mrr: number;
    sortOrder: number;
  }>();

  for (const p of inputs.plans || []) {
    if (selectedPlanId && p.id !== selectedPlanId) continue;
    planStatsMap.set(String(p.id), {
      planId: String(p.id),
      planCode: String(p.code || ''),
      planName: String(p.name || p.code || 'Plan'),
      count: 0,
      activeCount: 0,
      trialCount: 0,
      expiredCount: 0,
      mrr: 0,
      sortOrder: Number(p.sortOrder ?? 99)
    });
  }

  const billingCycleBreakdown = {
    monthly: { count: 0, mrr: 0 },
    yearly: { count: 0, mrr: 0 },
    trial: { count: 0, mrr: 0 },
    custom: { count: 0, mrr: 0 },
    other: { count: 0, mrr: 0 }
  };

  for (const t of filteredTenants) {
    const pid = String(t.currentPlanId || '');
    const plan = planById.get(pid);
    const mrr = computeTenantMrr(t, planById);
    const st = String(t.subscription?.effectiveStatus || '');

    if (pid) {
      let bucket = planStatsMap.get(pid);
      if (!bucket) {
        bucket = {
          planId: pid,
          planCode: String(t.subscription?.planCode || pid),
          planName: String(t.subscription?.planName || 'Unknown Plan'),
          count: 0,
          activeCount: 0,
          trialCount: 0,
          expiredCount: 0,
          mrr: 0,
          sortOrder: 999
        };
        planStatsMap.set(pid, bucket);
      }
      bucket.count += 1;
      if (st === 'ACTIVE' || st === 'GRACE_PERIOD') bucket.activeCount += 1;
      if (st === 'TRIAL') bucket.trialCount += 1;
      if (st === 'EXPIRED') bucket.expiredCount += 1;
      bucket.mrr = round2(bucket.mrr + mrr);
    }

    const cycleKey = normalizeCycleBucket(plan, t.subscription?.billingCycle);
    if (cycleKey === 'MONTHLY') {
      billingCycleBreakdown.monthly.count += 1;
      billingCycleBreakdown.monthly.mrr = round2(billingCycleBreakdown.monthly.mrr + mrr);
    } else if (cycleKey === 'ANNUAL') {
      billingCycleBreakdown.yearly.count += 1;
      billingCycleBreakdown.yearly.mrr = round2(billingCycleBreakdown.yearly.mrr + mrr);
    } else if (cycleKey === 'TRIAL') {
      billingCycleBreakdown.trial.count += 1;
    } else if (cycleKey === 'CUSTOM') {
      billingCycleBreakdown.custom.count += 1;
      billingCycleBreakdown.custom.mrr = round2(billingCycleBreakdown.custom.mrr + mrr);
    } else {
      billingCycleBreakdown.other.count += 1;
      billingCycleBreakdown.other.mrr = round2(billingCycleBreakdown.other.mrr + mrr);
    }
  }

  const planDistribution = Array.from(planStatsMap.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder || b.count - a.count
  );

  // ---- Time-Series Charts (Monthly Revenue & Subscription Growth) ----
  const monthsCount = rangeKey === '12m' || rangeKey === 'all' ? 12 : 6;
  const monthBuckets = buildMonthBuckets(monthsCount, now);
  const revBucketMap = new Map<string, { monthKey: string; label: string; collected: number; invoiced: number; pending: number }>();
  const growthBucketMap = new Map<string, { monthKey: string; label: string; newOrgs: number; activated: number; churned: number }>();

  for (const b of monthBuckets) {
    revBucketMap.set(b.monthKey, { monthKey: b.monthKey, label: b.label, collected: 0, invoiced: 0, pending: 0 });
    growthBucketMap.set(b.monthKey, { monthKey: b.monthKey, label: b.label, newOrgs: 0, activated: 0, churned: 0 });
  }

  for (const p of inputs.payments || []) {
    if (scopeByPlan && !tenantIdSet.has(String(p.tenantId))) continue;
    const ms = parseDateMs(p.paymentDate);
    if (ms === null) continue;
    const key = monthKeyFromDate(new Date(ms));
    const bucket = revBucketMap.get(key);
    if (bucket) bucket.collected = round2(bucket.collected + Number(p.amount || 0));
  }

  for (const inv of inputs.invoices || []) {
    if (scopeByPlan && !tenantIdSet.has(String(inv.tenantId))) continue;
    const ms = parseDateMs(inv.issuedAt);
    if (ms === null) continue;
    const key = monthKeyFromDate(new Date(ms));
    const bucket = revBucketMap.get(key);
    if (bucket) {
      const total = Number(inv.totalAmount || 0);
      const paid = Number(inv.paidAmount || 0);
      bucket.invoiced = round2(bucket.invoiced + total);
      if (inv.status !== 'PAID') {
        bucket.pending = round2(bucket.pending + Math.max(0, total - paid));
      }
    }
  }

  for (const t of filteredTenants) {
    const createdMs = parseDateMs(t.createdAt);
    if (createdMs !== null) {
      const b = growthBucketMap.get(monthKeyFromDate(new Date(createdMs)));
      if (b) b.newOrgs += 1;
    }
    const approvedMs = parseDateMs(t.approvedAt || (t.onboardingStatus === 'APPROVED' ? t.subscriptionStartDate : null));
    if (approvedMs !== null) {
      const b = growthBucketMap.get(monthKeyFromDate(new Date(approvedMs)));
      if (b) b.activated += 1;
    }
    const st = String(t.subscription?.effectiveStatus || '');
    if (st === 'EXPIRED' || st === 'CANCELLED') {
      const endMs = parseDateMs(t.subscription?.endDate || t.subscriptionEndDate || t.updatedAt);
      if (endMs !== null) {
        const b = growthBucketMap.get(monthKeyFromDate(new Date(endMs)));
        if (b) b.churned += 1;
      }
    }
  }

  const revenueSeries = Array.from(revBucketMap.values());
  const growthSeries = Array.from(growthBucketMap.values());

  // ---- Usage Analytics vs Configured Limits ----
  const usageMetrics = [
    { key: 'users', label: 'Users & Staff', unit: '', used: 0, limit: 0, overCount: 0, nearCount: 0 },
    { key: 'activeProjects', label: 'Active Projects', unit: '', used: 0, limit: 0, overCount: 0, nearCount: 0 },
    { key: 'leads', label: 'CRM Leads', unit: '', used: 0, limit: 0, overCount: 0, nearCount: 0 },
    { key: 'warehouses', label: 'Warehouses', unit: '', used: 0, limit: 0, overCount: 0, nearCount: 0 },
    { key: 'storageMb', label: 'Storage', unit: 'MB', used: 0, limit: 0, overCount: 0, nearCount: 0 }
  ];

  const approachingLimitsList: Array<{
    id: string;
    companyName: string;
    subdomain: string;
    planName: string;
    effectiveStatus: string;
    maxPct: number;
    isOverLimit: boolean;
    metrics: Array<{ key: string; label: string; used: number; limit: number; pct: number; unit: string }>;
  }> = [];

  let overLimitTenantsCount = 0;

  for (const t of filteredTenants) {
    if (t.status === 'REJECTED' || t.onboardingStatus === 'REJECTED') continue;
    const plan = planById.get(t.currentPlanId);
    const limits = t.subscription?.limits || {};
    const usage = t.usage || {};

    const checks = [
      { idx: 0, used: Number(usage.usersCount || 0), limit: safeLimitNumber(limits.maxUsers ?? plan?.maxUsers) },
      { idx: 1, used: Number(usage.activeProjectsCount ?? usage.projectsCount ?? 0), limit: safeLimitNumber(limits.maxActiveProjects ?? plan?.maxActiveProjects) },
      { idx: 2, used: Number(usage.leadsCount || 0), limit: safeLimitNumber(limits.maxLeads ?? plan?.maxLeads) },
      { idx: 3, used: Number(usage.warehousesCount || 0), limit: safeLimitNumber(limits.maxWarehouses ?? plan?.maxWarehouses) },
      { idx: 4, used: Number(usage.storageUsedMb || 0), limit: safeLimitNumber(limits.maxStorageMb ?? plan?.maxStorageMb) }
    ];

    const tenantNearMetrics: Array<{ key: string; label: string; used: number; limit: number; pct: number; unit: string }> = [];
    let hasOver = false;
    let maxPct = 0;

    for (const c of checks) {
      const m = usageMetrics[c.idx];
      m.used = round2(m.used + c.used);
      if (c.limit !== null) {
        m.limit = round2(m.limit + c.limit);
        const pct = c.limit > 0 ? Math.round((c.used / c.limit) * 100) : 0;
        if (pct > 100) {
          m.overCount += 1;
          hasOver = true;
        } else if (pct >= 80) {
          m.nearCount += 1;
        }
        if (pct >= 80) {
          if (pct > maxPct) maxPct = pct;
          tenantNearMetrics.push({
            key: m.key,
            label: m.label,
            used: round2(c.used),
            limit: c.limit,
            pct,
            unit: m.unit
          });
        }
      }
    }

    if (hasOver) overLimitTenantsCount += 1;
    if (tenantNearMetrics.length > 0) {
      tenantNearMetrics.sort((a, b) => b.pct - a.pct);
      approachingLimitsList.push({
        id: t.id,
        companyName: t.companyName,
        subdomain: t.subdomain,
        planName: t.subscription?.planName || plan?.name || 'Plan',
        effectiveStatus: t.subscription?.effectiveStatus || t.status,
        maxPct,
        isOverLimit: hasOver,
        metrics: tenantNearMetrics
      });
    }
  }

  approachingLimitsList.sort((a, b) => b.maxPct - a.maxPct);

  const usageSummary = usageMetrics.map((m) => ({
    ...m,
    pct: m.limit > 0 ? Math.min(100, Math.round((m.used / m.limit) * 100)) : 0,
    rawPct: m.limit > 0 ? Math.round((m.used / m.limit) * 100) : 0
  }));

  // ---- Tenant Insights ----
  const mapCompactTenant = (t: any) => ({
    id: t.id,
    companyName: t.companyName,
    subdomain: t.subdomain,
    ownerName: t.ownerName,
    ownerEmail: t.ownerEmail,
    planName: t.subscription?.planName || planById.get(t.currentPlanId)?.name || 'Unassigned',
    billingCycle: t.subscription?.billingCycle || '',
    effectiveStatus: t.subscription?.effectiveStatus || t.status,
    onboardingStatus: t.onboardingStatus || 'APPROVED',
    daysUntilExpiry: Number(t.subscription?.daysUntilExpiry ?? 0),
    createdAt: t.createdAt,
    approvedAt: t.approvedAt || null,
    endDate: t.subscription?.endDate || t.subscriptionEndDate
  });

  const recentlyRegistered = [...filteredTenants]
    .sort((a, b) => (parseDateMs(b.createdAt) || 0) - (parseDateMs(a.createdAt) || 0))
    .slice(0, 12)
    .map(mapCompactTenant);

  const recentlyActivated = [...filteredTenants]
    .filter((t) => t.onboardingStatus === 'APPROVED' && (t.approvedAt || t.subscriptionStartDate))
    .sort(
      (a, b) =>
        (parseDateMs(b.approvedAt || b.subscriptionStartDate) || 0) -
        (parseDateMs(a.approvedAt || a.subscriptionStartDate) || 0)
    )
    .slice(0, 12)
    .map(mapCompactTenant);

  const expiringSoonTenants = filteredTenants
    .filter(
      (t) =>
        t.onboardingStatus === 'APPROVED' &&
        Number(t.subscription?.daysUntilExpiry ?? 999) <= 15 &&
        Number(t.subscription?.daysUntilExpiry ?? -999) >= -7
    )
    .sort((a, b) => Number(a.subscription?.daysUntilExpiry ?? 0) - Number(b.subscription?.daysUntilExpiry ?? 0));

  // ---- Operational Alerts ----
  const openTickets = (inputs.tickets || []).filter((tk) => tk.status !== 'RESOLVED' && tk.status !== 'CLOSED');
  const urgentTicketsCount = openTickets.filter((tk) =>
    ['URGENT', 'HIGH'].includes(String(tk.priority || '').toUpperCase())
  ).length;
  const unreadNotifications = (inputs.notifications || []).filter((n) => !n.isRead).length;
  const expiringWithin7Days = expiringSoonTenants.filter(
    (t) => Number(t.subscription?.daysUntilExpiry ?? 999) >= 0 && Number(t.subscription?.daysUntilExpiry ?? 999) <= 7
  ).length;

  const operationalAlerts: Array<{
    id: string;
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    category: string;
    title: string;
    description: string;
    count: number;
    actionLabel: string;
    actionTarget: { tab: string; filter?: string };
  }> = [];

  if (pendingApprovalCount > 0) {
    operationalAlerts.push({
      id: 'pending-approvals',
      severity: 'WARNING',
      category: 'Onboarding',
      title: `${pendingApprovalCount} organization${pendingApprovalCount === 1 ? '' : 's'} awaiting approval`,
      description: 'Review verified payment and workspace details to activate access.',
      count: pendingApprovalCount,
      actionLabel: 'Review Queue',
      actionTarget: { tab: 'TENANTS', filter: 'PENDING_ADMIN_APPROVAL' }
    });
  }
  if (failedOrders.length > 0) {
    operationalAlerts.push({
      id: 'failed-payments',
      severity: 'CRITICAL',
      category: 'Payments',
      title: `${failedOrders.length} failed payment transaction${failedOrders.length === 1 ? '' : 's'}`,
      description: 'Follow up with affected organizations to recover gateway payments.',
      count: failedOrders.length,
      actionLabel: 'Open Billing',
      actionTarget: { tab: 'BILLING', filter: 'UNPAID' }
    });
  }
  if (overLimitTenantsCount > 0) {
    operationalAlerts.push({
      id: 'over-limit',
      severity: 'CRITICAL',
      category: 'Quotas',
      title: `${overLimitTenantsCount} organization${overLimitTenantsCount === 1 ? '' : 's'} exceeded plan limits`,
      description: 'Usage has crossed configured package quotas and needs review or upgrade.',
      count: overLimitTenantsCount,
      actionLabel: 'View Tenants',
      actionTarget: { tab: 'TENANTS', filter: 'ALL' }
    });
  }
  if (expiringWithin7Days > 0 || graceCount > 0) {
    const totalExp = expiringWithin7Days + graceCount;
    operationalAlerts.push({
      id: 'expiring-subs',
      severity: graceCount > 0 ? 'WARNING' : 'INFO',
      category: 'Renewals',
      title: `${totalExp} subscription${totalExp === 1 ? '' : 's'} expiring soon or in grace`,
      description: `${expiringWithin7Days} due within 7 days · ${graceCount} currently in grace period.`,
      count: totalExp,
      actionLabel: 'Manage Renewals',
      actionTarget: { tab: 'TENANTS', filter: graceCount > 0 ? 'GRACE_PERIOD' : 'ACTIVE' }
    });
  }
  if (urgentTicketsCount > 0) {
    operationalAlerts.push({
      id: 'urgent-tickets',
      severity: 'WARNING',
      category: 'Support',
      title: `${urgentTicketsCount} high-priority support ticket${urgentTicketsCount === 1 ? '' : 's'}`,
      description: `${openTickets.length} total open ticket${openTickets.length === 1 ? '' : 's'} across client workspaces.`,
      count: urgentTicketsCount,
      actionLabel: 'Open Support',
      actionTarget: { tab: 'OPERATIONS', filter: 'OPEN' }
    });
  }

  return {
    filters: {
      range: rangeKey,
      planId: selectedPlanId || 'ALL',
      generatedAt: now.toISOString()
    },
    metrics: {
      totalTenants: filteredTenants.length,
      activeTenants: activeCount,
      activeSubscriptions: activeSubscriptionsCount,
      trialTenants: trialCount,
      gracePeriodTenants: graceCount,
      pendingApprovalTenants: pendingApprovalCount,
      onboardingTenants: onboardingCount,
      rejectedTenants: rejectedCount,
      suspendedTenants: suspendedCount,
      cancelledTenants: cancelledCount,
      expiredTenants: expiredCount,
      inactiveTenants: suspendedCount + expiredCount,
      totalCollectedRevenue,
      monthlyCollectedRevenue,
      pendingReceivables,
      pendingPaymentCount: unpaidInvoices.length,
      failedPaymentCount: failedOrders.length,
      failedPaymentAmount,
      pendingOrderCount: pendingOrders.length,
      pendingOrderAmount,
      estimatedMrr,
      arr,
      renewalsCount,
      cancellationsCount,
      activeTrials: activeTrialsList.length,
      expiringTrials: expiringTrialsList.length,
      convertedTrials: convertedTrialsCount,
      expiredTrials: expiredTrialsCount,
      approachingLimitTenants: approachingLimitsList.length,
      overLimitTenants: overLimitTenantsCount,
      openSupportTickets: openTickets.length,
      urgentSupportTickets: urgentTicketsCount,
      unreadNotifications
    },
    revenueSeries,
    growthSeries,
    planDistribution,
    billingCycleBreakdown,
    paymentHealth: {
      collectedTotal: totalCollectedRevenue,
      collectedCount: scopedPayments.length,
      pendingInvoiceTotal: pendingReceivables,
      pendingInvoiceCount: unpaidInvoices.length,
      failedOrderTotal: failedPaymentAmount,
      failedOrderCount: failedOrders.length,
      pendingOrderTotal: pendingOrderAmount,
      pendingOrderCount: pendingOrders.length,
      renewalsCount,
      cancellationsCount
    },
    trialManagement: {
      activeCount: activeTrialsList.length,
      expiringSoonCount: expiringTrialsList.length,
      convertedCount: convertedTrialsCount,
      expiredCount: expiredTrialsCount,
      expiringList: expiringTrialsList.slice(0, 8),
      activeList: activeTrialsList.slice(0, 8)
    },
    usageSummary,
    tenantInsights: {
      recentlyRegistered,
      recentlyActivated,
      expiringSoon: expiringSoonTenants.slice(0, 12).map(mapCompactTenant),
      approachingLimits: approachingLimitsList.slice(0, 12)
    },
    operationalAlerts,
    upcomingRenewals: expiringSoonTenants.slice(0, 10),
    recentInvoices: scopedInvoices.slice(0, 8),
    recentNotifications: (inputs.notifications || []).slice(0, 10),
    plansCount: (inputs.plans || []).length
  };
}
