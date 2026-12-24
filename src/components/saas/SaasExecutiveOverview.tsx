import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell
} from 'recharts';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileText,
  Gauge,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
  XCircle
} from 'lucide-react';
import {
  SaasDashboardSummary,
  SaasInvoice,
  SubscriptionPlan
} from './SaasTypes';

export type DashboardRangeKey = '7d' | '30d' | '90d' | '12m' | 'all';

interface SaasExecutiveOverviewProps {
  dashboard: SaasDashboardSummary;
  plans: SubscriptionPlan[];
  mainDomain: string;
  range: DashboardRangeKey;
  selectedPlanId: string;
  refreshing: boolean;
  error: string | null;
  onRangeChange: (next: DashboardRangeKey) => void;
  onPlanChange: (planId: string) => void;
  onRefresh: () => void;
  onProvisionTenant: () => void;
  onNavigate: (tab: string, filter?: string) => void;
  onOpenTenantDetail: (tenantId: string) => void;
  onViewInvoice: (invoice: SaasInvoice) => void;
}

const RANGE_OPTIONS: Array<{ key: DashboardRangeKey; label: string }> = [
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
  { key: '12m', label: '12M' },
  { key: 'all', label: 'All' }
];

const PLAN_COLORS = ['#0C1931', '#18988E', '#EE6927', '#2B4C7E', '#F8A41F', '#12766F', '#64748B'];

function formatInr(amount: number, currency = 'INR'): string {
  const safe = Number(amount || 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0
    }).format(safe);
  } catch {
    return `₹${Math.round(safe).toLocaleString('en-IN')}`;
  }
}

function formatCompactInr(value: number): string {
  const num = Number(value || 0);
  if (Math.abs(num) >= 10_000_000) return `₹${(num / 10_000_000).toFixed(1)}Cr`;
  if (Math.abs(num) >= 100_000) return `₹${(num / 100_000).toFixed(1)}L`;
  if (Math.abs(num) >= 1_000) return `₹${(num / 1_000).toFixed(0)}k`;
  return `₹${Math.round(num)}`;
}

function formatStorage(mb: number): string {
  const num = Number(mb || 0);
  if (num >= 1024) return `${(num / 1024).toFixed(1)} GB`;
  return `${Math.round(num)} MB`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatStatusLabel(status?: string): string {
  return String(status || 'UNKNOWN')
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function statusDotColor(status?: string): string {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'PAID':
    case 'APPROVED':
      return 'bg-[#18988E]';
    case 'TRIAL':
      return 'bg-[#2B4C7E]';
    case 'GRACE_PERIOD':
    case 'PENDING_ADMIN_APPROVAL':
    case 'PAYMENT_VERIFIED':
    case 'PARTIAL':
    case 'WARNING':
      return 'bg-[#F8A41F]';
    case 'EXPIRED':
    case 'SUSPENDED':
    case 'CANCELLED':
    case 'REJECTED':
    case 'FAILED':
    case 'UNPAID':
    case 'CRITICAL':
      return 'bg-[#EE6927]';
    default:
      return 'bg-slate-400';
  }
}

function statusTextColor(status?: string): string {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
    case 'PAID':
    case 'APPROVED':
      return 'text-[#12766F]';
    case 'TRIAL':
      return 'text-[#0C1931]';
    case 'GRACE_PERIOD':
    case 'PENDING_ADMIN_APPROVAL':
    case 'PARTIAL':
      return 'text-amber-700';
    case 'EXPIRED':
    case 'SUSPENDED':
    case 'CANCELLED':
    case 'REJECTED':
    case 'UNPAID':
      return 'text-[#C2410C]';
    default:
      return 'text-slate-600';
  }
}

type InsightTab = 'EXPIRING' | 'LIMITS' | 'REGISTERED' | 'ACTIVATED';

