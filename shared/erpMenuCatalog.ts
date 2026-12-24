import { ALL_PLAN_MODULE_KEYS, PLAN_MODULE_MIN_TIER, PlanModuleKey } from './moduleEntitlements';
import { REPORT_CATALOG, REPORT_GROUP_ORDER } from './reportCatalog';

export interface ErpMenuItemDef {
  /** Unique hierarchical permission key stored in MySQL, e.g. 'crm.leads' or 'finance.gst'. */
  key: string;
  label: string;
  description: string;
  /** Parent module key used for backward compatibility with plan-level `enabledModules`. */
  planModule: PlanModuleKey;
  /** Optional additional plan modules normally associated with this submenu (e.g. reports require both 'reports' and domain module). */
  requiredModules?: PlanModuleKey[];
  /** Suggested minimum tier metadata shown as a subtle badge inside the Super Admin package builder. */
  minTier?: 'Starter' | 'Growth' | 'Professional' | 'Enterprise';
  /** Frontend view / tab / canAccessModule keys governed by this submenu item. */
  frontendKeys: string[];
  /** Optional sub-group label inside a parent category (used dynamically for Reports groups). */
  subGroup?: string;
}

export interface ErpMenuCategoryDef {
  id: string;
  label: string;
  description: string;
  /** Primary module key for quick summary badges. */
  primaryModule: PlanModuleKey;
  children: ErpMenuItemDef[];
}

