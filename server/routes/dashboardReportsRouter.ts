import { Router, Request, Response } from 'express';
import { dbManager } from '../mysqlDatabase';
import { saasService } from '../services/saasService';
import { RequestWithTenant } from '../middleware/tenantContext';
import { DEFAULT_TENANT_ID, getCurrentTenantId } from '../utils/tenantRequestContext';
import {
  REPORT_CATALOG,
  ReportDefinition,
  canAccessReport,
  canExportReportsForContext,
  getAuthorizedReports,
  getReportDefinition,
  hasPlanEntitlementForReport,
  isHrOrAdminRole,
  isSensitiveFinancialRole,
  normalizePlanTier
} from '../../shared/reportCatalog';
import { hasSubmenuEntitlement } from '../../shared/erpMenuCatalog';

export const dashboardReportsRouter = Router();

export interface DashboardReportsDeps {
  db: {
    getCustomers: () => Promise<any[]>;
    getLeads: () => Promise<any[]>;
    getProjects: (options?: { summary?: boolean; projectId?: string }) => Promise<any[]>;
    getSurveys: () => Promise<any[]>;
    getProducts: () => Promise<any[]>;
    getVendors: () => Promise<any[]>;
    getPurchaseOrders: () => Promise<any[]>;
    getSalesInvoices: () => Promise<any[]>;
    getPayments: () => Promise<any[]>;
    getExpenses: () => Promise<any[]>;
    getEmployees: () => Promise<any[]>;
    getAttendance: (options?: any) => Promise<any[]>;
    getPayslips: () => Promise<any[]>;
    getServiceTickets: () => Promise<any[]>;
    getAMCContracts: () => Promise<any[]>;
    getWorkforceLocations: () => Promise<any[]>;
    getNotifications: () => Promise<any[]>;
    getAclConfig?: () => Promise<any>;
    hasAclPermission: (role: string, perm: string | string[], fallbackRoles?: string[]) => Promise<boolean>;
  };
  getTenantUsageStats: (tenantId: string) => Promise<{
    usersCount: number;
    employeesCount?: number;
    customersCount: number;
    projectsCount: number;
    activeProjectsCount: number;
    leadsCount: number;
    invoicesCount: number;
    storageUsedBytes?: number;
    storageUsedMb: number;
  }>;
}

function isCustomerActor(user: any): boolean {
  const accountType = String(user?.accountType || '').toUpperCase();
  const role = String(user?.role || '').toUpperCase();
  return accountType === 'CUSTOMER' || role === 'CUSTOMER' || role === 'CLIENT';
}

function isAdminActor(user: any): boolean {
  const role = String(user?.role || '').trim().toUpperCase();
  return role === 'ADMIN' || role === 'SUPER ADMIN';
}

function normalizeRoleLower(user: any): string {
  return String(user?.role || '').trim().toLowerCase();
}

function isProjectAssignedToActor(project: any, user: any): boolean {
  if (!project || !user) return false;
  const uid = String(user.id || '').trim().toLowerCase();
  const empId = String(user.employeeId || '').trim().toLowerCase();
  const email = String(user.email || '').trim().toLowerCase();
  const name = String(user.name || '').trim().toLowerCase();
  const haystacks: string[] = [];

  if (project.assignedManagerId) haystacks.push(String(project.assignedManagerId).toLowerCase());
  if (project.assignedManagerName) haystacks.push(String(project.assignedManagerName).toLowerCase());
  if (project.assignedEngineerId) haystacks.push(String(project.assignedEngineerId).toLowerCase());
  if (project.siteEngineer) haystacks.push(String(project.siteEngineer).toLowerCase());
  if (project.surveyEngineer) haystacks.push(String(project.surveyEngineer).toLowerCase());

  if (Array.isArray(project.assignedTeam)) {
    for (const m of project.assignedTeam) {
      if (typeof m === 'string') haystacks.push(m.toLowerCase());
      else if (m && typeof m === 'object') {
        if (m.id) haystacks.push(String(m.id).toLowerCase());
        if (m.userId) haystacks.push(String(m.userId).toLowerCase());
        if (m.employeeId) haystacks.push(String(m.employeeId).toLowerCase());
        if (m.email) haystacks.push(String(m.email).toLowerCase());
        if (m.name) haystacks.push(String(m.name).toLowerCase());
      }
    }
  }
  if (project.assigned_team_json && typeof project.assigned_team_json === 'string') {
    haystacks.push(project.assigned_team_json.toLowerCase());
  }

  return (
    (uid && haystacks.some((h) => h === uid || h.includes(uid))) ||
    (empId && haystacks.some((h) => h === empId || h.includes(empId))) ||
    (email && haystacks.some((h) => h === email || h.includes(email))) ||
    (name && name.length > 2 && haystacks.some((h) => h === name || h.includes(name)))
  );
}

function isRecordOwnedByActor(rec: any, user: any, fieldKeys: string[]): boolean {
  if (!rec || !user) return false;
  const uid = String(user.id || '').trim().toLowerCase();
  const empId = String(user.employeeId || '').trim().toLowerCase();
  const email = String(user.email || '').trim().toLowerCase();
  const name = String(user.name || '').trim().toLowerCase();
  for (const key of fieldKeys) {
    const val = String(rec?.[key] ?? '').trim().toLowerCase();
    if (!val) continue;
    if (uid && val === uid) return true;
    if (empId && val === empId) return true;
    if (email && val === email) return true;
    if (name && name.length > 2 && val === name) return true;
  }
  return false;
}

