import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile, UserRole } from '../types/solar';
import { storageService } from '../services/storage';
import { liveLocationService } from '../services/liveLocationService';
import { apiClient } from '../services/apiClient';
import { resetDailyAttendanceSessionCache } from '../components/hrms/DailyGpsAttendanceTab';
import type {
  EffectiveSubscriptionInfo,
  PortalContextResponse,
  PortalMode,
  SaasOwner,
  TenantBranding
} from '../components/saas/SaasTypes';
import { parseTenantPathFromPathname } from '../../shared/tenantSlugRules';
import {
  canAccessReport,
  getAuthorizedReports,
  getReportDefinition,
  hasPlanEntitlementForReport
} from '../../shared/reportCatalog';
import {
  hasPlanEntitlement,
  resolvePlanModuleForFrontend
} from '../../shared/moduleEntitlements';
import {
  hasSubmenuEntitlement,
  resolveSubmenuKeysForFrontendModule
} from '../../shared/erpMenuCatalog';

export interface RoleDefinition {
  role: UserRole;
  department: string;
  description: string;
  badgeColor: string;
  isFieldWorkerDefault?: boolean;
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    role: 'Admin',
    department: 'Administration',
    description: 'Master system authority, user management, financial approvals & administrative control',
    badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Sales Manager',
    department: 'Sales',
    description: 'Pipeline analytics, commercial quoting, revenue targets & lead assignments',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Sales Executive',
    department: 'Sales',
    description: 'Lead generation, customer site visits, proposal follow-ups & CRM conversion',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Project Manager',
    department: 'Operations',
    description: '14-stage EPC milestones, stage approvals, resource scheduling & contractor oversight',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Site Survey Engineer',
    department: 'Engineering',
    description: 'Site feasibility audits, roof structure load, solar radiance, azimuth & shadow analysis',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'Site Inspector',
    department: 'Engineering',
    description: 'Installation quality audits, safety compliance checks, punchlists & milestone sign-offs',
    badgeColor: 'bg-orange-100 text-orange-800 border-orange-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'Civil Team',
    department: 'Civil',
    description: 'RCC pedestal casting, chemical anchoring, roof penetrations & civil structural safety',
    badgeColor: 'bg-stone-100 text-stone-800 border-stone-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'Structure Team',
    department: 'Structure',
    description: 'Module mounting structures (MMS), column fabrication, tilt torque & wind shear alignment',
    badgeColor: 'bg-orange-100 text-orange-800 border-orange-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'Installation Team',
    department: 'Installation',
    description: 'Solar PV module clamping, string cabling, inter-module jumpering & array leveling',
    badgeColor: 'bg-cyan-100 text-cyan-800 border-cyan-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'Electrical Team',
    department: 'Electrical',
    description: 'On-grid inverters, HT/LT ACDB-DCDB panels, chemical earthing pits & lightning arresters',
    badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'Accountant',
    department: 'Finance',
    description: 'Milestone billing, GST sales invoices, expense vouchers & financial ledger management',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Service Manager',
    department: 'Service',
    description: 'Preventive maintenance, AMC lifecycle renewals, fault SLA telemetry & ticket routing',
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Technician',
    department: 'Service',
    description: 'Field ticket remediation, string inverter replacement, thermal hotspot drone scans',
    badgeColor: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    isFieldWorkerDefault: true
  },
  {
    role: 'HR Manager',
    department: 'HR',
    description: 'Staff directory, field wage payroll, geofence attendance stamps & performance appraisals',
    badgeColor: 'bg-pink-100 text-pink-800 border-pink-300',
    isFieldWorkerDefault: false
  },
  {
    role: 'Customer',
    department: 'Customer',
    description: 'Real-time project milestone tracking, quotation downloads, net-metering status & warranty portal',
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-300',
    isFieldWorkerDefault: false
  }
];

const mapFrontendModuleToPlanModule = resolvePlanModuleForFrontend;

export interface PortalErrorInfo {
  message: string;
  code?: string;
  status?: number;
  url?: string;
  diagnostics?: import('../services/apiClient').ConnectivityDiagnostics | null;
}