function titleizeModuleKey(key: string): string {
  return String(key || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function mapReportMinTier(raw?: string): 'Starter' | 'Growth' | 'Professional' | 'Enterprise' {
  switch (String(raw || '').toUpperCase()) {
    case 'ENTERPRISE':
      return 'Enterprise';
    case 'PROFESSIONAL':
      return 'Professional';
    case 'GROWTH':
      return 'Growth';
    default:
      return 'Starter';
  }
}

/**
 * Dynamic Report submenu items generated directly from `REPORT_CATALOG`.
 * Adding a new report to `shared/reportCatalog.ts` automatically surfaces it here
 * and inside the Super Admin package configuration modal.
 */
function buildDynamicReportItems(): ErpMenuItemDef[] {
  const ordered = [...REPORT_CATALOG].sort((a, b) => {
    const ga = REPORT_GROUP_ORDER.indexOf(a.group);
    const gb = REPORT_GROUP_ORDER.indexOf(b.group);
    if (ga !== gb) return (ga === -1 ? 99 : ga) - (gb === -1 ? 99 : gb);
    return a.label.localeCompare(b.label);
  });

  return ordered.map((report) => {
    const reqMods = report.requiredModules.filter((m): m is PlanModuleKey =>
      (ALL_PLAN_MODULE_KEYS as readonly string[]).includes(m)
    );
    const domainModule =
      reqMods.find((m) => m !== 'reports' && m !== 'advanced_reports') ||
      (reqMods.includes('advanced_reports') ? 'advanced_reports' : 'reports');

    return {
      key: `reports.${report.id}`,
      label: report.label,
      description: report.description,
      planModule: reqMods.includes('advanced_reports') ? 'advanced_reports' : domainModule,
      requiredModules: reqMods.length > 0 ? reqMods : ['reports'],
      minTier: mapReportMinTier(report.minTier),
      frontendKeys: [`reports_${report.id}`],
      subGroup: report.group
    };
  });
}

const BASE_ERP_MENU_CATEGORIES: readonly ErpMenuCategoryDef[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Executive overview, KPIs, and operational summaries.',
    primaryModule: 'dashboard',
    children: [
      {
        key: 'dashboard.overview',
        label: 'Main Dashboard',
        description: 'Role-specific KPI cards, charts, revenue, and operational snapshot.',
        planModule: 'dashboard',
        minTier: 'Starter',
        frontendKeys: ['dashboard', 'home']
      }
    ]
  },
  {
    id: 'control_center',
    label: 'Control Center',
    description: 'Unified 360-degree customer & project command workspace.',
    primaryModule: 'projects',
    children: [
      {
        key: 'control_center.workspace',
        label: 'Customer Control Center',
        description: 'Project timeline, documents, photos, team, and payment overview per customer.',
        planModule: 'projects',
        minTier: 'Starter',
        frontendKeys: ['customer_control_center', 'control_center']
      }
    ]
  },
  {
    id: 'crm',
    label: 'CRM & Leads',
    description: 'Lead capture, customer directory, and commercial solar quotations.',
    primaryModule: 'crm',
    children: [
      {
        key: 'crm.leads',
        label: 'Leads Pipeline',
        description: 'Track solar inquiries, stages, follow-ups, and conversions.',
        planModule: 'crm',
        minTier: 'Starter',
        frontendKeys: ['crm_leads', 'leads']
      },
      {
        key: 'crm.customers',
        label: 'Customer Directory',
        description: 'Manage residential, commercial, and industrial customer records.',
        planModule: 'crm',
        minTier: 'Starter',
        frontendKeys: ['crm_customers', 'customers']
      },
      {
        key: 'crm.quotations',
        label: 'Quotations & Proposals',
        description: 'Generate branded solar proposals, pricing breakdowns, and PDFs.',
        planModule: 'crm',
        minTier: 'Starter',
        frontendKeys: ['crm_quotations', 'quotations', 'quotes']
      }
    ]
  },
  {
    id: 'sales_purchase',
    label: 'Sales, Purchase & Inventory',
    description: 'BOM sizing, invoicing, procurement, returns, stock ledger, and warehouses.',
    primaryModule: 'inventory',
    children: [
      {
        key: 'sales_purchase.hub',
        label: 'Hub & Synchronization',
        description: 'Central sales, procurement, and inventory synchronization workspace.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['sales_purchase_hub', 'sales_purchase']
      },
      {
        key: 'sales_purchase.bom',
        label: 'Bill of Materials (BOM)',
        description: 'Engineering BOM allocation and solar system component sizing.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['sales_bom', 'bom']
      },
      {
        key: 'sales_purchase.sales_invoices',
        label: 'Invoice Creation (Sales)',
        description: 'Customer GST tax invoices, e-Way bills, and PDF export.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['sales_invoices', 'invoices']
      },
      {
        key: 'sales_purchase.vendor_sales_invoices',
        label: 'Vendor Sales Invoices',
        description: 'B2B vendor sales billing and partner invoice management.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['vendor_sales_invoices']
      },
      {
        key: 'sales_purchase.sales_returns',
        label: 'Sales Returns',
        description: 'Customer credit notes and returned equipment restocking.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['sales_returns']
      },
      {
        key: 'sales_purchase.vendors',
        label: 'Vendor Management',
        description: 'Tier-1 solar supplier directory, GST details, and payment terms.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['purchase_vendors', 'vendors']
      },
      {
        key: 'sales_purchase.purchase_orders',
        label: 'Purchase Entry',
        description: 'Purchase orders, vendor bills, GST input tax, and goods receipts.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['purchase_orders', 'purchase']
      },
      {
        key: 'sales_purchase.purchase_returns',
        label: 'Purchase Returns',
        description: 'Supplier debit notes and defective stock return tracking.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['purchase_returns']
      },
      {
        key: 'sales_purchase.products',
        label: 'Purchased Products Catalog',
        description: 'Solar panels, inverters, structures, cables, and product packages.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['inventory_products', 'products']
      },
      {
        key: 'sales_purchase.stock',
        label: 'Inventory & Stock Ledger',
        description: 'Live stock balances, movements, audits, and low-stock alerts.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['inventory_stock', 'inventory']
      },
      {
        key: 'sales_purchase.warehouses',
        label: 'Warehouse Management',
        description: 'Multi-depot inventory locations and inter-warehouse transfers.',
        planModule: 'inventory',
        minTier: 'Growth',
        frontendKeys: ['warehouse_management', 'warehouses']
      }
    ]
  },
  {
    id: 'projects',
    label: 'Project Operations',
    description: 'EPC project execution, stage workflows, and site feasibility surveys.',
    primaryModule: 'projects',
    children: [
      {
        key: 'projects.all',
        label: 'All Projects',
        description: 'Master project list, assignments, schedules, and contract values.',
        planModule: 'projects',
        minTier: 'Starter',
        frontendKeys: ['projects_all', 'projects']
      },
      {
        key: 'projects.stage_workflows',
        label: 'Stage Workflows & Checklists',
        description: 'Milestone progression from design through commissioning and handover.',
        planModule: 'projects',
        minTier: 'Starter',
        frontendKeys: ['projects_stage_filtered', 'workflow']
      },
      {
        key: 'projects.site_surveys',
        label: 'Site Feasibility Surveys',
        description: 'Roof audits, shadow analysis, load checks, and survey approvals.',
        planModule: 'survey',
        minTier: 'Starter',
        frontendKeys: ['survey', 'site_survey', 'site_surveys', 'surveys']
      }
    ]
  },
  {
    id: 'live_tracking',
    label: 'Field Dispatch & Live Tracking',
    description: 'Real-time GPS tracking and route history for field engineers and technicians.',
    primaryModule: 'live_tracking',
    children: [
      {
        key: 'live_tracking.map',
        label: 'Live Field Tracking',
        description: 'Active workforce map, battery/status telemetry, and location history.',
        planModule: 'live_tracking',
        minTier: 'Professional',
        frontendKeys: ['live_tracking', 'field_tracking', 'tracking', 'gps_tracking', 'workforce_tracking']
      }
    ]
  },
  {
    id: 'finance',
    label: 'Accounting & Finance',
    description: 'Double-entry general ledger, receivables, payables, GST/TDS, budgets, and assets.',
    primaryModule: 'finance',
    children: [
      {
        key: 'finance.dashboard',
        label: 'Finance Dashboard',
        description: 'Cashflow snapshot, receivables/payables KPIs, and voucher sync banner.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_dashboard']
      },
      {
        key: 'finance.ledger',
        label: 'Accounts & Ledger',
        description: 'Chart of accounts, journal vouchers, and double-entry postings.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_ledger']
      },
      {
        key: 'finance.receivables',
        label: 'Customer Payments',
        description: 'Milestone receipts, open invoices, and overdue follow-ups.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_receivables', 'payments']
      },
      {
        key: 'finance.payables',
        label: 'Vendor Payments',
        description: 'Supplier payment scheduling, bills, and settlement records.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_payables']
      },
      {
        key: 'finance.banking',
        label: 'Cash & Bank',
        description: 'Bank accounts, cash registers, transfers, and reconciliation.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_banking']
      },
      {
        key: 'finance.expenses',
        label: 'Project & Vendor Expenses',
        description: 'Direct expenses, approvals, TDS deductions, and employee settlements.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_expenses', 'expenses']
      },
      {
        key: 'finance.gst',
        label: 'GST, TDS & E-Invoicing',
        description: 'Input/output tax registers, TDS summaries, and compliance filings.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_gst']
      },
      {
        key: 'finance.budgets',
        label: 'Budgets & Forecasting',
        description: 'Cost-center budgets, variance analysis, and project forecasting.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_budgets']
      },
      {
        key: 'finance.assets',
        label: 'Fixed Assets Register',
        description: 'Company assets, depreciation schedules, and lifecycle tracking.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_assets']
      },
      {
        key: 'finance.project_costing',
        label: 'Project Costing',
        description: 'Profitability, BOM cost vs billed revenue, and margin tracking.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_project_costing']
      },
      {
        key: 'finance.reports',
        label: 'Financial Statements',
        description: 'Trial Balance, Profit & Loss, Balance Sheet, and cash statements.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_reports']
      },
      {
        key: 'finance.settings',
        label: 'Accounting Settings',
        description: 'Fiscal year, book lock date, numbering rules, and default accounts.',
        planModule: 'finance',
        minTier: 'Growth',
        frontendKeys: ['finance_tab_settings']
      }
    ]
  },
  {
    id: 'hrms',
    label: 'Human Resources (HRMS)',
    description: 'Team directory, GPS attendance, payroll, leave management, and expense claims.',
    primaryModule: 'hrms',
    children: [
      {
        key: 'hrms.employees',
        label: 'Team Directory',
        description: 'Employee onboarding, designations, wage profiles, and login access.',
        planModule: 'hrms',
        minTier: 'Professional',
        frontendKeys: ['hrms_tab_employees', 'employees']
      },
      {
        key: 'hrms.attendance',
        label: 'Daily GPS Attendance',
        description: 'Geo-verified check-in/check-out punches and attendance logs.',
        planModule: 'hrms',
        minTier: 'Professional',
        frontendKeys: ['hrms_tab_attendance', 'attendance']
      },
      {
        key: 'hrms.payroll',
        label: 'Monthly Salary Register & Payroll',
        description: 'Salary calculation, deductions, payslips, and payroll history.',
        planModule: 'hrms',
        minTier: 'Professional',
        frontendKeys: ['hrms_tab_payroll', 'payroll']
      },
      {
        key: 'hrms.leaves',
        label: 'Leave Management',
        description: 'Leave requests, approvals, holiday calendar, and balances.',
        planModule: 'hrms',
        minTier: 'Professional',
        frontendKeys: ['hrms_tab_leaves', 'leaves']
      },
      {
        key: 'hrms.expenses',
        label: 'My Expense Claims',
        description: 'Field travel/fuel claims, receipt uploads, and manager approvals.',
        planModule: 'hrms',
        minTier: 'Professional',
        frontendKeys: ['hrms_tab_expenses', 'expense_claims']
      }
    ]
  },
  {
    id: 'service',
    label: 'Post-Commissioning (Service & AMC)',
    description: 'Warranty tickets, technician dispatch, and annual maintenance contracts.',
    primaryModule: 'service',
    children: [
      {
        key: 'service.tickets',
        label: 'Service Tickets & Dispatch',
        description: 'Log issues, assign technicians, schedule visits, and close tickets.',
        planModule: 'service',
        minTier: 'Starter',
        frontendKeys: ['service', 'service_tickets', 'service_request']
      },
      {
        key: 'service.amc',
        label: 'AMC Contracts & Scheduling',
        description: 'Annual maintenance agreements, preventive schedules, and renewals.',
        planModule: 'amc',
        minTier: 'Professional',
        frontendKeys: ['amc', 'amc_contracts', 'amc_management']
      }
    ]
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    description: 'Dynamically populated from the central report catalog.',
    primaryModule: 'reports',
    children: buildDynamicReportItems()
  },
  {
    id: 'customer_portal',
    label: 'Client Portal',
    description: 'Self-service portal for end customers to track solar installations.',
    primaryModule: 'customer_portal',
    children: [
      {
        key: 'customer_portal.overview',
        label: 'My Solar Project Dashboard',
        description: 'Customer-facing installation summary and generation status.',
        planModule: 'customer_portal',
        minTier: 'Growth',
        frontendKeys: ['customer_portal', 'my_project']
      },
      {
        key: 'customer_portal.timeline',
        label: 'Project Timeline & Documents',
        description: 'Stage progress, inspection photos, and handover documents.',
        planModule: 'customer_portal',
        minTier: 'Growth',
        frontendKeys: ['my_documents']
      },
      {
        key: 'customer_portal.payments',
        label: 'My Payments & Receipts',
        description: 'Customer payment history and downloadable milestone receipts.',
        planModule: 'customer_portal',
        minTier: 'Growth',
        frontendKeys: ['my_payments']
      }
    ]
  },
  {
    id: 'users',
    label: 'Administration & Users',
    description: 'User accounts, login management, and role assignments.',
    primaryModule: 'users',
    children: [
      {
        key: 'users.management',
        label: 'User Management',
        description: 'Create, activate, deactivate, and assign ERP roles to staff accounts.',
        planModule: 'users',
        minTier: 'Starter',
        frontendKeys: ['users', 'user_management']
      }
    ]
  },
  {
    id: 'settings',
    label: 'System Settings',
    description: 'Organization profile, RBAC permissions, email, and billing.',
    primaryModule: 'settings',
    children: [
      {
        key: 'settings.general',
        label: 'General & EPC Profile',
        description: 'Company details, GST, address, branding, and logo settings.',
        planModule: 'settings',
        minTier: 'Starter',
        frontendKeys: ['settings_tab_general']
      },
      {
        key: 'settings.acl',
        label: 'Role-Based Access Control',
        description: 'Configure per-role permission matrices within the organization.',
        planModule: 'settings',
        minTier: 'Starter',
        frontendKeys: ['settings_tab_acl', 'acl', 'roles']
      },
      {
        key: 'settings.email',
        label: 'Gmail Email Configuration',
        description: 'Configure SMTP / Gmail credentials for system notifications.',
        planModule: 'settings',
        minTier: 'Starter',
        frontendKeys: ['settings_tab_email', 'email']
      },
      {
        key: 'settings.subscription',
        label: 'Plan, Billing & Support',
        description: 'View active plan, usage limits, upgrades, and support tickets.',
        planModule: 'settings',
        minTier: 'Starter',
        frontendKeys: ['settings_tab_subscription', 'subscription']
      }
    ]
  },
  {
    id: 'data_export',
    label: 'Data Export & Backups',
    description: 'CSV exports and full MySQL database backup downloads.',
    primaryModule: 'data_export',
    children: [
      {
        key: 'data_export.reports_csv',
        label: 'Reports CSV Export',
        description: 'Export authorized reports and registers to CSV spreadsheets.',
        planModule: 'data_export',
        minTier: 'Enterprise',
        frontendKeys: ['data_export', 'export']
      },
      {
        key: 'data_export.sql_dump',
        label: 'Full SQL Database Export',
        description: 'Download full tenant-scoped MySQL backup dumps.',
        planModule: 'data_export',
        minTier: 'Enterprise',
        frontendKeys: ['data_export_sql']
      }
    ]
  }
];