function parseDateOnly(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function inDateRange(rawDate: unknown, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  const d = parseDateOnly(rawDate);
  if (!d) return false;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const trimmed = s.replace(/\r?\n/g, ' ');
  const formulaSafe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function buildCsvBuffer(columns: { key: string; label: string }[], rows: Record<string, any>[]): string {
  const header = columns.map((c) => sanitizeCsvCell(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => sanitizeCsvCell(row[c.key])).join(',')
  );
  return [header, ...lines].join('\n');
}

async function resolveActorPermissionSet(
  db: DashboardReportsDeps['db'],
  user: any
): Promise<Set<string>> {
  const role = String(user?.role || '').trim();
  const isAdmin = isAdminActor(user);
  const permsToCheck = Array.from(
    new Set([
      'dashboard.view',
      'crm.leads.view',
      'crm.leads.manage',
      'crm.customers.view',
      'crm.customers.manage',
      'crm.quotations.view',
      'projects.view',
      'projects.workflows_view',
      'survey.view',
      'survey.submit',
      'survey.approve',
      'inventory.view',
      'inventory.manage',
      'inventory.purchase_orders',
      'inventory.vendors_view',
      'finance.view',
      'finance.invoices',
      'finance.receipts',
      'finance.expenses',
      'finance.reports',
      'finance.audit',
      'hrms.view',
      'hrms.manage',
      'hrms.payroll',
      'hrms.attendance_punch',
      'live_tracking.view',
      'service.tickets_view',
      'service.tickets_create',
      'service.tickets_resolve',
      'service.amc_manage',
      'reports.view',
      'reports.sales',
      'reports.purchase',
      'reports.product_stock',
      'reports.customer_ledger',
      'reports.vendor_ledger',
      'reports.income_summary',
      'reports.expense_summary',
      'reports.payroll',
      'reports.monthly_attendance',
      'reports.leads',
      'reports.projects',
      'reports.export',
      'users.view',
      'users.manage',
      'settings.manage'
    ])
  );

  const granted = new Set<string>();
  if (isAdmin) {
    permsToCheck.forEach((p) => granted.add(p));
    return granted;
  }

  await Promise.all(
    permsToCheck.map(async (perm) => {
      try {
        const ok = await db.hasAclPermission(role, perm, []);
        if (ok) granted.add(perm);
      } catch {
        // Deny on lookup failure
      }
    })
  );

  return granted;
}

function getMonthKey(rawDate: unknown): string {
  const d = parseDateOnly(rawDate);
  if (!d) return '';
  return d.slice(0, 7);
}

function getRecentMonths(count = 6): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function formatMonthShort(ym: string): string {
  const [y, m] = ym.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Math.max(0, Math.min(11, Number(m || 1) - 1));
  return `${names[idx]} ${String(y || '').slice(-2)}`;
}

function getSubscriptionContext(req: RequestWithTenant) {
  const sub = req.portalContext?.subscription || null;
  const enabledModules = Array.isArray(sub?.limits?.enabledModules)
    ? sub!.limits.enabledModules.map((m) => String(m || '').toLowerCase())
    : [];
  const enabledMenuPermissions = Array.isArray(sub?.limits?.enabledMenuPermissions)
    ? sub!.limits.enabledMenuPermissions.map((k) => String(k || '').toLowerCase())
    : null;
  const planCode = sub?.planCode || null;
  const planName = sub?.planName || 'Subscription';
  const planTier = normalizePlanTier(planCode, enabledModules);
  const tenantId = req.portalContext?.tenantId || getCurrentTenantId() || DEFAULT_TENANT_ID;
  return { sub, enabledModules, enabledMenuPermissions, planCode, planName, planTier, tenantId };
}

function makeFieldScopedChecker(user: any): boolean {
  const r = normalizeRoleLower(user);
  return [
    'site survey engineer',
    'site inspector',
    'civil team',
    'structure team',
    'installation team',
    'electrical team',
    'technician'
  ].includes(r);
}

export function createDashboardReportsRouter(deps: DashboardReportsDeps): Router {
  const router = Router();
  const { db, getTenantUsageStats } = deps;

  // =========================================================================
  // GET /api/dashboard/summary
  // Authoritative, tenant-isolated, plan-entitled & role-scoped dashboard data
  // =========================================================================
  router.get('/dashboard/summary', async (req: RequestWithTenant, res: Response) => {
    try {
      const user = (req as any).user;
      if (!user) {
        return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      }
      if (isCustomerActor(user)) {
        return res.status(403).json({ success: false, code: 'STAFF_ONLY', message: 'Customers must use the Customer Portal.' });
      }

      const { sub, enabledModules, planCode, planName, planTier, tenantId } = getSubscriptionContext(req);
      const hasMod = (m: string) => enabledModules.includes(m.toLowerCase());
      const isAdmin = isAdminActor(user);
      const role = String(user.role || 'Staff');
      const roleLower = normalizeRoleLower(user);
      const isFieldScoped = makeFieldScopedChecker(user);
      const isSalesRole = roleLower === 'sales manager' || roleLower === 'sales executive';
      const isProjectRole = roleLower === 'project manager';
      const isServiceRole = roleLower === 'service manager' || roleLower === 'technician';
      const isFinanceRole = isSensitiveFinancialRole(role);
      const isHrRole = isHrOrAdminRole(role);

      const grantedPerms = await resolveActorPermissionSet(db, user);
      const hasPerm = (p: string) => isAdmin || grantedPerms.has(p);

      // Module visibility combines subscription entitlement + role ACL
      const allowCrm = hasMod('crm') && (isAdmin || isSalesRole || isProjectRole || hasPerm('crm.leads.view') || hasPerm('crm.leads.manage'));
      const allowCustomers = hasMod('crm') && (isAdmin || isSalesRole || isProjectRole || isServiceRole || hasPerm('crm.customers.view') || hasPerm('crm.customers.manage'));
      const allowProjects = hasMod('projects') && (isAdmin || isProjectRole || isSalesRole || isFieldScoped || isServiceRole || hasPerm('projects.view') || hasPerm('projects.workflows_view'));
      const allowSurveys = hasMod('survey') && (isAdmin || isProjectRole || isSalesRole || roleLower === 'site survey engineer' || roleLower === 'site inspector' || hasPerm('survey.view') || hasPerm('survey.submit') || hasPerm('survey.approve'));
      const allowInventory = hasMod('inventory') && (isAdmin || isProjectRole || isFinanceRole || hasPerm('inventory.view') || hasPerm('inventory.manage') || hasPerm('inventory.purchase_orders'));
      const allowFinance = hasMod('finance') && isFinanceRole && (isAdmin || hasPerm('finance.view') || hasPerm('finance.invoices') || hasPerm('finance.receipts') || hasPerm('finance.expenses') || hasPerm('finance.reports'));
      const allowHrms = hasMod('hrms') && (isAdmin || isHrRole || hasPerm('hrms.view') || hasPerm('hrms.manage') || hasPerm('hrms.attendance_punch'));
      const allowHrPrivate = hasMod('hrms') && isHrRole;
      const allowLiveTracking = hasMod('live_tracking') && (isAdmin || isProjectRole || isHrRole || isServiceRole || hasPerm('live_tracking.view'));
      const allowService = hasMod('service') && (isAdmin || isServiceRole || isProjectRole || hasPerm('service.tickets_view') || hasPerm('service.tickets_resolve'));
      const allowAmc = hasMod('amc') && (isAdmin || isServiceRole || isProjectRole || hasPerm('service.amc_manage'));

      // Query only entitled & authorized tables in parallel
      const [
        usage,
        leads,
        customers,
        projects,
        surveys,
        products,
        purchaseOrders,
        salesInvoices,
        payments,
        expenses,
        employees,
        attendance,
        payslips,
        serviceTickets,
        amcContracts,
        liveLocations,
        notifications
      ] = await Promise.all([
        (isAdmin || hasPerm('settings.manage') || isProjectRole)
          ? getTenantUsageStats(tenantId).catch(() => null)
          : Promise.resolve(null),
        allowCrm ? db.getLeads().catch(() => []) : Promise.resolve([]),
        allowCustomers ? db.getCustomers().catch(() => []) : Promise.resolve([]),
        allowProjects ? db.getProjects({ summary: true }).catch(() => []) : Promise.resolve([]),
        allowSurveys ? db.getSurveys().catch(() => []) : Promise.resolve([]),
        allowInventory ? db.getProducts().catch(() => []) : Promise.resolve([]),
        allowInventory ? db.getPurchaseOrders().catch(() => []) : Promise.resolve([]),
        allowFinance ? db.getSalesInvoices().catch(() => []) : Promise.resolve([]),
        allowFinance ? db.getPayments().catch(() => []) : Promise.resolve([]),
        allowFinance ? db.getExpenses().catch(() => []) : Promise.resolve([]),
        (allowHrPrivate) ? db.getEmployees().catch(() => []) : Promise.resolve([]),
        allowHrms ? db.getAttendance().catch(() => []) : Promise.resolve([]),
        allowHrPrivate ? db.getPayslips().catch(() => []) : Promise.resolve([]),
        allowService ? db.getServiceTickets().catch(() => []) : Promise.resolve([]),
        allowAmc ? db.getAMCContracts().catch(() => []) : Promise.resolve([]),
        allowLiveTracking ? db.getWorkforceLocations().catch(() => []) : Promise.resolve([]),
        db.getNotifications().catch(() => [])
      ]);

      const todayStr = new Date().toISOString().slice(0, 10);
      const currentMonth = todayStr.slice(0, 7);

      const modulesData: Record<string, any> = {};
      const charts: Record<string, any> = {};
      const alerts: { id: string; severity: 'info' | 'warning' | 'critical'; module: string; title: string; detail: string; actionView?: string }[] = [];
      const pendingTasks: { id: string; module: string; title: string; meta: string; status: string; actionView?: string }[] = [];

      // 1. CRM Leads
      if (allowCrm) {
        const scopedLeads = (isAdmin || roleLower === 'sales manager' || roleLower === 'project manager')
          ? leads
          : leads.filter((l: any) =>
              isRecordOwnedByActor(l, user, ['assignedToId', 'assignedTo', 'assignedRepId', 'assignedRep', 'ownerId', 'createdBy']) ||
              !l.assignedTo
            );
        const total = scopedLeads.length;
        const won = scopedLeads.filter((l: any) => String(l.status || '').toUpperCase() === 'WON').length;
        const lost = scopedLeads.filter((l: any) => String(l.status || '').toUpperCase() === 'LOST').length;
        const active = total - won - lost;
        const pipelineKw = scopedLeads
          .filter((l: any) => !['WON', 'LOST'].includes(String(l.status || '').toUpperCase()))
          .reduce((s: number, l: any) => s + Number(l.solarCapacityKw || l.capacityKw || 0), 0);
        const conversionRate = total > 0 ? Math.round((won / total) * 1000) / 10 : 0;
        const followUpsDue = scopedLeads.filter((l: any) => {
          const st = String(l.status || '').toUpperCase();
          if (st === 'WON' || st === 'LOST') return false;
          const fd = parseDateOnly(l.nextFollowUpDate || l.followUpDate);
          return Boolean(fd && fd <= todayStr);
        });

        modulesData.crm = {
          totalLeads: total,
          activeLeads: active,
          wonLeads: won,
          lostLeads: lost,
          pipelineKw: Number(pipelineKw.toFixed(1)),
          conversionRate,
          followUpsDue: followUpsDue.length,
          ...(isAdmin || isSalesRole ? {
            estimatedPipelineValue: Number(
              scopedLeads
                .filter((l: any) => !['WON', 'LOST'].includes(String(l.status || '').toUpperCase()))
                .reduce((s: number, l: any) => s + Number(l.estimatedValue || 0), 0)
                .toFixed(2)
            )
          } : {})
        };

        const stageBuckets: Record<string, number> = {
          NEW: 0,
          CONTACTED: 0,
          SURVEY: 0,
          PROPOSAL: 0,
          NEGOTIATION: 0,
          WON: 0,
          LOST: 0
        };
        for (const l of scopedLeads) {
          const st = String(l.status || 'NEW').toUpperCase();
          if (st.includes('SURVEY')) stageBuckets.SURVEY++;
          else if (st.includes('PROPOSAL')) stageBuckets.PROPOSAL++;
          else if (st.includes('NEGOT')) stageBuckets.NEGOTIATION++;
          else if (stageBuckets[st] !== undefined) stageBuckets[st]++;
          else stageBuckets.NEW++;
        }
        charts.leadFunnel = Object.entries(stageBuckets).map(([stage, count]) => ({ stage, count }));

        if (followUpsDue.length > 0) {
          alerts.push({
            id: 'alert-lead-followups',
            severity: 'warning',
            module: 'crm',
            title: `${followUpsDue.length} lead follow-up${followUpsDue.length === 1 ? '' : 's'} due`,
            detail: 'Review overdue or today’s scheduled prospect calls in CRM.',
            actionView: 'crm_leads'
          });
          followUpsDue.slice(0, 3).forEach((l: any) => {
            pendingTasks.push({
              id: `task-lead-${l.id}`,
              module: 'CRM',
              title: `Follow up: ${l.customerName || l.companyName || 'Lead'}`,
              meta: `${l.solarCapacityKw || l.capacityKw || 0} kW · ${parseDateOnly(l.nextFollowUpDate || l.followUpDate) || 'Today'}`,
              status: String(l.status || 'OPEN'),
              actionView: 'crm_leads'
            });
          });
        }
      }

      // 2. Customers
      if (allowCustomers) {
        const activeCustomers = customers.length;
        const recentCount = customers.filter((c: any) => {
          const d = parseDateOnly(c.createdAt);
          return d && d.startsWith(currentMonth);
        }).length;
        modulesData.customers = {
          totalCustomers: activeCustomers,
          newThisMonth: recentCount
        };
      }

      // 3. Projects
      if (allowProjects) {
        const scopedProjects = (isAdmin || isProjectRole || isSalesRole)
          ? projects
          : projects.filter((p: any) => isProjectAssignedToActor(p, user));

        const total = scopedProjects.length;
        const isDone = (p: any) => ['COMPLETED', 'HANDOVER', 'CLOSED'].includes(String(p.status || '').toUpperCase()) ||
          ['final_handover', 'service_amc'].includes(String(p.currentStageKey || '').toLowerCase());
        const completed = scopedProjects.filter(isDone).length;
        const delayed = scopedProjects.filter((p: any) => String(p.status || '').toUpperCase() === 'DELAYED').length;
        const active = Math.max(0, total - completed);
        const totalCapacityKw = scopedProjects.reduce((s: number, p: any) => s + Number(p.capacityKw || 0), 0);

        modulesData.projects = {
          totalProjects: total,
          activeProjects: active,
          completedProjects: completed,
          delayedProjects: delayed,
          totalCapacityKw: Number(totalCapacityKw.toFixed(1)),
          scopedToAssigned: !(isAdmin || isProjectRole || isSalesRole),
          ...(allowFinance ? {
            contractValue: Number(scopedProjects.reduce((s: number, p: any) => s + Number(p.totalValue || 0), 0).toFixed(2))
          } : {})
        };

        const stages: Record<string, number> = {
          Survey: 0,
          Planning: 0,
          Civil: 0,
          Installation: 0,
          Electrical: 0,
          Metering: 0,
          Done: 0
        };
        for (const p of scopedProjects) {
          const st = String(p.currentStageKey || '').toLowerCase();
          if (st === 'site_survey') stages.Survey++;
          else if (st === 'civil_work' || st === 'structure_fabrication') stages.Civil++;
          else if (st === 'solar_installation') stages.Installation++;
          else if (st.includes('electrical') || st.includes('inverter') || st.includes('acdb') || st.includes('earthing') || st.includes('lightning')) stages.Electrical++;
          else if (st.includes('meter')) stages.Metering++;
          else if (isDone(p)) stages.Done++;
          else stages.Planning++;
        }
        charts.projectPipeline = Object.entries(stages).map(([stage, count]) => ({ stage, count }));

        if (delayed > 0) {
          alerts.push({
            id: 'alert-delayed-projects',
            severity: 'critical',
            module: 'projects',
            title: `${delayed} delayed project${delayed === 1 ? '' : 's'}`,
            detail: 'Active installations are flagged past target completion.',
            actionView: 'projects_all'
          });
        }
        scopedProjects
          .filter((p: any) => !isDone(p))
          .slice(0, 3)
          .forEach((p: any) => {
            pendingTasks.push({
              id: `task-proj-${p.id}`,
              module: 'Projects',
              title: p.projectTitle || p.projectCode || p.customerName || 'Active Project',
              meta: `${Number(p.capacityKw || 0)} kW · ${String(p.currentStageName || p.currentStageKey || p.status || 'Active').replace(/_/g, ' ')}`,
              status: String(p.status || 'ACTIVE'),
              actionView: 'projects_all'
            });
          });
      }

      // 4. Site Surveys
      if (allowSurveys) {
        const scopedSurveys = (isAdmin || isProjectRole || isSalesRole)
          ? surveys
          : surveys.filter((s: any) => isRecordOwnedByActor(s, user, ['engineerId', 'engineerName']));
        const pending = scopedSurveys.filter((s: any) => ['PENDING', 'DRAFT', 'SCHEDULED'].includes(String(s.status || 'PENDING').toUpperCase())).length;
        const approved = scopedSurveys.filter((s: any) => ['APPROVED', 'COMPLETED'].includes(String(s.status || '').toUpperCase())).length;
        modulesData.surveys = {
          totalSurveys: scopedSurveys.length,
          pendingSurveys: pending,
          approvedSurveys: approved,
          scopedToAssigned: !(isAdmin || isProjectRole || isSalesRole)
        };
        if (pending > 0) {
          pendingTasks.push({
            id: 'task-surveys-pending',
            module: 'Site Survey',
            title: `${pending} site survey${pending === 1 ? '' : 's'} awaiting completion or approval`,
            meta: 'Site feasibility records',
            status: 'PENDING',
            actionView: 'site_survey'
          });
        }
      }

      // 5. Inventory & Purchases (Growth+)
      if (allowInventory) {
        const lowStockItems = products.filter((p: any) => {
          const cur = Number(p.currentStock ?? p.stockQuantity ?? 0);
          const min = Number(p.minStockLevel ?? p.reorderLevel ?? 5);
          return cur <= min;
        });
        const outOfStockCount = products.filter((p: any) => Number(p.currentStock ?? p.stockQuantity ?? 0) <= 0).length;
        const openPos = purchaseOrders.filter((po: any) => !['RECEIVED', 'CANCELLED', 'CLOSED'].includes(String(po.status || '').toUpperCase()));
        modulesData.inventory = {
          totalProducts: products.length,
          lowStockCount: lowStockItems.length,
          outOfStockCount,
          openPurchaseOrders: openPos.length,
          totalPurchaseOrders: purchaseOrders.length,
          ...(isFinanceRole ? {
            stockValuation: Number(
              products
                .reduce((s: number, p: any) => s + Number(p.currentStock ?? 0) * Number(p.purchasePrice ?? p.unitPrice ?? 0), 0)
                .toFixed(2)
            )
          } : {})
        };
        if (lowStockItems.length > 0) {
          alerts.push({
            id: 'alert-low-stock',
            severity: outOfStockCount > 0 ? 'critical' : 'warning',
            module: 'inventory',
            title: `${lowStockItems.length} item${lowStockItems.length === 1 ? '' : 's'} at or below reorder level`,
            detail: outOfStockCount > 0 ? `${outOfStockCount} currently out of stock.` : 'Restock before upcoming installations.',
            actionView: 'inventory_stock'
          });
        }
      }

      // 6. Finance & Payments (Growth+, strictly Admin & Accountant / finance perms)
      if (allowFinance) {
        const paidPayments = payments.filter((p: any) => String(p.status || '').toUpperCase() === 'PAID');
        const pendingPayments = payments.filter((p: any) => ['PENDING', 'OVERDUE', 'PARTIAL'].includes(String(p.status || '').toUpperCase()));
        const overdueInvoices = salesInvoices.filter((inv: any) => {
          const st = String(inv.paymentStatus || inv.status || '').toUpperCase();
          if (st === 'PAID' || st === 'CANCELLED') return false;
          const due = parseDateOnly(inv.dueDate);
          return Boolean(due && due < todayStr);
        });
        const totalInvoiced = salesInvoices
          .filter((i: any) => String(i.status || '').toUpperCase() !== 'CANCELLED')
          .reduce((s: number, i: any) => s + Number(i.totalAmount ?? i.grandTotal ?? 0), 0);
        const totalCollected = paidPayments.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const totalPendingReceivable = pendingPayments.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const totalExpenses = expenses.reduce((s: number, e: any) => s + Number(e.amount ?? e.totalAmount ?? 0), 0);

        modulesData.finance = {
          totalInvoices: salesInvoices.length,
          overdueInvoices: overdueInvoices.length,
          totalInvoiced: Number(totalInvoiced.toFixed(2)),
          totalCollected: Number(totalCollected.toFixed(2)),
          pendingReceivables: Number(totalPendingReceivable.toFixed(2)),
          totalExpenses: Number(totalExpenses.toFixed(2)),
          netCashFlow: Number((totalCollected - totalExpenses).toFixed(2))
        };

        const months = getRecentMonths(6);
        charts.cashFlow = months.map((ym) => {
          const income = paidPayments
            .filter((p: any) => getMonthKey(p.paymentDate || p.paidAt || p.createdAt) === ym)
            .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
          const expense = expenses
            .filter((e: any) => getMonthKey(e.expenseDate || e.date || e.createdAt) === ym)
            .reduce((s: number, e: any) => s + Number(e.amount ?? e.totalAmount ?? 0), 0);
          return {
            month: formatMonthShort(ym),
            income: Math.round(income),
            expense: Math.round(expense)
          };
        });

        if (overdueInvoices.length > 0) {
          alerts.push({
            id: 'alert-overdue-invoices',
            severity: 'critical',
            module: 'finance',
            title: `${overdueInvoices.length} overdue invoice${overdueInvoices.length === 1 ? '' : 's'}`,
            detail: 'Outstanding customer payments past their due date.',
            actionView: 'finance'
          });
        }
      }

      // 7. HRMS & Attendance (Pro+)
      if (allowHrms) {
        const scopedAttendance = allowHrPrivate
          ? attendance
          : attendance.filter((a: any) => isRecordOwnedByActor(a, user, ['employeeId', 'userId', 'employeeEmail', 'email', 'employeeName']));
        const todayRecords = scopedAttendance.filter((a: any) => parseDateOnly(a.date || a.attendanceDate) === todayStr);
        const presentToday = todayRecords.filter((a: any) => {
          const st = String(a.status || '').toUpperCase();
          return st === 'PRESENT' || st === 'FIELD VISIT' || st === 'LATE' || st === 'HALF DAY';
        }).length;
        const monthPresent = scopedAttendance.filter((a: any) => {
          const ym = getMonthKey(a.date || a.attendanceDate);
          const st = String(a.status || '').toUpperCase();
          return ym === currentMonth && (st === 'PRESENT' || st === 'FIELD VISIT' || st === 'LATE' || st === 'HALF DAY');
        }).length;

        modulesData.hrms = {
          todayAttendanceCount: todayRecords.length,
          presentToday,
          monthPresentDays: monthPresent,
          scopedToSelf: !allowHrPrivate,
          ...(allowHrPrivate ? {
            totalEmployees: employees.length,
            activeEmployees: employees.filter((e: any) => String(e.status || 'ACTIVE').toUpperCase() !== 'INACTIVE').length,
            monthlyPayrollTotal: Number(
              payslips
                .filter((p: any) => String(p.month || p.period || '').includes(currentMonth) || getMonthKey(p.createdAt) === currentMonth)
                .reduce((s: number, p: any) => s + Number(p.netSalary ?? p.netPay ?? 0), 0)
                .toFixed(2)
            )
          } : {})
        };

        if (allowHrPrivate) {
          const attBuckets: Record<string, number> = {
            Present: 0,
            'Field Visit': 0,
            Late: 0,
            'Half Day': 0,
            Absent: 0
          };
          for (const a of scopedAttendance.filter((r: any) => getMonthKey(r.date || r.attendanceDate) === currentMonth)) {
            const st = String(a.status || '').toUpperCase();
            if (st === 'PRESENT') attBuckets.Present++;
            else if (st.includes('FIELD')) attBuckets['Field Visit']++;
            else if (st === 'LATE') attBuckets.Late++;
            else if (st.includes('HALF')) attBuckets['Half Day']++;
            else if (st === 'ABSENT') attBuckets.Absent++;
          }
          charts.attendanceSummary = Object.entries(attBuckets).map(([status, count]) => ({ status, count }));
        }
      }

      // 8. Live Field Tracking (Pro+)
      if (allowLiveTracking) {
        const online = liveLocations.filter((l: any) => Boolean(l.isOnline)).length;
        const sharing = liveLocations.filter((l: any) => Boolean(l.isOnline) && Boolean(l.isSharingLocation)).length;
        modulesData.liveTracking = {
          trackedStaff: liveLocations.length,
          onlineStaff: online,
          sharingGps: sharing
        };
      }

      // 9. Service Tickets (Starter basic + Growth+ full)
      if (allowService) {
        const scopedTickets = (isAdmin || roleLower === 'service manager' || roleLower === 'project manager')
          ? serviceTickets
          : serviceTickets.filter((t: any) =>
              isRecordOwnedByActor(t, user, ['assignedToId', 'assignedTechnicianId', 'assignedTechnician', 'technicianId', 'technicianName'])
            );
        const openTickets = scopedTickets.filter((t: any) => !['RESOLVED', 'CLOSED'].includes(String(t.status || '').toUpperCase()));
        const resolvedTickets = scopedTickets.filter((t: any) => ['RESOLVED', 'CLOSED'].includes(String(t.status || '').toUpperCase()));
        const highPriorityOpen = openTickets.filter((t: any) => ['HIGH', 'CRITICAL', 'URGENT'].includes(String(t.priority || '').toUpperCase())).length;

        modulesData.service = {
          totalTickets: scopedTickets.length,
          openTickets: openTickets.length,
          resolvedTickets: resolvedTickets.length,
          highPriorityOpen,
          scopedToAssigned: !(isAdmin || roleLower === 'service manager' || roleLower === 'project manager')
        };

        if (highPriorityOpen > 0) {
          alerts.push({
            id: 'alert-high-priority-tickets',
            severity: 'warning',
            module: 'service',
            title: `${highPriorityOpen} high-priority service ticket${highPriorityOpen === 1 ? '' : 's'} open`,
            detail: 'Assign technicians or inspect SLA status in Service Management.',
            actionView: 'service'
          });
        }
        openTickets.slice(0, 2).forEach((t: any) => {
          pendingTasks.push({
            id: `task-ticket-${t.id}`,
            module: 'Service',
            title: t.subject || t.issueTitle || t.ticketCode || 'Service Ticket',
            meta: `${t.customerName || 'Client'} · ${String(t.priority || 'MEDIUM')}`,
            status: String(t.status || 'OPEN'),
            actionView: 'service'
          });
        });
      }

      // 10. AMC Contracts (Pro+)
      if (allowAmc) {
        const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
        const active = amcContracts.filter((a: any) => String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
        const expiringSoon = active.filter((a: any) => {
          const end = parseDateOnly(a.endDate || a.renewalDate);
          return Boolean(end && end >= todayStr && end <= in30Days);
        });
        modulesData.amc = {
          totalContracts: amcContracts.length,
          activeContracts: active.length,
          expiringIn30Days: expiringSoon.length,
          ...(isFinanceRole ? {
            annualContractValue: Number(active.reduce((s: number, a: any) => s + Number(a.annualAmount ?? a.contractValue ?? 0), 0).toFixed(2))
          } : {})
        };
        if (expiringSoon.length > 0) {
          alerts.push({
            id: 'alert-amc-expiring',
            severity: 'warning',
            module: 'amc',
            title: `${expiringSoon.length} AMC contract${expiringSoon.length === 1 ? '' : 's'} expiring within 30 days`,
            detail: 'Schedule renewal outreach with customers.',
            actionView: 'service'
          });
        }
      }

      // Recent activity strictly filtered to allowed modules / actor
      const recentActivities = (Array.isArray(notifications) ? notifications : [])
        .filter((n: any) => {
          if (isAdmin) return true;
          const type = String(n.type || n.category || '').toLowerCase();
          if (type.includes('payroll') || type.includes('salary')) return allowHrPrivate;
          if (type.includes('finance') || type.includes('invoice') || type.includes('payment') || type.includes('expense')) return allowFinance;
          return true;
        })
        .slice(0, 8)
        .map((n: any) => ({
          id: String(n.id || ''),
          title: String(n.title || n.subject || 'Activity update'),
          message: String(n.message || n.description || ''),
          type: String(n.type || n.category || 'GENERAL'),
          createdAt: n.createdAt || n.timestamp || ''
        }));

      // Authorized quick actions
      const quickActions: { id: string; label: string; targetView: string; module: string }[] = [];
      if (allowCrm) quickActions.push({ id: 'qa-leads', label: 'Manage Leads', targetView: 'crm_leads', module: 'crm' });
      if (allowCustomers) quickActions.push({ id: 'qa-customers', label: 'Customers', targetView: 'crm_customers', module: 'crm' });
      if (allowProjects) quickActions.push({ id: 'qa-projects', label: 'Projects', targetView: 'projects_all', module: 'projects' });
      if (allowSurveys) quickActions.push({ id: 'qa-surveys', label: 'Site Surveys', targetView: 'site_survey', module: 'survey' });
      if (allowInventory) quickActions.push({ id: 'qa-inventory', label: 'Inventory & Stock', targetView: 'inventory_stock', module: 'inventory' });
      if (allowFinance) quickActions.push({ id: 'qa-finance', label: 'Finance Ledger', targetView: 'finance', module: 'finance' });
      if (allowHrms) quickActions.push({ id: 'qa-hrms', label: allowHrPrivate ? 'HRMS & Payroll' : 'My Attendance', targetView: 'hrms', module: 'hrms' });
      if (allowLiveTracking) quickActions.push({ id: 'qa-tracking', label: 'Live Tracking', targetView: 'live_tracking', module: 'live_tracking' });
      if (allowService) quickActions.push({ id: 'qa-service', label: allowAmc ? 'Service & AMC' : 'Service Tickets', targetView: 'service', module: 'service' });
      if (hasMod('reports')) quickActions.push({ id: 'qa-reports', label: 'Reports', targetView: 'reports', module: 'reports' });

      // Quotas & remaining capacity (for Admins / permitted roles)
      const limits = sub?.limits || null;
      const quotas = limits && usage ? {
        users: {
          used: usage.usersCount,
          limit: limits.maxUsers,
          remaining: Math.max(0, limits.maxUsers - usage.usersCount)
        },
        storageMb: {
          used: Number(Number(usage.storageUsedMb || 0).toFixed(1)),
          limit: limits.maxStorageMb,
          remaining: Number(Math.max(0, limits.maxStorageMb - Number(usage.storageUsedMb || 0)).toFixed(1))
        },
        activeProjects: {
          used: usage.activeProjectsCount,
          limit: limits.maxActiveProjects,
          remaining: Math.max(0, limits.maxActiveProjects - usage.activeProjectsCount)
        },
        leads: {
          used: usage.leadsCount,
          limit: limits.maxLeads,
          remaining: Math.max(0, limits.maxLeads - usage.leadsCount)
        },
        warehouses: {
          used: usage.warehousesCount ?? 0,
          limit: (limits as any).maxWarehouses ?? 1,
          remaining: Math.max(0, ((limits as any).maxWarehouses ?? 1) - (usage.warehousesCount ?? 0))
        },
        branches: {
          used: usage.branchesCount ?? 0,
          limit: limits.maxBranches ?? null,
          remaining: limits.maxBranches ? Math.max(0, limits.maxBranches - (usage.branchesCount ?? 0)) : 0
        }
      } : null;

      res.json({
        success: true,
        generatedAt: new Date().toISOString(),
        actor: {
          id: user.id,
          name: user.name,
          role,
          isAdmin
        },
        plan: {
          code: planCode || planTier,
          name: planName,
          tier: planTier,
          status: sub?.effectiveStatus || 'ACTIVE',
          daysUntilExpiry: sub?.daysUntilExpiry ?? null,
          endDate: sub?.endDate || null
        },
        enabledModules,
        permissions: {
          canViewFinance: allowFinance,
          canViewHrPrivate: allowHrPrivate,
          canExportData: canExportReportsForContext({ enabledModules, isAdmin, hasPermission: hasPerm }),
          canManageSubscription: isAdmin || hasPerm('settings.manage')
        },
        quotas,
        modules: modulesData,
        charts,
        alerts: alerts.slice(0, 8),
        pendingTasks: pendingTasks.slice(0, 8),
        recentActivities,
        quickActions: quickActions.slice(0, 8)
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'DASHBOARD_SUMMARY_ERROR',
        message: err?.message || 'Failed to load dashboard summary.'
      });
    }
  });

  // =========================================================================
  // GET /api/reports/catalog
  // Returns the authoritative list of reports this tenant + user can access
  // =========================================================================
  router.get('/reports/catalog', async (req: RequestWithTenant, res: Response) => {
    try {
      const user = (req as any).user;
      if (!user) {
        return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      }
      if (isCustomerActor(user)) {
        return res.status(403).json({ success: false, code: 'REPORTS_ACCESS_DENIED', message: 'Reports are not available for customer accounts.' });
      }

      const { sub, enabledModules, planCode, planName, planTier } = getSubscriptionContext(req);
      const isAdmin = isAdminActor(user);
      const role = String(user.role || '');
      const grantedPerms = await resolveActorPermissionSet(db, user);
      const hasPerm = (p: string) => isAdmin || grantedPerms.has(p);

      const reports = getAuthorizedReports({
        enabledModules,
        planCode,
        role,
        isAdmin,
        isCustomer: false,
        hasPermission: hasPerm
      }).filter((r) => hasSubmenuEntitlement(sub, `reports.${r.id}`));

      const canExport =
        hasSubmenuEntitlement(sub, 'data_export.reports_csv') &&
        canExportReportsForContext({
          enabledModules,
          isAdmin,
          hasPermission: hasPerm
        });

      res.json({
        success: true,
        plan: { code: planCode || planTier, name: planName, tier: planTier },
        enabledModules,
        canExport,
        totalCatalogCount: REPORT_CATALOG.length,
        reports
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'REPORTS_CATALOG_ERROR',
        message: err?.message || 'Failed to load report catalog.'
      });
    }
  });

  // =========================================================================
  // GET /api/reports/data/:reportId
  // Server-enforced report query endpoint supporting date/status/search filters
  // and Enterprise-gated CSV export (?export=csv)
  // =========================================================================
  router.get('/reports/data/:reportId', async (req: RequestWithTenant, res: Response) => {
    try {
      const user = (req as any).user;
      if (!user) {
        return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      }
      if (isCustomerActor(user)) {
        return res.status(403).json({ success: false, code: 'REPORTS_ACCESS_DENIED', message: 'Reports are not available for customer accounts.' });
      }

      const reportId = String(req.params.reportId || '').trim().toLowerCase();
      const report: ReportDefinition | undefined = getReportDefinition(reportId);
      if (!report) {
        return res.status(404).json({ success: false, code: 'REPORT_NOT_FOUND', message: `Report "${reportId}" does not exist.` });
      }

      const { sub, enabledModules, planCode, planName, planTier } = getSubscriptionContext(req);
      const isAdmin = isAdminActor(user);
      const role = String(user.role || '');
      const roleLower = normalizeRoleLower(user);

      // 1. Plan & module/submenu entitlement gate (server authoritative)
      if (!hasPlanEntitlementForReport({ report, enabledModules, planCode }) || !hasSubmenuEntitlement(sub, `reports.${report.id}`)) {
        return res.status(403).json({
          success: false,
          code: 'MODULE_NOT_IN_PLAN',
          reportId: report.id,
          requiredModules: report.requiredModules,
          minTier: report.minTier,
          message: `The "${report.label}" is not enabled in your active "${planName}" subscription package.`
        });
      }

      // 2. Role & ACL permission gate
      const grantedPerms = await resolveActorPermissionSet(db, user);
      const hasPerm = (p: string) => isAdmin || grantedPerms.has(p);

      if (!canAccessReport({
        report,
        enabledModules,
        planCode,
        role,
        isAdmin,
        isCustomer: false,
        hasPermission: hasPerm
      })) {
        return res.status(403).json({
          success: false,
          code: 'REPORT_PERMISSION_DENIED',
          reportId: report.id,
          message: `Your role (${role}) is not authorized to view the "${report.label}".`
        });
      }

      // 3. Export entitlement gate (Enterprise `data_export` module + `reports.export`)
      const wantCsv = String(req.query.export || req.query.format || '').trim().toLowerCase() === 'csv';
      const canExport = canExportReportsForContext({ enabledModules, isAdmin, hasPermission: hasPerm });
      if (wantCsv) {
        if (!enabledModules.includes('data_export') || !hasSubmenuEntitlement(sub, 'data_export.reports_csv')) {
          return res.status(403).json({
            success: false,
            code: 'MODULE_NOT_IN_PLAN',
            module: 'data_export',
            message: `Report CSV export is not enabled in your active "${planName}" subscription package.`
          });
        }
        if (!canExport) {
          return res.status(403).json({
            success: false,
            code: 'EXPORT_PERMISSION_DENIED',
            message: `Your role (${role}) does not have permission to export report data.`
          });
        }
      }

      const fromDate = parseDateOnly(req.query.fromDate);
      const toDate = parseDateOnly(req.query.toDate);
      const statusFilter = String(req.query.status || 'ALL').trim().toUpperCase();
      const search = String(req.query.q || req.query.name || '').trim().toLowerCase();

      const matchesSearch = (values: unknown[]) => {
        if (!search) return true;
        return values.some((v) => String(v ?? '').toLowerCase().includes(search));
      };

      let columns: { key: string; label: string; align?: 'left' | 'right' }[] = [];
      let rows: Record<string, any>[] = [];
      let summary: { label: string; value: string | number; numeric?: boolean }[] = [];
      let chartSeries: { name: string; value: number }[] = [];

      if (report.id === 'customers') {
        const all = await db.getCustomers().catch(() => []);
        const filtered = all.filter((c: any) => {
          if (!inDateRange(c.createdAt, fromDate, toDate)) return false;
          const cat = String(c.customerType || c.category || 'RESIDENTIAL').toUpperCase();
          if (statusFilter !== 'ALL' && cat !== statusFilter) return false;
          return matchesSearch([c.name, c.companyName, c.phone, c.email, c.city, c.customerCode]);
        });
        const typeCounts: Record<string, number> = {};
        filtered.forEach((c: any) => {
          const cat = String(c.customerType || c.category || 'RESIDENTIAL').toUpperCase();
          typeCounts[cat] = (typeCounts[cat] || 0) + 1;
        });
        chartSeries = Object.entries(typeCounts).map(([name, value]) => ({ name, value }));
        columns = [
          { key: 'name', label: 'Customer' },
          { key: 'company', label: 'Company' },
          { key: 'type', label: 'Segment' },
          { key: 'phone', label: 'Phone' },
          { key: 'city', label: 'City' },
          { key: 'createdAt', label: 'Added On' }
        ];
        rows = filtered.map((c: any) => ({
          id: c.id,
          name: c.name || '—',
          company: c.companyName || '—',
          type: String(c.customerType || c.category || 'RESIDENTIAL').toUpperCase(),
          phone: c.phone || '—',
          city: c.city || '—',
          createdAt: parseDateOnly(c.createdAt) || '—'
        }));
        summary = [
          { label: 'Total Customers', value: all.length, numeric: true },
          { label: 'Matching Filter', value: filtered.length, numeric: true },
          { label: 'Commercial / Industrial', value: filtered.filter((c: any) => ['COMMERCIAL', 'INDUSTRIAL'].includes(String(c.customerType || c.category || '').toUpperCase())).length, numeric: true }
        ];
      } else if (report.id === 'site_surveys') {
        const all = await db.getSurveys().catch(() => []);
        const scoped = (isAdmin || roleLower === 'project manager' || roleLower === 'sales manager')
          ? all
          : all.filter((s: any) => isRecordOwnedByActor(s, user, ['engineerId', 'engineerName']));
        const filtered = scoped.filter((s: any) => {
          if (!inDateRange(s.surveyDate || s.createdAt, fromDate, toDate)) return false;
          const st = String(s.status || 'PENDING').toUpperCase();
          if (statusFilter !== 'ALL' && st !== statusFilter) return false;
          return matchesSearch([s.engineerName, s.siteAddress, s.locationName, s.roofType, s.projectId, s.customerId]);
        });
        const statusMap: Record<string, number> = {};
        let totalKw = 0;
        filtered.forEach((s: any) => {
          const st = String(s.status || 'PENDING').toUpperCase();
          statusMap[st] = (statusMap[st] || 0) + 1;
          totalKw += Number(s.recommendedCapacityKw || 0);
        });
        chartSeries = Object.entries(statusMap).map(([name, value]) => ({ name, value }));
        columns = [
          { key: 'surveyDate', label: 'Date' },
          { key: 'location', label: 'Site Location' },
          { key: 'engineer', label: 'Survey Engineer' },
          { key: 'roofType', label: 'Roof Type' },
          { key: 'recommendedKw', label: 'Recommended kW', align: 'right' },
          { key: 'status', label: 'Status' }
        ];
        rows = filtered.map((s: any) => ({
          id: s.id,
          surveyDate: parseDateOnly(s.surveyDate || s.createdAt) || '—',
          location: s.locationName || s.siteAddress || '—',
          engineer: s.engineerName || '—',
          roofType: s.roofType || '—',
          recommendedKw: Number(s.recommendedCapacityKw || 0).toFixed(1),
          status: String(s.status || 'PENDING').toUpperCase()
        }));
        summary = [
          { label: 'Total Surveys', value: scoped.length, numeric: true },
          { label: 'Filtered Records', value: filtered.length, numeric: true },
          { label: 'Approved / Completed', value: filtered.filter((s: any) => ['APPROVED', 'COMPLETED'].includes(String(s.status || '').toUpperCase())).length, numeric: true },
          { label: 'Recommended Capacity', value: `${totalKw.toFixed(1)} kW`, numeric: true }
        ];
      } else if (report.id === 'service_tickets') {
        const all = await db.getServiceTickets().catch(() => []);
        const scoped = (isAdmin || roleLower === 'service manager' || roleLower === 'project manager')
          ? all
          : all.filter((t: any) =>
              isRecordOwnedByActor(t, user, ['assignedToId', 'assignedTechnicianId', 'assignedTechnician', 'technicianId', 'technicianName'])
            );
        const filtered = scoped.filter((t: any) => {
          if (!inDateRange(t.createdAt, fromDate, toDate)) return false;
          const st = String(t.status || 'OPEN').toUpperCase();
          if (statusFilter !== 'ALL' && st !== statusFilter) return false;
          return matchesSearch([t.ticketId, t.ticketCode, t.customerName, t.subject, t.issueTitle, t.issueDescription, t.assignedTechnician]);
        });
        const statusCounts: Record<string, number> = {};
        filtered.forEach((t: any) => {
          const st = String(t.status || 'OPEN').toUpperCase();
          statusCounts[st] = (statusCounts[st] || 0) + 1;
        });
        chartSeries = Object.entries(statusCounts).map(([name, value]) => ({ name, value }));
        columns = [
          { key: 'ticketCode', label: 'Ticket #' },
          { key: 'customer', label: 'Customer' },
          { key: 'issue', label: 'Issue' },
          { key: 'priority', label: 'Priority' },
          { key: 'technician', label: 'Assigned To' },
          { key: 'status', label: 'Status' },
          { key: 'createdAt', label: 'Opened' }
        ];
        rows = filtered.map((t: any) => ({
          id: t.id,
          ticketCode: t.ticketCode || t.ticketId || t.id,
          customer: t.customerName || '—',
          issue: t.subject || t.issueTitle || t.category || 'Service request',
          priority: String(t.priority || 'MEDIUM').toUpperCase(),
          technician: t.assignedTechnician || t.technicianName || 'Unassigned',
          status: String(t.status || 'OPEN').toUpperCase(),
          createdAt: parseDateOnly(t.createdAt) || '—'
        }));
        const openCount = filtered.filter((t: any) => !['RESOLVED', 'CLOSED'].includes(String(t.status || '').toUpperCase())).length;
        const resolvedCount = filtered.length - openCount;
        summary = [
          { label: 'Total Tickets', value: filtered.length, numeric: true },
          { label: 'Open / Active', value: openCount, numeric: true },
          { label: 'Resolved / Closed', value: resolvedCount, numeric: true },
          { label: 'Resolution Rate', value: `${filtered.length > 0 ? Math.round((resolvedCount / filtered.length) * 100) : 0}%`, numeric: true }
        ];
      } else if (report.id === 'amc_contracts') {
        const all = await db.getAMCContracts().catch(() => []);
        const today = new Date().toISOString().slice(0, 10);
        const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
        const canSeeValue = isSensitiveFinancialRole(role);
        const filtered = all.filter((a: any) => {
          if (!inDateRange(a.startDate || a.createdAt, fromDate, toDate)) return false;
          const st = String(a.status || 'ACTIVE').toUpperCase();
          const end = parseDateOnly(a.endDate || a.renewalDate);
          if (statusFilter === 'EXPIRING_SOON') {
            if (!(st === 'ACTIVE' && end && end >= today && end <= in30)) return false;
          } else if (statusFilter !== 'ALL' && st !== statusFilter) {
            return false;
          }
          return matchesSearch([a.amcCode, a.contractNumber, a.customerName, a.projectTitle, a.planName]);
        });
        const statusCounts: Record<string, number> = {};
        let totalAnnual = 0;
        filtered.forEach((a: any) => {
          const st = String(a.status || 'ACTIVE').toUpperCase();
          statusCounts[st] = (statusCounts[st] || 0) + 1;
          totalAnnual += Number(a.annualAmount || 0);
        });
        chartSeries = Object.entries(statusCounts).map(([name, value]) => ({ name, value }));
        columns = [
          { key: 'amcCode', label: 'Contract #' },
          { key: 'customer', label: 'Customer' },
          { key: 'planName', label: 'Plan' },
          { key: 'visits', label: 'Visits' },
          { key: 'endDate', label: 'Renewal / End' },
          ...(canSeeValue ? [{ key: 'annualValue', label: 'Annual Value', align: 'right' as const }] : []),
          { key: 'status', label: 'Status' }
        ];
        rows = filtered.map((a: any) => ({
          id: a.id,
          amcCode: a.amcCode || a.contractNumber || a.id,
          customer: a.customerName || '—',
          planName: a.planName || 'Standard AMC',
          visits: `${Number(a.visitsCompleted || 0)} / ${Number(a.totalVisits || 4)}`,
          endDate: parseDateOnly(a.endDate || a.renewalDate) || '—',
          ...(canSeeValue ? { annualValue: `₹${Number(a.annualAmount || 0).toLocaleString('en-IN')}` } : {}),
          status: String(a.status || 'ACTIVE').toUpperCase()
        }));
        summary = [
          { label: 'Contracts', value: filtered.length, numeric: true },
          { label: 'Active', value: filtered.filter((a: any) => String(a.status || '').toUpperCase() === 'ACTIVE').length, numeric: true },
          {
            label: 'Expiring in 30d',
            value: filtered.filter((a: any) => {
              const end = parseDateOnly(a.endDate || a.renewalDate);
              return String(a.status || '').toUpperCase() === 'ACTIVE' && end && end >= today && end <= in30;
            }).length,
            numeric: true
          },
          ...(canSeeValue ? [{ label: 'Annual Value', value: `₹${Math.round(totalAnnual).toLocaleString('en-IN')}`, numeric: true }] : [])
        ];
      } else if (report.id === 'live_tracking') {
        const all = await db.getWorkforceLocations().catch(() => []);
        const filtered = all.filter((l: any) => {
          if (statusFilter === 'ONLINE' && !l.isOnline) return false;
          if (statusFilter === 'SHARING' && !(l.isOnline && l.isSharingLocation)) return false;
          if (statusFilter === 'OFFLINE' && l.isOnline) return false;
          return matchesSearch([l.name, l.role, l.employeeCode, l.activity, l.status]);
        });
        const onlineCnt = filtered.filter((l: any) => Boolean(l.isOnline)).length;
        const sharingCnt = filtered.filter((l: any) => Boolean(l.isOnline) && Boolean(l.isSharingLocation)).length;
        const offlineCnt = filtered.length - onlineCnt;
        chartSeries = [
          { name: 'Sharing GPS', value: sharingCnt },
          { name: 'Online Idle', value: Math.max(0, onlineCnt - sharingCnt) },
          { name: 'Offline', value: offlineCnt }
        ];
        columns = [
          { key: 'name', label: 'Employee' },
          { key: 'role', label: 'Role' },
          { key: 'state', label: 'State' },
          { key: 'coordinates', label: 'Coordinates' },
          { key: 'battery', label: 'Battery', align: 'right' },
          { key: 'lastSeen', label: 'Last Seen' }
        ];
        rows = filtered.map((l: any) => ({
          id: l.userId || l.employeeId || l.name,
          name: l.name || 'Field Staff',
          role: l.role || 'Field',
          state: l.isOnline ? (l.isSharingLocation ? 'SHARING GPS' : 'ONLINE') : 'OFFLINE',
          coordinates: (l.latitude && l.longitude) ? `${Number(l.latitude).toFixed(4)}, ${Number(l.longitude).toFixed(4)}` : '—',
          battery: l.batteryLevel != null ? `${l.batteryLevel}%` : '—',
          lastSeen: l.lastSeenAt ? String(l.lastSeenAt).replace('T', ' ').slice(0, 16) : '—'
        }));
        summary = [
          { label: 'Tracked Staff', value: filtered.length, numeric: true },
          { label: 'Online', value: onlineCnt, numeric: true },
          { label: 'Sharing GPS', value: sharingCnt, numeric: true },
          { label: 'Offline', value: offlineCnt, numeric: true }
        ];
      } else if (report.id === 'analytics') {
        const allowFin = enabledModules.includes('finance') && isSensitiveFinancialRole(role);
        const allowCrm = enabledModules.includes('crm');
        const allowProj = enabledModules.includes('projects');
        const allowSrv = enabledModules.includes('service');
        const [leads, projects, invoices, payments, tickets] = await Promise.all([
          allowCrm ? db.getLeads().catch(() => []) : Promise.resolve([]),
          allowProj ? db.getProjects({ summary: true }).catch(() => []) : Promise.resolve([]),
          allowFin ? db.getSalesInvoices().catch(() => []) : Promise.resolve([]),
          allowFin ? db.getPayments().catch(() => []) : Promise.resolve([]),
          allowSrv ? db.getServiceTickets().catch(() => []) : Promise.resolve([])
        ]);

        const wonLeads = leads.filter((l: any) => String(l.status || '').toUpperCase() === 'WON').length;
        const convRate = leads.length > 0 ? Math.round((wonLeads / leads.length) * 1000) / 10 : 0;
        const totalKw = projects.reduce((s: number, p: any) => s + Number(p.capacityKw || 0), 0);
        const completedProj = projects.filter((p: any) => ['COMPLETED', 'HANDOVER'].includes(String(p.status || '').toUpperCase())).length;
        const invoiced = invoices.filter((i: any) => String(i.status || '').toUpperCase() !== 'CANCELLED').reduce((s: number, i: any) => s + Number(i.totalAmount ?? i.grandTotal ?? 0), 0);
        const collected = payments.filter((p: any) => String(p.status || '').toUpperCase() === 'PAID').reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const collectionPct = invoiced > 0 ? Math.round((collected / invoiced) * 1000) / 10 : 0;
        const resolvedTickets = tickets.filter((t: any) => ['RESOLVED', 'CLOSED'].includes(String(t.status || '').toUpperCase())).length;
        const slaPct = tickets.length > 0 ? Math.round((resolvedTickets / tickets.length) * 1000) / 10 : 0;

        const metricRows: Record<string, any>[] = [];
        if (allowCrm) metricRows.push({ id: 'm-crm', module: 'CRM', metric: 'Lead Conversion Rate', value: `${convRate}%`, detail: `${wonLeads} won of ${leads.length} total leads` });
        if (allowProj) metricRows.push({ id: 'm-proj', module: 'Projects', metric: 'Installed & Contracted Capacity', value: `${totalKw.toFixed(1)} kW`, detail: `${completedProj} completed of ${projects.length} projects` });
        if (allowFin) {
          metricRows.push({ id: 'm-fin-col', module: 'Finance', metric: 'Collection Efficiency', value: `${collectionPct}%`, detail: `₹${Math.round(collected).toLocaleString('en-IN')} collected of ₹${Math.round(invoiced).toLocaleString('en-IN')}` });
        }
        if (allowSrv) metricRows.push({ id: 'm-srv', module: 'Service', metric: 'Ticket Resolution Rate', value: `${slaPct}%`, detail: `${resolvedTickets} resolved of ${tickets.length} tickets` });

        rows = metricRows.filter((r) => matchesSearch([r.module, r.metric, r.detail]));
        columns = [
          { key: 'module', label: 'Module' },
          { key: 'metric', label: 'KPI' },
          { key: 'value', label: 'Value', align: 'right' },
          { key: 'detail', label: 'Basis' }
        ];
        summary = [
          ...(allowCrm ? [{ label: 'Lead Conversion', value: `${convRate}%`, numeric: true }] : []),
          ...(allowProj ? [{ label: 'Total kW', value: `${totalKw.toFixed(1)} kW`, numeric: true }] : []),
          ...(allowFin ? [{ label: 'Collection Rate', value: `${collectionPct}%`, numeric: true }] : []),
          ...(allowSrv ? [{ label: 'Ticket SLA', value: `${slaPct}%`, numeric: true }] : [])
        ];
        chartSeries = [
          ...(allowCrm ? [{ name: 'Lead Conv %', value: convRate }] : []),
          ...(allowProj && projects.length > 0 ? [{ name: 'Proj Done %', value: Math.round((completedProj / projects.length) * 100) }] : []),
          ...(allowFin ? [{ name: 'Collection %', value: collectionPct }] : []),
          ...(allowSrv ? [{ name: 'Ticket SLA %', value: slaPct }] : [])
        ];
      } else if (report.id === 'financial_statements') {
        const [invoices, payments, expenses, purchaseOrders] = await Promise.all([
          db.getSalesInvoices().catch(() => []),
          db.getPayments().catch(() => []),
          db.getExpenses().catch(() => []),
          enabledModules.includes('inventory') ? db.getPurchaseOrders().catch(() => []) : Promise.resolve([])
        ]);

        const filtInv = invoices.filter((i: any) => inDateRange(i.invoiceDate || i.createdAt, fromDate, toDate) && String(i.status || '').toUpperCase() !== 'CANCELLED');
        const filtPay = payments.filter((p: any) => inDateRange(p.paymentDate || p.paidAt || p.createdAt, fromDate, toDate));
        const filtExp = expenses.filter((e: any) => inDateRange(e.expenseDate || e.date || e.createdAt, fromDate, toDate));
        const filtPo = purchaseOrders.filter((p: any) => inDateRange(p.orderDate || p.createdAt, fromDate, toDate) && String(p.status || '').toUpperCase() !== 'CANCELLED');

        const invoicedRevenue = filtInv.reduce((s: number, i: any) => s + Number(i.totalAmount ?? i.grandTotal ?? 0), 0);
        const gstOutput = filtInv.reduce((s: number, i: any) => s + Number(i.taxAmount ?? i.gstAmount ?? 0), 0);
        const collectedCash = filtPay.filter((p: any) => String(p.status || '').toUpperCase() === 'PAID').reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const receivables = filtPay.filter((p: any) => String(p.status || '').toUpperCase() !== 'PAID').reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const operatingExpenses = filtExp.reduce((s: number, e: any) => s + Number(e.amount ?? e.totalAmount ?? 0), 0);
        const poTotal = filtPo.reduce((s: number, p: any) => s + Number(p.totalAmount ?? p.grandTotal ?? 0), 0);
        const netSurplus = invoicedRevenue - operatingExpenses;

        const baseRows = [
          { id: 'f-rev', category: 'Revenue', lineItem: 'Gross Invoiced Sales (Incl. GST)', status: 'PAID', amountNum: invoicedRevenue, amount: `₹${Math.round(invoicedRevenue).toLocaleString('en-IN')}` },
          { id: 'f-gst', category: 'Tax', lineItem: 'Output GST Collected / Billed', status: 'PENDING', amountNum: gstOutput, amount: `₹${Math.round(gstOutput).toLocaleString('en-IN')}` },
          { id: 'f-cash', category: 'Cash Flow', lineItem: 'Realized Customer Receipts', status: 'PAID', amountNum: collectedCash, amount: `₹${Math.round(collectedCash).toLocaleString('en-IN')}` },
          { id: 'f-rec', category: 'Receivables', lineItem: 'Pending Customer Milestones', status: 'PENDING', amountNum: receivables, amount: `₹${Math.round(receivables).toLocaleString('en-IN')}` },
          { id: 'f-exp', category: 'Expenses', lineItem: 'Operating & Project Expenses', status: 'PAID', amountNum: operatingExpenses, amount: `₹${Math.round(operatingExpenses).toLocaleString('en-IN')}` },
          ...(enabledModules.includes('inventory') ? [{ id: 'f-po', category: 'Procurement', lineItem: 'Purchase Order Commitments', status: 'PENDING', amountNum: poTotal, amount: `₹${Math.round(poTotal).toLocaleString('en-IN')}` }] : []),
          { id: 'f-net', category: 'Summary', lineItem: 'Net Invoiced Margin (Sales − Expenses)', status: netSurplus >= 0 ? 'PAID' : 'PENDING', amountNum: netSurplus, amount: `₹${Math.round(netSurplus).toLocaleString('en-IN')}` }
        ];

        rows = baseRows.filter((r) => {
          if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
          return matchesSearch([r.category, r.lineItem]);
        });
        columns = [
          { key: 'category', label: 'Section' },
          { key: 'lineItem', label: 'Line Item' },
          { key: 'status', label: 'Classification' },
          { key: 'amount', label: 'Amount (INR)', align: 'right' }
        ];
        summary = [
          { label: 'Invoiced Revenue', value: `₹${Math.round(invoicedRevenue).toLocaleString('en-IN')}`, numeric: true },
          { label: 'Collected Cash', value: `₹${Math.round(collectedCash).toLocaleString('en-IN')}`, numeric: true },
          { label: 'Total Expenses', value: `₹${Math.round(operatingExpenses).toLocaleString('en-IN')}`, numeric: true },
          { label: 'Net Margin', value: `₹${Math.round(netSurplus).toLocaleString('en-IN')}`, numeric: true }
        ];
        chartSeries = [
          { name: 'Revenue', value: Math.round(invoicedRevenue) },
          { name: 'Collected', value: Math.round(collectedCash) },
          { name: 'Expenses', value: Math.round(operatingExpenses) },
          { name: 'Receivables', value: Math.round(receivables) }
        ];
      } else {
        return res.status(400).json({
          success: false,
          code: 'REPORT_RENDERED_BY_COMPONENT',
          message: `Report "${report.id}" uses the dedicated ERP report view.`
        });
      }

      if (wantCsv) {
        const csv = buildCsvBuffer(columns, rows);
        const safeId = report.id.replace(/[^a-z0-9_-]/gi, '_');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="solarurja_${safeId}_report.csv"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.send(csv);
      }

      res.json({
        success: true,
        report: {
          id: report.id,
          label: report.label,
          group: report.group,
          description: report.description,
          minTier: report.minTier
        },
        plan: { code: planCode || planTier, name: planName, tier: planTier },
        canExport,
        totalCount: rows.length,
        summary,
        chartSeries,
        columns,
        rows
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'REPORT_DATA_ERROR',
        message: err?.message || 'Failed to generate report.'
      });
    }
  });

  return router;
}

export const defaultDashboardReportsRouter = createDashboardReportsRouter({
  db: dbManager as unknown as DashboardReportsDeps['db'],
  getTenantUsageStats: (tenantId: string) => saasService.getTenantUsageStats(tenantId)
});