export interface AuthContextType {
  currentUser: UserProfile | null;
  currentRole: UserRole;
  loading: boolean;
  isAuthenticated: boolean;
  portalMode: PortalMode;
  portalContext: PortalContextResponse | null;
  portalError: PortalErrorInfo | null;
  retryPortalInit: () => Promise<void>;
  tenantBranding: TenantBranding;
  tenantSubscription: EffectiveSubscriptionInfo | null;
  saasOwner: SaasOwner | null;
  setSaasAuthenticated: (owner: SaasOwner, token: string) => void;
  logoutSaasOwner: () => Promise<void>;
  refreshPortalContext: () => Promise<void>;
  hasPlanModuleAccess: (moduleName: string) => boolean;
  hasPlanSubmenuAccess: (submenuKey: string | string[]) => boolean;
  login: (email: string, pass: string) => Promise<void>;
  register: (
    email: string,
    pass: string,
    name: string,
    role?: UserRole,
    department?: string,
    designation?: string,
    phone?: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updateRole: (newRole: UserRole) => void;
  switchPersona: (profile: UserProfile) => void;
  canAccessModule: (moduleName: string) => boolean;
  hasPermission: (permissionId: string) => boolean;
  canApproveStage: () => boolean;
  canEditFinancials: () => boolean;
  canAccessHR: () => boolean;
  canManageProjectAssignments: () => boolean;
  isAdmin: boolean;
  isCustomer: boolean;
  isFieldStaff: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEFAULT_BRANDING: TenantBranding = {
  companyName: 'Solar Urja ERP',
  logoUrl: ''
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [saasOwner, setSaasOwner] = useState<SaasOwner | null>(null);
  const [portalContext, setPortalContext] = useState<PortalContextResponse | null>(null);
  const [authenticatedSubscription, setAuthenticatedSubscription] = useState<EffectiveSubscriptionInfo | null>(null);
  const [portalError, setPortalError] = useState<PortalErrorInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const saveUserProfile = (profile: UserProfile, token?: string) => {
    setCurrentUser(profile);
    if (token) {
      apiClient.setToken(token);
    }
  };

  const syncTenantSlugFromPortalContext = (ctx: PortalContextResponse | null) => {
    if (ctx && ctx.portalMode === 'TENANT' && ctx.found && ctx.subdomain) {
      apiClient.setOverrideTenantSlug(ctx.subdomain);
    } else {
      apiClient.setOverrideTenantSlug(null);
    }
  };

  const refreshPortalContext = async () => {
    const prevTenantSlug = portalContext?.subdomain || null;
    const ctx = await apiClient.getPublicPortalContext();
    const nextTenantSlug = ctx.portalMode === 'TENANT' && ctx.found ? ctx.subdomain || null : null;

    // Clear stale tenant state immediately if workspace context switched
    if (prevTenantSlug && nextTenantSlug !== prevTenantSlug) {
      setAuthenticatedSubscription(null);
      setCurrentUser(null);
      if (typeof storageService.clearInMemoryData === 'function') {
        storageService.clearInMemoryData();
      }
    }

    syncTenantSlugFromPortalContext(ctx);
    setPortalContext(ctx);
    setPortalError(null);

    if (ctx.portalMode === 'TENANT' && ctx.found) {
      if (ctx.subscription) {
        setAuthenticatedSubscription(ctx.subscription);
      }
      // If a user session is active, refresh subscription + user role directly from backend verify endpoint
      if (currentUser) {
        try {
          const verifyRes = await apiClient.verifySession();
          if (verifyRes.success && verifyRes.user) {
            if (verifyRes.subscription) {
              setAuthenticatedSubscription(verifyRes.subscription);
            }
            const nextRole = verifyRes.user.role || currentUser.role;
            if (
              verifyRes.user.id !== currentUser.id ||
              nextRole !== currentUser.role ||
              verifyRes.user.email !== currentUser.email
            ) {
              setCurrentUser(verifyRes.user);
            }
          } else if (verifyRes.status === 401 || verifyRes.status === 403) {
            setCurrentUser(null);
            setAuthenticatedSubscription(null);
          }
        } catch {
          // Keep freshly fetched portal context subscription if transient error occurs
        }
      }
    } else {
      setAuthenticatedSubscription(null);
    }
  };

  const initializePortalAndSession = async (isCancelled?: () => boolean) => {
    const cancelled = () => Boolean(isCancelled?.());
    if (!cancelled()) {
      setLoading(true);
      setPortalError(null);
    }
    try {
      let ctx: PortalContextResponse;
      try {
        ctx = await apiClient.getPublicPortalContext();
      } catch (err: any) {
        const diagnostics = await apiClient.diagnoseConnectivity();
        if (!cancelled()) {
          setPortalContext(null);
          setAuthenticatedSubscription(null);
          setSaasOwner(null);
          setCurrentUser(null);
          setPortalError({
            message: err?.message || diagnostics.dbMessage || 'Unable to connect to Solar Urja backend / MySQL database.',
            code: err?.code || diagnostics.dbErrorCode || 'PORTAL_INIT_FAILED',
            status: typeof err?.status === 'number' ? err.status : diagnostics.backendStatus,
            url: err?.url || diagnostics.testedUrl,
            diagnostics
          });
        }
        return;
      }

      if (cancelled()) return;
      syncTenantSlugFromPortalContext(ctx);
      setPortalContext(ctx);
      if (typeof document !== 'undefined') {
        document.title =
          ctx.portalMode === 'SAAS_MAIN'
            ? 'Solar Urja SaaS — Central Owner Portal'
            : `${ctx.branding?.companyName || 'Solar Urja ERP'} — Solar Urja ERP`;
      }

      // Branch 1: Main SaaS Owner Control Plane
      if (ctx.portalMode === 'SAAS_MAIN') {
        if (!ctx.saasAuth) {
          const diagnostics = await apiClient.diagnoseConnectivity();
          if (cancelled()) return;
          setPortalError({
            message: diagnostics.dbMessage || 'MySQL database is unavailable. Cannot determine Platform Super Administrator setup status.',
            code: diagnostics.dbErrorCode || 'DB_UNAVAILABLE',
            status: 503,
            url: diagnostics.testedUrl,
            diagnostics
          });
          setSaasOwner(null);
          setCurrentUser(null);
          return;
        }

        const saasRes = await apiClient.verifySaasSession();
        if (cancelled()) return;
        const isBackendFailure =
          !saasRes.success &&
          (saasRes.status === 503 ||
            saasRes.status === 504 ||
            saasRes.status === 0 ||
            saasRes.code === 'DB_UNAVAILABLE' ||
            saasRes.code === 'NON_JSON_API_RESPONSE' ||
            saasRes.code === 'NETWORK_ERROR' ||
            saasRes.code === 'BACKEND_UNREACHABLE' ||
            saasRes.code === 'TIMEOUT');
        if (isBackendFailure) {
          const diagnostics = await apiClient.diagnoseConnectivity();
          if (cancelled()) return;
          setPortalError({
            message: saasRes.message || diagnostics.dbMessage || 'Unable to verify SaaS session against MySQL.',
            code: saasRes.code || diagnostics.dbErrorCode || 'SESSION_VERIFY_FAILED',
            status: saasRes.status,
            url: diagnostics.testedUrl,
            diagnostics
          });
          setSaasOwner(null);
          setCurrentUser(null);
          return;
        }

        if (saasRes.success && saasRes.owner) {
          setSaasOwner(saasRes.owner);
        } else {
          setSaasOwner(null);
        }
        setCurrentUser(null);
        return;
      }

      // Branch 2: Unknown or Subscription-blocked Tenant Subdomain
      if (!ctx.found || (ctx.accessStatus && !ctx.accessStatus.accessAllowed) || (ctx.subscription && !ctx.subscription.accessAllowed)) {
        setCurrentUser(null);
        setAuthenticatedSubscription(null);
        setSaasOwner(null);
        return;
      }

      // Branch 3: Active Client Tenant Subdomain ERP
      let verifyRes = await apiClient.verifySession();
      let retries = 0;
      while (!verifyRes.success && retries < 2) {
        const stopRetrying =
          verifyRes.status === 401 ||
          verifyRes.status === 403 ||
          verifyRes.status === 503 ||
          verifyRes.status === 504 ||
          verifyRes.status === 0 ||
          verifyRes.code === 'DB_UNAVAILABLE' ||
          verifyRes.code === 'NON_JSON_API_RESPONSE' ||
          verifyRes.code === 'NETWORK_ERROR' ||
          verifyRes.code === 'BACKEND_UNREACHABLE' ||
          verifyRes.code === 'TIMEOUT' ||
          verifyRes.message?.includes('401') ||
          verifyRes.message?.includes('403') ||
          verifyRes.message?.includes('No session token') ||
          verifyRes.message?.includes('Authentication required');
        if (stopRetrying) break;
        retries++;
        await new Promise((r) => setTimeout(r, 250 * retries));
        verifyRes = await apiClient.verifySession();
      }

      if (cancelled()) return;

      const isTenantBackendFailure =
        !verifyRes.success &&
        (verifyRes.status === 503 ||
          verifyRes.status === 504 ||
          verifyRes.status === 0 ||
          verifyRes.code === 'DB_UNAVAILABLE' ||
          verifyRes.code === 'NON_JSON_API_RESPONSE' ||
          verifyRes.code === 'NETWORK_ERROR' ||
          verifyRes.code === 'BACKEND_UNREACHABLE' ||
          verifyRes.code === 'TIMEOUT');

      if (isTenantBackendFailure) {
        const diagnostics = await apiClient.diagnoseConnectivity();
        if (cancelled()) return;
        setPortalError({
          message: verifyRes.message || diagnostics.dbMessage || 'Unable to verify tenant session against MySQL.',
          code: verifyRes.code || diagnostics.dbErrorCode || 'SESSION_VERIFY_FAILED',
          status: verifyRes.status,
          url: diagnostics.testedUrl,
          diagnostics
        });
        setCurrentUser(null);
        return;
      }

      if (verifyRes.success && verifyRes.user) {
        const u = verifyRes.user;
        const verifiedProfile: UserProfile = {
          id: u.id,
          employeeId: u.employeeId || (u.customerId ? `CUST-${u.customerId}` : `EMP-${u.id}`),
          name: u.name || 'Solar Team Member',
          email: u.email,
          role: u.role as UserRole,
          phone: u.phone || '',
          department: u.department || (u.role === 'Customer' ? 'Client Portal' : 'Administration'),
          designation: u.designation || u.role,
          isFieldWorker: Boolean(u.isFieldWorker),
          assignedProjects: []
        };
        saveUserProfile(verifiedProfile, verifyRes.token || undefined);
        if (verifyRes.subscription) {
          setAuthenticatedSubscription(verifyRes.subscription);
        }
        void storageService.hydrateCoreBootstrap().catch((syncErr) => {
          console.error('[Auth] Initial MySQL core bootstrap failed:', syncErr);
        });
      } else {
        setCurrentUser(null);
        setAuthenticatedSubscription(null);
      }
    } catch (err: any) {
      if (!cancelled()) {
        setCurrentUser(null);
        setSaasOwner(null);
        setPortalError({
          message: err?.message || 'Unexpected portal initialization error.',
          code: err?.code || 'PORTAL_INIT_FAILED',
          status: err?.status,
          url: err?.url
        });
      }
    } finally {
      if (!cancelled()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let isMounted = true;
    void initializePortalAndSession(() => !isMounted);
    return () => {
      isMounted = false;
    };
  }, []);

  const retryPortalInit = async () => {
    await initializePortalAndSession();
  };

  const setSaasAuthenticated = (owner: SaasOwner, token: string) => {
    apiClient.setSaasToken(token);
    setSaasOwner(owner);
    setPortalError(null);
    void refreshPortalContext().catch(() => {});
  };

  const logoutSaasOwner = async () => {
    await apiClient.logoutSaasOwner();
    setSaasOwner(null);
    void refreshPortalContext().catch(() => {});
  };

  const login = async (email: string, pass: string): Promise<void> => {
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPass = pass.trim();

      const data = await apiClient.login(cleanEmail, cleanPass);
      if (!data.success || !data.user) {
        throw new Error(data.message || 'Invalid email or password.');
      }

      const u = data.user;
      const authenticatedProfile: UserProfile = {
        id: u.id,
        employeeId: u.employeeId || (u.customerId ? `CUST-${u.customerId}` : `EMP-${u.id}`),
        name: u.name || 'Solar Team Member',
        email: u.email,
        role: u.role as UserRole,
        phone: u.phone || '',
        department: u.department || (u.role === 'Customer' ? 'Client Portal' : 'Administration'),
        designation: u.designation || u.role,
        isFieldWorker: Boolean(u.isFieldWorker),
        assignedProjects: []
      };

      resetDailyAttendanceSessionCache();
      saveUserProfile(authenticatedProfile, data.token);
      setAuthenticatedSubscription(data.subscription || null);
      void refreshPortalContext();
      void storageService.hydrateCoreBootstrap({ force: true }).catch((syncErr) => {
        console.error('[Auth] Post-login MySQL core bootstrap failed:', syncErr);
      });
    } catch (err: any) {
      throw new Error(err.message || 'Authentication failed. Please verify credentials.');
    }
  };

  const register = async (
    email: string,
    pass: string,
    name: string,
    role: UserRole = 'Admin',
    department?: string,
    designation?: string,
    phone: string = ''
  ): Promise<void> => {
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPass = pass.trim();
      const cleanName = name.trim();

      const headers = apiClient.getAuthHeaders({ 'Content-Type': 'application/json' });
      const existingToken = apiClient.getToken();
      if (existingToken) {
        headers['x-admin-token'] = existingToken;
      }

      const res = await fetch(`${apiClient.getBaseUrl()}/auth/register`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          password: cleanPass,
          confirmPassword: cleanPass,
          phone,
          department,
          designation
        })
      });