const ChartTooltipCard: React.FC<{
  active?: boolean;
  label?: string;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  currency?: boolean;
}> = ({ active, label, payload, currency = false }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-xs">
      <p className="font-semibold text-[#0C1931] mb-1.5">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#0C1931' }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-[#0C1931] tabular-nums">
              {currency ? formatInr(Number(entry.value || 0)) : Number(entry.value || 0).toLocaleString('en-IN')}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SaasExecutiveOverview: React.FC<SaasExecutiveOverviewProps> = ({
  dashboard,
  plans,
  mainDomain,
  range,
  selectedPlanId,
  refreshing,
  error,
  onRangeChange,
  onPlanChange,
  onRefresh,
  onProvisionTenant,
  onNavigate,
  onOpenTenantDetail,
  onViewInvoice
}) => {
  const [insightTab, setInsightTab] = useState<InsightTab>('EXPIRING');
  const [insightSearch, setInsightSearch] = useState('');

  const m = dashboard.metrics;
  const arr = m.arr ?? Number((m.estimatedMrr * 12).toFixed(2));
  const activeSubscriptions = m.activeSubscriptions ?? m.activeTenants;
  const pendingApprovals = m.pendingApprovalTenants ?? 0;
  const failedCount = m.failedPaymentCount ?? dashboard.paymentHealth?.failedOrderCount ?? 0;
  const failedAmount = m.failedPaymentAmount ?? dashboard.paymentHealth?.failedOrderTotal ?? 0;
  const pendingInvCount = m.pendingPaymentCount ?? dashboard.paymentHealth?.pendingInvoiceCount ?? 0;
  const renewalsCount = m.renewalsCount ?? dashboard.paymentHealth?.renewalsCount ?? 0;
  const cancellationsCount = m.cancellationsCount ?? dashboard.paymentHealth?.cancellationsCount ?? 0;

  const revenueSeries = dashboard.revenueSeries || [];
  const growthSeries = dashboard.growthSeries || [];
  const planDistribution = dashboard.planDistribution || [];
  const cycleBreakdown = dashboard.billingCycleBreakdown || {
    monthly: { count: 0, mrr: 0 },
    yearly: { count: 0, mrr: 0 },
    trial: { count: 0, mrr: 0 },
    custom: { count: 0, mrr: 0 },
    other: { count: 0, mrr: 0 }
  };
  const trialMgmt = dashboard.trialManagement || {
    activeCount: m.trialTenants,
    expiringSoonCount: 0,
    convertedCount: 0,
    expiredCount: 0,
    expiringList: [],
    activeList: []
  };
  const usageSummary = dashboard.usageSummary || [];
  const alerts = dashboard.operationalAlerts || [];

  const totalCycleTenants =
    cycleBreakdown.monthly.count +
    cycleBreakdown.yearly.count +
    cycleBreakdown.trial.count +
    cycleBreakdown.custom.count +
    cycleBreakdown.other.count;

  const hasRevenueData = revenueSeries.some((p) => p.collected > 0 || p.invoiced > 0 || p.pending > 0);
  const hasGrowthData = growthSeries.some((p) => p.newOrgs > 0 || p.activated > 0 || p.churned > 0);
  const hasPlanData = planDistribution.some((p) => p.count > 0);

  const normalizedQuery = insightSearch.trim().toLowerCase();

  const insightRows = useMemo(() => {
    const ti = dashboard.tenantInsights;
    if (!ti) return [];
    const filterBySearch = <T extends { companyName?: string; subdomain?: string; planName?: string; ownerEmail?: string }>(
      rows: T[]
    ) => {
      if (!normalizedQuery) return rows;
      return rows.filter(
        (r) =>
          String(r.companyName || '').toLowerCase().includes(normalizedQuery) ||
          String(r.subdomain || '').toLowerCase().includes(normalizedQuery) ||
          String(r.planName || '').toLowerCase().includes(normalizedQuery) ||
          String(r.ownerEmail || '').toLowerCase().includes(normalizedQuery)
      );
    };

    if (insightTab === 'EXPIRING') return filterBySearch(ti.expiringSoon || []);
    if (insightTab === 'REGISTERED') return filterBySearch(ti.recentlyRegistered || []);
    if (insightTab === 'ACTIVATED') return filterBySearch(ti.recentlyActivated || []);
    return [];
  }, [dashboard.tenantInsights, insightTab, normalizedQuery]);

  const approachingRows = useMemo(() => {
    const rows = dashboard.tenantInsights?.approachingLimits || [];
    if (!normalizedQuery) return rows;
    return rows.filter(
      (r) =>
        r.companyName.toLowerCase().includes(normalizedQuery) ||
        r.subdomain.toLowerCase().includes(normalizedQuery) ||
        r.planName.toLowerCase().includes(normalizedQuery)
    );
  }, [dashboard.tenantInsights?.approachingLimits, normalizedQuery]);

  return (
    <div className="space-y-6">
      {/* Header & Global Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#0C1931] tracking-tight">
            SaaS Executive Overview
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Live organization health, recurring revenue, billing collections, and quota utilization across {mainDomain}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Range Filter */}
          <div
            className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5"
            role="group"
            aria-label="Date range filter"
          >
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onRangeChange(opt.key)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0C1931] text-white'
                      : 'text-slate-600 hover:text-[#0C1931] hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Plan Filter */}
          <select
            value={selectedPlanId}
            onChange={(e) => onPlanChange(e.target.value)}
            aria-label="Filter by subscription plan"
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E] cursor-pointer"
          >
            <option value="ALL">All Plans</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
            title="Refresh dashboard metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#18988E]' : 'text-slate-500'}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onProvisionTenant}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EE6927] hover:bg-[#d95b1f] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Provision Tenant</span>
          </button>
        </div>
      </div>

      {/* Error State Banner */}
      {error && (
        <div className="bg-white border border-[#EE6927]/40 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#EE6927] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[#0C1931]">Unable to refresh executive metrics</p>
              <p className="text-xs text-slate-600 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="text-xs font-semibold text-[#EE6927] hover:text-[#c2410c] shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {/* Operational Alerts Strip */}
      {alerts.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#EE6927]" />
              <h3 className="text-sm font-semibold text-[#0C1931]">Operational Attention</h3>
              <span className="text-xs text-slate-500 tabular-nums">({alerts.length})</span>
            </div>
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              Live queues requiring Super Admin review
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${statusDotColor(alert.severity)}`} />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-[#0C1931]">
                      {alert.title}
                      <span className="text-slate-400 font-normal"> · {alert.category}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{alert.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(alert.actionTarget.tab, alert.actionTarget.filter)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#12766F] hover:text-[#0C1931] shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <span>{alert.actionLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Primary Executive KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('TENANTS', 'ALL')}
          className="text-left bg-white border border-slate-200 hover:border-[#0C1931]/30 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Organizations</span>
            <Building2 className="w-4 h-4 text-[#0C1931]/70 group-hover:text-[#0C1931] transition-colors" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#0C1931] mt-2 tabular-nums tracking-tight">
            {m.totalTenants}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            <span className="text-[#12766F] font-medium">{m.activeTenants} Active</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span>{m.trialTenants} Trial</span>
            {pendingApprovals > 0 && (
              <>
                <span className="mx-1.5 text-slate-300">·</span>
                <span className="text-amber-700 font-medium">{pendingApprovals} Pending</span>
              </>
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('TENANTS', 'ACTIVE')}
          className="text-left bg-white border border-slate-200 hover:border-[#18988E]/50 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Active Subscriptions</span>
            <CheckCircle2 className="w-4 h-4 text-[#18988E]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#0C1931] mt-2 tabular-nums tracking-tight">
            {activeSubscriptions}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            <span>{m.gracePeriodTenants} Grace</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className={m.expiredTenants > 0 ? 'text-[#C2410C] font-medium' : ''}>
              {m.expiredTenants} Expired
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('BILLING', 'ALL')}
          className="text-left bg-white border border-slate-200 hover:border-[#18988E]/50 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Monthly Recurring (MRR)</span>
            <TrendingUp className="w-4 h-4 text-[#18988E]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#0C1931] mt-2 tabular-nums tracking-tight">
            {formatInr(m.estimatedMrr)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            ARR: <span className="font-semibold text-[#0C1931]">{formatInr(arr)}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span>Excl. GST</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('BILLING', 'PAID')}
          className="text-left bg-white border border-slate-200 hover:border-[#EE6927]/50 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Collected Revenue</span>
            <Wallet className="w-4 h-4 text-[#EE6927]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#0C1931] mt-2 tabular-nums tracking-tight">
            {formatInr(m.totalCollectedRevenue)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            Pending: <span className="font-semibold text-amber-700">{formatInr(m.pendingReceivables)}</span>
            {range !== 'all' && <span className="text-slate-400"> · In range</span>}
          </p>
        </button>
      </section>

      {/* Secondary Executive Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('TENANTS', 'PENDING_ADMIN_APPROVAL')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-2"
        >
          <div>
            <p className="text-[11px] font-medium text-slate-500">Pending Approvals</p>
            <p className="text-lg font-bold text-[#0C1931] mt-0.5 tabular-nums">{pendingApprovals}</p>
          </div>
          <Clock className={`w-4 h-4 shrink-0 ${pendingApprovals > 0 ? 'text-[#F8A41F]' : 'text-slate-300'}`} />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('TENANTS', 'EXPIRED')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-2"
        >
          <div>
            <p className="text-[11px] font-medium text-slate-500">Expired Subscriptions</p>
            <p className="text-lg font-bold text-[#0C1931] mt-0.5 tabular-nums">{m.expiredTenants}</p>
          </div>
          <XCircle className={`w-4 h-4 shrink-0 ${m.expiredTenants > 0 ? 'text-[#EE6927]' : 'text-slate-300'}`} />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('TENANTS', 'TRIAL')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-2"
        >
          <div>
            <p className="text-[11px] font-medium text-slate-500">Active Trials</p>
            <p className="text-lg font-bold text-[#0C1931] mt-0.5 tabular-nums">
              {trialMgmt.activeCount}
              {trialMgmt.expiringSoonCount > 0 && (
                <span className="text-[11px] font-medium text-amber-700 ml-1.5">
                  ({trialMgmt.expiringSoonCount} ending ≤7d)
                </span>
              )}
            </p>
          </div>
          <Users className="w-4 h-4 shrink-0 text-[#18988E]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('OPERATIONS', 'OPEN')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-2"
        >
          <div>
            <p className="text-[11px] font-medium text-slate-500">Open Support Tickets</p>
            <p className="text-lg font-bold text-[#0C1931] mt-0.5 tabular-nums">
              {m.openSupportTickets}
              {(m.urgentSupportTickets || 0) > 0 && (
                <span className="text-[11px] font-medium text-[#C2410C] ml-1.5">
                  ({m.urgentSupportTickets} high)
                </span>
              )}
            </p>
          </div>
          <CreditCard className="w-4 h-4 shrink-0 text-slate-400" />
        </button>
      </section>

      {/* Revenue Analytics & Plan Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-[#0C1931]">Revenue & Payment Collections</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Settled payments vs unpaid invoice balances by month (INR).
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#18988E]" /> Collected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F8A41F]" /> Pending
              </span>
            </div>
          </div>

          <div className="h-60 mt-4">
            {!hasRevenueData ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <Wallet className="w-7 h-7 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-600">No recorded payment or invoice activity in this period.</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Try widening the date range or selecting All Plans.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueSeries} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={3}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={formatCompactInr}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<ChartTooltipCard currency />} cursor={{ fill: '#F8FAFC' }} />
                  <Bar dataKey="collected" name="Collected" fill="#18988E" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="pending" name="Pending" fill="#F8A41F" radius={[3, 3, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Payment Health Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-100">
            <div>
              <p className="text-[11px] text-slate-500">This Month Collected</p>
              <p className="text-sm font-semibold text-[#0C1931] mt-0.5 tabular-nums">
                {formatInr(m.monthlyCollectedRevenue ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Pending Invoices</p>
              <p className="text-sm font-semibold text-amber-700 mt-0.5 tabular-nums">
                {formatInr(m.pendingReceivables)}
                <span className="text-[11px] text-slate-400 font-normal ml-1">({pendingInvCount})</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Failed Transactions</p>
              <p className={`text-sm font-semibold mt-0.5 tabular-nums ${failedCount > 0 ? 'text-[#C2410C]' : 'text-[#0C1931]'}`}>
                {failedCount}
                {failedAmount > 0 && (
                  <span className="text-[11px] text-slate-400 font-normal ml-1">({formatCompactInr(failedAmount)})</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Renewals / Cancellations</p>
              <p className="text-sm font-semibold text-[#0C1931] mt-0.5 tabular-nums">
                <span className="text-[#12766F]">{renewalsCount}</span>
                <span className="text-slate-300 mx-1">/</span>
                <span className={cancellationsCount > 0 ? 'text-[#C2410C]' : 'text-slate-600'}>
                  {cancellationsCount}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Plan-Wise Distribution */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-[#0C1931]">Plan Distribution</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tenant share and active billing cycle mix across packages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('PLANS')}
              className="text-xs font-semibold text-[#12766F] hover:text-[#0C1931] shrink-0 cursor-pointer"
            >
              Manage
            </button>
          </div>

          <div className="h-52 mt-4">
            {!hasPlanData ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <Building2 className="w-7 h-7 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-600">No tenants assigned to packages yet.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={planDistribution}
                  layout="vertical"
                  margin={{ top: 0, right: 18, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="planName"
                    width={108}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltipCard />} cursor={{ fill: '#F8FAFC' }} />
                  <Bar dataKey="count" name="Organizations" radius={[0, 3, 3, 0]} maxBarSize={18}>
                    {planDistribution.map((entry, idx) => (
                      <Cell key={entry.planId} fill={PLAN_COLORS[idx % PLAN_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Billing Cycle Split */}
          <div className="mt-auto pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-slate-600">Billing Cycle Mix</span>
              <span className="text-slate-400 tabular-nums">{totalCycleTenants} total</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
              {totalCycleTenants > 0 && (
                <>
                  <div
                    className="bg-[#0C1931] h-full transition-all"
                    style={{ width: `${(cycleBreakdown.monthly.count / totalCycleTenants) * 100}%` }}
                    title={`Monthly: ${cycleBreakdown.monthly.count}`}
                  />
                  <div
                    className="bg-[#18988E] h-full transition-all"
                    style={{ width: `${(cycleBreakdown.yearly.count / totalCycleTenants) * 100}%` }}
                    title={`Annual: ${cycleBreakdown.yearly.count}`}
                  />
                  <div
                    className="bg-[#F8A41F] h-full transition-all"
                    style={{ width: `${(cycleBreakdown.trial.count / totalCycleTenants) * 100}%` }}
                    title={`Trial: ${cycleBreakdown.trial.count}`}
                  />
                  <div
                    className="bg-[#EE6927] h-full transition-all"
                    style={{
                      width: `${((cycleBreakdown.custom.count + cycleBreakdown.other.count) / totalCycleTenants) * 100}%`
                    }}
                    title={`Custom/Other: ${cycleBreakdown.custom.count + cycleBreakdown.other.count}`}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5 text-[11px] text-slate-600 tabular-nums">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#0C1931]" /> Monthly: <strong className="text-[#0C1931]">{cycleBreakdown.monthly.count}</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#18988E]" /> Annual: <strong className="text-[#0C1931]">{cycleBreakdown.yearly.count}</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F8A41F]" /> Trial: <strong className="text-[#0C1931]">{cycleBreakdown.trial.count}</strong>
              </span>
              {cycleBreakdown.custom.count > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#EE6927]" /> Custom: <strong className="text-[#0C1931]">{cycleBreakdown.custom.count}</strong>
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Subscription Growth & Trial Management */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-[#0C1931]">Subscription Growth Trends</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                New registrations, activated workspaces, and expired/cancelled accounts per month.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[#0C1931]" /> New
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[#18988E]" /> Activated
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[#EE6927]" /> Churned
              </span>
            </div>
          </div>

          <div className="h-56 mt-4">
            {!hasGrowthData ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <TrendingUp className="w-7 h-7 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-600">No subscription growth activity recorded in this window.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={growthSeries} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="saasNewGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0C1931" stopOpacity={0.14} />
                      <stop offset="95%" stopColor="#0C1931" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="saasActGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#18988E" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#18988E" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltipCard />} />
                  <Area
                    type="monotone"
                    dataKey="newOrgs"
                    name="New Orgs"
                    stroke="#0C1931"
                    strokeWidth={2}
                    fill="url(#saasNewGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="activated"
                    name="Activated"
                    stroke="#18988E"
                    strokeWidth={2}
                    fill="url(#saasActGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="churned"
                    name="Expired / Cancelled"
                    stroke="#EE6927"
                    strokeWidth={1.75}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Trial Management */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-[#0C1931]">Trial Management</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                7-day trial pipeline, conversions to paid, and upcoming expirations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('TENANTS', 'TRIAL')}
              className="text-xs font-semibold text-[#12766F] hover:text-[#0C1931] shrink-0 cursor-pointer"
            >
              View Trials
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-4 border-b border-slate-100">
            <div>
              <p className="text-[11px] text-slate-500">Active Trials</p>
              <p className="text-2xl font-bold text-[#0C1931] tabular-nums mt-0.5">{trialMgmt.activeCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Expiring ≤ 7 Days</p>
              <p className={`text-2xl font-bold tabular-nums mt-0.5 ${trialMgmt.expiringSoonCount > 0 ? 'text-amber-700' : 'text-[#0C1931]'}`}>
                {trialMgmt.expiringSoonCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Converted to Paid</p>
              <p className="text-2xl font-bold text-[#12766F] tabular-nums mt-0.5">{trialMgmt.convertedCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Expired Trials</p>
              <p className={`text-2xl font-bold tabular-nums mt-0.5 ${trialMgmt.expiredCount > 0 ? 'text-[#C2410C]' : 'text-[#0C1931]'}`}>
                {trialMgmt.expiredCount}
              </p>
            </div>
          </div>

          <div className="pt-3 flex-1 flex flex-col">
            <p className="text-[11px] font-medium text-slate-500 mb-2">Upcoming Trial Expirations</p>
            {trialMgmt.expiringList.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No active trials expiring in the next 7 days.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {trialMgmt.expiringList.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenTenantDetail(item.id)}
                    className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-md px-1 -mx-1 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#0C1931] truncate">{item.companyName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{item.subdomain}</p>
                    </div>
                    <span
                      className={`text-xs font-semibold tabular-nums shrink-0 ${
                        item.daysUntilExpiry <= 2 ? 'text-[#C2410C]' : 'text-amber-700'
                      }`}
                    >
                      {item.daysUntilExpiry === 0 ? 'Today' : `${item.daysUntilExpiry}d left`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Usage Analytics vs Plan Limits */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <Gauge className="w-4 h-4 text-[#0C1931] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#0C1931]">Platform Usage vs Plan Limits</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregate consumption across active organizations compared against configured package quotas.
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            <span className={(m.approachingLimitTenants || 0) > 0 ? 'text-amber-700 font-semibold' : ''}>
              {m.approachingLimitTenants || 0} approaching (≥80%)
            </span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className={(m.overLimitTenants || 0) > 0 ? 'text-[#C2410C] font-semibold' : ''}>
              {m.overLimitTenants || 0} over limit
            </span>
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5 pt-4">
          {usageSummary.length === 0 ? (
            <p className="text-xs text-slate-400 col-span-full text-center py-4">No usage metrics available yet.</p>
          ) : (
            usageSummary.map((item) => {
              const isOver = item.rawPct > 100 || item.overCount > 0;
              const isNear = !isOver && item.rawPct >= 80;
              const barColor = isOver ? 'bg-[#EE6927]' : isNear ? 'bg-[#F8A41F]' : 'bg-[#18988E]';
              const usedText = item.unit === 'MB' ? formatStorage(item.used) : Math.round(item.used).toLocaleString('en-IN');
              const limitText = item.limit > 0
                ? item.unit === 'MB'
                  ? formatStorage(item.limit)
                  : Math.round(item.limit).toLocaleString('en-IN')
                : 'Unlimited';

              return (
                <div key={item.key} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">{item.label}</span>
                    <span className={`text-xs font-semibold tabular-nums ${isOver ? 'text-[#C2410C]' : 'text-[#0C1931]'}`}>
                      {item.limit > 0 ? `${item.rawPct}%` : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(100, item.pct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{usedText} / {limitText}</span>
                    {(item.overCount > 0 || item.nearCount > 0) && (
                      <span className={item.overCount > 0 ? 'text-[#C2410C] font-medium' : 'text-amber-700 font-medium'}>
                        {item.overCount > 0 ? `${item.overCount} over` : `${item.nearCount} near`}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Tenant Insights (Searchable) & Recent Invoices */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0C1931]">Tenant Insights</h3>
              <button
                type="button"
                onClick={() => onNavigate('TENANTS', 'ALL')}
                className="text-xs font-semibold text-[#12766F] hover:text-[#0C1931] cursor-pointer"
              >
                All Organizations
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 bg-slate-50 p-0.5 rounded-lg border border-slate-200/80">
                {(
                  [
                    { key: 'EXPIRING', label: `Expiring (${dashboard.tenantInsights?.expiringSoon?.length || 0})` },
                    { key: 'LIMITS', label: `Near Limits (${dashboard.tenantInsights?.approachingLimits?.length || 0})` },
                    { key: 'REGISTERED', label: 'New Signups' },
                    { key: 'ACTIVATED', label: 'Activated' }
                  ] as Array<{ key: InsightTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setInsightTab(tab.key)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                      insightTab === tab.key
                        ? 'bg-white text-[#0C1931] shadow-2xs border border-slate-200/80'
                        : 'text-slate-600 hover:text-[#0C1931] border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={insightSearch}
                  onChange={(e) => setInsightSearch(e.target.value)}
                  placeholder="Search organizations..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
                />
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {insightTab === 'LIMITS' ? (
              approachingRows.length === 0 ? (
                <p className="px-5 py-10 text-xs text-slate-400 text-center">
                  {normalizedQuery
                    ? 'No matching organizations approaching plan limits.'
                    : 'No organizations are currently above 80% of any configured plan limit.'}
                </p>
              ) : (
                approachingRows.slice(0, 8).map((row) => {
                  const top = row.metrics[0];
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => onOpenTenantDetail(row.id)}
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-[#0C1931] truncate">{row.companyName}</p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {row.subdomain} · {row.planName}
                          {top && (
                            <>
                              {' '}· {top.label}: {top.used} / {top.limit} {top.unit}
                            </>
                          )}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-xs font-semibold tabular-nums ${row.isOverLimit ? 'text-[#C2410C]' : 'text-amber-700'}`}>
                          {row.maxPct}% used
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {row.isOverLimit ? 'Over limit' : 'Near limit'}
                        </p>
                      </div>
                    </button>
                  );
                })
              )
            ) : insightRows.length === 0 ? (
              <p className="px-5 py-10 text-xs text-slate-400 text-center">
                {normalizedQuery
                  ? 'No matching organizations found.'
                  : insightTab === 'EXPIRING'
                    ? 'No subscriptions expiring within the next 15 days.'
                    : insightTab === 'REGISTERED'
                      ? 'No recently registered organizations.'
                      : 'No recently activated organizations.'}
              </p>
            ) : (
              insightRows.slice(0, 8).map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onOpenTenantDetail(row.id)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-[#0C1931] truncate">{row.companyName}</p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {row.subdomain} · {row.planName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${statusTextColor(row.effectiveStatus)}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${statusDotColor(row.effectiveStatus)}`} />
                      {formatStatusLabel(row.effectiveStatus)}
                    </span>
                    <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      {insightTab === 'EXPIRING'
                        ? row.daysUntilExpiry >= 0
                          ? `${row.daysUntilExpiry}d left`
                          : `Expired ${Math.abs(row.daysUntilExpiry)}d ago`
                        : insightTab === 'REGISTERED'
                          ? formatShortDate(row.createdAt)
                          : formatShortDate(row.approvedAt || row.endDate)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Recent Invoices */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#18988E]" />
              <h3 className="text-sm font-semibold text-[#0C1931]">Recent Invoices</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('BILLING', 'ALL')}
              className="text-xs font-semibold text-[#12766F] hover:text-[#0C1931] cursor-pointer"
            >
              View Billing
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {dashboard.recentInvoices.length === 0 ? (
              <p className="px-5 py-10 text-xs text-slate-400 text-center">No subscription invoices issued yet.</p>
            ) : (
              dashboard.recentInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0C1931] truncate">
                      {inv.invoiceNumber}
                      <span className="font-normal text-slate-500"> · {inv.companyName || inv.tenantId}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {inv.planName} · {formatShortDate(inv.issuedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <p className="text-xs font-semibold text-[#0C1931] tabular-nums">
                        {formatInr(inv.totalAmount, inv.currency)}
                      </p>
                      <p className={`text-[11px] font-medium ${statusTextColor(inv.status)}`}>
                        {formatStatusLabel(inv.status)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewInvoice(inv)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#0C1931] hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Preview invoice"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
