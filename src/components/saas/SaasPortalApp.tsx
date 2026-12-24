import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Layers,
  Bell,
  ShieldAlert,
  LifeBuoy,
  Plus,
  Search,
  RefreshCw,
  LogOut,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  PauseCircle,
  PlayCircle,
  Ban,
  Edit3,
  Trash2,
  X,
  Users,
  HardDrive,
  FileText,
  Sparkles,
  Eye,
  Clock,
  ArrowUpRight,
  Check,
  Download,
  Upload,
  Copy,
  Share2,
  Lock,
  Unlock,
  Link2,
  Inbox,
  Mail
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { PLATFORM_BRAND_NAME, PLATFORM_LOGO_HEIGHT, PLATFORM_LOGO_URL, PLATFORM_LOGO_WIDTH } from '../../utils/platformBranding';
import { isValidTenantSlug, normalizeDomainHost, slugifyCompanyName } from '../../../shared/tenantSlugRules';
import {
  BillingCycle,
  CustomQuoteRecord,
  MODULE_LABELS,
  PaymentOrderRecord,
  SaasAuditLog,
  SaasDashboardSummary,
  SaasInvoice,
  SaasNotification,
  SaasOwner,
  SaasPayment,
  SaasSupportTicket,
  SubscriptionPlan,
  TenantRecord
} from './SaasTypes';
import {
  computeAnnualSaving,
  computeDurationPricing,
  computePricingBreakdown,
  formatBillingCycleLabel,
  formatDurationLabel,
  formatInrExact,
  MAX_ANNUAL_DURATION,
  MAX_MONTHLY_DURATION,
  resolvePlanBasePrice,
  SUBSCRIPTION_MIGRATION_POLICY
} from '../../../shared/pricingCatalog';
import { SaasInvoiceModal } from './SaasInvoiceModal';
import { ModuleAccessConfig } from './ModuleAccessConfig';
import { SaasEnquiriesTab } from './SaasEnquiriesTab';
import { SaasEmailSettingsTab } from './SaasEmailSettingsTab';
import {
  buildDynamicErpMenuCatalog,
  deriveDefaultMenuKeysFromModules,
  deriveEnabledModulesFromMenuKeys,
  ErpMenuCategoryDef,
  getAllMenuPermissionKeys
} from '../../../shared/erpMenuCatalog';

interface SaasPortalAppProps {
  owner: SaasOwner;
  mainDomain: string;
  onLogout: () => Promise<void>;
}

type SaasTab = 'OVERVIEW' | 'TENANTS' | 'PLANS' | 'BILLING' | 'ENQUIRIES' | 'OPERATIONS' | 'EMAIL_SETTINGS';

const ALL_MODULES = Object.keys(MODULE_LABELS);

const formatInr = (val: number, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    maximumFractionDigits: 0
  }).format(Number(val || 0));