      let data: any = {};
      try {
        const rawText = await res.text();
        data = rawText && rawText.trim() ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(`Registration server returned HTTP ${res.status}.`);
      }

      if (!res.ok || !data.success || !data.user) {
        throw new Error(data.message || data.error || `Registration failed (HTTP ${res.status}).`);
      }

      const u = data.user;
      const newProfile: UserProfile = {
        id: u.id,
        employeeId: u.employeeId || `EMP-ADM-${Date.now().toString().slice(-4)}`,
        name: u.name,
        email: u.email,
        role: (u.role || role) as UserRole,
        phone: u.phone || phone,
        department: u.department || department || 'Administration',
        designation: u.designation || designation || 'Lead Administrator',
        isFieldWorker: false,
        assignedProjects: []
      };

      saveUserProfile(newProfile, data.token);
      setAuthenticatedSubscription(data.subscription || null);
      void storageService.hydrateCoreBootstrap({ force: true }).catch((syncErr) => {
        console.error('[Auth] Post-registration MySQL core bootstrap failed:', syncErr);
      });
    } catch (err: any) {
      throw new Error(err?.message || 'Registration failed.');
    }
  };

  const logout = async (): Promise<void> => {
    setLoading(true);
    try {
      if (currentUser?.id) {
        await liveLocationService.stopDeviceSharing(currentUser, 'logout').catch(() => {});
      }
      liveLocationService.setTrackingEnabled(false);
      storageService.clearInMemoryData();
      resetDailyAttendanceSessionCache();
      try {
        await apiClient.logout();
      } catch {}

      apiClient.setToken(null);
      setCurrentUser(null);
      setAuthenticatedSubscription(null);

      if (typeof window !== 'undefined') {
        const search = window.location.search || '';
        const parsed = parseTenantPathFromPathname(window.location.pathname, import.meta.env.BASE_URL || '/');
        const tenantPrefix = parsed.prefix;
        window.history.replaceState(null, '', `${tenantPrefix}/login${search}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    const clean = email.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      throw new Error('Please provide a valid email address.');
    }
    throw new Error(
      'Self-service password reset requires an administrator; please ask your Workspace Administrator to reset your password in User Management.'
    );
  };

  useEffect(() => {
    if (!currentUser || typeof window === 'undefined') return;
    const syncFieldWorkerFlag = () => {
      try {
        const emps = storageService.getEmployees();
        const users = storageService.getUsers();
        const emailLower = (currentUser.email || '').trim().toLowerCase();
        const matchedEmp = emps.find(
          (e) =>
            e &&
            (e.id === currentUser.id ||
              e.authUid === currentUser.id ||
              (currentUser.employeeId && e.employeeCode === currentUser.employeeId) ||
              (emailLower && (e.email || '').trim().toLowerCase() === emailLower))
        );
        const matchedUser = users.find(
          (u) => u && (u.id === currentUser.id || (emailLower && (u.email || '').trim().toLowerCase() === emailLower))
        );
        const nextFlag = matchedEmp
          ? Boolean(matchedEmp.isFieldWorker)
          : matchedUser
            ? Boolean(matchedUser.isFieldWorker)
            : currentUser.isFieldWorker;
        if (nextFlag !== undefined && Boolean(nextFlag) !== Boolean(currentUser.isFieldWorker)) {
          setCurrentUser((prev) => (prev ? { ...prev, isFieldWorker: Boolean(nextFlag) } : prev));
        }
      } catch {}
    };
    syncFieldWorkerFlag();
    window.addEventListener('solarpulse_employees_updated', syncFieldWorkerFlag);
    window.addEventListener('solarpulse_storage_updated', syncFieldWorkerFlag);
    return () => {
      window.removeEventListener('solarpulse_employees_updated', syncFieldWorkerFlag);
      window.removeEventListener('solarpulse_storage_updated', syncFieldWorkerFlag);
    };
  }, [currentUser?.id, currentUser?.email, currentUser?.employeeId]);

  const updateRole = (newRole: UserRole) => {
    if (!currentUser) return;
    const def = ROLE_DEFINITIONS.find((r) => r.role === newRole);
    const updated: UserProfile = {
      ...currentUser,
      role: newRole,
      department: def?.department || currentUser.department,
      designation: def?.role || currentUser.designation,
      isFieldWorker: Boolean(currentUser.isFieldWorker)
    };
    saveUserProfile(updated);
  };

  const switchPersona = (profile: UserProfile) => {
    if (!currentUser) return;
    const def = ROLE_DEFINITIONS.find((r) => r.role === profile.role);
    const updated: UserProfile = {
      ...currentUser,
      role: profile.role,
      department: profile.department || def?.department || currentUser.department,
      designation: profile.designation || def?.role || currentUser.designation,
      isFieldWorker: Boolean(profile.isFieldWorker)
    };
    saveUserProfile(updated);
  };

  const currentRole: UserRole = currentUser?.role || 'Admin';
  const normalizedRoleLower = String(currentRole || '').trim().toLowerCase();
  const isCustomer = normalizedRoleLower === 'customer' || normalizedRoleLower === 'client';
  const isAdmin = normalizedRoleLower === 'admin' || normalizedRoleLower === 'super admin';
  const isProjectManager = normalizedRoleLower === 'project manager';
  const isFieldStaff = Boolean(currentUser && !isCustomer && currentUser.isFieldWorker);

  const tenantSubscription = authenticatedSubscription || portalContext?.subscription || null;
  const tenantBranding = portalContext?.branding || DEFAULT_BRANDING;
  const portalMode: PortalMode = portalContext?.portalMode || 'SAAS_MAIN';

  // Keep entitlements dynamically synchronized when returning to the browser tab
  useEffect(() => {
    if (portalMode !== 'TENANT' || !currentUser) return;
    let lastCheck = Date.now();
    const onFocus = () => {
      const now = Date.now();
      if (now - lastCheck < 30000) return;
      lastCheck = now;
      refreshPortalContext().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [portalMode, currentUser?.id, portalContext?.subdomain]);

  const hasPlanSubmenuAccess = (submenuKey: string | string[]): boolean => {
    if (!tenantSubscription) {
      return portalMode !== 'TENANT';
    }
    if (!tenantSubscription.accessAllowed) {
      return false;
    }
    return hasSubmenuEntitlement(tenantSubscription, submenuKey);
  };

  const hasPlanModuleAccess = (moduleName: string): boolean => {
    const norm = String(moduleName || '').trim().toLowerCase();
    // Fail closed inside tenant workspaces until subscription entitlements are loaded
    if (!tenantSubscription) {
      return portalMode !== 'TENANT';
    }
    if (!tenantSubscription.accessAllowed) {
      return false;
    }
    const enabled = tenantSubscription.limits?.enabledModules || [];
    const hasExplicitSubmenus = Array.isArray(tenantSubscription.limits?.enabledMenuPermissions);
    if (norm.startsWith('reports_')) {
      const reportId = norm.slice('reports_'.length);
      const reportDef = getReportDefinition(reportId);
      if (!reportDef) return false;
      if (hasExplicitSubmenus) {
        return hasSubmenuEntitlement(tenantSubscription, `reports.${reportId}`);
      }
      return hasPlanEntitlementForReport({
        report: reportDef,
        enabledModules: enabled,
        planCode: tenantSubscription.planCode
      });
    }
    const submenuKeys = resolveSubmenuKeysForFrontendModule(norm);
    if (hasExplicitSubmenus && submenuKeys && submenuKeys.length > 0) {
      return hasSubmenuEntitlement(tenantSubscription, submenuKeys);
    }
    if (norm === 'my_project' || norm === 'my_documents' || norm === 'my_payments') {
      return hasPlanEntitlement(enabled, 'customer_portal');
    }
    if (norm === 'field_tracking') {
      return hasPlanEntitlement(enabled, 'live_tracking');
    }
    if (norm === 'site_survey') {
      return hasPlanEntitlement(enabled, 'survey');
    }
    if (norm === 'service_request') {
      return hasPlanEntitlement(enabled, 'service');
    }
    if (norm === 'roles') {
      return hasPlanEntitlement(enabled, 'settings');
    }
    // Sales & Purchase hub is accessible if either inventory or finance (invoices) is enabled
    if (norm === 'sales_purchase' || norm === 'sales_purchase_hub' || norm === 'sales') {
      return hasPlanEntitlement(enabled, ['inventory', 'finance']);
    }
    const planKey = mapFrontendModuleToPlanModule(norm);
    if (!planKey) return false;
    return hasPlanEntitlement(enabled, planKey);
  };

  const hasPermission = (permissionId: string): boolean => {
    if (isAdmin) return true;
    return storageService.hasAclPermission(currentRole, permissionId);
  };

  const canApproveStage = (): boolean => isAdmin || isProjectManager || hasPermission('projects.stage_approve');

  const canEditFinancials = (): boolean => {
    if (isCustomer) return false;
    return (
      isAdmin ||
      currentRole === 'Accountant' ||
      hasPermission('finance.invoices') ||
      hasPermission('finance.receipts') ||
      hasPermission('finance.ledger') ||
      hasPermission('finance.vendors') ||
      hasPermission('finance.banking')
    );
  };

  const canAccessHR = (): boolean => isAdmin || currentRole === 'HR Manager' || hasPermission('hrms.manage');

  const canManageProjectAssignments = (): boolean => isAdmin || hasPermission('projects.assign_team');

  const canAccessModule = (moduleName: string): boolean => {
    if (!hasPlanModuleAccess(moduleName)) return false;
    if (isAdmin) return true;

    if (isCustomer) {
      if (moduleName === 'customer_portal') return hasPermission('customer_portal.view');
      if (moduleName === 'service' || moduleName === 'service_request') {
        return hasPermission('service.tickets_view') || hasPermission('service.tickets_create');
      }
      if (moduleName === 'customer_control_center' || moduleName === 'my_project' || moduleName === 'my_documents') {
        return hasPermission('projects.view') || hasPermission('customer_portal.view');
      }
      if (moduleName === 'my_payments') {
        return hasPermission('finance.view') || hasPermission('customer_portal.view');
      }
      return false;
    }

    if (moduleName.startsWith('reports_')) {
      const reportDef = getReportDefinition(moduleName.slice('reports_'.length));
      if (!reportDef) return false;
      const enabled = tenantSubscription?.limits?.enabledModules || [];
      return canAccessReport({
        report: reportDef,
        enabledModules: enabled,
        planCode: tenantSubscription?.planCode,
        role: currentRole,
        isAdmin,
        isCustomer,
        hasPermission
      });
    }

    switch (moduleName) {
      case 'dashboard':
        return hasPermission('dashboard.view');
      case 'customer_control_center':
        return hasPermission('control_center.view');
      case 'customer_portal':
        return hasPermission('customer_portal.view');
      case 'live_tracking':
      case 'field_tracking':
        return hasPermission('live_tracking.view');
      case 'crm_leads':
      case 'leads':
        return hasPermission('crm.leads.view') || hasPermission('crm.leads.manage');
      case 'crm_customers':
      case 'customers':
        return hasPermission('crm.customers.view') || hasPermission('crm.customers.manage');
      case 'crm_quotations':
      case 'quotations':
        return (
          hasPermission('crm.quotations.view') ||
          hasPermission('crm.quotations.create') ||
          hasPermission('crm.quotations.approve')
        );
      case 'crm':
        return (
          hasPermission('crm.leads.view') ||
          hasPermission('crm.leads.manage') ||
          hasPermission('crm.customers.view') ||
          hasPermission('crm.customers.manage') ||
          hasPermission('crm.quotations.view') ||
          hasPermission('crm.quotations.create') ||
          hasPermission('crm.quotations.approve')
        );
      case 'sales_purchase_hub':
        return hasPermission('inventory.hub_view');
      case 'sales_bom':
      case 'bom':
        return hasPermission('inventory.bom_edit') || hasPermission('inventory.bom_manage');
      case 'sales_invoices':
        return hasPermission('finance.invoices') || hasPermission('finance.view');
      case 'vendor_sales_invoices':
        return isAdmin || String(currentUser?.role || '').trim().toUpperCase() === 'SUPER ADMIN';
      case 'sales_returns':
        return hasPermission('inventory.sales_returns') || hasPermission('finance.invoices') || hasPermission('finance.view') || isAdmin;
      case 'purchase_vendors':
      case 'vendors':
        return hasPermission('inventory.vendors_view') || hasPermission('inventory.vendors_manage');
      case 'purchase_orders':
      case 'purchase':
        return hasPermission('inventory.purchase_orders');
      case 'purchase_returns':
        return hasPermission('inventory.purchase_returns') || hasPermission('inventory.purchase_orders') || hasPermission('finance.vendors') || isAdmin;
      case 'inventory_products':
        return hasPermission('inventory.view') || hasPermission('inventory.products_manage');
      case 'inventory_stock':
      case 'inventory':
        return hasPermission('inventory.view') || hasPermission('inventory.manage');
      case 'warehouse_management':
        return hasPermission('inventory.warehouses_manage') || hasPermission('inventory.view');
      case 'sales_purchase':
      case 'sales':
        return (
          hasPermission('inventory.hub_view') ||
          hasPermission('inventory.bom_edit') ||
          hasPermission('inventory.bom_manage') ||
          hasPermission('inventory.vendors_view') ||
          hasPermission('inventory.vendors_manage') ||
          hasPermission('inventory.purchase_orders') ||
          hasPermission('inventory.sales_returns') ||
          hasPermission('inventory.purchase_returns') ||
          hasPermission('inventory.products_manage') ||
          hasPermission('inventory.view') ||
          hasPermission('inventory.manage') ||
          hasPermission('inventory.warehouses_manage') ||
          hasPermission('finance.invoices') ||
          isAdmin
        );
      case 'projects_all':
        return hasPermission('projects.view');
      case 'projects_stage_filtered':
      case 'workflow':
        return hasPermission('projects.workflows_view');
      case 'projects':
        return hasPermission('projects.view') || hasPermission('projects.workflows_view');
      case 'site_survey':
        return hasPermission('survey.view') || hasPermission('survey.submit') || hasPermission('survey.approve');
      case 'finance':
      case 'invoices':
      case 'accounting':
        return (
          hasPermission('finance.view') ||
          hasPermission('finance.invoices') ||
          hasPermission('finance.receipts') ||
          hasPermission('finance.audit') ||
          hasPermission('finance.expenses') ||
          hasPermission('finance.ledger') ||
          hasPermission('finance.vendors') ||
          hasPermission('finance.banking') ||
          hasPermission('finance.tax') ||
          hasPermission('finance.budgets') ||
          hasPermission('finance.assets') ||
          hasPermission('finance.project_costing') ||
          hasPermission('finance.reports') ||
          hasPermission('finance.settings')
        );
      case 'hrms':
      case 'employees':
      case 'attendance':
      case 'payroll':
        return (
          hasPermission('hrms.view') ||
          hasPermission('hrms.manage') ||
          hasPermission('hrms.payroll') ||
          hasPermission('hrms.attendance_punch') ||
          hasPermission('hrms.leave_apply') ||
          hasPermission('hrms.leave_review')
        );
      case 'service':
        return (
          hasPermission('service.tickets_view') ||
          hasPermission('service.tickets_create') ||
          hasPermission('service.tickets_resolve')
        );
      case 'amc':
        return hasPermission('service.amc_manage');
      case 'reports': {
        const enabled = tenantSubscription?.limits?.enabledModules || [];
        return (
          getAuthorizedReports({
            enabledModules: enabled,
            planCode: tenantSubscription?.planCode,
            role: currentRole,
            isAdmin,
            isCustomer,
            hasPermission
          }).filter((r) => hasPlanSubmenuAccess(`reports.${r.id}`)).length > 0
        );
      }
      case 'users':
        return hasPermission('users.view') || hasPermission('users.manage');
      case 'settings':
      case 'roles':
        return (
          hasPermission('settings.manage') ||
          hasPermission('settings.acl_manage') ||
          hasPermission('settings.database') ||
          isAdmin
        );
      default:
        return false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        currentRole,
        loading,
        isAuthenticated: Boolean(currentUser),
        portalMode,
        portalContext,
        portalError,
        retryPortalInit,
        tenantBranding,
        tenantSubscription,
        saasOwner,
        setSaasAuthenticated,
        logoutSaasOwner,
        refreshPortalContext,
        hasPlanModuleAccess,
        hasPlanSubmenuAccess,
        login,
        register,
        logout,
        resetPassword,
        updateRole,
        switchPersona,
        canAccessModule,
        hasPermission,
        canApproveStage,
        canEditFinancials,
        canAccessHR,
        canManageProjectAssignments,
        isAdmin,
        isCustomer,
        isFieldStaff
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export function getRoleDefaultPath(role?: UserRole): string {
  const norm = String(role || '').trim().toLowerCase();
  if (norm === 'customer' || norm === 'client') return '/customer-portal';
  return '/dashboard';
}
