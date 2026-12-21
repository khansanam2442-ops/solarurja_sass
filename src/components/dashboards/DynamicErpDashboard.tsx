import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  MapPin,
  RefreshCw,
  ShieldCheck,
  SunMedium,
  Target,
  Users,
  Wrench
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useApp, AppView } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';

interface QuotaMetric {
  used: number;
  limit: number;
  remaining: number;
}

interface DashboardSummaryResponse {
  success: boolean;
  generatedAt: string;
  actor: {
    id: string;
    name: string;
    role: string;
    isAdmin: boolean;
  };
  plan: {
    code: string;
    name: string;
    tier: string;
    status: string;
    daysUntilExpiry: number | null;
    endDate: string | null;
  };
  enabledModules: string[];
  permissions: {
    canViewFinance: boolean;
    canViewHrPrivate: boolean;
    canExportData: boolean;
    canManageSubscription: boolean;
  };
  quotas: {
    users: QuotaMetric;
    storageMb: QuotaMetric;
    activeProjects: QuotaMetric;
    leads: QuotaMetric;
  } | null;
  modules: {
    crm?: {
      totalLeads: number;
      activeLeads: number;
      wonLeads: number;
      lostLeads: number;
      pipelineKw: number;
      conversionRate: number;
      followUpsDue: number;
      estimatedPipelineValue?: number;
    };
    customers?: {
      totalCustomers: number;
      newThisMonth: number;
    };
    projects?: {
      totalProjects: number;
      activeProjects: number;
      completedProjects: number;
      delayedProjects: number;
      totalCapacityKw: number;
      scopedToAssigned: boolean;
      contractValue?: number;
    };
    surveys?: {
      totalSurveys: number;
      pendingSurveys: number;
      approvedSurveys: number;
      scopedToAssigned: boolean;
    };
    inventory?: {
      totalProducts: number;
      lowStockCount: number;
      outOfStockCount: number;
      openPurchaseOrders: number;
      totalPurchaseOrders: number;
      stockValuation?: number;
    };
    finance?: {
      totalInvoices: number;
      overdueInvoices: number;
      totalInvoiced: number;
      totalCollected: number;
      pendingReceivables: number;
      totalExpenses: number;
      netCashFlow: number;
    };
    hrms?: {
      todayAttendanceCount: number;
      presentToday: number;
      monthPresentDays: number;
      scopedToSelf: boolean;
      totalEmployees?: number;
      activeEmployees?: number;
      monthlyPayrollTotal?: number;
    };
    liveTracking?: {
      trackedStaff: number;
      onlineStaff: number;
      sharingGps: number;
    };
    service?: {
      totalTickets: number;
      openTickets: number;
      resolvedTickets: number;
      highPriorityOpen: number;
      scopedToAssigned: boolean;
    };
    amc?: {
      totalContracts: number;
      activeContracts: number;
      expiringIn30Days: number;
      annualContractValue?: number;
    };
  };
  charts: {
    leadFunnel?: { stage: string; count: number }[];
    projectPipeline?: { stage: string; count: number }[];
    cashFlow?: { month: string; income: number; expense: number }[];
    attendanceSummary?: { status: string; count: number }[];
  };
  alerts: {
    id: string;
    severity: 'info' | 'warning' | 'critical';
    module: string;
    title: string;
    detail: string;
    actionView?: string;
  }[];
  pendingTasks: {
    id: string;
    module: string;
    title: string;
    meta: string;
    status: string;
    actionView?: string;
  }[];
  recentActivities: {
    id: string;
    title: string;
    message: string;
    type: string;
    createdAt: string;
  }[];
  quickActions: {
    id: string;
    label: string;
    targetView: string;
    module: string;
  }[];
}

function formatInr(value: number): string {
  return `₹${Math.round(Number(value || 0)).toLocaleString('en-IN')}`;
}

function formatStorage(mb: number): string {
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw).slice(0, 10);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

interface KpiItem {
  id: string;
  label: string;
  value: string;
  subtext: string;
  icon: React.ReactNode;
  targetView: AppView;
  alertText?: string;
}