/**
 * Returns the complete ERP menu & submenu catalog, automatically appending any
 * newly introduced module keys discovered in `ALL_PLAN_MODULE_KEYS` or `extraModules`.
 */
export function buildDynamicErpMenuCatalog(extraModules?: readonly string[] | null): ErpMenuCategoryDef[] {
  const catalog: ErpMenuCategoryDef[] = BASE_ERP_MENU_CATEGORIES.map((cat) => ({
    ...cat,
    children: [...cat.children]
  }));

  const coveredModules = new Set<string>();
  for (const cat of catalog) {
    coveredModules.add(cat.primaryModule);
    for (const child of cat.children) {
      coveredModules.add(child.planModule);
    }
  }

  const candidateModules = new Set<string>([
    ...ALL_PLAN_MODULE_KEYS,
    ...(Array.isArray(extraModules) ? extraModules.map((m) => String(m || '').trim().toLowerCase()).filter(Boolean) : [])
  ]);

  for (const mod of candidateModules) {
    if (coveredModules.has(mod)) continue;
    const modKey = mod as PlanModuleKey;
    catalog.push({
      id: `module_${mod}`,
      label: titleizeModuleKey(mod),
      description: `Auto-discovered ERP module (${mod}).`,
      primaryModule: modKey,
      children: [
        {
          key: `${mod}.access`,
          label: `${titleizeModuleKey(mod)} Access`,
          description: `Enable access to the ${titleizeModuleKey(mod)} module.`,
          planModule: modKey,
          minTier: PLAN_MODULE_MIN_TIER[modKey] || 'Starter',
          frontendKeys: [mod]
        }
      ]
    });
    coveredModules.add(mod);
  }

  return catalog;
}

