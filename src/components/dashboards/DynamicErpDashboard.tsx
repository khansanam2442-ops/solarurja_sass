import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Boxes,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Info,
  Layers,
  ListChecks,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sun,
  SunMedium,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
  Zap
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

function formatCompactInr(value: number): string {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(0)}k`;
  return `${sign}₹${Math.round(abs)}`;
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

interface KpiTone {
  card: string;
  iconBox: string;
  valueText: string;
  bar: string;
  barTrack: string;
  hoverBorder: string;
}

const KPI_TONES: Record<string, KpiTone> = {
  orange: {
    card: 'bg-gradient-to-br from-orange-50/90 via-white to-amber-50/40 border-orange-200/75',
    iconBox: 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm shadow-orange-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-orange-500 to-amber-400',
    barTrack: 'bg-orange-100/90',
    hoverBorder: 'hover:border-orange-300'
  },
  amber: {
    card: 'bg-gradient-to-br from-amber-50/95 via-white to-yellow-50/50 border-amber-200/80',
    iconBox: 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm shadow-amber-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-amber-500 to-yellow-400',
    barTrack: 'bg-amber-100/90',
    hoverBorder: 'hover:border-amber-300'
  },
  emerald: {
    card: 'bg-gradient-to-br from-emerald-50/90 via-white to-green-50/40 border-emerald-200/75',
    iconBox: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/25',
    valueText: 'text-emerald-950',
    bar: 'bg-gradient-to-r from-emerald-500 to-teal-400',
    barTrack: 'bg-emerald-100/90',
    hoverBorder: 'hover:border-emerald-300'
  },
  sky: {
    card: 'bg-gradient-to-br from-sky-50/90 via-white to-blue-50/40 border-sky-200/75',
    iconBox: 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-sky-500 to-blue-500',
    barTrack: 'bg-sky-100/90',
    hoverBorder: 'hover:border-sky-300'
  },
  teal: {
    card: 'bg-gradient-to-br from-teal-50/90 via-white to-cyan-50/40 border-teal-200/75',
    iconBox: 'bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-sm shadow-teal-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-teal-500 to-cyan-400',
    barTrack: 'bg-teal-100/90',
    hoverBorder: 'hover:border-teal-300'
  },
  indigo: {
    card: 'bg-gradient-to-br from-indigo-50/85 via-white to-sky-50/35 border-indigo-200/75',
    iconBox: 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-sm shadow-indigo-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-indigo-500 to-sky-500',
    barTrack: 'bg-indigo-100/90',
    hoverBorder: 'hover:border-indigo-300'
  },
  rose: {
    card: 'bg-gradient-to-br from-rose-50/85 via-white to-orange-50/35 border-rose-200/75',
    iconBox: 'bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm shadow-rose-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-rose-500 to-orange-400',
    barTrack: 'bg-rose-100/90',
    hoverBorder: 'hover:border-rose-300'
  },
  blue: {
    card: 'bg-gradient-to-br from-blue-50/85 via-white to-cyan-50/40 border-blue-200/75',
    iconBox: 'bg-gradient-to-br from-blue-500 to-sky-500 text-white shadow-sm shadow-blue-500/25',
    valueText: 'text-slate-900',
    bar: 'bg-gradient-to-r from-blue-500 to-cyan-400',
    barTrack: 'bg-blue-100/90',
    hoverBorder: 'hover:border-blue-300'
  }
};

interface KpiItem {
  id: string;
  label: string;
  value: string;
  subtext: string;
  icon: React.ReactNode;
  targetView: AppView;
  alertText?: string;
  tone: KpiTone;
  progressPct?: number;
}

const PROJECT_STAGE_COLORS = [
  '#0EA5E9',
  '#0284C7',
  '#14B8A6',
  '#EAB308',
  '#F59E0B',
  '#F97316',
  '#10B981',
  '#6366F1'
];

function getLeadStageColor(stage: string, index: number): string {
  const s = String(stage || '').toUpperCase();
  if (s.includes('WON') || s.includes('CONVERT')) return '#10B981';
  if (s.includes('LOST') || s.includes('DROP') || s.includes('REJECT')) return '#F43F5E';
  if (s.includes('NEGOT')) return '#EA580C';
  if (s.includes('PROPOS') || s.includes('QUOTE')) return '#F59E0B';
  if (s.includes('QUALIF')) return '#14B8A6';
  if (s.includes('CONTACT') || s.includes('FOLLOW')) return '#3B82F6';
  if (s.includes('NEW')) return '#0EA5E9';
  const fallback = ['#0EA5E9', '#3B82F6', '#14B8A6', '#F59E0B', '#F97316', '#10B981', '#F43F5E'];
  return fallback[index % fallback.length];
}

function getAttendanceStatusColor(status: string, index: number): string {
  const s = String(status || '').toUpperCase();
  if (s.includes('PRESENT') || s.includes('FULL')) return '#10B981';
  if (s.includes('HALF') || s.includes('LATE')) return '#F59E0B';
  if (s.includes('ABSENT')) return '#F43F5E';
  if (s.includes('LEAVE') || s.includes('HOLIDAY')) return '#0EA5E9';
  if (s.includes('WEEK')) return '#6366F1';
  const fallback = ['#10B981', '#F59E0B', '#0EA5E9', '#F43F5E', '#14B8A6', '#6366F1'];
  return fallback[index % fallback.length];
}

function getModuleVisual(moduleName: string): { icon: React.ReactNode; tile: string; hover: string } {
  const mod = String(moduleName || '').toLowerCase();
  if (mod.includes('crm') || mod.includes('lead')) {
    return {
      icon: <Target className="w-3.5 h-3.5" />,
      tile: 'bg-orange-100 text-orange-600',
      hover: 'hover:border-orange-300 hover:bg-orange-50/70 hover:text-orange-800'
    };
  }
  if (mod.includes('customer')) {
    return {
      icon: <Users className="w-3.5 h-3.5" />,
      tile: 'bg-sky-100 text-sky-600',
      hover: 'hover:border-sky-300 hover:bg-sky-50/70 hover:text-sky-800'
    };
  }
  if (mod.includes('project') || mod.includes('solar')) {
    return {
      icon: <SunMedium className="w-3.5 h-3.5" />,
      tile: 'bg-amber-100 text-amber-600',
      hover: 'hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-800'
    };
  }
  if (mod.includes('survey')) {
    return {
      icon: <ClipboardList className="w-3.5 h-3.5" />,
      tile: 'bg-teal-100 text-teal-600',
      hover: 'hover:border-teal-300 hover:bg-teal-50/70 hover:text-teal-800'
    };
  }
  if (mod.includes('invent') || mod.includes('purchase') || mod.includes('stock') || mod.includes('po')) {
    return {
      icon: <Boxes className="w-3.5 h-3.5" />,
      tile: 'bg-indigo-100 text-indigo-600',
      hover: 'hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-800'
    };
  }
  if (mod.includes('financ') || mod.includes('invoic') || mod.includes('pay') || mod.includes('account')) {
    return {
      icon: <Wallet className="w-3.5 h-3.5" />,
      tile: 'bg-emerald-100 text-emerald-600',
      hover: 'hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-800'
    };
  }
  if (mod.includes('hr') || mod.includes('attend') || mod.includes('staff') || mod.includes('emp')) {
    return {
      icon: <CalendarCheck className="w-3.5 h-3.5" />,
      tile: 'bg-blue-100 text-blue-600',
      hover: 'hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-800'
    };
  }
  if (mod.includes('track') || mod.includes('gps') || mod.includes('live')) {
    return {
      icon: <MapPin className="w-3.5 h-3.5" />,
      tile: 'bg-cyan-100 text-cyan-600',
      hover: 'hover:border-cyan-300 hover:bg-cyan-50/70 hover:text-cyan-800'
    };
  }
  if (mod.includes('service') || mod.includes('ticket') || mod.includes('amc')) {
    return {
      icon: <Wrench className="w-3.5 h-3.5" />,
      tile: 'bg-amber-100 text-amber-700',
      hover: 'hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-800'
    };
  }
  return {
    icon: <Layers className="w-3.5 h-3.5" />,
    tile: 'bg-orange-100 text-orange-600',
    hover: 'hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-800'
  };
}

function getActivityVisual(type: string): { icon: React.ReactNode; dotBg: string; typeText: string } {
  const t = String(type || '').toLowerCase();
  if (t.includes('pay') || t.includes('invoic') || t.includes('finance') || t.includes('collect') || t.includes('won')) {
    return {
      icon: <Wallet className="w-3 h-3 text-white" />,
      dotBg: 'bg-gradient-to-br from-emerald-500 to-teal-500',
      typeText: 'text-emerald-700'
    };
  }
  if (t.includes('lead') || t.includes('crm') || t.includes('quote')) {
    return {
      icon: <Target className="w-3 h-3 text-white" />,
      dotBg: 'bg-gradient-to-br from-orange-500 to-amber-500',
      typeText: 'text-orange-700'
    };
  }
  if (t.includes('project') || t.includes('solar') || t.includes('install') || t.includes('survey')) {
    return {
      icon: <Sun className="w-3 h-3 text-white" />,
      dotBg: 'bg-gradient-to-br from-amber-400 to-orange-500',
      typeText: 'text-amber-700'
    };
  }
  if (t.includes('alert') || t.includes('error') || t.includes('overdue') || t.includes('delay') || t.includes('fail')) {
    return {
      icon: <AlertTriangle className="w-3 h-3 text-white" />,
      dotBg: 'bg-gradient-to-br from-rose-500 to-red-500',
      typeText: 'text-rose-700'
    };
  }
  if (t.includes('service') || t.includes('ticket') || t.includes('amc')) {
    return {
      icon: <Wrench className="w-3 h-3 text-white" />,
      dotBg: 'bg-gradient-to-br from-sky-500 to-blue-600',
      typeText: 'text-sky-700'
    };
  }
  return {
    icon: <Activity className="w-3 h-3 text-white" />,
    dotBg: 'bg-gradient-to-br from-blue-500 to-indigo-500',
    typeText: 'text-blue-700'
  };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
  valueFormatter?: (val: number) => string;
  showNetDelta?: boolean;
}

const DashboardChartTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
  valueFormatter,
  showNetDelta
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const incomeEntry = showNetDelta ? payload.find((p) => p.dataKey === 'income') : null;
  const expenseEntry = showNetDelta ? payload.find((p) => p.dataKey === 'expense') : null;
  const net = incomeEntry && expenseEntry
    ? Number(incomeEntry.value || 0) - Number(expenseEntry.value || 0)
    : null;

  return (
    <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-lg px-3.5 py-2.5 min-w-[148px]">
      {label && (
        <p className="text-[11px] font-semibold text-slate-500 mb-1.5 pb-1 border-b border-slate-100">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const fallbackSeriesColor =
            entry.dataKey === 'income'
              ? '#10B981'
              : entry.dataKey === 'expense'
                ? '#E11D48'
                : '#F59E0B';
          const rawColor = entry.payload?.__fill || entry.color || fallbackSeriesColor;
          const swatch =
            typeof rawColor === 'string' && rawColor.startsWith('url(')
              ? fallbackSeriesColor
              : rawColor;
          const numVal = Number(entry.value || 0);
          return (
            <div key={entry.dataKey || idx} className="flex items-center justify-between gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: swatch }} />
                <span>{entry.name}</span>
              </span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {valueFormatter ? valueFormatter(numVal) : numVal.toLocaleString('en-IN')}
              </span>
            </div>
          );
        })}
        {net !== null && (
          <div className="pt-1 mt-1 border-t border-slate-100 flex items-center justify-between gap-4 text-xs">
            <span className="text-slate-500 font-medium">Net</span>
            <span className={`font-semibold tabular-nums ${net >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {valueFormatter ? valueFormatter(net) : net.toLocaleString('en-IN')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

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
        <div className="bg-gradient-to-br from-amber-50 via-orange-50/70 to-sky-50/70 border border-amber-200/70 rounded-2xl p-6 sm:p-7 animate-pulse">
          <div className="h-3.5 w-48 bg-amber-200/60 rounded mb-3" />
          <div className="h-8 w-72 bg-amber-200/50 rounded-lg mb-2" />
          <div className="h-3.5 w-64 bg-orange-100 rounded" />
        </div>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-9 w-32 bg-white border border-slate-200/80 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-slate-200/80 rounded-2xl p-5 animate-pulse">
              <div className="flex items-center justify-between mb-4">
                <div className="h-3.5 w-24 bg-slate-200/70 rounded" />
                <div className="h-10 w-10 bg-amber-100 rounded-xl" />
              </div>
              <div className="h-8 w-24 bg-slate-200/80 rounded-lg mb-3" />
              <div className="h-1.5 w-full bg-slate-100 rounded-full mb-2.5" />
              <div className="h-3 w-40 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200/80 rounded-2xl h-80 animate-pulse" />
          <div className="bg-white border border-slate-200/80 rounded-2xl h-80 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white border border-slate-200/80 rounded-2xl h-64 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-gradient-to-br from-rose-50/80 via-white to-amber-50/40 border border-rose-200/80 rounded-2xl p-8 sm:p-10 text-center shadow-xs">
        <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Unable to Load Dashboard</h2>
        <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto leading-relaxed">
          {error || 'Dashboard metrics could not be retrieved from the server.'}
        </p>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 rounded-xl shadow-sm shadow-orange-600/20 transition-all cursor-pointer"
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
      icon: <Target className="w-5 h-5" />,
      targetView: 'crm_leads',
      alertText: m.crm.followUpsDue > 0 ? `${m.crm.followUpsDue} follow-ups due` : undefined,
      tone: KPI_TONES.orange,
      progressPct: m.crm.conversionRate > 0 ? Math.min(100, Math.round(m.crm.conversionRate)) : undefined
    });
  }

  if (m.customers) {
    kpis.push({
      id: 'customers',
      label: 'Customers',
      value: String(m.customers.totalCustomers),
      subtext: `${m.customers.newThisMonth} added this month`,
      icon: <Users className="w-5 h-5" />,
      targetView: 'crm_customers',
      tone: KPI_TONES.sky
    });
  }

  if (m.projects) {
    const totalProj = Number(m.projects.totalProjects || 0);
    kpis.push({
      id: 'projects',
      label: m.projects.scopedToAssigned ? 'My Assigned Projects' : 'Active Projects',
      value: String(m.projects.activeProjects),
      subtext: `${m.projects.completedProjects} completed · ${m.projects.totalCapacityKw} kW total`,
      icon: <SunMedium className="w-5 h-5" />,
      targetView: 'projects_all',
      alertText: m.projects.delayedProjects > 0 ? `${m.projects.delayedProjects} delayed` : undefined,
      tone: KPI_TONES.amber,
      progressPct: totalProj > 0 ? Math.min(100, Math.round((m.projects.completedProjects / totalProj) * 100)) : undefined
    });
  }

  if (m.surveys) {
    const totalSur = Number(m.surveys.totalSurveys || 0);
    kpis.push({
      id: 'surveys',
      label: m.surveys.scopedToAssigned ? 'My Site Surveys' : 'Site Surveys',
      value: String(m.surveys.totalSurveys),
      subtext: `${m.surveys.pendingSurveys} pending · ${m.surveys.approvedSurveys} approved`,
      icon: <ClipboardList className="w-5 h-5" />,
      targetView: 'projects_stage_filtered',
      tone: KPI_TONES.teal,
      progressPct: totalSur > 0 ? Math.min(100, Math.round((m.surveys.approvedSurveys / totalSur) * 100)) : undefined
    });
  }

  if (m.inventory) {
    kpis.push({
      id: 'inventory',
      label: 'Inventory & POs',
      value: String(m.inventory.totalProducts),
      subtext: `${m.inventory.openPurchaseOrders} open POs${m.inventory.stockValuation !== undefined ? ` · ${formatInr(m.inventory.stockValuation)}` : ''}`,
      icon: <Boxes className="w-5 h-5" />,
      targetView: 'inventory_stock',
      alertText: m.inventory.lowStockCount > 0 ? `${m.inventory.lowStockCount} low stock` : undefined,
      tone: KPI_TONES.indigo
    });
  }

  if (m.finance) {
    const totalInv = Number(m.finance.totalInvoiced || 0);
    kpis.push({
      id: 'finance-collected',
      label: 'Collected Payments',
      value: formatInr(m.finance.totalCollected),
      subtext: `Invoiced ${formatInr(m.finance.totalInvoiced)} · Pending ${formatInr(m.finance.pendingReceivables)}`,
      icon: <TrendingUp className="w-5 h-5" />,
      targetView: 'finance',
      alertText: m.finance.overdueInvoices > 0 ? `${m.finance.overdueInvoices} overdue invoices` : undefined,
      tone: KPI_TONES.emerald,
      progressPct: totalInv > 0 ? Math.min(100, Math.round((m.finance.totalCollected / totalInv) * 100)) : undefined
    });
    kpis.push({
      id: 'finance-expenses',
      label: 'Operating Expenses',
      value: formatInr(m.finance.totalExpenses),
      subtext: `Net cash flow ${formatInr(m.finance.netCashFlow)}`,
      icon: <CreditCard className="w-5 h-5" />,
      targetView: 'finance',
      tone: KPI_TONES.rose
    });
  }

  if (m.hrms) {
    const totalEmp = Number(m.hrms.activeEmployees || m.hrms.totalEmployees || 0);
    kpis.push({
      id: 'hrms',
      label: m.hrms.scopedToSelf ? 'My Attendance (Month)' : 'Present Today',
      value: m.hrms.scopedToSelf ? `${m.hrms.monthPresentDays} days` : String(m.hrms.presentToday),
      subtext: m.hrms.totalEmployees !== undefined
        ? `${m.hrms.activeEmployees} active staff${m.hrms.monthlyPayrollTotal ? ` · Payroll ${formatInr(m.hrms.monthlyPayrollTotal)}` : ''}`
        : `${m.hrms.todayAttendanceCount} check-ins today`,
      icon: <CalendarCheck className="w-5 h-5" />,
      targetView: 'hrms',
      tone: KPI_TONES.blue,
      progressPct: !m.hrms.scopedToSelf && totalEmp > 0 ? Math.min(100, Math.round((m.hrms.presentToday / totalEmp) * 100)) : undefined
    });
  }

  if (m.liveTracking) {
    const tracked = Number(m.liveTracking.trackedStaff || 0);
    kpis.push({
      id: 'tracking',
      label: 'Live Field Staff',
      value: `${m.liveTracking.onlineStaff} / ${m.liveTracking.trackedStaff}`,
      subtext: `${m.liveTracking.sharingGps} actively sharing GPS`,
      icon: <MapPin className="w-5 h-5" />,
      targetView: 'live_tracking',
      tone: KPI_TONES.teal,
      progressPct: tracked > 0 ? Math.min(100, Math.round((m.liveTracking.onlineStaff / tracked) * 100)) : undefined
    });
  }

  if (m.service) {
    const totalTix = Number(m.service.totalTickets || 0);
    kpis.push({
      id: 'service',
      label: m.service.scopedToAssigned ? 'My Open Tickets' : 'Open Service Tickets',
      value: String(m.service.openTickets),
      subtext: `${m.service.resolvedTickets} resolved of ${m.service.totalTickets}`,
      icon: <Wrench className="w-5 h-5" />,
      targetView: 'service',
      alertText: m.service.highPriorityOpen > 0 ? `${m.service.highPriorityOpen} high priority` : undefined,
      tone: KPI_TONES.amber,
      progressPct: totalTix > 0 ? Math.min(100, Math.round((m.service.resolvedTickets / totalTix) * 100)) : undefined
    });
  }

  if (m.amc) {
    const totalAmc = Number(m.amc.totalContracts || 0);
    kpis.push({
      id: 'amc',
      label: 'Active AMC Contracts',
      value: String(m.amc.activeContracts),
      subtext: `${m.amc.totalContracts} total${m.amc.annualContractValue !== undefined ? ` · ${formatInr(m.amc.annualContractValue)}/yr` : ''}`,
      icon: <ShieldCheck className="w-5 h-5" />,
      targetView: 'service',
      alertText: m.amc.expiringIn30Days > 0 ? `${m.amc.expiringIn30Days} expiring in 30d` : undefined,
      tone: KPI_TONES.emerald,
      progressPct: totalAmc > 0 ? Math.min(100, Math.round((m.amc.activeContracts / totalAmc) * 100)) : undefined
    });
  }

  const quotaEntries = data.quotas
    ? [
        {
          label: 'Users',
          used: data.quotas.users.used,
          limit: data.quotas.users.limit,
          fmt: (n: number) => String(n),
          icon: <Users className="w-4 h-4 text-sky-600" />,
          iconBg: 'bg-sky-100',
          barGradient: 'bg-gradient-to-r from-sky-500 to-blue-500',
          trackBg: 'bg-sky-100/70'
        },
        {
          label: 'Storage',
          used: data.quotas.storageMb.used,
          limit: data.quotas.storageMb.limit,
          fmt: formatStorage,
          icon: <Layers className="w-4 h-4 text-teal-600" />,
          iconBg: 'bg-teal-100',
          barGradient: 'bg-gradient-to-r from-teal-500 to-emerald-500',
          trackBg: 'bg-teal-100/70'
        },
        {
          label: 'Active Projects',
          used: data.quotas.activeProjects.used,
          limit: data.quotas.activeProjects.limit,
          fmt: (n: number) => String(n),
          icon: <SunMedium className="w-4 h-4 text-amber-600" />,
          iconBg: 'bg-amber-100',
          barGradient: 'bg-gradient-to-r from-amber-400 to-orange-500',
          trackBg: 'bg-amber-100/70'
        },
        {
          label: 'CRM Leads',
          used: data.quotas.leads.used,
          limit: data.quotas.leads.limit,
          fmt: (n: number) => String(n),
          icon: <Target className="w-4 h-4 text-orange-600" />,
          iconBg: 'bg-orange-100',
          barGradient: 'bg-gradient-to-r from-orange-500 to-amber-500',
          trackBg: 'bg-orange-100/70'
        }
      ]
    : [];

  const projectChartData = (data.charts.projectPipeline || []).map((item, idx) => ({
    ...item,
    __fill: PROJECT_STAGE_COLORS[idx % PROJECT_STAGE_COLORS.length]
  }));
  const projectChartTotal = projectChartData.reduce((sum, item) => sum + Number(item.count || 0), 0);

  const leadChartData = (data.charts.leadFunnel || []).map((item, idx) => ({
    ...item,
    __fill: getLeadStageColor(item.stage, idx)
  }));
  const leadChartTotal = leadChartData.reduce((sum, item) => sum + Number(item.count || 0), 0);

  const attendanceChartData = (data.charts.attendanceSummary || []).map((item, idx) => ({
    ...item,
    __fill: getAttendanceStatusColor(item.status, idx)
  }));
  const attendanceChartTotal = attendanceChartData.reduce((sum, item) => sum + Number(item.count || 0), 0);

  const cashFlowChartData = data.charts.cashFlow || [];
  const hasCashFlowData = cashFlowChartData.some((c) => c.income > 0 || c.expense > 0);
  const totalChartCollected = cashFlowChartData.reduce((sum, c) => sum + Number(c.income || 0), 0);
  const totalChartExpenses = cashFlowChartData.reduce((sum, c) => sum + Number(c.expense || 0), 0);

  const hasCharts = Boolean(
    (projectChartData.length > 0 && projectChartTotal > 0) ||
    (leadChartData.length > 0 && leadChartTotal > 0) ||
    hasCashFlowData ||
    (attendanceChartData.length > 0 && attendanceChartTotal > 0)
  );

  return (
    <div className="space-y-6">
      {/* Warm Solar Branded Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-50 via-orange-50/75 to-sky-50/80 border border-amber-200/80 p-5 sm:p-7 shadow-sm">
        {/* Subtle Solar Energy Vector Backdrop (Zero network dependency, crisp at all sizes) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 420 200"
          className="hidden sm:block pointer-events-none absolute -right-4 bottom-0 h-full w-auto max-w-[420px] opacity-90"
        >
          <defs>
            <radialGradient id="solarGlowOrb" cx="72%" cy="28%" r="48%">
              <stop offset="0%" stopColor="#FDE047" stopOpacity="0.55" />
              <stop offset="55%" stopColor="#FBBF24" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="solarPanelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0284C7" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="solarRayStroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#EA580C" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          <circle cx="305" cy="56" r="96" fill="url(#solarGlowOrb)" />
          <circle cx="305" cy="56" r="34" fill="#FBBF24" fillOpacity="0.3" />
          <circle cx="305" cy="56" r="22" fill="#F59E0B" fillOpacity="0.38" />
          <circle cx="305" cy="56" r="56" fill="none" stroke="url(#solarRayStroke)" strokeWidth="1.5" strokeDasharray="5 7" />
          <circle cx="305" cy="56" r="82" fill="none" stroke="url(#solarRayStroke)" strokeWidth="1.2" strokeDasharray="4 10" />
          {/* Stylized geometric solar rooftop array */}
          <polygon points="180,198 242,130 356,130 318,198" fill="url(#solarPanelGrad)" stroke="#0284C7" strokeOpacity="0.22" strokeWidth="1.2" />
          <line x1="211" y1="164" x2="337" y2="164" stroke="#0284C7" strokeOpacity="0.18" strokeWidth="1" />
          <line x1="227" y1="147" x2="346" y2="147" stroke="#0284C7" strokeOpacity="0.14" strokeWidth="1" />
          <line x1="195" y1="181" x2="327" y2="181" stroke="#0284C7" strokeOpacity="0.14" strokeWidth="1" />
          <line x1="280" y1="130" x2="250" y2="198" stroke="#0284C7" strokeOpacity="0.18" strokeWidth="1" />
          <line x1="318" y1="130" x2="284" y2="198" stroke="#0284C7" strokeOpacity="0.18" strokeWidth="1" />
          {/* Subtle clean-energy leaf arc */}
          <path d="M128,198 Q158,158 205,168 Q175,195 128,198 Z" fill="#10B981" fillOpacity="0.16" />
        </svg>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-orange-600 text-white flex items-center justify-center shadow-md shadow-orange-500/25 shrink-0">
              <Sun className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-semibold text-orange-700">{tenantBranding.companyName || 'Solar Urja ERP'}</span>
                <span aria-hidden="true" className="text-amber-400">·</span>
                <span>{currentRole} View</span>
                <span aria-hidden="true" className="text-amber-400">·</span>
                <span>{data.plan.name} Plan</span>
                {data.plan.daysUntilExpiry !== null && (
                  <>
                    <span aria-hidden="true" className="text-amber-400">·</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {Math.max(0, data.plan.daysUntilExpiry)}d remaining
                    </span>
                  </>
                )}
              </p>
              <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight mt-1 leading-tight [text-wrap:balance]">
                Welcome back, {currentUser?.name?.split(' ')[0] || 'Team'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Live overview of your solar operations, pipeline momentum, and financial health.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {data.permissions.canManageSubscription && (
              <button
                type="button"
                onClick={() => openSettingsTab('subscription')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white/95 border border-amber-200/90 hover:border-orange-300 hover:bg-white rounded-xl shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>Plan & Usage</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadSummary()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 rounded-xl shadow-sm shadow-orange-600/20 transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dynamic Quick Actions (only available & authorized modules) */}
      {data.quickActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 mr-1">Quick access:</span>
          {data.quickActions.map((qa) => {
            const vis = getModuleVisual(qa.module || qa.label);
            return (
              <button
                key={qa.id}
                type="button"
                onClick={() => navigateTarget(qa.targetView)}
                className={`group inline-flex items-center gap-2 pl-2 pr-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200/85 rounded-xl shadow-2xs transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${vis.hover}`}
              >
                <span className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${vis.tile}`}>
                  {vis.icon}
                </span>
                <span>{qa.label}</span>
                <ArrowRight className="w-3 h-3 text-slate-400 group-hover:text-current group-hover:translate-x-0.5 transition-transform" />
              </button>
            );
          })}
        </div>
      )}

      {/* Dynamic Colourful KPI Grid */}
      {kpis.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-3">
            <SunMedium className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-900">No module summaries available for your role yet.</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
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
              className={`group text-left border rounded-2xl p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between ${kpi.tone.card} ${kpi.tone.hoverBorder}`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-600 leading-snug pt-0.5">
                    {kpi.label}
                  </span>
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${kpi.tone.iconBox}`}>
                    {kpi.icon}
                  </span>
                </div>
                <div className={`mt-3 text-[26px] font-bold tabular-nums tracking-tight leading-none ${kpi.tone.valueText}`}>
                  {kpi.value}
                </div>
              </div>

              <div className="mt-4 space-y-2">
                {kpi.progressPct !== undefined && (
                  <div className={`h-1.5 w-full rounded-full overflow-hidden ${kpi.tone.barTrack}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${kpi.tone.bar}`}
                      style={{ width: `${kpi.progressPct}%` }}
                    />
                  </div>
                )}
                <div className="text-xs text-slate-600 leading-relaxed flex flex-col gap-1">
                  <span>{kpi.subtext}</span>
                  {kpi.alertText && (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>{kpi.alertText}</span>
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Subscription Quotas & Remaining Limits (Admins / authorized roles) */}
      {quotaEntries.length > 0 && (
        <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-100 to-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">Plan Usage & Remaining Quotas</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {data.plan.name} · {data.plan.status} · {data.enabledModules.length} active modules
                </p>
              </div>
            </div>
            {data.permissions.canManageSubscription && (
              <button
                type="button"
                onClick={() => openSettingsTab('subscription')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800 cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0"
              >
                <span>Manage subscription</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {quotaEntries.map((q) => {
              const pct = q.limit > 0 ? Math.min(100, Math.round((q.used / q.limit) * 100)) : 0;
              const remaining = Math.max(0, q.limit - q.used);
              const barColor =
                pct >= 90
                  ? 'bg-gradient-to-r from-rose-500 to-red-600'
                  : pct >= 75
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                    : q.barGradient;
              const pctColor =
                pct >= 90 ? 'text-rose-700' : pct >= 75 ? 'text-amber-700' : 'text-slate-600';
              return (
                <div key={q.label} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${q.iconBg}`}>
                        {q.icon}
                      </span>
                      <span>{q.label}</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-700 tabular-nums">
                      {q.fmt(q.used)} / {q.fmt(q.limit)}
                    </span>
                  </div>
                  <div className={`h-2.5 w-full rounded-full overflow-hidden ${q.trackBg}`}>
                    <div
                      className={`h-full ${barColor} rounded-full transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-500">{q.fmt(remaining)} remaining</span>
                    <span className={`font-semibold ${pctColor}`}>{pct}% used</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Dynamic Colourful Charts Grid (rendered strictly for entitled modules with real DB data) */}
      {hasCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {data.charts.projectPipeline && (
            <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs hover:shadow-sm transition-shadow">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-100 to-blue-100 text-sky-600 flex items-center justify-center shrink-0">
                    <SunMedium className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">Project Stage Pipeline</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Live count of solar installations by execution phase</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-bold text-sky-700 tabular-nums leading-none">{projectChartTotal}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">total</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={projectChartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#F0F9FF' }} content={<DashboardChartTooltip />} />
                    <Bar dataKey="count" name="Projects" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {projectChartData.map((entry, idx) => (
                        <Cell key={`proj-${entry.stage}-${idx}`} fill={entry.__fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {data.charts.leadFunnel && (
            <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs hover:shadow-sm transition-shadow">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-100 to-amber-100 text-orange-600 flex items-center justify-center shrink-0">
                    <Target className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">CRM Lead Funnel</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Active and converted prospects by stage</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-bold text-orange-600 tabular-nums leading-none">{leadChartTotal}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">leads</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={leadChartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#FFF7ED' }} content={<DashboardChartTooltip />} />
                    <Bar dataKey="count" name="Leads" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {leadChartData.map((entry, idx) => (
                        <Cell key={`lead-${entry.stage}-${idx}`} fill={entry.__fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {data.charts.cashFlow && (
            <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs hover:shadow-sm transition-shadow">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-100 to-teal-100 text-emerald-600 flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">Collections vs Expenses (6 Months)</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Realized customer receipts compared with recorded outflows</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                    <span className="tabular-nums font-medium">{formatCompactInr(totalChartCollected)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                    <span className="tabular-nums font-medium">{formatCompactInr(totalChartExpenses)}</span>
                  </span>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cashFlowChartData} margin={{ top: 8, right: 8, left: -4, bottom: 4 }}>
                    <defs>
                      <linearGradient id="solarIncomeBar" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" />
                        <stop offset="100%" stopColor="#059669" />
                      </linearGradient>
                      <linearGradient id="solarExpenseBar" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FB7185" />
                        <stop offset="100%" stopColor="#E11D48" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={formatCompactInr} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: '#F0FDF4' }}
                      content={<DashboardChartTooltip valueFormatter={formatInr} showNetDelta />}
                    />
                    <Bar dataKey="income" name="Collected" fill="url(#solarIncomeBar)" radius={[6, 6, 0, 0]} maxBarSize={32} />
                    <Bar dataKey="expense" name="Expenses" fill="url(#solarExpenseBar)" radius={[6, 6, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {data.charts.attendanceSummary && (
            <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs hover:shadow-sm transition-shadow">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-100 to-cyan-100 text-blue-600 flex items-center justify-center shrink-0">
                    <CalendarCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900">Monthly Attendance Distribution</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Recorded check-in statuses for the current month</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-bold text-blue-700 tabular-nums leading-none">{attendanceChartTotal}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">entries</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attendanceChartData} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#EFF6FF' }} content={<DashboardChartTooltip />} />
                    <Bar dataKey="count" name="Entries" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {attendanceChartData.map((entry, idx) => (
                        <Cell key={`att-${entry.status}-${idx}`} fill={entry.__fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Operational Split: Alerts + Pending Tasks + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Operational Alerts */}
        <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-100 to-amber-100 text-rose-600 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Operational Alerts</h2>
            </div>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {data.alerts.length} {data.alerts.length === 1 ? 'alert' : 'alerts'}
            </span>
          </div>

          {data.alerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2.5">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-slate-800">All clear</p>
              <p className="text-xs text-slate-500 mt-0.5">All monitored operations are running smoothly.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.alerts.map((alert) => {
                const sev =
                  alert.severity === 'critical'
                    ? { bg: 'bg-rose-100 text-rose-600', icon: <TrendingDown className="w-3.5 h-3.5" />, label: 'text-rose-700' }
                    : alert.severity === 'warning'
                      ? { bg: 'bg-amber-100 text-amber-700', icon: <AlertTriangle className="w-3.5 h-3.5" />, label: 'text-amber-700' }
                      : { bg: 'bg-sky-100 text-sky-600', icon: <Info className="w-3.5 h-3.5" />, label: 'text-sky-700' };
                return (
                  <li key={alert.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-3">
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${sev.bg}`}>
                        {sev.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 leading-snug">{alert.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{alert.detail}</p>
                        {alert.actionView && (
                          <button
                            type="button"
                            onClick={() => navigateTarget(alert.actionView!)}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold mt-1.5 cursor-pointer hover:underline ${sev.label}`}
                          >
                            <span>Open module</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Pending Tasks */}
        <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-100 to-yellow-100 text-amber-700 flex items-center justify-center shrink-0">
                <ListChecks className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Pending Tasks</h2>
            </div>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {data.pendingTasks.length} {data.pendingTasks.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {data.pendingTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mb-2.5">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-slate-800">Nothing pending</p>
              <p className="text-xs text-slate-500 mt-0.5">No pending action items right now.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.pendingTasks.map((task) => {
                const vis = getModuleVisual(task.module);
                return (
                  <li key={task.id} className="py-2.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => task.actionView && navigateTarget(task.actionView)}
                      className="w-full text-left group flex items-center gap-3 p-1.5 -mx-1.5 rounded-xl hover:bg-amber-50/60 transition-colors cursor-pointer"
                    >
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${vis.tile}`}>
                        {vis.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 group-hover:text-orange-700 truncate">
                          {task.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {task.module} · {task.meta} · {task.status}
                        </p>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent Activities */}
        <section className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-100 to-emerald-100 text-sky-700 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Recent Activity</h2>
            </div>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {data.recentActivities.length} {data.recentActivities.length === 1 ? 'update' : 'updates'}
            </span>
          </div>

          {data.recentActivities.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-2.5">
                <Activity className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-slate-800">Quiet for now</p>
              <p className="text-xs text-slate-500 mt-0.5">No recent activity recorded.</p>
            </div>
          ) : (
            <ul className="relative space-y-4">
              {data.recentActivities.length > 1 && (
                <span
                  aria-hidden="true"
                  className="absolute left-[11px] top-3 bottom-3 w-px bg-slate-200"
                />
              )}
              {data.recentActivities.map((act, idx) => {
                const vis = getActivityVisual(act.type);
                return (
                  <li key={act.id || idx} className="relative flex items-start gap-3">
                    <span className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 shadow-2xs ${vis.dotBg}`}>
                      {vis.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">{act.title}</p>
                      {act.message && (
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">{act.message}</p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-1">
                        <span className={`font-medium ${vis.typeText}`}>{act.type}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{formatShortDate(act.createdAt)}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
