import React, { useState, Suspense, useEffect } from 'react';
import { AuthProvider, useAuth, getRoleDefaultPath } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { Toast } from './components/common/Toast';
import { GlobalSearchModal } from './components/common/GlobalSearchModal';
import { EmailDispatchModal } from './components/common/EmailDispatchModal';
import { ImportExportModal } from './components/common/ImportExportModal';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LoginView } from './components/auth/LoginView';
import { SaasLoginView } from './components/saas/SaasLoginView';
import { SaasPortalApp } from './components/saas/SaasPortalApp';
import { OrganizationRegisterPage } from './components/onboarding/OrganizationRegisterPage';
import { OnboardingPortalPage } from './components/onboarding/OnboardingPortalPage';
import { LandingPage } from './components/marketing/LandingPage';
import { PrivacyPolicyPage, TermsPage } from './components/marketing/LegalPages';
import { useWorkforcePresence } from './hooks/useWorkforcePresence';
import { PLATFORM_BRAND_NAME, PLATFORM_LOGO_URL } from './utils/platformBranding';
import { AlertTriangle, RefreshCw, X, ShieldAlert, Lock, ArrowLeft, Clock, Database } from 'lucide-react';
import { normalizeDomainHost, parseTenantPathFromPathname } from '../shared/tenantSlugRules';
import { PLAN_MODULE_MIN_TIER, resolvePlanModuleForFrontend } from '../shared/moduleEntitlements';

const DashboardView = React.lazy(() => import('./components/views/DashboardView').then((m) => ({ default: m.DashboardView })));
const CustomerControlCenterView = React.lazy(() =>
  import('./components/views/CustomerControlCenterView').then((m) => ({ default: m.CustomerControlCenterView }))
);
const CrmView = React.lazy(() => import('./components/views/CrmView').then((m) => ({ default: m.CrmView })));
const ProjectsView = React.lazy(() => import('./components/views/ProjectsView').then((m) => ({ default: m.ProjectsView })));
const FinanceView = React.lazy(() => import('./components/views/FinanceView').then((m) => ({ default: m.FinanceView })));
const HrmsView = React.lazy(() => import('./components/views/HrmsView').then((m) => ({ default: m.HrmsView })));
const ServiceView = React.lazy(() => import('./components/views/ServiceView').then((m) => ({ default: m.ServiceView })));
const ReportsView = React.lazy(() => import('./components/views/ReportsView').then((m) => ({ default: m.ReportsView })));
const SettingsView = React.lazy(() => import('./components/views/SettingsView').then((m) => ({ default: m.SettingsView })));
const CustomerPortalView = React.lazy(() =>
  import('./components/views/CustomerPortalView').then((m) => ({ default: m.CustomerPortalView }))
);
const SalesPurchaseView = React.lazy(() =>
  import('./components/views/SalesPurchaseView').then((m) => ({ default: m.SalesPurchaseView }))
);
const LiveFieldTrackingView = React.lazy(() =>
  import('./components/views/LiveFieldTrackingView').then((m) => ({ default: m.LiveFieldTrackingView }))
);
const UserManagementView = React.lazy(() =>
  import('./components/users/UserManagementView').then((m) => ({ default: m.UserManagementView }))
);

const ViewLoader: React.FC = () => (
  <div className="flex flex-col items-center justify-center min-h-[400px] text-slate-400 gap-3">
    <div className="w-8 h-8 border-3 border-amber-500 border-t-transparent rounded-full animate-spin" />
    <span className="text-xs font-medium text-slate-500">Loading module...</span>
  </div>
);