export const ERP_MENU_CATALOG: readonly ErpMenuCategoryDef[] = buildDynamicErpMenuCatalog();

export function getAllMenuItems(extraModules?: readonly string[] | null): ErpMenuItemDef[] {
  const catalog = extraModules ? buildDynamicErpMenuCatalog(extraModules) : ERP_MENU_CATALOG;
  return catalog.flatMap((cat) => cat.children);
}

export function getAllMenuPermissionKeys(extraModules?: readonly string[] | null): string[] {
  return getAllMenuItems(extraModules).map((item) => item.key);
}

/**
 * Derives the default granular menu & submenu keys from a legacy plan-level `enabledModules` list.
 * A report item is enabled only when ALL of its `requiredModules` are enabled in the plan.
 */
export function deriveDefaultMenuKeysFromModules(
  enabledModules: readonly string[] | null | undefined,
  extraModules?: readonly string[] | null
): string[] {
  const modSet = new Set((enabledModules || []).map((m) => String(m || '').trim().toLowerCase()));
  const keys: string[] = [];
  for (const item of getAllMenuItems(extraModules)) {
    if (Array.isArray(item.requiredModules) && item.requiredModules.length > 0) {
      if (item.requiredModules.every((rm) => modSet.has(rm))) {
        keys.push(item.key);
      }
    } else if (modSet.has(item.planModule)) {
      keys.push(item.key);
    }
  }
  return keys;
}