export const DynamicErpDashboard: React.FC = () => {
  const { setActiveView, setStageFilterKey, openSettingsTab, refreshTrigger } = useApp();
  const { tenantBranding, currentUser, currentRole } = useAuth();
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const navigateTarget = (target: string) => {
    if (target === 'site_survey' || target === 'projects_stage_filtered') {
      setStageFilterKey('site_survey');
      setActiveView('projects_stage_filtered');
      return;
    }
    setActiveView(target as AppView);
  };

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getDashboardSummary();
      if (!res?.success) {
        throw new Error(res?.message || 'Unable to load dashboard summary.');
      }
      setData(res as DashboardSummaryResponse);
    } catch (err: any) {
      setError(err?.message || 'Unable to load dashboard data from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, refreshTrigger]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 animate-pulse">
          <div className="h-4 w-40 bg-slate-100 rounded mb-3" />
          <div className="h-7 w-72 bg-slate-200 rounded mb-2" />
          <div className="h-3 w-56 bg-slate-100 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse">
              <div className="h-3 w-24 bg-slate-100 rounded mb-4" />
              <div className="h-8 w-20 bg-slate-200 rounded mb-2" />
              <div className="h-3 w-36 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl h-72 animate-pulse" />
          <div className="bg-white border border-slate-200 rounded-xl h-72 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <AlertCircle className="w-8 h-8 text-red-600 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900">Unable to Load Dashboard</h2>
        <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
          {error || 'Dashboard metrics could not be retrieved from the server.'}
        </p>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const m = data.modules || {};
  const kpis: KpiItem[] = [];

  if (m.crm) {
    kpis.push({
      id: 'crm',
      label: 'Active Leads',
      value: String(m.crm.activeLeads),
      subtext: `${m.crm.wonLeads} won · ${m.crm.conversionRate}% conversion · ${m.crm.pipelineKw} kW`,
      icon: <Target className="w-4 h-4 text-slate-500" />,
      targetView: 'crm_leads',
      alertText: m.crm.followUpsDue > 0 ? `${m.crm.followUpsDue} follow-ups due` : undefined
    });
  }

  if (m.customers) {
    kpis.push({
      id: 'customers',
      label: 'Customers',
      value: String(m.customers.totalCustomers),
      subtext: `${m.customers.newThisMonth} added this month`,
      icon: <Users className="w-4 h-4 text-slate-500" />,
      targetView: 'crm_customers'
    });
  }

  if (m.projects) {
    kpis.push({
      id: 'projects',
      label: m.projects.scopedToAssigned ? 'My Assigned Projects' : 'Active Projects',
      value: String(m.projects.activeProjects),
      subtext: `${m.projects.completedProjects} completed · ${m.projects.totalCapacityKw} kW total`,
      icon: <SunMedium className="w-4 h-4 text-slate-500" />,
      targetView: 'projects_all',
      alertText: m.projects.delayedProjects > 0 ? `${m.projects.delayedProjects} delayed` : undefined
    });
  }

  if (m.surveys) {
    kpis.push({
      id: 'surveys',
      label: m.surveys.scopedToAssigned ? 'My Site Surveys' : 'Site Surveys',
      value: String(m.surveys.totalSurveys),
      subtext: `${m.surveys.pendingSurveys} pending · ${m.surveys.approvedSurveys} approved`,
      icon: <ClipboardList className="w-4 h-4 text-slate-500" />,
      targetView: 'projects_stage_filtered'
    });
  }

  if (m.inventory) {
    kpis.push({
      id: 'inventory',
      label: 'Inventory & POs',
      value: String(m.inventory.totalProducts),
      subtext: `${m.inventory.openPurchaseOrders} open POs${m.inventory.stockValuation !== undefined ? ` · ${formatInr(m.inventory.stockValuation)}` : ''}`,
      icon: <Boxes className="w-4 h-4 text-slate-500" />,
      targetView: 'inventory_stock',
      alertText: m.inventory.lowStockCount > 0 ? `${m.inventory.lowStockCount} low stock` : undefined
    });
  }

  if (m.finance) {
    kpis.push({
      id: 'finance-collected',
      label: 'Collected Payments',
      value: formatInr(m.finance.totalCollected),
      subtext: `Invoiced ${formatInr(m.finance.totalInvoiced)} · Pending ${formatInr(m.finance.pendingReceivables)}`,
      icon: <CreditCard className="w-4 h-4 text-slate-500" />,
      targetView: 'finance',
      alertText: m.finance.overdueInvoices > 0 ? `${m.finance.overdueInvoices} overdue invoices` : undefined
    });
    kpis.push({
      id: 'finance-expenses',
      label: 'Operating Expenses',
      value: formatInr(m.finance.totalExpenses),
      subtext: `Net cash flow ${formatInr(m.finance.netCashFlow)}`,
      icon: <CreditCard className="w-4 h-4 text-slate-500" />,
      targetView: 'finance'
    });
  }

  if (m.hrms) {
    kpis.push({
      id: 'hrms',
      label: m.hrms.scopedToSelf ? 'My Attendance (Month)' : 'Present Today',
      value: m.hrms.scopedToSelf ? `${m.hrms.monthPresentDays} days` : String(m.hrms.presentToday),
      subtext: m.hrms.totalEmployees !== undefined
        ? `${m.hrms.activeEmployees} active staff${m.hrms.monthlyPayrollTotal ? ` · Payroll ${formatInr(m.hrms.monthlyPayrollTotal)}` : ''}`
        : `${m.hrms.todayAttendanceCount} check-ins today`,
      icon: <CalendarCheck className="w-4 h-4 text-slate-500" />,
      targetView: 'hrms'
    });
  }

  if (m.liveTracking) {
    kpis.push({
      id: 'tracking',
      label: 'Live Field Staff',
      value: `${m.liveTracking.onlineStaff} / ${m.liveTracking.trackedStaff}`,
      subtext: `${m.liveTracking.sharingGps} actively sharing GPS`,
      icon: <MapPin className="w-4 h-4 text-slate-500" />,
      targetView: 'live_tracking'
    });
  }

  if (m.service) {
    kpis.push({
      id: 'service',
      label: m.service.scopedToAssigned ? 'My Open Tickets' : 'Open Service Tickets',
      value: String(m.service.openTickets),
      subtext: `${m.service.resolvedTickets} resolved of ${m.service.totalTickets}`,
      icon: <Wrench className="w-4 h-4 text-slate-500" />,
      targetView: 'service',
      alertText: m.service.highPriorityOpen > 0 ? `${m.service.highPriorityOpen} high priority` : undefined
    });
  }

  if (m.amc) {
    kpis.push({
      id: 'amc',
      label: 'Active AMC Contracts',
      value: String(m.amc.activeContracts),
      subtext: `${m.amc.totalContracts} total${m.amc.annualContractValue !== undefined ? ` · ${formatInr(m.amc.annualContractValue)}/yr` : ''}`,
      icon: <ShieldCheck className="w-4 h-4 text-slate-500" />,
      targetView: 'service',
      alertText: m.amc.expiringIn30Days > 0 ? `${m.amc.expiringIn30Days} expiring in 30d` : undefined
    });
  }

  const quotaEntries = data.quotas
    ? [
        { label: 'Users', used: data.quotas.users.used, limit: data.quotas.users.limit, fmt: (n: number) => String(n) },
        { label: 'Storage', used: data.quotas.storageMb.used, limit: data.quotas.storageMb.limit, fmt: formatStorage },
        { label: 'Active Projects', used: data.quotas.activeProjects.used, limit: data.quotas.activeProjects.limit, fmt: (n: number) => String(n) },
        { label: 'CRM Leads', used: data.quotas.leads.used, limit: data.quotas.leads.limit, fmt: (n: number) => String(n) }
      ]
    : [];

  const hasCharts = Boolean(
    (data.charts.projectPipeline && data.charts.projectPipeline.some((p) => p.count > 0)) ||
    (data.charts.leadFunnel && data.charts.leadFunnel.some((l) => l.count > 0)) ||
    (data.charts.cashFlow && data.charts.cashFlow.some((c) => c.income > 0 || c.expense > 0)) ||
    (data.charts.attendanceSummary && data.charts.attendanceSummary.some((a) => a.count > 0))
  );

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs text-slate-500 font-medium">
            {tenantBranding.companyName || 'Solar Urja ERP'} · {currentRole} View · {data.plan.name} Plan
            {data.plan.daysUntilExpiry !== null ? ` · ${Math.max(0, data.plan.daysUntilExpiry)}d remaining` : ''}
          </p>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight mt-1">
            Welcome back, {currentUser?.name?.split(' ')[0] || 'Team'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.permissions.canManageSubscription && (
            <button
              type="button"
              onClick={() => openSettingsTab('subscription')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Plan & Usage
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Dynamic Quick Actions (only available & authorized modules) */}
      {data.quickActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 mr-1">Quick access:</span>
          {data.quickActions.map((qa) => (
            <button
              key={qa.id}
              type="button"
              onClick={() => navigateTarget(qa.targetView)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-amber-500 hover:text-amber-700 rounded-lg transition-colors cursor-pointer"
            >
              <span>{qa.label}</span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
            </button>
          ))}
        </div>
      )}

      {/* Dynamic KPI Strip */}
      {kpis.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-slate-900">No module summaries available for your role yet.</p>
          <p className="text-xs text-slate-500 mt-1">
            Ask your workspace administrator to verify your assigned permissions or active subscription plan.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi) => (
            <button
              key={kpi.id}
              type="button"
              onClick={() => navigateTarget(kpi.targetView)}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                {kpi.icon}
              </div>
              <div className="mt-3 text-2xl font-semibold text-slate-900 tabular-nums tracking-tight">
                {kpi.value}
              </div>
              <div className="mt-2 text-xs text-slate-500 leading-snug">
                {kpi.subtext}
                {kpi.alertText && (
                  <span className="block mt-1 font-medium text-amber-700">
                    {kpi.alertText}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Subscription Quotas & Remaining Limits (Admins / authorized roles) */}
      {quotaEntries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Plan Usage & Remaining Quotas</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.plan.name} · {data.plan.status} · {data.enabledModules.length} active modules
              </p>
            </div>
            {data.permissions.canManageSubscription && (
              <button
                type="button"
                onClick={() => openSettingsTab('subscription')}
                className="text-xs font-medium text-amber-700 hover:text-amber-800 cursor-pointer self-start sm:self-auto"
              >
                Manage subscription →
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {quotaEntries.map((q) => {
              const pct = q.limit > 0 ? Math.min(100, Math.round((q.used / q.limit) * 100)) : 0;
              const remaining = Math.max(0, q.limit - q.used);
              const barColor = pct >= 90 ? 'bg-red-600' : pct >= 75 ? 'bg-amber-500' : 'bg-slate-800';
              return (
                <div key={q.label}>
                  <div className="flex items-baseline justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-700">{q.label}</span>
                    <span className="text-slate-500 tabular-nums">
                      {q.fmt(q.used)} / {q.fmt(q.limit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    {q.fmt(remaining)} remaining · {pct}% used
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Dynamic Charts Grid (rendered strictly for entitled modules with real DB data) */}
      {hasCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.charts.projectPipeline && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Project Stage Pipeline</h2>
                <p className="text-xs text-slate-500 mt-0.5">Live count of solar installations by execution phase</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.projectPipeline} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" name="Projects" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {data.charts.leadFunnel && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">CRM Lead Funnel</h2>
                <p className="text-xs text-slate-500 mt-0.5">Active and converted prospects by stage</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.leadFunnel} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" name="Leads" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {data.charts.cashFlow && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Collections vs Expenses (6 Months)</h2>
                <p className="text-xs text-slate-500 mt-0.5">Realized customer receipts compared with recorded outflows</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.cashFlow} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val: any) => formatInr(Number(val || 0))}
                      contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                    />
                    <Bar dataKey="income" name="Collected" fill="#16A34A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expense" name="Expenses" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {data.charts.attendanceSummary && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Monthly Attendance Distribution</h2>
                <p className="text-xs text-slate-500 mt-0.5">Recorded check-in statuses for the current month</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.attendanceSummary} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" name="Entries" fill="#334155" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Operational Split: Alerts + Pending Tasks + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Operational Alerts */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Operational Alerts</h2>
          {data.alerts.length === 0 ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
              <p className="text-xs text-slate-600">All monitored operations are clear.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.alerts.map((alert) => (
                <li key={alert.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        alert.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-900">{alert.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{alert.detail}</p>
                      {alert.actionView && (
                        <button
                          type="button"
                          onClick={() => navigateTarget(alert.actionView!)}
                          className="text-[11px] font-medium text-amber-700 hover:text-amber-800 mt-1 cursor-pointer"
                        >
                          Open module →
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Pending Tasks */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Pending Tasks</h2>
          {data.pendingTasks.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-slate-500">No pending action items right now.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.pendingTasks.map((task) => (
                <li key={task.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => task.actionView && navigateTarget(task.actionView)}
                    className="w-full text-left group cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-900 group-hover:text-amber-700 truncate">
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {task.module} · {task.meta} · {task.status}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Activities */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Recent Activity</h2>
          {data.recentActivities.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-slate-500">No recent activity recorded.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.recentActivities.map((act, idx) => (
                <li key={act.id || idx} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-xs font-medium text-slate-900 truncate">{act.title}</p>
                  {act.message && (
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{act.message}</p>
                  )}
                  <p className="text-[11px] text-slate-400 mt-1">
                    {act.type} · {formatShortDate(act.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