const MainLayout: React.FC = () => {
  const { activeView, bootstrapStatus, bootstrapError, syncError, clearSyncError, retrySync, openSettingsTab } = useApp();
  const { isCustomer, isAdmin, canAccessModule, hasPlanModuleAccess, tenantSubscription } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  const handleRetrySync = async () => {
    setIsRetryingSync(true);
    try {
      await retrySync();
    } finally {
      setIsRetryingSync(false);
    }
  };

  const renderRestrictedView = (moduleKey: string, label: string) => {
    const blockedByPlan = !hasPlanModuleAccess(moduleKey);
    const resolved = resolvePlanModuleForFrontend(moduleKey);
    const firstKey = Array.isArray(resolved) ? resolved[0] : resolved;
    const minTier = firstKey ? PLAN_MODULE_MIN_TIER[firstKey] : null;
    return (
      <div className="max-w-xl mx-auto my-12 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-8 text-center space-y-4">
        <div className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${blockedByPlan ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'}`}>
          {blockedByPlan ? <Lock className="w-7 h-7" /> : <ShieldAlert className="w-7 h-7" />}
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-black text-[#0C1931]">
            {blockedByPlan ? `${label} Requires Plan Upgrade` : 'Access Restricted'}
          </h2>
          <p className="text-sm text-slate-600">
            {blockedByPlan
              ? `This module is not included in your active "${tenantSubscription?.planName || 'Subscription'}" plan.${minTier ? ` Available starting from the ${minTier} plan.` : ''}`
              : 'Your assigned role does not have permission to open this module. Contact your organization administrator if you need access.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {blockedByPlan && isAdmin && (
            <button
              type="button"
              onClick={() => openSettingsTab('subscription')}
              className="px-4 py-2.5 rounded-xl bg-[#EE6927] hover:bg-[#d85b1e] text-white text-xs font-bold cursor-pointer"
            >
              View Plan & Upgrade
            </button>
          )}
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Go Back</span>
          </button>
        </div>
      </div>
    );
  };

  const renderActiveView = () => {
    if (isCustomer && (activeView === 'dashboard' || activeView === 'customer_portal')) {
      return canAccessModule('customer_portal')
        ? <CustomerPortalView />
        : renderRestrictedView('customer_portal', 'Customer Portal');
    }

    switch (activeView) {
      case 'dashboard':
        if (!canAccessModule('dashboard')) return renderRestrictedView('dashboard', 'Dashboard');
        return <DashboardView />;
      case 'live_tracking':
        if (!canAccessModule('live_tracking')) return renderRestrictedView('live_tracking', 'Live Field Tracking');
        return <LiveFieldTrackingView />;
      case 'customer_control_center':
        if (!canAccessModule('customer_control_center')) {
          return renderRestrictedView('customer_control_center', 'Control Center');
        }
        return <CustomerControlCenterView />;
      case 'crm_leads':
        if (!canAccessModule('crm_leads')) return renderRestrictedView('crm_leads', 'Leads Pipeline');
        return <CrmView key="crm_leads" defaultTab="LEADS" />;
      case 'crm_customers':
        if (!canAccessModule('crm_customers')) return renderRestrictedView('crm_customers', 'Customer Directory');
        return <CrmView key="crm_customers" defaultTab="CUSTOMERS" />;
      case 'crm_quotations':
        if (!canAccessModule('crm_quotations')) return renderRestrictedView('crm_quotations', 'Quotations & Proposals');
        return <CrmView key="crm_quotations" defaultTab="QUOTATIONS" />;
      case 'projects_all':
        if (!canAccessModule('projects_all')) return renderRestrictedView('projects_all', 'All Projects');
        return <ProjectsView />;
      case 'projects_stage_filtered':
        if (!canAccessModule('projects_stage_filtered')) return renderRestrictedView('projects_stage_filtered', 'Stage Workflows');
        return <ProjectsView />;
      case 'finance':
        if (!canAccessModule('finance')) return renderRestrictedView('finance', 'Accounting & Finance');
        return <FinanceView />;
      case 'hrms':
        if (!canAccessModule('hrms')) return renderRestrictedView('hrms', 'Human Resources');
        return <HrmsView />;
      case 'service':
        if (!canAccessModule('service')) return renderRestrictedView('service', 'Service & Support');
        return <ServiceView />;
      case 'reports':
        if (!canAccessModule('reports')) return renderRestrictedView('reports', 'Reports');
        return <ReportsView />;
      case 'settings':
        if (!canAccessModule('settings')) return renderRestrictedView('settings', 'System Settings');
        return <SettingsView />;
      case 'customer_portal':
        if (!canAccessModule('customer_portal')) return renderRestrictedView('customer_portal', 'Customer Portal');
        return <CustomerPortalView />;
      case 'users':
        if (!canAccessModule('users')) return renderRestrictedView('users', 'User Management');
        return <UserManagementView />;
      case 'sales_purchase':
      case 'sales_bom':
      case 'sales_invoices':
      case 'vendor_sales_invoices':
      case 'sales_returns':
      case 'purchase_vendors':
      case 'purchase_orders':
      case 'purchase_returns':
      case 'inventory_products':
      case 'inventory_stock':
      case 'warehouse_management':
        if (!canAccessModule(activeView)) return renderRestrictedView(activeView, 'Sales, Purchase & Inventory');
        return <SalesPurchaseView />;
      default:
        return canAccessModule('dashboard') ? <DashboardView /> : renderRestrictedView('dashboard', 'Dashboard');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 flex flex-col font-sans antialiased selection:bg-amber-100 selection:text-amber-900 overflow-x-clip">
      <Header onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)} />

      <div className="flex flex-1 min-w-0 pt-16">
        <Sidebar isOpen={isMobileMenuOpen} onCloseMobile={() => setIsMobileMenuOpen(false)} />

        <main className="flex-1 min-w-0 overflow-y-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-8 lg:ml-64">
          {tenantSubscription?.inGracePeriod && (
            <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs min-w-0">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-amber-950">
                    Subscription Grace Period Active ({tenantSubscription.graceDaysRemaining} day(s) remaining)
                  </p>
                  <p className="text-amber-800 mt-0.5">
                    Your {tenantSubscription.planName} subscription ended{tenantSubscription.endDate ? ` on ${tenantSubscription.endDate.slice(0, 10)}` : ''}. Please renew before the grace window closes to prevent access suspension.
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => openSettingsTab('subscription')}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  View Plan & Billing
                </button>
              )}
            </div>
          )}

          {bootstrapStatus === 'error' && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-rose-950">Database Connection Issue</p>
                  <p className="text-rose-800 mt-0.5 break-words">
                    {bootstrapError || syncError || 'Unable to connect to the production MySQL database.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRetrySync}
                  disabled={isRetryingSync}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                  <span>{isRetryingSync ? 'Retrying...' : 'Retry Connection'}</span>
                </button>
                {syncError && (
                  <button
                    type="button"
                    onClick={clearSyncError}
                    className="p-2 text-rose-500 hover:text-rose-800 rounded-lg cursor-pointer"
                    title="Dismiss alert"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="w-full min-w-0">
            <Suspense fallback={<ViewLoader />}>{renderActiveView()}</Suspense>
          </div>
        </main>
      </div>

      <MobileBottomNav />

      <GlobalSearchModal />
      <EmailDispatchModal />
      <ImportExportModal />
      <Toast />
    </div>
  );
};

const ProtectedApp: React.FC = () => {
  const {
    currentUser,
    isAuthenticated,
    loading,
    portalMode,
    portalContext,
    portalError,
    retryPortalInit,
    tenantBranding,
    tenantSubscription,
    saasOwner,
    setSaasAuthenticated,
    logoutSaasOwner
  } = useAuth();

  useWorkforcePresence(currentUser, isAuthenticated);

  useEffect(() => {
    if (typeof window === 'undefined' || loading) return;
    if (portalError) return;
    if (portalMode !== 'TENANT') return;
    const isTenantAccessBlocked =
      Boolean(portalContext?.accessStatus && !portalContext.accessStatus.accessAllowed) ||
      Boolean(tenantSubscription && !tenantSubscription.accessAllowed);
    if (portalContext && (!portalContext.found || isTenantAccessBlocked)) return;

    const parsed = parseTenantPathFromPathname(window.location.pathname, import.meta.env.BASE_URL || '/');
    let tenantPrefix = parsed.prefix;
    if (
      portalContext?.subdomain &&
      parsed.mode !== 'none' &&
      parsed.slug &&
      parsed.slug !== portalContext.subdomain.toLowerCase()
    ) {
      tenantPrefix = parsed.mode === 'legacy_prefix' ? `/t/${portalContext.subdomain.toLowerCase()}` : `/${portalContext.subdomain.toLowerCase()}`;
    }
    const path = parsed.strippedPath.toLowerCase();
    const search = window.location.search || '';

    if (isAuthenticated && currentUser) {
      if (path === '/login' || path.endsWith('/login')) {
        const targetPath = getRoleDefaultPath(currentUser.role);
        window.history.replaceState(null, '', `${tenantPrefix}${targetPath}${search}`);
      } else if (tenantPrefix !== parsed.prefix) {
        const cleanRest = parsed.strippedPath === '/' ? '' : parsed.strippedPath;
        window.history.replaceState(null, '', `${tenantPrefix}${cleanRest}${search}`);
      }
    } else if (!isAuthenticated) {
      if (path !== '/login' && !path.endsWith('/login')) {
        window.history.replaceState(null, '', `${tenantPrefix}/login${search}`);
      } else if (tenantPrefix !== parsed.prefix) {
        window.history.replaceState(null, '', `${tenantPrefix}/login${search}`);
      }
    }
  }, [isAuthenticated, currentUser, loading, portalError, portalMode, portalContext, tenantSubscription]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center text-[#0C1931] gap-5 px-6">
        <img
          src={PLATFORM_LOGO_URL}
          alt={PLATFORM_BRAND_NAME}
          className="h-14 sm:h-16 w-auto max-w-[82vw] object-contain"
        />
        <div className="flex items-center gap-2.5">
          <div className="w-4 h-4 border-2 border-[#EE6927] border-t-[#18988E] rounded-full animate-spin" />
          <p className="text-xs text-slate-600 font-medium tracking-wide">Verifying {PLATFORM_BRAND_NAME} session...</p>
        </div>
      </div>
    );
  }

  const rawPathname = typeof window !== 'undefined' ? window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/' : '/';
  const rawSearch = typeof window !== 'undefined' ? window.location.search || '' : '';
  const hasTenantQuery = /(?:^\?|&)tenant=/i.test(rawSearch);
  const parsedForMarketing = typeof window !== 'undefined' ? parseTenantPathFromPathname(window.location.pathname, '/') : { slug: null, mode: 'none' };
  const isMainPublicMarketingPath =
    !hasTenantQuery &&
    !parsedForMarketing.slug &&
    ['/', '/home', '/terms', '/terms-and-conditions', '/privacy', '/privacy-policy'].includes(rawPathname);

  const handlePublicNavigate = (targetPath: string) => {
    if (typeof window === 'undefined') return;
    if (targetPath.startsWith('/#')) {
      const hash = targetPath.slice(2);
      if (rawPathname === '/' || rawPathname === '/home') {
        const el = document.getElementById(hash);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.history.replaceState({}, '', `/#${hash}`);
        return;
      }
      window.location.assign(targetPath);
      return;
    }
    window.location.assign(targetPath);
  };

  // Allow public marketing & legal pages on the main domain to render even while DB is offline
  // (Contact form, Login, Admin, Register, Onboarding, and Tenant ERPs remain strictly DB-gated.)
  if (portalError && (portalMode === 'SAAS_MAIN' || !portalMode) && isMainPublicMarketingPath) {
    const mainDomain = portalContext?.mainDomain || 'cloud.klyiatechnology.com';
    if (rawPathname === '/terms' || rawPathname === '/terms-and-conditions') {
      return <TermsPage mainDomain={mainDomain} isSaasAuthenticated={Boolean(saasOwner)} onNavigate={handlePublicNavigate} />;
    }
    if (rawPathname === '/privacy' || rawPathname === '/privacy-policy') {
      return <PrivacyPolicyPage mainDomain={mainDomain} isSaasAuthenticated={Boolean(saasOwner)} onNavigate={handlePublicNavigate} />;
    }
    return <LandingPage mainDomain={mainDomain} isSaasAuthenticated={Boolean(saasOwner)} onNavigate={handlePublicNavigate} />;
  }

  // 0. Backend API or MySQL Initialization Failure (Never silently fall back to Login screen)
  if (portalError) {
    const diag = portalError.diagnostics;
    const isRoutingError =
      Boolean(diag?.nonJsonRoutingError) || portalError.code === 'NON_JSON_API_RESPONSE';
    const isBackendDown =
      !isRoutingError &&
      (diag?.backendReachable === false ||
        portalError.code === 'BACKEND_UNREACHABLE' ||
        portalError.code === 'TIMEOUT' ||
        portalError.status === 0 ||
        portalError.status === 504);

    const heading = isRoutingError
      ? 'API Proxy Routing Error (HTML/PHP Returned)'
      : isBackendDown
        ? 'Backend API Server Unreachable'
        : 'MySQL Database Connection Unavailable';

    const nodeLabel = isRoutingError
      ? 'Misrouted (HTML/PHP)'
      : diag?.backendReachable
        ? `Online (HTTP ${diag.backendStatus || 200})`
        : isBackendDown
          ? 'Unreachable'
          : 'Unknown';

    const dbLabel = diag?.dbConnected
      ? 'Connected'
      : diag?.dbErrorCode
        ? `Unavailable (${diag.dbErrorCode})`
        : 'Unavailable';

    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
            <Database className="w-7 h-7" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
            {portalError.code || 'SERVICE_UNAVAILABLE'}
          </span>
          <h1 className="text-xl font-black">{heading}</h1>
          <p className="text-xs text-slate-300 leading-relaxed break-words">
            {portalError.message}
          </p>

          <div className="grid grid-cols-2 gap-2.5 text-left text-[11px]">
            <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
              <p className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold">Node.js API (/api/health)</p>
              <p className={`mt-1 font-bold ${diag?.backendReachable ? 'text-emerald-400' : 'text-rose-400'}`}>
                {nodeLabel}
              </p>
            </div>
            <div className="bg-slate-950/70 rounded-xl p-3 border border-slate-800">
              <p className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold">MySQL (/api/health/db)</p>
              <p className={`mt-1 font-bold ${diag?.dbConnected ? 'text-emerald-400' : 'text-rose-400'}`}>
                {dbLabel}
              </p>
            </div>
          </div>

          {(portalError.url || diag?.failingEndpoint) && (
            <p className="text-[11px] text-slate-400 font-mono break-all bg-slate-950/60 px-3 py-2 rounded-xl border border-slate-800/80">
              Endpoint: {portalError.url || diag?.failingEndpoint}
            </p>
          )}

          <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800 text-left text-[11px] text-slate-400 space-y-1.5">
            <p className="font-semibold text-slate-200">Production Checklist:</p>
            <p>1. Verify <span className="font-mono text-slate-300">DB_HOST</span>, <span className="font-mono text-slate-300">DB_PORT</span>, <span className="font-mono text-slate-300">DB_NAME</span>, <span className="font-mono text-slate-300">DB_USER</span>, and <span className="font-mono text-slate-300">DB_PASS</span> / <span className="font-mono text-slate-300">DB_PASSWORD</span> in server <span className="font-mono text-slate-300">.env</span>.</p>
            <p>2. Confirm the Node.js backend (<span className="font-mono text-slate-300">npm run build && npm start</span>) is running and listening on <span className="font-mono text-slate-300">PORT</span>.</p>
            <p>3. Confirm Apache/LiteSpeed/Nginx routes <span className="font-mono text-slate-300">/api/*</span> to Node.js rather than <span className="font-mono text-slate-300">index.html</span> or PHP.</p>
          </div>

          <button
            type="button"
            onClick={() => void retryPortalInit()}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry Connection</span>
          </button>
        </div>
      </div>
    );
  }

  // 1. Main Domain -> Public Website, Legal Pages, Onboarding/Registration routes OR SaaS Owner Portal
  if (portalMode === 'SAAS_MAIN') {
    const mainDomain = portalContext?.mainDomain || 'cloud.klyiatechnology.com';
    const currentPath = rawPathname;
    if (currentPath === '/terms' || currentPath === '/terms-and-conditions') {
      return <TermsPage mainDomain={mainDomain} isSaasAuthenticated={Boolean(saasOwner)} onNavigate={handlePublicNavigate} />;
    }
    if (currentPath === '/privacy' || currentPath === '/privacy-policy') {
      return <PrivacyPolicyPage mainDomain={mainDomain} isSaasAuthenticated={Boolean(saasOwner)} onNavigate={handlePublicNavigate} />;
    }
    if (['/register', '/register-organization', '/signup'].includes(currentPath)) {
      return <OrganizationRegisterPage mainDomain={mainDomain} />;
    }
    if (
      currentPath === '/onboarding' ||
      currentPath.startsWith('/onboarding/') ||
      ['/packages', '/checkout', '/payment-status', '/application-status', '/subscription-status'].includes(currentPath)
    ) {
      return <OnboardingPortalPage mainDomain={mainDomain} />;
    }
    if (currentPath === '/' || currentPath === '/home') {
      return <LandingPage mainDomain={mainDomain} isSaasAuthenticated={Boolean(saasOwner)} onNavigate={handlePublicNavigate} />;
    }

    if (!saasOwner) {
      return (
        <SaasLoginView
          mainDomain={mainDomain}
          initialized={portalContext?.saasAuth?.initialized}
          allowPublicRegistration={Boolean(portalContext?.saasAuth?.allowPublicRegistration)}
          onAuthenticated={(owner, token) => setSaasAuthenticated(owner, token)}
          onRetryInit={retryPortalInit}
        />
      );
    }
    return <SaasPortalApp owner={saasOwner} mainDomain={mainDomain} onLogout={logoutSaasOwner} />;
  }

  // 2. Unregistered Client Workspace Slug or Subdomain
  if (portalContext && !portalContext.found) {
    const cleanMain = normalizeDomainHost(portalContext.mainDomain, 'cloud.klyiatechnology.com');
    const currentHost = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const onMainHost = !currentHost || currentHost === cleanMain || currentHost === `www.${cleanMain}` || currentHost === 'localhost' || currentHost === '127.0.0.1';
    const rootPortalHref = onMainHost ? '/' : `${typeof window !== 'undefined' ? window.location.protocol : 'https:'}//${cleanMain}/`;

    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black">Workspace URL Not Found</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            No registered Solar Urja ERP tenant workspace exists for{' '}
            <span className="font-mono text-amber-400">
              /{portalContext.requestedSubdomain || 'this workspace'}
            </span>
            . Contact your SaaS administrator to provision this workspace.
          </p>
          <a
            href={rootPortalHref}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Main SaaS Portal</span>
          </a>
        </div>
      </div>
    );
  }

  // 3. Suspended / Expired / Deactivated Client Tenant Access Lock (Non-destructive)
  const blockedStatus =
    portalContext?.accessStatus && !portalContext.accessStatus.accessAllowed
      ? portalContext.accessStatus
      : tenantSubscription && !tenantSubscription.accessAllowed
        ? tenantSubscription
        : null;

  if (blockedStatus) {
    const isOnboardingBlocked = [
      'REGISTERED',
      'PACKAGE_SELECTED',
      'PAYMENT_PENDING',
      'PAYMENT_FAILED',
      'PAYMENT_VERIFIED',
      'PENDING_ADMIN_APPROVAL',
      'REJECTED'
    ].includes(String(blockedStatus.effectiveStatus || '').toUpperCase());
    const cleanMain = normalizeDomainHost(portalContext?.mainDomain, 'cloud.klyiatechnology.com');
    const currentHost = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const onMainHost = !currentHost || currentHost === cleanMain || currentHost === `www.${cleanMain}` || currentHost === 'localhost' || currentHost === '127.0.0.1';
    const onboardingHref = onMainHost ? '/onboarding' : `${typeof window !== 'undefined' ? window.location.protocol : 'https:'}//${cleanMain}/onboarding`;

    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto">
            {blockedStatus.effectiveStatus === 'PENDING_ADMIN_APPROVAL' ? (
              <Clock className="w-7 h-7" />
            ) : (
              <Lock className="w-7 h-7" />
            )}
          </div>
          <span className="inline-block px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
            {String(blockedStatus.effectiveStatus || '').replace(/_/g, ' ')}
          </span>
          <h1 className="text-xl font-black">{tenantBranding.companyName || 'Solar Urja Workspace'}</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            {blockedStatus.blockMessage ||
              'Access to this Solar Urja ERP workspace is currently paused pending subscription renewal or administrator reactivation.'}
          </p>
          {(blockedStatus as any).rejectionReason && (
            <div className="bg-rose-950/60 border border-rose-500/40 rounded-2xl p-3.5 text-left text-xs text-rose-200">
              <strong className="block mb-0.5 text-rose-100">Rejection Reason:</strong>
              {(blockedStatus as any).rejectionReason}
            </div>
          )}
          <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800 text-left text-xs space-y-1 text-slate-400">
            {tenantSubscription?.planName && (
              <p>
                Plan: <strong className="text-white">{tenantSubscription.planName}</strong>
              </p>
            )}
            {tenantSubscription?.endDate && !isOnboardingBlocked && (
              <p>
                Billing Expiry: <strong className="text-white">{tenantSubscription.endDate.slice(0, 10)}</strong>
              </p>
            )}
            <p className="text-emerald-400 font-semibold pt-1">
              All organization records remain safely preserved.
            </p>
          </div>
          {isOnboardingBlocked && (
            <a
              href={onboardingHref}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold"
            >
              <span>Open Onboarding & Application Status</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  // 4. Tenant Login or Authenticated Client ERP
  if (!isAuthenticated || !currentUser) {
    return <LoginView />;
  }

  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ProtectedApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