/**
 * Derives the deduplicated parent `PlanModuleKey[]` array from selected submenu keys so
 * module-level APIs, bootstrap filtering, and public pricing summaries stay synchronized.
 */
export function deriveEnabledModulesFromMenuKeys(
  menuKeys: readonly string[] | null | undefined,
  extraModules?: readonly string[] | null
): string[] {
  const keySet = new Set((menuKeys || []).map((k) => String(k || '').trim().toLowerCase()));
  const modules = new Set<string>();
  for (const item of getAllMenuItems(extraModules)) {
    if (!keySet.has(item.key.toLowerCase())) continue;
    modules.add(item.planModule);
    if (item.key.startsWith('reports.')) {
      modules.add('reports');
    }
  }
  return Array.from(modules);
}

/**
 * Strictly sanitizes and deduplicates menu permission keys against the live catalog.
 * Unknown keys are dropped so untrusted input can never inject arbitrary entitlements.
 */
export function normalizeMenuPermissions(
  raw: unknown,
  fallbackModules?: readonly string[] | null,
  extraModules?: readonly string[] | null
): string[] {
  const validKeyMap = new Map<string, string>();
  for (const item of getAllMenuItems(extraModules)) {
    validKeyMap.set(item.key.toLowerCase(), item.key);
  }
  if (Array.isArray(raw)) {
    const out = new Set<string>();
    for (const entry of raw) {
      const normalized = validKeyMap.get(String(entry || '').trim().toLowerCase());
      if (normalized) out.add(normalized);
    }
    return Array.from(out);
  }
  return deriveDefaultMenuKeysFromModules(fallbackModules, extraModules);
}