const statusBadgeClass = (status: string) => {
  switch (status) {
    case 'ACTIVE':
    case 'APPROVED':
    case 'PAYMENT_VERIFIED':
    case 'VERIFIED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'TRIAL':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'PENDING_ADMIN_APPROVAL':
    case 'PENDING':
    case 'GRACE_PERIOD':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'REGISTERED':
    case 'PACKAGE_SELECTED':
    case 'PAYMENT_PENDING':
    case 'CREATED':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'EXPIRED':
    case 'SUSPENDED':
    case 'PAYMENT_FAILED':
    case 'FAILED':
    case 'REJECTED':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'CANCELLED':
    case 'DEACTIVATED':
      return 'bg-slate-200 text-slate-700 border-slate-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

const formatOnboardingLabel = (status?: string) =>
  String(status || 'APPROVED')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

const renewalStatusBadgeClass = (status?: string) => {
  switch (String(status || 'ACTIVE').toUpperCase()) {
    case 'ACTIVE':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'UPCOMING':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'DUE_SOON':
    case 'GRACE_PERIOD':
    case 'PENDING_APPROVAL':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'EXPIRED':
    case 'REJECTED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
};

export const SaasPortalApp: React.FC<SaasPortalAppProps> = ({ owner, mainDomain, onLogout }) => {
  const [activeTab, setActiveTab] = useState<SaasTab>('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [dashboard, setDashboard] = useState<SaasDashboardSummary | null>(null);
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [availableModules, setAvailableModules] = useState<string[]>(ALL_MODULES);
  const [menuCatalog, setMenuCatalog] = useState<ErpMenuCategoryDef[]>(() => buildDynamicErpMenuCatalog(ALL_MODULES));
  const [customQuotes, setCustomQuotes] = useState<CustomQuoteRecord[]>([]);
  const [invoices, setInvoices] = useState<SaasInvoice[]>([]);
  const [payments, setPayments] = useState<SaasPayment[]>([]);
  const [notifications, setNotifications] = useState<SaasNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<SaasAuditLog[]>([]);
  const [tickets, setTickets] = useState<SaasSupportTicket[]>([]);
  const [newEnquiriesCount, setNewEnquiriesCount] = useState(0);

  const [tenantSearch, setTenantSearch] = useState('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState<string>('ALL');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>('ALL');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<string>('ALL');
  const [auditTenantFilter, setAuditTenantFilter] = useState<string>('ALL');

  // Modals
  const [showCreateTenantModal, setShowCreateTenantModal] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantRecord | null>(null);
  const [subscriptionModalTenant, setSubscriptionModalTenant] = useState<TenantRecord | null>(null);
  const [detailTenantId, setDetailTenantId] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [planModalData, setPlanModalData] = useState<Partial<SubscriptionPlan> | null>(null);
  const [showCreateQuoteModal, setShowCreateQuoteModal] = useState(false);
  const [quoteBusyId, setQuoteBusyId] = useState<string | null>(null);
  const [viewingInvoice, setViewingInvoice] = useState<SaasInvoice | null>(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<SaasInvoice | null>(null);
  const [editingTicket, setEditingTicket] = useState<SaasSupportTicket | null>(null);
  const [rejectModalTenant, setRejectModalTenant] = useState<{ id: string; companyName: string; subdomain: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [copiedTenantId, setCopiedTenantId] = useState<string | null>(null);

  const cleanMainDomain = useMemo(
    () => normalizeDomainHost(mainDomain, 'cloud.klyiatechnology.com'),
    [mainDomain]
  );

  const notify = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4500);
  };

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [dashRes, tenantsList, plansRes, invList, pmtList, notifList, logList, ticketList, quoteList, enqRes] =
        await Promise.all([
          apiClient.getSaasDashboard(),
          apiClient.getSaasTenants(),
          apiClient.getSaasPlans(),
          apiClient.getSaasInvoices(),
          apiClient.getSaasPayments(),
          apiClient.getSaasNotifications(),
          apiClient.getSaasAuditLogs(undefined, 150),
          apiClient.getSaasSupportTickets(),
          apiClient.getSaasCustomQuotes().catch(() => []),
          apiClient.getSaasEnquiries({ limit: 1 }).catch(() => null)
        ]);
      setDashboard(dashRes.data);
      setTenants(tenantsList);
      setPlans(plansRes.plans);
      if (Array.isArray(plansRes.availableModules) && plansRes.availableModules.length > 0) {
        setAvailableModules(plansRes.availableModules);
      }
      if (Array.isArray(plansRes.menuCatalog) && plansRes.menuCatalog.length > 0) {
        setMenuCatalog(plansRes.menuCatalog as ErpMenuCategoryDef[]);
      } else {
        setMenuCatalog(buildDynamicErpMenuCatalog(plansRes.availableModules || ALL_MODULES));
      }
      setInvoices(invList);
      setPayments(pmtList);
      setNotifications(notifList);
      setAuditLogs(logList);
      setTickets(ticketList);
      setCustomQuotes(Array.isArray(quoteList) ? quoteList : []);
      if (enqRes?.counts) {
        setNewEnquiriesCount(Number(enqRes.counts.NEW || 0));
      }
    } catch (err: any) {
      notify(err.message || 'Failed to load SaaS Owner portal data.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openTenantDetail = async (tenantId: string) => {
    setDetailTenantId(tenantId);
    setDetailLoading(true);
    try {
      const d = await apiClient.getSaasTenantDetails(tenantId);
      setDetailData(d);
    } catch (err: any) {
      notify(err.message || 'Failed to load tenant details.', 'error');
      setDetailTenantId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownloadTenantBackup = async (tenantId: string, subdomain: string) => {
    setBackupBusy(true);
    try {
      const backup = await apiClient.exportSaasTenantBackup(tenantId);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `solarurja_${subdomain || tenantId}_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`Tenant backup exported (${backup.totalRecords || 0} records).`);
      await openTenantDetail(tenantId);
    } catch (err: any) {
      notify(err.message || 'Failed to export tenant backup.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreTenantBackup = async (tenantId: string, file: File) => {
    setBackupBusy(true);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const payload = parsed?.data?.format ? parsed.data : parsed;
      const res = await apiClient.restoreSaasTenantBackup(tenantId, payload);
      notify(`Backup restored cleanly (${res.totalRecords} records across ${res.restoredTables} collections).`);
      await openTenantDetail(tenantId);
      await loadAll(true);
    } catch (err: any) {
      notify(err.message || 'Failed to restore tenant backup.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const getCanonicalTenantUrl = (slug: string) => {
    const cleanSlug = encodeURIComponent(String(slug || '').trim().toLowerCase());
    return `https://${cleanMainDomain}/${cleanSlug}`;
  };

  const getTenantLaunchUrl = (subdomain: string) => {
    const cleanSlug = encodeURIComponent(String(subdomain || '').trim().toLowerCase());
    if (typeof window === 'undefined') return `https://${cleanMainDomain}/${cleanSlug}`;
    const host = window.location.hostname.toLowerCase();
    if (host === cleanMainDomain || host === `www.${cleanMainDomain}`) {
      return `https://${cleanMainDomain}/${cleanSlug}`;
    }
    return `${window.location.origin}/${cleanSlug}`;
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyTenantUrl = async (tenantId: string, slug: string) => {
    const url = getCanonicalTenantUrl(slug);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedTenantId(tenantId);
      setTimeout(() => setCopiedTenantId((prev) => (prev === tenantId ? null : prev)), 2200);
      notify(`Copied URL: ${url}`);
    } else {
      notify(`Tenant URL: ${url}`, 'info');
    }
  };

  const handleShareTenantUrl = async (tenant: TenantRecord) => {
    const url = getCanonicalTenantUrl(tenant.subdomain);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${tenant.companyName} — Solar Urja ERP`,
          text: `Open ${tenant.companyName} ERP Workspace:`,
          url
        });
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }
    await handleCopyTenantUrl(tenant.id, tenant.subdomain);
  };

  const handleRunExpiryScan = async () => {
    try {
      const res = await apiClient.scanSaasExpiryNotifications();
      notify(
        `Expiry scan complete: ${res.expiringSoon} expiring soon, ${res.expired} expired/grace, ${res.notificationsCreated} alerts generated.`,
        'info'
      );
      await loadAll(true);
    } catch (err: any) {
      notify(err.message || 'Failed to run expiry scan.', 'error');
    }
  };

  const handleStatusChange = async (tenant: TenantRecord, status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED') => {
    let reason = '';
    if (status === 'SUSPENDED' || status === 'DEACTIVATED') {
      const promptRes = window.prompt(
        `Enter reason to set ${tenant.companyName} (${tenant.subdomain}) to ${status}. Tenant records are strictly preserved:`,
        status === 'SUSPENDED' ? 'Pending subscription renewal' : 'Workspace deactivated by SaaS administrator'
      );
      if (promptRes === null) return;
      reason = promptRes;
    }
    try {
      await apiClient.updateSaasTenantStatus(tenant.id, status, reason);
      notify(`${tenant.companyName} is now ${status}.`);
      await loadAll(true);
    } catch (err: any) {
      notify(err.message || 'Failed to update tenant status.', 'error');
    }
  };

  const handleCancelSubscription = async (tenant: TenantRecord) => {
    const reason = window.prompt(
      `Cancel subscription for ${tenant.companyName}? Client ERP data will be preserved cleanly.`,
      'Cancelled per client request'
    );
    if (reason === null) return;
    try {
      await apiClient.cancelSaasTenantSubscription(tenant.id, reason);
      notify(`Subscription cancelled for ${tenant.companyName}.`);
      await loadAll(true);
    } catch (err: any) {
      notify(err.message || 'Failed to cancel subscription.', 'error');
    }
  };

  const handleApproveOrganization = async (tenant: { id: string; companyName: string }) => {
    setActionBusyId(tenant.id);
    try {
      const res = await apiClient.approveSaasTenant(tenant.id);
      const emailNote =
        res.emailResult?.sent === true
          ? ' Approval email sent.'
          : res.emailResult?.skipped
          ? ' (Email notification skipped: SMTP not configured.)'
          : '';
      notify(`${tenant.companyName} approved and workspace activated.${emailNote}`);
      await loadAll(true);
      if (detailTenantId === tenant.id) {
        await openTenantDetail(tenant.id);
      }
    } catch (err: any) {
      notify(err.message || 'Failed to approve organization.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalTenant) return;
    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      notify('Please provide a rejection reason of at least 5 characters.', 'error');
      return;
    }
    setActionBusyId(rejectModalTenant.id);
    try {
      const res = await apiClient.rejectSaasTenant(rejectModalTenant.id, trimmed);
      const emailNote =
        res.emailResult?.sent === true
          ? ' Rejection email sent.'
          : res.emailResult?.skipped
          ? ' (Email notification skipped: SMTP not configured.)'
          : '';
      notify(`${rejectModalTenant.companyName} has been rejected.${emailNote}`);
      const targetId = rejectModalTenant.id;
      setRejectModalTenant(null);
      setRejectReason('');
      await loadAll(true);
      if (detailTenantId === targetId) {
        await openTenantDetail(targetId);
      }
    } catch (err: any) {
      notify(err.message || 'Failed to reject organization.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const filteredTenants = useMemo(() => {
    return tenants.filter((t) => {
      const q = tenantSearch.trim().toLowerCase();
      const matchesQ =
        !q ||
        t.companyName.toLowerCase().includes(q) ||
        t.subdomain.toLowerCase().includes(q) ||
        t.ownerEmail.toLowerCase().includes(q) ||
        t.tenantCode.toLowerCase().includes(q);
      const matchesStatus =
        tenantStatusFilter === 'ALL' ||
        t.subscription.effectiveStatus === tenantStatusFilter ||
        t.status === tenantStatusFilter ||
        (t.onboardingStatus || 'APPROVED') === tenantStatusFilter;
      return matchesQ && matchesStatus;
    });
  }, [tenants, tenantSearch, tenantStatusFilter]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => invoiceStatusFilter === 'ALL' || inv.status === invoiceStatusFilter);
  }, [invoices, invoiceStatusFilter]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((tk) => ticketStatusFilter === 'ALL' || tk.status === ticketStatusFilter);
  }, [tickets, ticketStatusFilter]);

  const filteredLogs = useMemo(() => {
    return auditLogs.filter((l) => auditTenantFilter === 'ALL' || l.tenantId === auditTenantFilter);
  }, [auditLogs, auditTenantFilter]);

  const unreadAlertsCount = notifications.filter((n) => !n.isRead).length;
  const openTicketsCount = tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length;
  const pendingApprovalCount = useMemo(
    () =>
      tenants.filter((t) =>
        ['PENDING_ADMIN_APPROVAL', 'PAYMENT_VERIFIED'].includes(String(t.onboardingStatus || 'APPROVED'))
      ).length,
    [tenants]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-[#0C1931] text-white border-b border-white/10 px-3 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4 print:hidden">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="bg-white rounded-xl px-2.5 sm:px-3 py-1.5 shadow-sm shrink-0 flex items-center">
            <img
              src={PLATFORM_LOGO_URL}
              alt={PLATFORM_BRAND_NAME}
              width={PLATFORM_LOGO_WIDTH}
              height={PLATFORM_LOGO_HEIGHT}
              loading="eager"
              decoding="async"
              className="h-6 sm:h-7 w-auto max-w-[138px] sm:max-w-[190px] object-contain block"
            />
          </div>
          <div className="min-w-0 hidden sm:block">
            <div className="flex items-center gap-2">
              <h1 className="sr-only">{PLATFORM_BRAND_NAME} Super Admin Dashboard</h1>
              <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold uppercase whitespace-nowrap">
                Owner Control Plane
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">
              Main Domain: {mainDomain} • Multi-Tenant Subscription Engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunExpiryScan}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            <span>Run Expiry Scan</span>
          </button>

          <button
            type="button"
            onClick={() => loadAll()}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Refresh SaaS data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs">
            <div className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 font-black flex items-center justify-center text-[11px]">
              {owner.name.charAt(0).toUpperCase()}
            </div>
            <div className="leading-tight">
              <p className="font-bold text-white text-[11px]">{owner.name}</p>
              <p className="text-[10px] text-slate-400">{owner.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-bold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="bg-white border-b border-slate-200 px-4 sm:px-6 overflow-x-auto no-scrollbar print:hidden">
        <div className="flex items-center gap-1 max-w-7xl mx-auto">
          {(
            [
              { id: 'OVERVIEW', label: 'Dashboard Overview', icon: LayoutDashboard },
              {
                id: 'TENANTS',
                label:
                  pendingApprovalCount > 0
                    ? `Tenants & Approvals (${pendingApprovalCount} pending)`
                    : `Tenants & URLs (${tenants.length})`,
                icon: Building2
              },
              { id: 'PLANS', label: `Plans (${plans.length})`, icon: Layers },
              { id: 'BILLING', label: `Billing & Invoices (${invoices.length})`, icon: CreditCard },
              {
                id: 'ENQUIRIES',
                label: newEnquiriesCount > 0 ? `Enquiries (${newEnquiriesCount} new)` : 'Enquiries',
                icon: Inbox
              },
              {
                id: 'OPERATIONS',
                label: `Alerts, Audit & Support (${unreadAlertsCount + openTicketsCount})`,
                icon: LifeBuoy
              },
              { id: 'EMAIL_SETTINGS', label: 'Email Settings', icon: Mail }
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-3.5 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-amber-500 text-amber-700 bg-amber-50/40'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 text-xs font-semibold print:hidden">
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 print:hidden">
        {loading && !dashboard ? (
          <div className="py-24 flex flex-col items-center justify-center text-slate-500 gap-3">
            <div className="w-8 h-8 border-3 border-amber-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold">Loading SaaS Platform Telemetry...</p>
          </div>
        ) : (
          <>
            {/* TAB 1: OVERVIEW */}
            {activeTab === 'OVERVIEW' && dashboard && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black text-slate-900 tracking-tight">SaaS Executive Overview</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Real-time tenant subscriptions, MRR, receivables, and renewal health across all client subdomains.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('TENANTS');
                      setShowCreateTenantModal(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm cursor-pointer self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Provision New Tenant</span>
                  </button>
                </div>

                {/* Pending Organization Approvals Banner */}
                {(dashboard.metrics.pendingApprovalTenants || pendingApprovalCount) > 0 && (
                  <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                        <ShieldAlert className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-black text-amber-950">
                          {dashboard.metrics.pendingApprovalTenants || pendingApprovalCount} Organization
                          {(dashboard.metrics.pendingApprovalTenants || pendingApprovalCount) === 1 ? '' : 's'} Awaiting Super Admin Approval
                        </p>
                        <p className="text-xs text-amber-800 mt-0.5">
                          Review verified payment details, organization metadata, and approve or reject workspace activation.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTenantStatusFilter('PENDING_ADMIN_APPROVAL');
                        setActiveTab('TENANTS');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      <span>Review Queue</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* KPI Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Total Client Tenants</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{dashboard.metrics.totalTenants}</p>
                    <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                      {dashboard.metrics.activeTenants} Active • {dashboard.metrics.trialTenants} Trial
                      {(dashboard.metrics.pendingApprovalTenants || 0) > 0
                        ? ` • ${dashboard.metrics.pendingApprovalTenants} Pending`
                        : ''}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Collected Revenue</p>
                    <p className="text-2xl font-black text-emerald-700 mt-1">
                      {formatInr(dashboard.metrics.totalCollectedRevenue)}
                    </p>
                    <p className="text-[11px] text-slate-500 font-medium mt-1">
                      Est. MRR: <span className="font-bold text-slate-800">{formatInr(dashboard.metrics.estimatedMrr)}</span>
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Pending Receivables</p>
                    <p className="text-2xl font-black text-amber-700 mt-1">
                      {formatInr(dashboard.metrics.pendingReceivables)}
                    </p>
                    <p className="text-[11px] text-slate-500 font-medium mt-1">
                      {dashboard.metrics.gracePeriodTenants} Grace • {dashboard.metrics.inactiveTenants} Suspended/Expired
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Alerts & Support</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{dashboard.metrics.openSupportTickets}</p>
                    <p className="text-[11px] text-slate-500 font-medium mt-1">
                      Open Tickets • {dashboard.metrics.unreadNotifications} Unread Alerts
                    </p>
                  </div>
                </div>

                {/* Upcoming Renewals & Recent Invoices */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-amber-500" />
                        <span>Upcoming & Recent Renewals</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('TENANTS')}
                        className="text-xs font-bold text-amber-700 hover:underline cursor-pointer"
                      >
                        Manage Tenants
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {dashboard.upcomingRenewals.length === 0 ? (
                        <p className="p-6 text-xs text-slate-400 text-center">No tenants expiring within 15 days.</p>
                      ) : (
                        dashboard.upcomingRenewals.map((t) => (
                          <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{t.companyName}</p>
                              <p className="text-[11px] text-slate-500 font-mono truncate">
                                {cleanMainDomain}/{t.subdomain} • {t.subscription.planName}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                  t.subscription.effectiveStatus
                                )}`}
                              >
                                {t.subscription.effectiveStatus}
                              </span>
                              <p className="text-[10px] text-slate-500 mt-1">
                                {t.subscription.daysUntilExpiry >= 0
                                  ? `${t.subscription.daysUntilExpiry}d left`
                                  : `Expired ${Math.abs(t.subscription.daysUntilExpiry)}d ago`}
                              </p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-emerald-600" />
                        <span>Recent SaaS Invoices</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('BILLING')}
                        className="text-xs font-bold text-amber-700 hover:underline cursor-pointer"
                      >
                        View All Billing
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {dashboard.recentInvoices.length === 0 ? (
                        <p className="p-6 text-xs text-slate-400 text-center">No subscription invoices yet.</p>
                      ) : (
                        dashboard.recentInvoices.map((inv) => (
                          <div key={inv.id} className="px-5 py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {inv.invoiceNumber} — {inv.companyName || inv.tenantId}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {inv.planName} • Issued {inv.issuedAt.slice(0, 10)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-black text-slate-900">
                                {formatInr(inv.totalAmount, inv.currency)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setViewingInvoice(inv)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                title="View / Print Invoice"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: TENANTS & SUBDOMAINS */}
            {activeTab === 'TENANTS' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-1 flex-wrap items-center gap-3">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                      <input
                        type="text"
                        value={tenantSearch}
                        onChange={(e) => setTenantSearch(e.target.value)}
                        placeholder="Search company, subdomain, tenant code, email..."
                        className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                      />
                    </div>
                    <select
                      value={tenantStatusFilter}
                      onChange={(e) => setTenantStatusFilter(e.target.value)}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="PENDING_ADMIN_APPROVAL">Pending Admin Approval</option>
                      <option value="PAYMENT_VERIFIED">Payment Verified</option>
                      <option value="REGISTERED">Registered (No Plan)</option>
                      <option value="PACKAGE_SELECTED">Package Selected</option>
                      <option value="PAYMENT_PENDING">Payment Pending</option>
                      <option value="PAYMENT_FAILED">Payment Failed</option>
                      <option value="REJECTED">Rejected</option>
                      <option value="ACTIVE">Active</option>
                      <option value="TRIAL">Trial</option>
                      <option value="GRACE_PERIOD">Grace Period</option>
                      <option value="SUSPENDED">Suspended</option>
                      <option value="EXPIRED">Expired</option>
                      <option value="DEACTIVATED">Deactivated</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateTenantModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-xs cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Provision Tenant</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  {filteredTenants.map((tenant) => {
                    const sub = tenant.subscription;
                    const userPct = Math.min(100, Math.round((tenant.usage.usersCount / Math.max(1, sub.limits.maxUsers)) * 100));
                    const storagePct = Math.min(100, Math.round((tenant.usage.storageUsedMb / Math.max(1, sub.limits.maxStorageMb)) * 100));
                    const onboardingStatus = tenant.onboardingStatus || 'APPROVED';
                    const isApproved = onboardingStatus === 'APPROVED';
                    const isPendingApproval =
                      onboardingStatus === 'PENDING_ADMIN_APPROVAL' || onboardingStatus === 'PAYMENT_VERIFIED';
                    const isPaymentVerified = Boolean(tenant.paymentVerified);
                    return (
                      <div
                        key={tenant.id}
                        className={`bg-white rounded-2xl p-5 border shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                          isPendingApproval ? 'border-amber-300 ring-1 ring-amber-200/70' : 'border-slate-200/80'
                        }`}
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {tenant.tenantCode}
                            </span>
                            <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                              {tenant.companyName}
                            </h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                sub.effectiveStatus
                              )}`}
                            >
                              {sub.effectiveStatus}
                            </span>
                            {!isApproved && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isPaymentVerified
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {isPaymentVerified ? (
                                  <>
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Payment Verified</span>
                                  </>
                                ) : (
                                  <>
                                    <Clock className="w-3 h-3" />
                                    <span>Unpaid</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                          {onboardingStatus === 'REJECTED' && tenant.rejectionReason && (
                            <p className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1 inline-block">
                              Rejected: {tenant.rejectionReason}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
                            <div className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1">
                              <Link2 className="w-3 h-3 text-amber-700 shrink-0" />
                              <a
                                href={getTenantLaunchUrl(tenant.subdomain)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono font-bold text-amber-800 hover:underline"
                              >
                                <span>{cleanMainDomain}/{tenant.subdomain}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() => void handleCopyTenantUrl(tenant.id, tenant.subdomain)}
                                className="p-1 rounded hover:bg-amber-200/60 text-amber-800 cursor-pointer"
                                title={`Copy ${getCanonicalTenantUrl(tenant.subdomain)}`}
                              >
                                {copiedTenantId === tenant.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleShareTenantUrl(tenant)}
                                className="p-1 rounded hover:bg-amber-200/60 text-amber-800 cursor-pointer"
                                title="Share tenant workspace URL"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <span>Owner: {tenant.ownerName} ({tenant.ownerEmail})</span>
                          </div>

                          {/* Subscription, Billing Cycle, Payment & Renewal Summary */}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2 text-[11px] text-slate-600">
                            <span>
                              Plan: <strong className="text-slate-900">{sub.planName}</strong>
                            </span>
                            <span>
                              Cycle:{' '}
                              <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-800 font-bold text-[10px]">
                                {formatBillingCycleLabel(sub.billingCycle || tenant.selectedBillingCycle || 'MONTHLY')}
                              </span>
                            </span>
                            <span>
                              Duration:{' '}
                              <strong className="text-slate-900">
                                {sub.durationLabel || formatDurationLabel(tenant.selectedDurationCount || 1, tenant.selectedDurationUnit || sub.billingCycle || 'MONTHLY')}
                              </strong>
                            </span>
                            <span>
                              Amount:{' '}
                              <strong className="text-slate-900">
                                {tenant.lastPaymentAmount !== null && tenant.lastPaymentAmount !== undefined
                                  ? formatInrExact(tenant.lastPaymentAmount)
                                  : '—'}
                              </strong>
                              {tenant.lastPaymentStatus ? (
                                <span className="ml-1 text-[10px] font-semibold text-slate-500">
                                  ({tenant.lastPaymentStatus})
                                </span>
                              ) : null}
                            </span>
                            <span>
                              Start:{' '}
                              <strong className="font-mono text-slate-800">
                                {tenant.subscriptionStartDate ? tenant.subscriptionStartDate.slice(0, 10) : '—'}
                              </strong>
                            </span>
                            <span>
                              Expiry:{' '}
                              <strong className="font-mono text-slate-800">
                                {tenant.subscriptionEndDate ? tenant.subscriptionEndDate.slice(0, 10) : '—'}
                              </strong>
                              {typeof sub.daysUntilExpiry === 'number' && (
                                <span className="ml-1 text-[10px] font-semibold text-slate-500">
                                  ({sub.daysUntilExpiry >= 0 ? `${sub.daysUntilExpiry}d left` : `expired ${Math.abs(sub.daysUntilExpiry)}d ago`})
                                </span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              Renewal:{' '}
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${renewalStatusBadgeClass(
                                  sub.renewalStatus
                                )}`}
                              >
                                {formatOnboardingLabel(sub.renewalStatus || sub.effectiveStatus)}
                              </span>
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 max-w-4xl">
                            <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                <span className="flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5 text-indigo-500" /> Users
                                </span>
                                <span>
                                  {tenant.usage.usersCount} / {sub.limits.maxUsers}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${userPct}%` }} />
                              </div>
                            </div>
                            <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                <span className="flex items-center gap-1">
                                  <HardDrive className="w-3.5 h-3.5 text-amber-500" /> Storage
                                </span>
                                <span>
                                  {tenant.usage.storageUsedMb.toFixed(1)} / {sub.limits.maxStorageMb} MB
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div className="h-full bg-amber-500 rounded-full" style={{ width: `${storagePct}%` }} />
                              </div>
                            </div>
                            <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                <span>Active Projects</span>
                                <span className="font-bold text-slate-900">
                                  {tenant.usage.activeProjectsCount ?? tenant.usage.projectsCount} / {sub.limits.maxActiveProjects ?? '—'}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.round(((tenant.usage.activeProjectsCount ?? tenant.usage.projectsCount) / Math.max(1, sub.limits.maxActiveProjects || 25)) * 100))}%`
                                  }}
                                />
                              </div>
                            </div>
                            <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                <span>Leads</span>
                                <span className="font-bold text-slate-900">
                                  {tenant.usage.leadsCount ?? 0} / {sub.limits.maxLeads ?? '—'}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-sky-500 rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.round(((tenant.usage.leadsCount ?? 0) / Math.max(1, sub.limits.maxLeads || 500)) * 100))}%`
                                  }}
                                />
                              </div>
                            </div>
                            <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                <span>Warehouses</span>
                                <span className="font-bold text-slate-900">
                                  {tenant.usage.warehousesCount ?? 0} / {sub.limits.maxWarehouses ?? 1}
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    (tenant.usage.warehousesCount ?? 0) >= (sub.limits.maxWarehouses ?? 1)
                                      ? 'bg-rose-500'
                                      : 'bg-teal-500'
                                  }`}
                                  style={{
                                    width: `${Math.min(100, Math.round(((tenant.usage.warehousesCount ?? 0) / Math.max(1, sub.limits.maxWarehouses || 1)) * 100))}%`
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isPendingApproval && (
                            <>
                              <button
                                type="button"
                                disabled={actionBusyId === tenant.id}
                                onClick={() => void handleApproveOrganization(tenant)}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{actionBusyId === tenant.id ? 'Working...' : 'Approve'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === tenant.id}
                                onClick={() => {
                                  setRejectModalTenant({
                                    id: tenant.id,
                                    companyName: tenant.companyName,
                                    subdomain: tenant.subdomain
                                  });
                                  setRejectReason('');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                          {isApproved && (
                            <a
                              href={getTenantLaunchUrl(tenant.subdomain)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                              <span>Open ERP</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openTenantDetail(tenant.id)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect</span>
                          </button>
                          {isApproved && (
                            <button
                              type="button"
                              onClick={() => setSubscriptionModalTenant(tenant)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Plan / Renew</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingTenant(tenant)}
                            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            title="Edit Tenant Profile"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isApproved &&
                            (tenant.status === 'ACTIVE' ? (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(tenant, 'SUSPENDED')}
                                className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                                title="Suspend Tenant Access"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(tenant, 'ACTIVE')}
                                className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 cursor-pointer"
                                title="Reactivate Tenant Access"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                              </button>
                            ))}
                          {isApproved && (
                            <button
                              type="button"
                              onClick={() => handleCancelSubscription(tenant)}
                              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-700 cursor-pointer"
                              title="Cancel Subscription"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: SUBSCRIPTION PLANS & CUSTOM QUOTATIONS */}
            {activeTab === 'PLANS' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-slate-900">SaaS Subscription Plans & Quotations</h2>
                    <p className="text-xs text-slate-500">
                      Authoritative v2_2026 package catalog, Monthly/Yearly savings, GST pricing, and Custom Enterprise quotations.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateQuoteModal(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Create Custom Quote</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlanModalData({
                          name: '',
                          code: '',
                          description: '',
                          targetCustomer: '',
                          billingCycle: 'CUSTOM',
                          durationDays: 365,
                          price: 0,
                          monthlyPrice: null,
                          yearlyPrice: null,
                          annualSaving: null,
                          currency: 'INR',
                          maxUsers: 25,
                          maxStorageMb: 15360,
                          maxActiveProjects: 500,
                          maxLeads: 10000,
                          maxWarehouses: 3,
                          maxBranches: 2,
                          gracePeriodDays: 10,
                          enabledModules: [...ALL_MODULES],
                          enabledMenuPermissions: getAllMenuPermissionKeys(availableModules),
                          restrictions: [],
                          isActive: true,
                          isCustom: true
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Custom Plan</span>
                    </button>
                  </div>
                </div>

                {/* Migration Policy Notice */}
                <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p>
                    <strong className="font-bold">Migration Policy:</strong> {SUBSCRIPTION_MIGRATION_POLICY}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {plans.map((plan) => {
                    const isCustomPlan = Boolean(plan.isCustom || plan.billingCycle === 'CUSTOM');
                    const monthly = plan.monthlyPrice ?? (!isCustomPlan ? plan.price : null);
                    const yearly = plan.yearlyPrice ?? null;
                    const saving =
                      plan.annualSaving ??
                      (monthly && yearly ? computeAnnualSaving(monthly, yearly) : 0);
                    return (
                      <div
                        key={plan.id}
                        className={`bg-white rounded-2xl p-5 border shadow-2xs flex flex-col justify-between space-y-4 ${
                          plan.isActive ? 'border-slate-200/80' : 'border-slate-200 bg-slate-50/70 opacity-85'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                                    plan.isActive
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-200 text-slate-600 border-slate-300'
                                  }`}
                                >
                                  {plan.isActive ? 'Active' : 'Legacy (Inactive)'}
                                </span>
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                  {isCustomPlan ? 'QUOTE ONLY' : plan.billingCycle}
                                </span>
                              </div>
                              <h3 className="text-base font-black text-slate-900 mt-1.5">{plan.name}</h3>
                              <p className="text-[11px] font-mono text-slate-400">{plan.code}</p>
                            </div>
                            <div className="text-right shrink-0">
                              {isCustomPlan ? (
                                <>
                                  <p className="text-base font-black text-slate-950">Custom</p>
                                  <p className="text-[10px] text-amber-700 font-semibold">Quotation Required</p>
                                </>
                              ) : yearly !== null && monthly !== null ? (
                                <>
                                  <p className="text-lg font-black text-slate-950">{formatInr(monthly, plan.currency)}<span className="text-[11px] font-semibold text-slate-500">/mo</span></p>
                                  <p className="text-[11px] font-bold text-slate-700">{formatInr(yearly, plan.currency)}/yr</p>
                                  {saving > 0 && (
                                    <p className="text-[10px] font-bold text-emerald-700">Save {formatInr(saving, plan.currency)}/yr</p>
                                  )}
                                </>
                              ) : (
                                <>
                                  <p className="text-xl font-black text-slate-950">{formatInr(plan.price, plan.currency)}</p>
                                  <p className="text-[11px] text-slate-500">{plan.durationDays} days</p>
                                </>
                              )}
                            </div>
                          </div>

                          {plan.targetCustomer && (
                            <p className="text-[11px] font-semibold text-indigo-700 bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1">
                              {plan.targetCustomer}
                            </p>
                          )}

                          <p className="text-xs text-slate-600">{plan.description}</p>

                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2.5 border border-slate-100 text-[11px]">
                            <div>
                              <p className="text-slate-400 font-semibold">Users</p>
                              <p className="font-black text-slate-900">{plan.maxUsers}</p>
                            </div>
                            <div>
                              <p className="text-slate-400 font-semibold">Storage</p>
                              <p className="font-black text-slate-900">{(plan.maxStorageMb / 1024).toFixed(0)} GB</p>
                            </div>
                            <div>
                              <p className="text-slate-400 font-semibold">Grace</p>
                              <p className="font-black text-slate-900">{plan.gracePeriodDays}d</p>
                            </div>
                            <div>
                              <p className="text-slate-400 font-semibold">Active Projects</p>
                              <p className="font-black text-slate-900">{(plan.maxActiveProjects ?? 25).toLocaleString('en-IN')}</p>
                            </div>
                            <div>
                              <p className="text-slate-400 font-semibold">Leads</p>
                              <p className="font-black text-slate-900">{(plan.maxLeads ?? 500).toLocaleString('en-IN')}</p>
                            </div>
                            <div>
                              <p className="text-slate-400 font-semibold">Warehouses</p>
                              <p className="font-black text-slate-900">{(plan.maxWarehouses ?? 1).toLocaleString('en-IN')}</p>
                            </div>
                            <div>
                              <p className="text-slate-400 font-semibold">Branches*</p>
                              <p className="font-black text-slate-900">{plan.maxBranches ? `≤ ${plan.maxBranches}` : '—'}</p>
                            </div>
                          </div>

                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                              Enabled Access ({plan.enabledModules.length} Modules ·{' '}
                              {Array.isArray(plan.enabledMenuPermissions)
                                ? plan.enabledMenuPermissions.length
                                : deriveDefaultMenuKeysFromModules(plan.enabledModules, availableModules).length}{' '}
                              Submenus)
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {plan.enabledModules.map((mod) => (
                                <span
                                  key={mod}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                                >
                                  {mod}
                                </span>
                              ))}
                            </div>
                          </div>

                          {Array.isArray(plan.restrictions) && plan.restrictions.length > 0 && (
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500 mb-1">
                                Restrictions
                              </p>
                              <ul className="space-y-0.5 text-[10px] text-slate-600">
                                {plan.restrictions.map((r, i) => (
                                  <li key={i}>• {r}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setPlanModalData(plan)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`Delete plan "${plan.name}"?`)) return;
                              try {
                                await apiClient.deleteSaasPlan(plan.id);
                                notify(`Plan "${plan.name}" deleted.`);
                                await loadAll(true);
                              } catch (err: any) {
                                notify(err.message || 'Cannot delete assigned plan.', 'error');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Custom Enterprise Quotations Panel */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">Custom Enterprise Quotations</h3>
                      <p className="text-xs text-slate-500">
                        Organizations can check out on Custom Enterprise only after a Super Admin approves a quotation with an agreed price.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateQuoteModal(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Quote</span>
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4">Quote #</th>
                          <th className="py-3 px-4">Organization</th>
                          <th className="py-3 px-4">Term</th>
                          <th className="py-3 px-4 text-right">Agreed Price</th>
                          <th className="py-3 px-4 text-right">GST</th>
                          <th className="py-3 px-4 text-right">Total Payable</th>
                          <th className="py-3 px-4">Valid Until</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customQuotes.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-6 text-center text-slate-400">
                              No Custom Enterprise quotations created yet.
                            </td>
                          </tr>
                        ) : (
                          customQuotes.map((q) => (
                            <tr key={q.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-mono font-bold text-slate-900">{q.quoteNumber}</td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-slate-800">{q.companyName || q.tenantId}</p>
                                {q.subdomain && <p className="text-[10px] font-mono text-slate-400">/{q.subdomain}</p>}
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                {q.billingCycle} • {q.durationDays}d
                                <p className="text-[10px] text-slate-400">
                                  {q.maxUsers} users • {(q.maxStorageMb / 1024).toFixed(0)} GB • {(q.maxActiveProjects ?? 5000).toLocaleString('en-IN')} proj • {(q.maxLeads ?? 100000).toLocaleString('en-IN')} leads • {q.maxWarehouses ?? 50} wh
                                </p>
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-slate-800">
                                {formatInrExact(q.agreedPrice)}
                              </td>
                              <td className="py-3 px-4 text-right text-slate-600">
                                {formatInrExact(q.gstAmount)} ({q.gstRate}%)
                              </td>
                              <td className="py-3 px-4 text-right font-black text-slate-900">
                                {formatInrExact(q.totalAmount)}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-500">
                                {q.validUntil ? String(q.validUntil).slice(0, 10) : 'No expiry'}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                    q.status
                                  )}`}
                                >
                                  {q.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                                {(q.status === 'DRAFT' || q.status === 'SENT') && (
                                  <button
                                    type="button"
                                    disabled={quoteBusyId === q.id}
                                    onClick={async () => {
                                      setQuoteBusyId(q.id);
                                      try {
                                        await apiClient.approveSaasCustomQuote(q.id);
                                        notify(`Quotation ${q.quoteNumber} approved for checkout.`);
                                        await loadAll(true);
                                      } catch (err: any) {
                                        notify(err.message || 'Failed to approve quotation.', 'error');
                                      } finally {
                                        setQuoteBusyId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}
                                {['DRAFT', 'SENT', 'APPROVED'].includes(q.status) && (
                                  <button
                                    type="button"
                                    disabled={quoteBusyId === q.id}
                                    onClick={async () => {
                                      const reason = window.prompt(`Reason for rejecting ${q.quoteNumber}?`, '');
                                      if (reason === null) return;
                                      setQuoteBusyId(q.id);
                                      try {
                                        await apiClient.rejectSaasCustomQuote(q.id, reason);
                                        notify(`Quotation ${q.quoteNumber} rejected.`);
                                        await loadAll(true);
                                      } catch (err: any) {
                                        notify(err.message || 'Failed to reject quotation.', 'error');
                                      } finally {
                                        setQuoteBusyId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200 font-bold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: BILLING & INVOICES */}
            {activeTab === 'BILLING' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-black text-slate-900">SaaS Subscription Invoices</h2>
                      <p className="text-xs text-slate-500">Track plan invoices, GST tax breakdowns, and record collections.</p>
                    </div>
                    <select
                      value={invoiceStatusFilter}
                      onChange={(e) => setInvoiceStatusFilter(e.target.value)}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                    >
                      <option value="ALL">All Invoices</option>
                      <option value="PAID">Paid</option>
                      <option value="UNPAID">Unpaid</option>
                      <option value="PARTIAL">Partial</option>
                    </select>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4">Invoice #</th>
                          <th className="py-3 px-4">Tenant</th>
                          <th className="py-3 px-4">Plan & Cycle</th>
                          <th className="py-3 px-4">Total (incl. GST)</th>
                          <th className="py-3 px-4">Paid</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredInvoices.map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono font-bold text-slate-900">{inv.invoiceNumber}</td>
                            <td className="py-3 px-4 font-semibold text-slate-800">{inv.companyName || inv.tenantId}</td>
                            <td className="py-3 px-4 text-slate-600">
                              {inv.planName} ({inv.billingCycle})
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-900">
                              {formatInr(inv.totalAmount, inv.currency)}
                            </td>
                            <td className="py-3 px-4 font-semibold text-emerald-700">
                              {formatInr(inv.paidAmount, inv.currency)}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  inv.status === 'PAID'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : inv.status === 'PARTIAL'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {inv.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right space-x-2">
                              <button
                                type="button"
                                onClick={() => setViewingInvoice(inv)}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                              >
                                View / Print
                              </button>
                              {inv.status !== 'PAID' && (
                                <button
                                  type="button"
                                  onClick={() => setPaymentModalInvoice(inv)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                >
                                  Record Payment
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Payments History */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100">
                    <h3 className="text-sm font-black text-slate-900">Subscription Payment Receipts</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Tenant</th>
                          <th className="py-3 px-4">Invoice #</th>
                          <th className="py-3 px-4">Mode & Reference</th>
                          <th className="py-3 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payments.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-400">
                              No payments recorded yet.
                            </td>
                          </tr>
                        ) : (
                          payments.map((p) => (
                            <tr key={p.id}>
                              <td className="py-3 px-4 text-slate-500">{p.paymentDate.slice(0, 10)}</td>
                              <td className="py-3 px-4 font-semibold text-slate-800">{p.companyName || p.tenantId}</td>
                              <td className="py-3 px-4 font-mono">{p.invoiceNumber || p.invoiceId}</td>
                              <td className="py-3 px-4 text-slate-600">
                                {p.paymentMode} • <span className="font-mono">{p.transactionRef}</span>
                              </td>
                              <td className="py-3 px-4 text-right font-black text-emerald-700">
                                {formatInr(p.amount)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: ALERTS, AUDIT & SUPPORT */}
            {activeTab === 'OPERATIONS' && (
              <div className="space-y-6">
                {/* Expiry Notifications */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-amber-500" />
                      <h3 className="text-sm font-black text-slate-900">Expiry Alerts & Platform Notifications</h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunExpiryScan}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Run Expiry Scan
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-xs text-slate-400 text-center">No notifications generated yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-5 py-3 flex items-center justify-between gap-4 ${
                            !n.isRead ? 'bg-amber-50/40' : ''
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  n.severity === 'CRITICAL'
                                    ? 'bg-rose-100 text-rose-800'
                                    : n.severity === 'WARNING'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {n.severity}
                              </span>
                              <span className="text-xs font-bold text-slate-900">{n.title}</span>
                              <span className="text-[11px] text-slate-400">{n.createdAt.slice(0, 16).replace('T', ' ')}</span>
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                          </div>
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiClient.markSaasNotificationRead(n.id);
                                await loadAll(true);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Mark Read
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Support Desk */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <LifeBuoy className="w-4 h-4 text-indigo-600" />
                      <h3 className="text-sm font-black text-slate-900">Centralized Client Support Tickets</h3>
                    </div>
                    <select
                      value={ticketStatusFilter}
                      onChange={(e) => setTicketStatusFilter(e.target.value)}
                      className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="OPEN">Open</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {filteredTickets.length === 0 ? (
                      <p className="p-6 text-xs text-slate-400 text-center">No client support tickets found.</p>
                    ) : (
                      filteredTickets.map((tk) => (
                        <div key={tk.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-slate-500">{tk.ticketCode}</span>
                              <span className="text-xs font-bold text-slate-900">{tk.subject}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                                {tk.status}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                                {tk.priority}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">{tk.description}</p>
                            <p className="text-[11px] text-slate-400">
                              Tenant: {tk.companyName || tk.tenantId} • Raised by {tk.raisedByName} ({tk.raisedByEmail})
                            </p>
                            {tk.adminNotes && (
                              <p className="text-[11px] text-emerald-700 font-semibold">
                                SaaS Desk Note: {tk.adminNotes}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingTicket(tk)}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shrink-0 self-start sm:self-center"
                          >
                            Respond / Update
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Audit Logs */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-slate-700" />
                      <h3 className="text-sm font-black text-slate-900">SaaS & Tenant Activity Audit Log</h3>
                    </div>
                    <select
                      value={auditTenantFilter}
                      onChange={(e) => setAuditTenantFilter(e.target.value)}
                      className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                    >
                      <option value="ALL">All Tenants</option>
                      {tenants.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.companyName} ({t.subdomain})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4">Timestamp</th>
                          <th className="py-2.5 px-4">Actor</th>
                          <th className="py-2.5 px-4">Action</th>
                          <th className="py-2.5 px-4">Tenant</th>
                          <th className="py-2.5 px-4">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 px-4 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                              {log.createdAt.slice(0, 19).replace('T', ' ')}
                            </td>
                            <td className="py-2.5 px-4">
                              <span className="font-semibold text-slate-800">{log.actorEmail}</span>
                              <span className="ml-1.5 text-[10px] text-slate-400">({log.actorScope})</span>
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{log.action}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-600">{log.tenantId || 'PLATFORM'}</td>
                            <td className="py-2.5 px-4 text-[11px] text-slate-500 max-w-xs truncate">
                              {log.details ? JSON.stringify(log.details) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'ENQUIRIES' && (
              <SaasEnquiriesTab notify={notify} onCountsChange={setNewEnquiriesCount} />
            )}

            {activeTab === 'EMAIL_SETTINGS' && (
              <SaasEmailSettingsTab ownerEmail={owner.email} notify={notify} />
            )}
          </>
        )}
      </main>

      {/* MODAL: Create Tenant */}
      {showCreateTenantModal && (
        <CreateTenantModal
          plans={plans}
          mainDomain={mainDomain}
          onClose={() => setShowCreateTenantModal(false)}
          onCreated={async (msg) => {
            setShowCreateTenantModal(false);
            notify(msg);
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: Edit Tenant */}
      {editingTenant && (
        <EditTenantModal
          tenant={editingTenant}
          mainDomain={cleanMainDomain}
          onClose={() => setEditingTenant(null)}
          onSaved={async () => {
            setEditingTenant(null);
            notify('Tenant workspace updated.');
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: Subscription Plan / Renew / Upgrade */}
      {subscriptionModalTenant && (
        <ManageSubscriptionModal
          tenant={subscriptionModalTenant}
          plans={plans}
          onClose={() => setSubscriptionModalTenant(null)}
          onSaved={async (msg) => {
            setSubscriptionModalTenant(null);
            notify(msg);
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: Plan Editor */}
      {planModalData && (
        <PlanEditorModal
          initialPlan={planModalData}
          menuCatalog={menuCatalog}
          availableModules={availableModules}
          onClose={() => setPlanModalData(null)}
          onSaved={async () => {
            setPlanModalData(null);
            notify('Subscription plan saved.');
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: Create Custom Enterprise Quotation */}
      {showCreateQuoteModal && (
        <CreateCustomQuoteModal
          tenants={tenants}
          onClose={() => setShowCreateQuoteModal(false)}
          onCreated={async (msg) => {
            setShowCreateQuoteModal(false);
            notify(msg);
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: Record Invoice Payment */}
      {paymentModalInvoice && (
        <RecordPaymentModal
          invoice={paymentModalInvoice}
          onClose={() => setPaymentModalInvoice(null)}
          onRecorded={async () => {
            setPaymentModalInvoice(null);
            notify('Payment recorded and invoice updated.');
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: View / Print Invoice */}
      {viewingInvoice && (
        <SaasInvoiceModal
          invoice={viewingInvoice}
          tenant={tenants.find((t) => t.id === viewingInvoice.tenantId) || null}
          mainDomain={mainDomain}
          onClose={() => setViewingInvoice(null)}
          onRecordPayment={(inv) => {
            setViewingInvoice(null);
            setPaymentModalInvoice(inv);
          }}
        />
      )}

      {/* MODAL: Tenant Inspector */}
      {detailTenantId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto print:hidden">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {detailData?.companyName || 'Tenant Workspace Details'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDetailTenantId(null);
                  setDetailData(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {detailLoading || !detailData ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading tenant workspace telemetry...</div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Workspace URL</p>
                    <p className="font-mono font-bold text-slate-900 truncate mt-0.5">
                      {getCanonicalTenantUrl(detailData.subdomain)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyTenantUrl(detailData.id, detailData.subdomain)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer"
                    >
                      {copiedTenantId === detailData.id ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedTenantId === detailData.id ? 'Copied' : 'Copy URL'}</span>
                    </button>
                    <a
                      href={getTenantLaunchUrl(detailData.subdomain)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
                    >
                      <span>Open ERP</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Onboarding Approval Bar */}
                {(detailData.onboardingStatus === 'PENDING_ADMIN_APPROVAL' ||
                  detailData.onboardingStatus === 'PAYMENT_VERIFIED') && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-amber-950">Organization Awaiting Super Admin Approval</p>
                      <p className="text-[11px] text-amber-800">
                        Verify payment record below before activating ERP workspace access.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionBusyId === detailData.id}
                        onClick={() => void handleApproveOrganization(detailData)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve & Activate</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === detailData.id}
                        onClick={() => {
                          setRejectModalTenant({
                            id: detailData.id,
                            companyName: detailData.companyName,
                            subdomain: detailData.subdomain
                          });
                          setRejectReason('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <p className="text-slate-400 font-semibold">Tenant ID</p>
                    <p className="font-mono font-bold text-slate-900 mt-0.5 break-all">{detailData.id}</p>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <p className="text-slate-400 font-semibold">Onboarding Status</p>
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                        detailData.onboardingStatus || 'APPROVED'
                      )}`}
                    >
                      {formatOnboardingLabel(detailData.onboardingStatus)}
                    </span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <p className="text-slate-400 font-semibold">Payment Verified</p>
                    <p
                      className={`font-bold mt-0.5 ${
                        detailData.paymentVerified ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {detailData.paymentVerified ? 'Yes (Verified)' : 'No (Unpaid)'}
                    </p>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <p className="text-slate-400 font-semibold">Users / Customers / Projects</p>
                    <p className="font-black text-slate-900 mt-0.5">
                      {detailData.usage?.usersCount || 0} / {detailData.usage?.customersCount || 0} /{' '}
                      {detailData.usage?.projectsCount || 0}
                    </p>
                  </div>
                </div>

                {/* Registration Metadata */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <p className="font-bold text-slate-800">Organization Registration Details</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                    <p><span className="text-slate-500">Owner:</span> <span className="font-semibold text-slate-900">{detailData.ownerName}</span></p>
                    <p><span className="text-slate-500">Email:</span> <span className="font-semibold text-slate-900">{detailData.ownerEmail}</span></p>
                    <p><span className="text-slate-500">Mobile:</span> <span className="font-semibold text-slate-900">{detailData.ownerPhone || '—'}</span></p>
                    <p><span className="text-slate-500">Industry:</span> <span className="font-semibold text-slate-900">{detailData.industryType || '—'}</span></p>
                    <p><span className="text-slate-500">GSTIN:</span> <span className="font-mono font-semibold text-slate-900">{detailData.gstNumber || '—'}</span></p>
                    <p><span className="text-slate-500">PIN Code:</span> <span className="font-mono font-semibold text-slate-900">{detailData.pinCode || '—'}</span></p>
                    <p className="sm:col-span-2">
                      <span className="text-slate-500">Address:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {[detailData.address, detailData.city, detailData.state, detailData.pinCode]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </span>
                    </p>
                    {detailData.approvedAt && (
                      <p className="sm:col-span-2 text-emerald-800">
                        Approved by <span className="font-semibold">{detailData.approvedBy || 'Super Admin'}</span> on{' '}
                        <span className="font-mono">{String(detailData.approvedAt).slice(0, 16).replace('T', ' ')}</span>
                      </p>
                    )}
                    {detailData.rejectionReason && (
                      <p className="sm:col-span-2 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                        Rejected ({detailData.rejectedBy || 'Super Admin'}
                        {detailData.rejectedAt ? `, ${String(detailData.rejectedAt).slice(0, 16).replace('T', ' ')}` : ''}):{' '}
                        {detailData.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div>
                    <p className="font-bold text-slate-800">Tenant Point-in-Time Backup & Recovery</p>
                    <p className="text-[11px] text-slate-500">
                      Download isolated JSON backup or restore this tenant workspace without affecting other tenants.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => handleDownloadTenantBackup(detailData.id, detailData.subdomain)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Backup</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-bold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{backupBusy ? 'Working...' : 'Restore JSON'}</span>
                      <input
                        type="file"
                        accept="application/json,.json"
                        disabled={backupBusy}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleRestoreTenantBackup(detailData.id, f);
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Gateway Payment Orders</h4>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {(detailData.paymentOrders || []).length === 0 ? (
                      <p className="p-3 text-slate-400">No online payment orders recorded.</p>
                    ) : (
                      (detailData.paymentOrders as PaymentOrderRecord[]).map((ord) => (
                        <div key={ord.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-mono font-bold text-slate-900">
                              {ord.orderRef} <span className="font-sans font-semibold text-slate-600">• {ord.planName}</span>
                            </p>
                            <p className="text-slate-500 font-mono truncate">
                              {ord.gatewayPaymentId ? `Txn: ${ord.gatewayPaymentId}` : `Provider: ${ord.provider}`}
                              {ord.receiptNumber ? ` • Receipt: ${ord.receiptNumber}` : ''}
                            </p>
                            {ord.failureReason && (
                              <p className="text-rose-600 font-medium">Reason: {ord.failureReason}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-black text-slate-900">{formatInr(ord.totalAmount, ord.currency)}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                ord.status
                              )}`}
                            >
                              {ord.status}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Subscription Billing Invoices</h4>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {(detailData.invoices || []).length === 0 ? (
                      <p className="p-3 text-slate-400">No invoices yet.</p>
                    ) : (
                      detailData.invoices.map((inv: SaasInvoice) => (
                        <div key={inv.id} className="p-3 flex items-center justify-between">
                          <div>
                            <span className="font-mono font-bold">{inv.invoiceNumber}</span> • {inv.planName}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold">{formatInr(inv.totalAmount, inv.currency)}</span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{inv.status}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Recent Tenant Audit Events</h4>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {(detailData.auditLogs || []).length === 0 ? (
                      <p className="p-3 text-slate-400">No audit events recorded.</p>
                    ) : (
                      detailData.auditLogs.map((l: SaasAuditLog) => (
                        <div key={l.id} className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-bold text-slate-800">{l.action}</span>
                          <span className="text-slate-500">{l.actorEmail}</span>
                          <span className="text-slate-400 font-mono">{l.createdAt.slice(0, 16).replace('T', ' ')}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Update Support Ticket */}
      {editingTicket && (
        <SupportTicketModal
          ticket={editingTicket}
          onClose={() => setEditingTicket(null)}
          onSaved={async () => {
            setEditingTicket(null);
            notify('Support ticket updated.');
            await loadAll(true);
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {/* MODAL: Reject Organization */}
      {rejectModalTenant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs print:hidden">
          <form
            onSubmit={handleConfirmReject}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Ban className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-black text-slate-900">Reject Organization</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRejectModalTenant(null);
                  setRejectReason('');
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              You are rejecting <strong className="text-slate-900">{rejectModalTenant.companyName}</strong>{' '}
              (<span className="font-mono">{rejectModalTenant.subdomain}</span>). Workspace access will remain blocked and
              this reason will be shown to the applicant and recorded in the audit log.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Rejection Reason <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={4}
                required
                minLength={5}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this organization application cannot be approved (minimum 5 characters)..."
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRejectModalTenant(null);
                  setRejectReason('');
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusyId === rejectModalTenant.id || rejectReason.trim().length < 5}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {actionBusyId === rejectModalTenant.id ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ---------- Sub-Modals ---------- */

const CreateTenantModal: React.FC<{
  plans: SubscriptionPlan[];
  mainDomain: string;
  onClose: () => void;
  onCreated: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ plans, mainDomain, onClose, onCreated, onError }) => {
  const cleanMain = normalizeDomainHost(mainDomain, 'cloud.klyiatechnology.com');
  const [companyName, setCompanyName] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
    suggestedSlug?: string;
  }>({ checking: false });
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [address, setAddress] = useState('');
  const activePlans = useMemo(() => plans.filter((p) => p.isActive), [plans]);
  const defaultPlan = activePlans.find((p) => !p.isCustom) || activePlans[0] || plans[0];
  const [planId, setPlanId] = useState(defaultPlan?.id || 'plan-starter');
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [durationCount, setDurationCount] = useState<number>(1);
  const [customPrice, setCustomPrice] = useState('');
  const [markPaid, setMarkPaid] = useState(true);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [submitting, setSubmitting] = useState(false);

  const selectedPlan = plans.find((p) => p.id === planId) || defaultPlan;
  const isCustomSelected = Boolean(selectedPlan?.isCustom || selectedPlan?.billingCycle === 'CUSTOM');
  const unitBasePrice = !isCustomSelected && selectedPlan
    ? resolvePlanBasePrice(selectedPlan, billingCycle) ?? 0
    : 0;
  const pricingPreview = isCustomSelected
    ? computePricingBreakdown(customPrice ? Number(customPrice) : 0, 18)
    : computeDurationPricing({
        unitPrice: unitBasePrice,
        billingCycle,
        durationCount,
        annualSavingPerYear: billingCycle === 'YEARLY' && selectedPlan
          ? (selectedPlan.annualSaving ?? computeAnnualSaving(selectedPlan.monthlyPrice, selectedPlan.yearlyPrice))
          : 0,
        gstRatePercent: 18
      });
  const annualSavingPreview: number = !isCustomSelected && 'annualSavingTotal' in pricingPreview
    ? Number(pricingPreview.annualSavingTotal || 0)
    : 0;

  const handleCompanyChange = (val: string) => {
    setCompanyName(val);
    if (!slugManuallyEdited) {
      setSubdomain(val.trim() ? slugifyCompanyName(val) : '');
    }
  };

  useEffect(() => {
    const clean = subdomain.trim().toLowerCase();
    if (!clean) {
      setSlugCheck({ checking: false });
      return;
    }
    let cancelled = false;
    setSlugCheck((prev) => ({ ...prev, checking: true }));
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.checkSaasTenantSlug({ slug: clean, name: companyName });
        if (!cancelled) {
          setSlugCheck({
            checking: false,
            available: res.valid && res.available,
            reason: res.reason,
            suggestedSlug: res.suggestedSlug
          });
        }
      } catch {
        if (!cancelled) setSlugCheck({ checking: false });
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [subdomain, companyName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCustomSelected && (!customPrice || Number(customPrice) <= 0)) {
      onError('Custom Enterprise requires an explicit positive agreed price.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.createSaasTenant({
        companyName,
        subdomain: subdomain.trim().toLowerCase() || undefined,
        ownerName,
        ownerEmail,
        ownerPhone,
        adminPassword,
        gstNumber,
        address,
        planId,
        billingCycle: isCustomSelected ? 'CUSTOM' : billingCycle,
        durationCount: isCustomSelected ? undefined : durationCount,
        customPrice: isCustomSelected ? Number(customPrice) : undefined,
        markPaid,
        paymentMode
      });
      const finalUrl = res.tenantUrl || `https://${cleanMain}/${res.data?.subdomain || subdomain}`;
      onCreated(res.message || `Provisioned ${companyName} at ${finalUrl}`);
    } catch (err: any) {
      onError(err.message || 'Failed to provision tenant.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-6"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900">Provision New Solar Client Tenant</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Client Company Name *</label>
            <input
              required
              value={companyName}
              onChange={(e) => handleCompanyChange(e.target.value)}
              placeholder="e.g. SunPeak Solar Pvt. Ltd."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Tenant URL Slug *</label>
              {slugManuallyEdited && companyName.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setSlugManuallyEdited(false);
                    setSubdomain(slugifyCompanyName(companyName));
                  }}
                  className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                >
                  Auto-generate
                </button>
              )}
            </div>
            <input
              required
              value={subdomain}
              onChange={(e) => {
                setSlugManuallyEdited(true);
                setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
              }}
              placeholder="sunpeak-solar"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
            />
            <p className="text-[10px] text-amber-700 mt-0.5 font-mono truncate">
              https://{cleanMain}/{subdomain || 'company-slug'}
            </p>
            {subdomain && !slugCheck.checking && slugCheck.available === true && (
              <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                Slug available
              </p>
            )}
            {subdomain && !slugCheck.checking && slugCheck.available === false && (
              <div className="text-[10px] text-rose-600 font-semibold mt-0.5 space-y-0.5">
                <p>{slugCheck.reason || 'Slug unavailable or reserved.'}</p>
                {slugCheck.suggestedSlug && slugCheck.suggestedSlug !== subdomain && (
                  <button
                    type="button"
                    onClick={() => {
                      setSlugManuallyEdited(true);
                      setSubdomain(slugCheck.suggestedSlug!);
                    }}
                    className="text-amber-700 underline font-mono cursor-pointer"
                  >
                    Use /{slugCheck.suggestedSlug}
                  </button>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Tenant Admin Name *</label>
            <input
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="e.g. Amit Verma"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Tenant Admin Email *</label>
            <input
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Initial Admin Password *</label>
            <input
              type="password"
              required
              minLength={8}
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Phone</label>
            <input
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="+91 98250 12345"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">GSTIN (Optional)</label>
            <input
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
              placeholder="22AAAAA0000A1Z5"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Subscription Plan *</label>
            <select
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
            >
              {(activePlans.length ? activePlans : plans).map((p) => {
                const isCust = Boolean(p.isCustom || p.billingCycle === 'CUSTOM');
                const labelPrice = isCust
                  ? 'Custom Quote'
                  : `${formatInr(resolvePlanBasePrice(p, billingCycle) ?? p.price, p.currency)} / ${billingCycle === 'YEARLY' ? 'yr' : 'mo'}`;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} — {labelPrice}
                  </option>
                );
              })}
            </select>
          </div>

          {!isCustomSelected ? (
            <>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Billing Cycle *</label>
                <select
                  value={billingCycle}
                  onChange={(e) => {
                    const next = e.target.value === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
                    setBillingCycle(next);
                    setDurationCount(1);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                >
                  <option value="MONTHLY">Monthly Billing</option>
                  <option value="YEARLY">Annual Billing</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Duration *</label>
                <select
                  value={durationCount}
                  onChange={(e) => setDurationCount(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                >
                  {Array.from(
                    { length: billingCycle === 'YEARLY' ? MAX_ANNUAL_DURATION : MAX_MONTHLY_DURATION },
                    (_, i) => i + 1
                  ).map((n) => (
                    <option key={n} value={n}>
                      {formatDurationLabel(n, billingCycle)}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <div>
              <label className="block font-bold text-slate-700 mb-1">Agreed Custom Price (INR, excl. GST) *</label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={customPrice}
                onChange={(e) => setCustomPrice(e.target.value)}
                placeholder="Enter agreed contract price"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          )}
        </div>

        <div className="text-xs">
          <label className="block font-bold text-slate-700 mb-1">Office Address</label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Registered solar EPC office address"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        {selectedPlan && pricingPreview.totalAmount > 0 && (
          <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>
                Base: <strong className="text-slate-900">{formatInrExact(pricingPreview.subtotal)}</strong> • GST (18%):{' '}
                <strong className="text-slate-900">{formatInrExact(pricingPreview.gstAmount)}</strong>
                {annualSavingPreview > 0 && (
                  <span className="ml-2 text-emerald-700 font-bold">
                    Annual Saving: {formatInrExact(annualSavingPreview)}
                  </span>
                )}
              </span>
              <span className="font-black text-slate-900">
                Total: {formatInrExact(pricingPreview.totalAmount)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-200">
              <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={markPaid} onChange={(e) => setMarkPaid(e.target.checked)} />
                <span>Mark Initial Invoice Paid ({formatInrExact(pricingPreview.totalAmount)})</span>
              </label>
              {markPaid && (
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold"
                >
                  <option value="UPI">UPI</option>
                  <option value="NEFT">NEFT / RTGS</option>
                  <option value="RAZORPAY">Razorpay / Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || (subdomain.length > 0 && slugCheck.available === false)}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'Provisioning...' : 'Provision Tenant Workspace'}
          </button>
        </div>
      </form>
    </div>
  );
};

const EditTenantModal: React.FC<{
  tenant: TenantRecord;
  mainDomain: string;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}> = ({ tenant, mainDomain, onClose, onSaved, onError }) => {
  const cleanMain = normalizeDomainHost(mainDomain, 'cloud.klyiatechnology.com');
  const [companyName, setCompanyName] = useState(tenant.companyName);
  const [ownerName, setOwnerName] = useState(tenant.ownerName);
  const [ownerPhone, setOwnerPhone] = useState(tenant.ownerPhone);
  const [gstNumber, setGstNumber] = useState(tenant.gstNumber);
  const [address, setAddress] = useState(tenant.address);
  const [userLimitOverride, setUserLimitOverride] = useState(
    tenant.userLimitOverride !== null && tenant.userLimitOverride !== undefined ? String(tenant.userLimitOverride) : ''
  );
  const [storageLimitMbOverride, setStorageLimitMbOverride] = useState(
    tenant.storageLimitMbOverride !== null && tenant.storageLimitMbOverride !== undefined
      ? String(tenant.storageLimitMbOverride)
      : ''
  );
  const [activeProjectLimitOverride, setActiveProjectLimitOverride] = useState(
    tenant.activeProjectLimitOverride !== null && tenant.activeProjectLimitOverride !== undefined
      ? String(tenant.activeProjectLimitOverride)
      : ''
  );
  const [leadLimitOverride, setLeadLimitOverride] = useState(
    tenant.leadLimitOverride !== null && tenant.leadLimitOverride !== undefined
      ? String(tenant.leadLimitOverride)
      : ''
  );
  const [warehouseLimitOverride, setWarehouseLimitOverride] = useState(
    tenant.warehouseLimitOverride !== null && tenant.warehouseLimitOverride !== undefined
      ? String(tenant.warehouseLimitOverride)
      : ''
  );
  const [branchLimitOverride, setBranchLimitOverride] = useState(
    tenant.branchLimitOverride !== null && tenant.branchLimitOverride !== undefined
      ? String(tenant.branchLimitOverride)
      : ''
  );
  const [unlockSlugEdit, setUnlockSlugEdit] = useState(false);
  const [nextSlug, setNextSlug] = useState(tenant.subdomain);
  const [confirmSlugChange, setConfirmSlugChange] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{ checking: boolean; available?: boolean; reason?: string }>({
    checking: false
  });
  const [saving, setSaving] = useState(false);

  const normalizedNextSlug = nextSlug.trim().toLowerCase();
  const slugChanged = unlockSlugEdit && normalizedNextSlug !== tenant.subdomain.toLowerCase();

  useEffect(() => {
    if (!unlockSlugEdit || !slugChanged || !normalizedNextSlug) {
      setSlugCheck({ checking: false });
      return;
    }
    let cancelled = false;
    setSlugCheck({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.checkSaasTenantSlug({
          slug: normalizedNextSlug,
          excludeTenantId: tenant.id
        });
        if (!cancelled) {
          setSlugCheck({
            checking: false,
            available: res.valid && res.available,
            reason: res.reason
          });
        }
      } catch {
        if (!cancelled) setSlugCheck({ checking: false });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [unlockSlugEdit, slugChanged, normalizedNextSlug, tenant.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (slugChanged) {
      if (!isValidTenantSlug(normalizedNextSlug)) {
        onError('New tenant URL slug must be 3–50 lowercase alphanumeric/hyphen characters and cannot use a reserved platform route.');
        return;
      }
      if (!confirmSlugChange) {
        onError('Please confirm controlled slug change before saving a modified workspace URL.');
        return;
      }
    }
    setSaving(true);
    try {
      await apiClient.updateSaasTenant(tenant.id, {
        companyName,
        ownerName,
        ownerPhone,
        gstNumber,
        address,
        userLimitOverride: userLimitOverride ? Number(userLimitOverride) : null,
        storageLimitMbOverride: storageLimitMbOverride ? Number(storageLimitMbOverride) : null,
        activeProjectLimitOverride: activeProjectLimitOverride ? Number(activeProjectLimitOverride) : null,
        leadLimitOverride: leadLimitOverride ? Number(leadLimitOverride) : null,
        warehouseLimitOverride: warehouseLimitOverride ? Number(warehouseLimitOverride) : null,
        branchLimitOverride: branchLimitOverride ? Number(branchLimitOverride) : null,
        ...(slugChanged ? { subdomain: normalizedNextSlug, confirmSlugChange: true } : {})
      });
      onSaved();
    } catch (err: any) {
      onError(err.message || 'Failed to update tenant.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs my-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900">Edit Tenant: /{tenant.subdomain}</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controlled Slug Immutability Box */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              {unlockSlugEdit ? <Unlock className="w-3.5 h-3.5 text-amber-600" /> : <Lock className="w-3.5 h-3.5 text-slate-500" />}
              <span>Workspace URL Slug ({unlockSlugEdit ? 'Unlocked' : 'Immutable by Default'})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setUnlockSlugEdit((v) => !v);
                setNextSlug(tenant.subdomain);
                setConfirmSlugChange(false);
              }}
              className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
            >
              {unlockSlugEdit ? 'Lock Slug' : 'Controlled Rename'}
            </button>
          </div>
          {!unlockSlugEdit ? (
            <p className="font-mono text-[11px] text-slate-600">
              https://{cleanMain}/{tenant.subdomain}
            </p>
          ) : (
            <div className="space-y-2">
              <input
                value={nextSlug}
                onChange={(e) => {
                  setNextSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                  setConfirmSlugChange(false);
                }}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
              />
              <p className="font-mono text-[10px] text-amber-700">
                https://{cleanMain}/{normalizedNextSlug || tenant.subdomain}
              </p>
              {slugChanged && !slugCheck.checking && slugCheck.available === false && (
                <p className="text-[10px] text-rose-600 font-semibold">{slugCheck.reason}</p>
              )}
              {slugChanged && (
                <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer bg-amber-50/70 p-2 rounded-xl border border-amber-200">
                  <input
                    type="checkbox"
                    checked={confirmSlugChange}
                    onChange={(e) => setConfirmSlugChange(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Confirm rename from <strong>/{tenant.subdomain}</strong> to <strong>/{normalizedNextSlug}</strong>.
                    Existing tenant ID, users, data, and previous bookmark links remain preserved cleanly.
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Company Name</label>
            <input
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Owner Name</label>
            <input
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Phone</label>
            <input
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">GSTIN</label>
            <input
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">User Limit Override</label>
            <input
              type="number"
              min={1}
              value={userLimitOverride}
              onChange={(e) => setUserLimitOverride(e.target.value)}
              placeholder="Inherit from plan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Storage MB Override</label>
            <input
              type="number"
              min={50}
              value={storageLimitMbOverride}
              onChange={(e) => setStorageLimitMbOverride(e.target.value)}
              placeholder="Inherit from plan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Active Project Limit Override</label>
            <input
              type="number"
              min={1}
              value={activeProjectLimitOverride}
              onChange={(e) => setActiveProjectLimitOverride(e.target.value)}
              placeholder="Inherit from plan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Lead Limit Override</label>
            <input
              type="number"
              min={1}
              value={leadLimitOverride}
              onChange={(e) => setLeadLimitOverride(e.target.value)}
              placeholder="Inherit from plan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Warehouse Limit Override</label>
            <input
              type="number"
              min={1}
              value={warehouseLimitOverride}
              onChange={(e) => setWarehouseLimitOverride(e.target.value)}
              placeholder="Inherit from plan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Branch Limit Override (if supported)</label>
            <input
              type="number"
              min={1}
              value={branchLimitOverride}
              onChange={(e) => setBranchLimitOverride(e.target.value)}
              placeholder="Inherit from plan"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Registered Address</label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || (slugChanged && (slugCheck.available === false || !confirmSlugChange))}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Tenant Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};

const ManageSubscriptionModal: React.FC<{
  tenant: TenantRecord;
  plans: SubscriptionPlan[];
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ tenant, plans, onClose, onSaved, onError }) => {
  const initialCycleRaw = String(tenant.subscription?.billingCycle || tenant.selectedBillingCycle || 'MONTHLY').toUpperCase();
  const initialCycle: 'MONTHLY' | 'YEARLY' | 'CUSTOM' =
    initialCycleRaw === 'YEARLY' || initialCycleRaw === 'ANNUAL'
      ? 'YEARLY'
      : initialCycleRaw === 'CUSTOM'
        ? 'CUSTOM'
        : 'MONTHLY';
  const [planId, setPlanId] = useState(tenant.currentPlanId);
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY' | 'CUSTOM'>(initialCycle);
  const [durationCount, setDurationCount] = useState<number>(1);
  const [actionType, setActionType] = useState<'RENEWAL' | 'UPGRADE' | 'DOWNGRADE' | 'CUSTOM_OVERRIDE'>('RENEWAL');
  const [customDurationDays, setCustomDurationDays] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [gracePeriodDays, setGracePeriodDays] = useState(String(tenant.gracePeriodDays ?? 7));
  const [markPaid, setMarkPaid] = useState(true);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [saving, setSaving] = useState(false);

  const selectedPlan = plans.find((p) => p.id === planId) || plans[0];
  const isCustomPlan = Boolean(selectedPlan?.isCustom || selectedPlan?.billingCycle === 'CUSTOM');
  const unitBase = selectedPlan && !isCustomPlan
    ? resolvePlanBasePrice(selectedPlan, billingCycle === 'CUSTOM' ? 'MONTHLY' : billingCycle) ?? 0
    : 0;
  const breakdown = customPrice || isCustomPlan || customDurationDays || billingCycle === 'CUSTOM'
    ? computePricingBreakdown(customPrice ? Number(customPrice) : unitBase, 18)
    : computeDurationPricing({
        unitPrice: unitBase,
        billingCycle,
        durationCount,
        annualSavingPerYear: billingCycle === 'YEARLY' && selectedPlan
          ? (selectedPlan.annualSaving ?? computeAnnualSaving(selectedPlan.monthlyPrice, selectedPlan.yearlyPrice))
          : 0,
        gstRatePercent: 18
      });
  const annualSaving: number = !isCustomPlan && !customPrice && !customDurationDays && 'annualSavingTotal' in breakdown
    ? Number(breakdown.annualSavingTotal || 0)
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCustomPlan && (!customPrice || Number(customPrice) <= 0)) {
      onError('Custom Enterprise requires an explicit agreed price.');
      return;
    }
    setSaving(true);
    try {
      const effectiveDurLabel = isCustomPlan || customDurationDays
        ? (customDurationDays ? `${customDurationDays} days` : 'CUSTOM')
        : formatDurationLabel(durationCount, billingCycle);
      await apiClient.changeSaasTenantSubscription(tenant.id, {
        planId,
        billingCycle: isCustomPlan ? 'CUSTOM' : billingCycle,
        durationCount: isCustomPlan || customDurationDays || billingCycle === 'CUSTOM' ? undefined : durationCount,
        actionType,
        customDurationDays: customDurationDays ? Number(customDurationDays) : undefined,
        customPrice: customPrice ? Number(customPrice) : undefined,
        gracePeriodDays: Number(gracePeriodDays || 7),
        markPaid,
        paymentMode
      });
      onSaved(`Subscription updated (${actionType} • ${isCustomPlan ? 'CUSTOM' : billingCycle} • ${effectiveDurLabel}) for ${tenant.companyName}.`);
    } catch (err: any) {
      onError(err.message || 'Failed to update tenant subscription.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900">Manage Subscription — {tenant.companyName}</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Action Type</label>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
            >
              <option value="RENEWAL">Renew Subscription</option>
              <option value="UPGRADE">Upgrade Plan</option>
              <option value="DOWNGRADE">Downgrade Plan</option>
              <option value="CUSTOM_OVERRIDE">Custom Override</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Target Plan</label>
            <select
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
            >
              {plans.map((p) => {
                const isCust = Boolean(p.isCustom || p.billingCycle === 'CUSTOM');
                const priceLabel = isCust
                  ? 'Custom Quote'
                  : formatInr(resolvePlanBasePrice(p, billingCycle === 'CUSTOM' ? 'MONTHLY' : billingCycle) ?? p.price, p.currency);
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({priceLabel}){p.isActive ? '' : ' [Legacy]'}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Billing Cycle</label>
            <select
              value={isCustomPlan ? 'CUSTOM' : billingCycle}
              disabled={isCustomPlan}
              onChange={(e) => {
                setBillingCycle(e.target.value as 'MONTHLY' | 'YEARLY' | 'CUSTOM');
                setDurationCount(1);
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold disabled:opacity-60"
            >
              <option value="MONTHLY">Monthly Billing</option>
              <option value="YEARLY">Annual Billing</option>
              <option value="CUSTOM">Custom Term</option>
            </select>
          </div>
          {!isCustomPlan && billingCycle !== 'CUSTOM' && (
            <div>
              <label className="block font-bold text-slate-700 mb-1">Duration</label>
              <select
                value={durationCount}
                onChange={(e) => setDurationCount(Number(e.target.value))}
                disabled={Boolean(customDurationDays)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold disabled:opacity-60"
              >
                {Array.from(
                  { length: billingCycle === 'YEARLY' ? MAX_ANNUAL_DURATION : MAX_MONTHLY_DURATION },
                  (_, i) => i + 1
                ).map((n) => (
                  <option key={n} value={n}>
                    {formatDurationLabel(n, billingCycle)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isCustomPlan ? 'Agreed Custom Price (INR) *' : 'Custom Price Override (INR)'}
            </label>
            <input
              type="number"
              required={isCustomPlan}
              min={isCustomPlan ? 1 : 0}
              step="0.01"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder={isCustomPlan ? 'Required for Custom Enterprise' : 'Default from plan'}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Custom Duration (Days)</label>
            <input
              type="number"
              min={1}
              value={customDurationDays}
              onChange={(e) => setCustomDurationDays(e.target.value)}
              placeholder={billingCycle === 'YEARLY' ? 'Default: 365 days' : 'Default: 30 days'}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Grace Period (Days)</label>
            <input
              type="number"
              min={0}
              value={gracePeriodDays}
              onChange={(e) => setGracePeriodDays(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="UPI">UPI</option>
              <option value="NEFT">NEFT / RTGS</option>
              <option value="RAZORPAY">Razorpay / Card</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-slate-600">
              Base Price ({isCustomPlan ? 'CUSTOM' : `${billingCycle} • ${customDurationDays ? `${customDurationDays}d` : formatDurationLabel(durationCount, billingCycle)}`})
            </span>
            <span className="font-bold text-slate-900">{formatInrExact(breakdown.subtotal)}</span>
          </div>
          {annualSaving > 0 && (
            <div className="flex justify-between text-emerald-700 font-bold">
              <span>Annual Saving vs Monthly</span>
              <span>{formatInrExact(annualSaving)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-600">GST ({breakdown.gstRate}%)</span>
            <span className="font-bold text-slate-900">{formatInrExact(breakdown.gstAmount)}</span>
          </div>
          <div className="flex justify-between pt-1 border-t border-slate-200 text-xs font-black text-slate-950">
            <span>Total Payable</span>
            <span>{formatInrExact(breakdown.totalAmount)}</span>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
          <input type="checkbox" checked={markPaid} onChange={(e) => setMarkPaid(e.target.checked)} />
          <span>Mark newly generated invoice as Paid immediately</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer"
          >
            {saving ? 'Applying...' : 'Apply Subscription Update'}
          </button>
        </div>
      </form>
    </div>
  );
};

const PlanEditorModal: React.FC<{
  initialPlan: Partial<SubscriptionPlan>;
  menuCatalog: readonly ErpMenuCategoryDef[];
  availableModules: string[];
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}> = ({ initialPlan, menuCatalog, availableModules, onClose, onSaved, onError }) => {
  const [name, setName] = useState(initialPlan.name || '');
  const [code, setCode] = useState(initialPlan.code || '');
  const [description, setDescription] = useState(initialPlan.description || '');
  const [targetCustomer, setTargetCustomer] = useState(initialPlan.targetCustomer || '');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(initialPlan.billingCycle || 'MONTHLY');
  const [durationDays, setDurationDays] = useState(String(initialPlan.durationDays || 30));
  const [monthlyPrice, setMonthlyPrice] = useState(
    initialPlan.monthlyPrice !== null && initialPlan.monthlyPrice !== undefined ? String(initialPlan.monthlyPrice) : ''
  );
  const [yearlyPrice, setYearlyPrice] = useState(
    initialPlan.yearlyPrice !== null && initialPlan.yearlyPrice !== undefined ? String(initialPlan.yearlyPrice) : ''
  );
  const [maxUsers, setMaxUsers] = useState(String(initialPlan.maxUsers || 3));
  const [maxStorageMb, setMaxStorageMb] = useState(String(initialPlan.maxStorageMb || 2048));
  const [maxActiveProjects, setMaxActiveProjects] = useState(String(initialPlan.maxActiveProjects ?? 25));
  const [maxLeads, setMaxLeads] = useState(String(initialPlan.maxLeads ?? 500));
  const [maxWarehouses, setMaxWarehouses] = useState(String(initialPlan.maxWarehouses ?? 1));
  const [maxBranches, setMaxBranches] = useState(
    initialPlan.maxBranches !== null && initialPlan.maxBranches !== undefined ? String(initialPlan.maxBranches) : ''
  );
  const [restrictionsText, setRestrictionsText] = useState(
    Array.isArray(initialPlan.restrictions) ? initialPlan.restrictions.join('\n') : ''
  );
  const [gracePeriodDays, setGracePeriodDays] = useState(String(initialPlan.gracePeriodDays ?? 7));
  const [enabledMenuPermissions, setEnabledMenuPermissions] = useState<string[]>(() => {
    if (Array.isArray(initialPlan.enabledMenuPermissions)) {
      return initialPlan.enabledMenuPermissions;
    }
    return deriveDefaultMenuKeysFromModules(
      initialPlan.enabledModules || [...ALL_MODULES],
      availableModules
    );
  });
  const [saving, setSaving] = useState(false);

  const isCustomPlan = billingCycle === 'CUSTOM';
  const computedSaving = !isCustomPlan ? computeAnnualSaving(Number(monthlyPrice || 0), Number(yearlyPrice || 0)) : 0;

  const derivedModules = useMemo(
    () => deriveEnabledModulesFromMenuKeys(enabledMenuPermissions, availableModules),
    [enabledMenuPermissions, availableModules]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enabledMenuPermissions.length === 0) {
      onError('Select at least one ERP submenu before saving this package.');
      return;
    }
    setSaving(true);
    try {
      const mVal = !isCustomPlan && monthlyPrice ? Number(monthlyPrice) : null;
      const yVal = !isCustomPlan && yearlyPrice ? Number(yearlyPrice) : null;
      await apiClient.saveSaasPlan({
        id: initialPlan.id,
        name,
        code,
        description,
        targetCustomer,
        billingCycle,
        durationDays: Number(durationDays || 30),
        price: isCustomPlan ? 0 : (mVal ?? Number(initialPlan.price || 0)),
        monthlyPrice: mVal,
        yearlyPrice: yVal,
        annualSaving: isCustomPlan ? null : computeAnnualSaving(mVal, yVal),
        maxUsers: Number(maxUsers || 3),
        maxStorageMb: Number(maxStorageMb || 2048),
        maxActiveProjects: Number(maxActiveProjects || 25),
        maxLeads: Number(maxLeads || 500),
        maxWarehouses: Math.max(1, Number(maxWarehouses || 1)),
        maxBranches: maxBranches ? Number(maxBranches) : null,
        gracePeriodDays: Number(gracePeriodDays ?? 7),
        enabledModules: derivedModules,
        enabledMenuPermissions,
        restrictions: restrictionsText.split('\n').map((s) => s.trim()).filter(Boolean),
        isCustom: isCustomPlan,
        requiresQuote: isCustomPlan
      });
      onSaved();
    } catch (err: any) {
      onError(err.message || 'Failed to save plan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl space-y-5 text-xs my-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 sticky top-0 bg-white z-10">
          <h3 className="text-base font-black text-[#0C1931]">
            {initialPlan.id ? `Edit Plan: ${initialPlan.name}` : 'Create Subscription Plan'}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Plan Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Plan Code</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Billing Cycle</label>
            <select
              value={billingCycle}
              onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
            >
              <option value="MONTHLY">MONTHLY</option>
              <option value="YEARLY">YEARLY</option>
              <option value="CUSTOM">CUSTOM (Quote Only)</option>
              <option value="TRIAL">TRIAL</option>
              <option value="QUARTERLY">QUARTERLY</option>
              <option value="HALF_YEARLY">HALF_YEARLY</option>
              <option value="ANNUAL">ANNUAL</option>
            </select>
          </div>
          {isCustomPlan ? (
            <div className="sm:col-span-3 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-amber-900 font-semibold">
              Custom Enterprise uses per-organization approved quotations. Default prices are disabled so no arbitrary price can be charged.
            </div>
          ) : (
            <>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Monthly Price (INR)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Yearly Price (INR)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={yearlyPrice}
                  onChange={(e) => setYearlyPrice(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Annual Saving (Auto)</label>
                <div className="w-full px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl font-bold text-emerald-800">
                  {formatInrExact(computedSaving)}
                </div>
              </div>
            </>
          )}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Duration (Days)</label>
            <input
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Grace Period (Days)</label>
            <input
              type="number"
              min={0}
              value={gracePeriodDays}
              onChange={(e) => setGracePeriodDays(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Users</label>
            <input
              type="number"
              min={1}
              value={maxUsers}
              onChange={(e) => setMaxUsers(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Storage Limit (MB)</label>
            <input
              type="number"
              min={50}
              value={maxStorageMb}
              onChange={(e) => setMaxStorageMb(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Active Projects</label>
            <input
              type="number"
              min={1}
              value={maxActiveProjects}
              onChange={(e) => setMaxActiveProjects(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Leads</label>
            <input
              type="number"
              min={1}
              value={maxLeads}
              onChange={(e) => setMaxLeads(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Warehouses</label>
            <input
              type="number"
              min={1}
              value={maxWarehouses}
              onChange={(e) => setMaxWarehouses(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Branches (if enabled)</label>
            <input
              type="number"
              min={1}
              value={maxBranches}
              onChange={(e) => setMaxBranches(e.target.value)}
              placeholder="N/A"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Target Customer</label>
            <input
              value={targetCustomer}
              onChange={(e) => setTargetCustomer(e.target.value)}
              placeholder="e.g. Growing EPC companies managing multiple installations"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Description</label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Restrictions (one per line)</label>
          <textarea
            rows={3}
            value={restrictionsText}
            onChange={(e) => setRestrictionsText(e.target.value)}
            placeholder="e.g. No live tracking"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        <ModuleAccessConfig
          catalog={menuCatalog}
          selectedKeys={enabledMenuPermissions}
          onChange={setEnabledMenuPermissions}
        />

        <div className="flex justify-end gap-2 pt-2 sticky bottom-0 bg-white border-t border-slate-100 pb-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || enabledMenuPermissions.length === 0}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Plan'}
          </button>
        </div>
      </form>
    </div>
  );
};

const RecordPaymentModal: React.FC<{
  invoice: SaasInvoice;
  onClose: () => void;
  onRecorded: () => void;
  onError: (msg: string) => void;
}> = ({ invoice, onClose, onRecorded, onError }) => {
  const remaining = Math.max(0, Number(invoice.totalAmount || 0) - Number(invoice.paidAmount || 0));
  const [amount, setAmount] = useState(String(remaining));
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [transactionRef, setTransactionRef] = useState(`TXN-${Date.now().toString().slice(-6)}`);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.recordSaasInvoicePayment(invoice.id, {
        amount: Number(amount || 0),
        paymentMode,
        transactionRef,
        notes
      });
      onRecorded();
    } catch (err: any) {
      onError(err.message || 'Failed to record invoice payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900">Record Payment — {invoice.invoiceNumber}</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Amount Received ({invoice.currency})</label>
            <input
              type="number"
              min={1}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="UPI">UPI</option>
              <option value="NEFT">NEFT / RTGS</option>
              <option value="RAZORPAY">Razorpay / Card</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Transaction Reference / UTR</label>
            <input
              required
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional payment remarks"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
          >
            {saving ? 'Recording...' : 'Confirm Payment'}
          </button>
        </div>
      </form>
    </div>
  );
};

const SupportTicketModal: React.FC<{
  ticket: SaasSupportTicket;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}> = ({ ticket, onClose, onSaved, onError }) => {
  const [status, setStatus] = useState(ticket.status);
  const [priority, setPriority] = useState(ticket.priority);
  const [adminNotes, setAdminNotes] = useState(ticket.adminNotes || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.updateSaasSupportTicket(ticket.id, { status, priority, adminNotes });
      onSaved();
    } catch (err: any) {
      onError(err.message || 'Failed to update support ticket.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900">
            {ticket.ticketCode} — {ticket.companyName}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="font-bold text-slate-900">{ticket.subject}</p>
        <p className="text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">{ticket.description}</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">SaaS Desk Response Notes</label>
          <textarea
            rows={3}
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            placeholder="Response visible to tenant administrator..."
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
          >
            {saving ? 'Updating...' : 'Update Ticket'}
          </button>
        </div>
      </form>
    </div>
  );
};

const CreateCustomQuoteModal: React.FC<{
  tenants: TenantRecord[];
  onClose: () => void;
  onCreated: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ tenants, onClose, onCreated, onError }) => {
  const [tenantId, setTenantId] = useState(tenants[0]?.id || '');
  const [agreedPrice, setAgreedPrice] = useState('');
  const [billingCycle, setBillingCycle] = useState<'CUSTOM' | 'YEARLY' | 'MONTHLY'>('YEARLY');
  const [durationDays, setDurationDays] = useState('365');
  const [maxUsers, setMaxUsers] = useState('150');
  const [maxStorageMb, setMaxStorageMb] = useState('102400');
  const [maxActiveProjects, setMaxActiveProjects] = useState('5000');
  const [maxLeads, setMaxLeads] = useState('100000');
  const [maxWarehouses, setMaxWarehouses] = useState('50');
  const [maxBranches, setMaxBranches] = useState('25');
  const [gracePeriodDays, setGracePeriodDays] = useState('15');
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date(Date.now() + 30 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [approveImmediately, setApproveImmediately] = useState(true);
  const [saving, setSaving] = useState(false);

  const preview = computePricingBreakdown(Number(agreedPrice || 0), 18);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(agreedPrice || 0);
    if (!tenantId) {
      onError('Select an organization for this quotation.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      onError('Agreed price must be a positive INR amount.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.createSaasCustomQuote({
        tenantId,
        agreedPrice: numericPrice,
        billingCycle,
        durationDays: Number(durationDays || 365),
        maxUsers: Number(maxUsers || 150),
        maxStorageMb: Number(maxStorageMb || 102400),
        maxActiveProjects: Number(maxActiveProjects || 5000),
        maxLeads: Number(maxLeads || 100000),
        maxWarehouses: Math.max(1, Number(maxWarehouses || 50)),
        maxBranches: maxBranches ? Number(maxBranches) : null,
        gracePeriodDays: Number(gracePeriodDays || 15),
        validUntil: validUntil || null,
        notes,
        approveImmediately
      });
      onCreated(res.message || 'Custom Enterprise quotation created.');
    } catch (err: any) {
      onError(err.message || 'Failed to create Custom Enterprise quotation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs my-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-black text-slate-900">Create Custom Enterprise Quotation</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Organization *</label>
            <select
              required
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.companyName} (/{t.subdomain})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Agreed Base Price (INR, excl. GST) *</label>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={agreedPrice}
              onChange={(e) => setAgreedPrice(e.target.value)}
              placeholder="e.g. 125000"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Billing Cycle</label>
            <select
              value={billingCycle}
              onChange={(e) => {
                const next = e.target.value as 'CUSTOM' | 'YEARLY' | 'MONTHLY';
                setBillingCycle(next);
                if (next === 'MONTHLY') setDurationDays('30');
                if (next === 'YEARLY') setDurationDays('365');
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
            >
              <option value="YEARLY">Yearly (365d)</option>
              <option value="MONTHLY">Monthly (30d)</option>
              <option value="CUSTOM">Custom Term</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Contract Duration (Days)</label>
            <input
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Valid Until</label>
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Users</label>
            <input
              type="number"
              min={1}
              value={maxUsers}
              onChange={(e) => setMaxUsers(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Storage Limit (MB)</label>
            <input
              type="number"
              min={50}
              value={maxStorageMb}
              onChange={(e) => setMaxStorageMb(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Active Projects</label>
            <input
              type="number"
              min={1}
              value={maxActiveProjects}
              onChange={(e) => setMaxActiveProjects(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Leads</label>
            <input
              type="number"
              min={1}
              value={maxLeads}
              onChange={(e) => setMaxLeads(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Warehouses</label>
            <input
              type="number"
              min={1}
              value={maxWarehouses}
              onChange={(e) => setMaxWarehouses(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Max Branches (if enabled)</label>
            <input
              type="number"
              min={1}
              value={maxBranches}
              onChange={(e) => setMaxBranches(e.target.value)}
              placeholder="N/A"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Grace Period (Days)</label>
            <input
              type="number"
              min={0}
              value={gracePeriodDays}
              onChange={(e) => setGracePeriodDays(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Commercial Terms / Notes</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Custom SLA, onboarding deliverables, branch scope..."
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
          />
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-slate-600">Agreed Base Price</span>
            <span className="font-bold text-slate-900">{formatInrExact(preview.subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">GST ({preview.gstRate}%)</span>
            <span className="font-bold text-slate-900">{formatInrExact(preview.gstAmount)}</span>
          </div>
          <div className="flex justify-between pt-1 border-t border-slate-200 text-xs font-black text-slate-950">
            <span>Total Payable ({preview.totalAmountSubunits} paise)</span>
            <span>{formatInrExact(preview.totalAmount)}</span>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={approveImmediately}
            onChange={(e) => setApproveImmediately(e.target.checked)}
          />
          <span>Approve immediately so the organization can proceed to Razorpay checkout</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !tenantId}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Create Quotation'}
          </button>
        </div>
      </form>
    </div>
  );
};