export type GroupSelectionState = 'all' | 'none' | 'partial';

export function getCategorySelectionState(
  category: ErpMenuCategoryDef,
  selectedKeys: ReadonlySet<string>
): { state: GroupSelectionState; selectedCount: number; totalCount: number } {
  const totalCount = category.children.length;
  if (totalCount === 0) return { state: 'none', selectedCount: 0, totalCount: 0 };
  let selectedCount = 0;
  for (const child of category.children) {
    if (selectedKeys.has(child.key)) selectedCount += 1;
  }
  if (selectedCount === 0) return { state: 'none', selectedCount, totalCount };
  if (selectedCount === totalCount) return { state: 'all', selectedCount, totalCount };
  return { state: 'partial', selectedCount, totalCount };
}

/**
 * Maps a frontend module / view / tab identifier to the submenu key(s) that authorize it.
 * When multiple keys are returned, access is granted if ANY of those submenu keys is enabled.
 */
export function resolveSubmenuKeysForFrontendModule(rawModuleName: string): string[] | null {
  const m = String(rawModuleName || '').trim().toLowerCase();
  if (!m) return null;

  // Report submenus
  if (m.startsWith('reports_')) {
    return [`reports.${m.slice('reports_'.length)}`];
  }

  // Exact top-level group checks (allowed if ANY child in that group is enabled)
  switch (m) {
    case 'crm':
      return ['crm.leads', 'crm.customers', 'crm.quotations'];
    case 'sales_purchase':
    case 'sales':
      return [
        'sales_purchase.hub',
        'sales_purchase.bom',
        'sales_purchase.sales_invoices',
        'sales_purchase.vendor_sales_invoices',
        'sales_purchase.sales_returns',
        'sales_purchase.vendors',
        'sales_purchase.purchase_orders',
        'sales_purchase.purchase_returns',
        'sales_purchase.products',
        'sales_purchase.stock',
        'sales_purchase.warehouses'
      ];
    case 'projects':
      return ['projects.all', 'projects.stage_workflows'];
    case 'finance':
    case 'accounting':
      return [
        'finance.dashboard',
        'finance.ledger',
        'finance.receivables',
        'finance.payables',
        'finance.banking',
        'finance.expenses',
        'finance.gst',
        'finance.budgets',
        'finance.assets',
        'finance.project_costing',
        'finance.reports',
        'finance.settings'
      ];
    case 'hrms':
      return ['hrms.employees', 'hrms.attendance', 'hrms.payroll', 'hrms.leaves', 'hrms.expenses'];
    case 'reports':
      return getAllMenuItems()
        .filter((i) => i.key.startsWith('reports.'))
        .map((i) => i.key);
    case 'settings':
      return ['settings.general', 'settings.acl', 'settings.email', 'settings.subscription'];
    case 'expense_claims':
      return ['hrms.expenses', 'finance.expenses'];
    case 'advanced_reports':
      return ['reports.analytics', 'reports.financial_statements'];
    default:
      break;
  }

  // Direct lookup via frontendKeys registered in catalog
  const matched = getAllMenuItems()
    .filter((item) => item.frontendKeys.some((fk) => fk.toLowerCase() === m))
    .map((item) => item.key);
  return matched.length > 0 ? matched : null;
}

/**
 * Checks if a subscription grants access to the given submenu key(s) (ANY-of semantics for arrays).
 * Falls back cleanly to legacy module-level `enabledModules` when `enabledMenuPermissions` is absent.
 */
export function hasSubmenuEntitlement(
  subscription: {
    accessAllowed?: boolean;
    limits?: {
      enabledModules?: readonly string[] | null;
      enabledMenuPermissions?: readonly string[] | null;
    } | null;
  } | null | undefined,
  requiredSubmenu: string | readonly string[] | null | undefined
): boolean {
  if (!requiredSubmenu) return true;
  if (!subscription || subscription.accessAllowed === false) return false;
  const reqList = Array.isArray(requiredSubmenu) ? requiredSubmenu : [requiredSubmenu];
  if (reqList.length === 0) return true;

  const menuPerms = subscription.limits?.enabledMenuPermissions;
  const effectiveList = Array.isArray(menuPerms)
    ? menuPerms
    : deriveDefaultMenuKeysFromModules(subscription.limits?.enabledModules || []);
  const set = new Set(effectiveList.map((k) => String(k || '').trim().toLowerCase()));
  return reqList.some((k) => set.has(String(k || '').trim().toLowerCase()));
}

/**
 * Maps backend Express API route paths (relative to /api) to granular submenu permission key(s).
 * Returns null for routes governed strictly by parent module checks or shared tenant infrastructure.
 * When returning an array, ANY enabled submenu in that array grants access.
 */
export function resolveSubmenuKeysForApiPath(reqPath: string, method: string): string[] | null {
  const clean = String(reqPath || '/').split('?')[0].toLowerCase().replace(/\/+$/, '') || '/';
  const upperMethod = String(method || 'GET').toUpperCase();

  // Shared cross-module search endpoints
  if (clean === '/customers/search') {
    return ['crm.customers', 'projects.all', 'control_center.workspace', 'service.tickets', 'finance.receivables'];
  }
  if (clean === '/projects/search') {
    return ['projects.all', 'projects.stage_workflows', 'control_center.workspace', 'crm.leads', 'service.tickets', 'finance.project_costing', 'sales_purchase.bom'];
  }
  if (clean === '/products/search') {
    return ['sales_purchase.products', 'sales_purchase.stock', 'sales_purchase.bom', 'crm.quotations', 'sales_purchase.sales_invoices'];
  }

  // CRM submenus
  if (clean.startsWith('/leads')) return ['crm.leads'];
  if (clean.startsWith('/customers')) return ['crm.customers', 'control_center.workspace', 'customer_portal.overview'];
  if (clean.startsWith('/quotations')) return ['crm.quotations'];

  // Sales, Purchase & Inventory submenus
  if (clean.startsWith('/boms')) return ['sales_purchase.bom', 'sales_purchase.hub'];
  if (clean.startsWith('/sales-invoices')) return ['sales_purchase.sales_invoices', 'finance.receivables', 'finance.gst'];
  if (clean.startsWith('/vendor-sales-invoices')) return ['sales_purchase.vendor_sales_invoices', 'finance.receivables', 'finance.gst'];
  if (clean.startsWith('/sales-returns')) return ['sales_purchase.sales_returns', 'sales_purchase.hub'];
  if (clean.startsWith('/vendors')) return ['sales_purchase.vendors', 'sales_purchase.purchase_orders', 'finance.payables'];
  if (clean.startsWith('/purchase-orders') || clean.startsWith('/uploads/purchase-bills')) {
    return ['sales_purchase.purchase_orders', 'finance.payables'];
  }
  if (clean.startsWith('/purchase-returns')) return ['sales_purchase.purchase_returns', 'sales_purchase.hub'];
  if (clean.startsWith('/products') || clean.startsWith('/product-packages')) {
    return ['sales_purchase.products', 'sales_purchase.stock', 'sales_purchase.bom'];
  }
  if (clean.startsWith('/stock-movements') || clean.startsWith('/stock-audits')) {
    return ['sales_purchase.stock', 'sales_purchase.warehouses', 'sales_purchase.hub'];
  }
  if (clean.startsWith('/warehouses')) return ['sales_purchase.warehouses', 'sales_purchase.stock'];

  // Projects & Survey submenus
  if (clean.startsWith('/surveys')) return ['projects.site_surveys'];
  if (clean.startsWith('/projects') || clean.startsWith('/uploads/projects')) {
    return ['projects.all', 'projects.stage_workflows', 'control_center.workspace', 'customer_portal.overview', 'customer_portal.timeline'];
  }

  // Live Tracking
  if (clean.startsWith('/workforce') || clean.startsWith('/live-tracking') || clean.startsWith('/tracking')) {
    return ['live_tracking.map'];
  }

  // HRMS submenus
  if (clean.startsWith('/employees') || clean.startsWith('/employee') || clean.startsWith('/uploads/employees')) {
    return ['hrms.employees', 'hrms.attendance', 'hrms.payroll'];
  }
  if (clean.startsWith('/attendance')) return ['hrms.attendance', 'hrms.payroll'];
  if (clean.startsWith('/payslips')) return ['hrms.payroll'];
  if (clean.startsWith('/leaves') || clean.startsWith('/holidays')) return ['hrms.leaves'];
  if (clean.startsWith('/expense-claims') || clean.startsWith('/uploads/expense-claims')) {
    if (clean.endsWith('/pay')) return ['finance.expenses'];
    return ['hrms.expenses', 'finance.expenses'];
  }

  // Finance submenus
  if (clean.startsWith('/payments')) return ['finance.receivables', 'customer_portal.payments'];
  if (clean.startsWith('/expenses')) return ['finance.expenses', 'hrms.expenses'];
  if (clean.startsWith('/accounting')) {
    if (clean.includes('/bank')) return ['finance.banking', 'finance.dashboard', 'finance.settings'];
    if (clean.includes('/budget')) return ['finance.budgets'];
    if (clean.includes('/asset')) return ['finance.assets'];
    if (clean.includes('/gst') || clean.includes('/tds') || clean.includes('/tax')) return ['finance.gst'];
    if (clean.includes('/vendor-payment') || clean.includes('/payable')) return ['finance.payables'];
    if (clean.includes('/settings')) return ['finance.settings'];
    if (clean.includes('/journal') || clean.includes('/ledger') || clean.includes('/account')) {
      return ['finance.ledger', 'finance.dashboard', 'finance.reports'];
    }
    // /accounting/workspace and shared accounting endpoints
    return [
      'finance.dashboard',
      'finance.ledger',
      'finance.receivables',
      'finance.payables',
      'finance.banking',
      'finance.expenses',
      'finance.gst',
      'finance.budgets',
      'finance.assets',
      'finance.project_costing',
      'finance.reports',
      'finance.settings'
    ];
  }

  // Service & AMC submenus
  if (clean.startsWith('/amc-contracts')) return ['service.amc'];
  if (clean.startsWith('/service-tickets') || clean.startsWith('/service')) {
    return ['service.tickets', 'customer_portal.overview'];
  }

  // Data Export & SQL Backup
  if (clean.startsWith('/db/dump') || clean.startsWith('/db/export-sql')) {
    return ['data_export.sql_dump'];
  }

  // Users & Settings submenus
  if (clean.startsWith('/users')) return ['users.management'];
  if (clean.startsWith('/acl')) return ['settings.acl'];
  if (clean.startsWith('/email')) return ['settings.email'];
  if (clean.startsWith('/settings') && upperMethod !== 'GET') return ['settings.general'];

  return null;
}
