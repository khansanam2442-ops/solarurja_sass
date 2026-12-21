export type PlanTier = 'STARTER' | 'GROWTH' | 'PROFESSIONAL' | 'ENTERPRISE';

export type ReportGroup =
  | 'CRM & Sales'
  | 'Projects & Site'
  | 'Inventory & Procurement'
  | 'Finance & Accounting'
  | 'Service & AMC'
  | 'HR & Attendance'
  | 'Analytics';

export type ReportId =
  | 'leads'
  | 'customers'
  | 'projects'
  | 'site_surveys'
  | 'sales'
  | 'purchase'
  | 'product_stock'
  | 'customer_ledger'
  | 'vendor_ledger'
  | 'income_summary'
  | 'expense_summary'
  | 'service_tickets'
  | 'live_tracking'
  | 'monthly_attendance'
  | 'payroll'
  | 'amc_contracts'
  | 'analytics'
  | 'financial_statements';

export type ReportDataSource = 'LEGACY_COMPONENT' | 'API';

export interface ReportStatusOption {
  label: string;
  value: string;
}

export interface ReportDefinition {
  id: ReportId;
  label: string;
  shortLabel: string;
  group: ReportGroup;
  description: string;
  /** Every module listed here must be enabled in the tenant's active subscription. */
  requiredModules: string[];
  /** At least one of these ACL permission IDs must be granted (Admin bypasses). */
  requiredAnyPermissions: string[];
  /** Minimum subscription tier required for this report. */
  minTier: PlanTier;
  /** Explicit role allowlist when restricted to specific job functions (Admin always allowed). */
  sensitiveRolesOnly?: string[];
  /** Roles that are allowed to see scoped self/assigned records even without broad report perms. */
  selfScopedRoles?: string[];
  /** Whether CSV export is supported (still strictly gated by `data_export` plan module + `reports.export`). */
  exportable: boolean;
  /** Legacy report components use existing dedicated UI; API reports fetch `/api/reports/data/:id`. */
  dataSource: ReportDataSource;
  /** Collection keys loaded when using LEGACY_COMPONENT mode (strictly minimal). */
  requiredCollections: string[];
  nameFilterLabel: string;
  nameFilterPlaceholder: string;
  statusOptions: ReportStatusOption[];
}

export const PLAN_TIER_RANK: Record<PlanTier, number> = {
  STARTER: 1,
  GROWTH: 2,
  PROFESSIONAL: 3,
  ENTERPRISE: 4
};

export function normalizePlanTier(planCode?: string | null, enabledModules?: string[]): PlanTier {
  const code = String(planCode || '').trim().toUpperCase();
  if (code === 'ENTERPRISE' || code === 'CUSTOM_ENTERPRISE' || code.includes('ENTERPRISE')) {
    return 'ENTERPRISE';
  }
  if (code === 'PROFESSIONAL' || code.includes('PROF')) {
    return 'PROFESSIONAL';
  }
  if (code === 'GROWTH' || code.includes('GROWTH')) {
    return 'GROWTH';
  }
  if (code === 'STARTER' || code.includes('START')) {
    return 'STARTER';
  }

  // Conservative inference for legacy plans using their actual enabled modules
  const mods = new Set((enabledModules || []).map((m) => String(m || '').toLowerCase()));
  if (mods.has('data_export')) return 'ENTERPRISE';
  if (mods.has('advanced_reports') || mods.has('hrms') || mods.has('live_tracking') || mods.has('amc')) {
    return 'PROFESSIONAL';
  }
  if (mods.has('finance') || mods.has('inventory') || mods.has('customer_portal')) {
    return 'GROWTH';
  }
  return 'STARTER';
}

export function getPlanTierRank(planCode?: string | null, enabledModules?: string[]): number {
  return PLAN_TIER_RANK[normalizePlanTier(planCode, enabledModules)];
}

export const REPORT_GROUP_ORDER: ReportGroup[] = [
  'CRM & Sales',
  'Projects & Site',
  'Inventory & Procurement',
  'Finance & Accounting',
  'Service & AMC',
  'HR & Attendance',
  'Analytics'
];

/**
 * Authoritative module-to-report catalog for Solar Urja ERP.
 * Only lists implemented, database-backed reports. Branch management is NOT implemented,
 * so multi-branch reports are intentionally excluded.
 */
export const REPORT_CATALOG: readonly ReportDefinition[] = [
  // ── STARTER (Core CRM, Customers, Projects, Site Survey) ──
  {
    id: 'leads',
    label: 'Leads Report',
    shortLabel: 'Leads',
    group: 'CRM & Sales',
    description: 'CRM inquiry velocity, acquisition sources, conversion rates, and pipeline kW capacity.',
    requiredModules: ['reports', 'crm'],
    requiredAnyPermissions: ['reports.leads', 'crm.leads.view', 'crm.leads.manage'],
    minTier: 'STARTER',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['leads'],
    nameFilterLabel: 'Lead / City / Source',
    nameFilterPlaceholder: 'Search contact, company or city...',
    statusOptions: [
      { label: 'All Pipeline Stages', value: 'ALL' },
      { label: 'New Lead', value: 'NEW' },
      { label: 'Contacted', value: 'CONTACTED' },
      { label: 'Site Survey Scheduled', value: 'SITE_SURVEY_SCHEDULED' },
      { label: 'Proposal Sent', value: 'PROPOSAL_SENT' },
      { label: 'In Negotiation', value: 'NEGOTIATION' },
      { label: 'Won / Converted', value: 'WON' },
      { label: 'Lost', value: 'LOST' }
    ]
  },
  {
    id: 'customers',
    label: 'Customers Directory Report',
    shortLabel: 'Customers',
    group: 'CRM & Sales',
    description: 'Registered solar customers, system capacities, contact records, and project linkages.',
    requiredModules: ['reports', 'crm'],
    requiredAnyPermissions: ['reports.view', 'reports.leads', 'crm.customers.view', 'crm.customers.manage'],
    minTier: 'STARTER',
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'Customer / City / Phone',
    nameFilterPlaceholder: 'Search customer name, company, city or phone...',
    statusOptions: [
      { label: 'All Customers', value: 'ALL' },
      { label: 'Residential', value: 'RESIDENTIAL' },
      { label: 'Commercial', value: 'COMMERCIAL' },
      { label: 'Industrial', value: 'INDUSTRIAL' },
      { label: 'Institutional', value: 'INSTITUTIONAL' }
    ]
  },
  {
    id: 'projects',
    label: 'Project Report',
    shortLabel: 'Projects',
    group: 'Projects & Site',
    description: 'EPC solar installations, stage progression, completion timelines, and contracted capacity.',
    requiredModules: ['reports', 'projects'],
    requiredAnyPermissions: ['reports.projects', 'projects.view'],
    minTier: 'STARTER',
    selfScopedRoles: ['Site Survey Engineer', 'Site Inspector', 'Civil Team', 'Structure Team', 'Installation Team', 'Electrical Team'],
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['projects', 'customers'],
    nameFilterLabel: 'Project / Client / City',
    nameFilterPlaceholder: 'Search project title, code, client...',
    statusOptions: [
      { label: 'All Project Stages', value: 'ALL' },
      { label: 'Planning', value: 'PLANNING' },
      { label: 'Site Survey', value: 'SURVEY' },
      { label: 'Design & Approvals', value: 'DESIGN & APPROVALS' },
      { label: 'Civil & Structure', value: 'CIVIL & STRUCTURE' },
      { label: 'Installation', value: 'INSTALLATION' },
      { label: 'Testing & Commissioning', value: 'TESTING & COMMISSIONING' },
      { label: 'Handover', value: 'HANDOVER' },
      { label: 'Completed', value: 'COMPLETED' },
      { label: 'Delayed', value: 'DELAYED' },
      { label: 'On Hold', value: 'ON HOLD' }
    ]
  },
  {
    id: 'site_surveys',
    label: 'Site Survey Report',
    shortLabel: 'Site Surveys',
    group: 'Projects & Site',
    description: 'Roof feasibility audits, recommended kW capacity, shadow status, and survey approvals.',
    requiredModules: ['reports', 'survey'],
    requiredAnyPermissions: ['reports.view', 'reports.projects', 'survey.view', 'survey.submit', 'survey.approve'],
    minTier: 'STARTER',
    selfScopedRoles: ['Site Survey Engineer', 'Site Inspector'],
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'Customer / Engineer / Location',
    nameFilterPlaceholder: 'Search customer, site address or surveyor...',
    statusOptions: [
      { label: 'All Survey Statuses', value: 'ALL' },
      { label: 'Pending', value: 'PENDING' },
      { label: 'Submitted', value: 'SUBMITTED' },
      { label: 'Approved', value: 'APPROVED' },
      { label: 'Completed', value: 'COMPLETED' },
      { label: 'Rejected', value: 'REJECTED' }
    ]
  },

  // ── GROWTH (Inventory, Purchase, Finance, Payments, Service) ──
  {
    id: 'sales',
    label: 'Sales Report',
    shortLabel: 'Sales',
    group: 'Finance & Accounting',
    description: 'Invoiced revenue, customer sales orders, GST breakdowns, and payment collection statuses.',
    requiredModules: ['reports', 'finance'],
    requiredAnyPermissions: ['reports.sales'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['sales_invoices'],
    nameFilterLabel: 'Customer / Invoice #',
    nameFilterPlaceholder: 'Search customer name or invoice #...',
    statusOptions: [
      { label: 'All Statuses', value: 'ALL' },
      { label: 'Paid', value: 'PAID' },
      { label: 'Issued / Pending', value: 'ISSUED' },
      { label: 'Draft', value: 'DRAFT' },
      { label: 'Cancelled', value: 'CANCELLED' }
    ]
  },
  {
    id: 'purchase',
    label: 'Purchase Report',
    shortLabel: 'Purchases',
    group: 'Inventory & Procurement',
    description: 'Procurement orders, vendor commitments, input tax credits, and delivery fulfillment.',
    requiredModules: ['reports', 'inventory'],
    requiredAnyPermissions: ['reports.purchase'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['purchase_orders'],
    nameFilterLabel: 'Vendor / PO #',
    nameFilterPlaceholder: 'Search vendor name or PO #...',
    statusOptions: [
      { label: 'All Statuses', value: 'ALL' },
      { label: 'Received', value: 'RECEIVED' },
      { label: 'Ordered / Sent', value: 'ORDERED' },
      { label: 'Draft', value: 'DRAFT' },
      { label: 'Cancelled', value: 'CANCELLED' }
    ]
  },
  {
    id: 'product_stock',
    label: 'Product Stock Report',
    shortLabel: 'Stock',
    group: 'Inventory & Procurement',
    description: 'Solar equipment inventory levels, valuation, low-stock alerts, and warehouse balances.',
    requiredModules: ['reports', 'inventory'],
    requiredAnyPermissions: ['reports.product_stock'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['products'],
    nameFilterLabel: 'Product / SKU / Category',
    nameFilterPlaceholder: 'Search SKU, product name or category...',
    statusOptions: [
      { label: 'All Stock Statuses', value: 'ALL' },
      { label: 'In Stock', value: 'IN_STOCK' },
      { label: 'Low Stock Alert', value: 'LOW_STOCK' },
      { label: 'Out of Stock', value: 'OUT_OF_STOCK' }
    ]
  },
  {
    id: 'customer_ledger',
    label: 'Customer Ledger',
    shortLabel: 'Customer Ledger',
    group: 'Finance & Accounting',
    description: 'Party-wise financial ledger displaying invoices billed, payments credited, and balances.',
    requiredModules: ['reports', 'finance'],
    requiredAnyPermissions: ['reports.customer_ledger'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['customers', 'sales_invoices', 'payments', 'sales_returns'],
    nameFilterLabel: 'Customer Name',
    nameFilterPlaceholder: 'Search customer name or document #...',
    statusOptions: [
      { label: 'All Account Statuses', value: 'ALL' },
      { label: 'Outstanding Balance', value: 'OUTSTANDING' },
      { label: 'Settled / Zero Balance', value: 'SETTLED' },
      { label: 'Overdue Payments', value: 'OVERDUE' }
    ]
  },
  {
    id: 'vendor_ledger',
    label: 'Vendor Ledger',
    shortLabel: 'Vendor Ledger',
    group: 'Finance & Accounting',
    description: 'Supplier payables ledger recording procurement bills, disbursements, and pending dues.',
    requiredModules: ['reports', 'finance', 'inventory'],
    requiredAnyPermissions: ['reports.vendor_ledger'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['vendors', 'purchase_orders', 'purchase_returns', 'vendor_sales_invoices'],
    nameFilterLabel: 'Vendor / Supplier',
    nameFilterPlaceholder: 'Search vendor name or voucher ref...',
    statusOptions: [
      { label: 'All Payables Statuses', value: 'ALL' },
      { label: 'Pending Dues', value: 'PENDING' },
      { label: 'Partially Paid', value: 'PARTIALLY_PAID' },
      { label: 'Fully Paid / Cleared', value: 'PAID' }
    ]
  },
  {
    id: 'income_summary',
    label: 'Income Summary',
    shortLabel: 'Income',
    group: 'Finance & Accounting',
    description: 'Cash inflows, milestone payment receipts, payment methods, and collection tracking.',
    requiredModules: ['reports', 'finance'],
    requiredAnyPermissions: ['reports.income_summary'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['payments', 'customers'],
    nameFilterLabel: 'Customer / Project',
    nameFilterPlaceholder: 'Search customer, receipt # or project...',
    statusOptions: [
      { label: 'All Inflow Statuses', value: 'ALL' },
      { label: 'Received / Paid', value: 'PAID' },
      { label: 'Pending Milestone', value: 'PENDING' },
      { label: 'Overdue Milestones', value: 'OVERDUE' },
      { label: 'Partial Inflow', value: 'PARTIAL' }
    ]
  },
  {
    id: 'expense_summary',
    label: 'Expense Summary',
    shortLabel: 'Expenses',
    group: 'Finance & Accounting',
    description: 'Project material purchases, civil/electrical costs, labor wages, and operational outflows.',
    requiredModules: ['reports', 'finance'],
    requiredAnyPermissions: ['reports.expense_summary'],
    minTier: 'GROWTH',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['expenses', 'projects'],
    nameFilterLabel: 'Payee / Expense #',
    nameFilterPlaceholder: 'Search vendor, expense # or project...',
    statusOptions: [
      { label: 'All Categories & Statuses', value: 'ALL' },
      { label: 'Material - Solar Panels', value: 'Material - Solar Panels' },
      { label: 'Material - Inverter', value: 'Material - Inverter' },
      { label: 'Material - Cables & BOS', value: 'Material - Cables & BOS' },
      { label: 'Structure Steel', value: 'Structure Steel' },
      { label: 'Civil Raw Materials', value: 'Civil Raw Materials' },
      { label: 'Labor & Contractors', value: 'Labor & Contractors' },
      { label: 'Transport & Logistics', value: 'Transport & Logistics' },
      { label: 'Government Permits', value: 'Government Permits' }
    ]
  },
  {
    id: 'service_tickets',
    label: 'Service Tickets Report',
    shortLabel: 'Service',
    group: 'Service & AMC',
    description: 'Post-installation faults, SLA resolution progress, priority mix, and technician workload.',
    requiredModules: ['reports', 'service'],
    requiredAnyPermissions: ['service.tickets_view', 'service.tickets_resolve', 'reports.view'],
    minTier: 'GROWTH',
    selfScopedRoles: ['Technician'],
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'Ticket # / Customer / Issue',
    nameFilterPlaceholder: 'Search ticket code, customer or issue...',
    statusOptions: [
      { label: 'All Ticket Statuses', value: 'ALL' },
      { label: 'Open', value: 'OPEN' },
      { label: 'Assigned', value: 'ASSIGNED' },
      { label: 'In Progress', value: 'IN_PROGRESS' },
      { label: 'Resolved', value: 'RESOLVED' },
      { label: 'Closed', value: 'CLOSED' }
    ]
  },

  // ── PROFESSIONAL (Live Tracking, HRMS, Attendance, AMC, Advanced Analytics) ──
  {
    id: 'live_tracking',
    label: 'Live Field Tracking Report',
    shortLabel: 'Live Tracking',
    group: 'Projects & Site',
    description: 'Field workforce GPS check-in status, online coverage, signal health, and last known sites.',
    requiredModules: ['reports', 'live_tracking'],
    requiredAnyPermissions: ['live_tracking.view'],
    minTier: 'PROFESSIONAL',
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'Employee / Role / City',
    nameFilterPlaceholder: 'Search field staff name or role...',
    statusOptions: [
      { label: 'All Staff States', value: 'ALL' },
      { label: 'Online', value: 'ONLINE' },
      { label: 'Sharing GPS', value: 'SHARING' },
      { label: 'Offline', value: 'OFFLINE' }
    ]
  },
  {
    id: 'monthly_attendance',
    label: 'Monthly Attendance',
    shortLabel: 'Attendance',
    group: 'HR & Attendance',
    description: 'Daily check-in/out logs, GPS field verifications, working hours, and shift summaries.',
    requiredModules: ['reports', 'hrms'],
    requiredAnyPermissions: ['reports.monthly_attendance', 'hrms.view', 'hrms.manage'],
    minTier: 'PROFESSIONAL',
    selfScopedRoles: ['Site Survey Engineer', 'Site Inspector', 'Civil Team', 'Structure Team', 'Installation Team', 'Electrical Team', 'Technician', 'Sales Executive'],
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['attendance', 'employees'],
    nameFilterLabel: 'Employee / Location',
    nameFilterPlaceholder: 'Search employee name or site location...',
    statusOptions: [
      { label: 'All Attendance Statuses', value: 'ALL' },
      { label: 'Present', value: 'PRESENT' },
      { label: 'Field Visit', value: 'FIELD VISIT' },
      { label: 'Late Arrival', value: 'LATE' },
      { label: 'Half Day', value: 'HALF DAY' },
      { label: 'Absent', value: 'ABSENT' }
    ]
  },
  {
    id: 'payroll',
    label: 'Payroll Report',
    shortLabel: 'Payroll',
    group: 'HR & Attendance',
    description: 'Monthly compensation statements, base salaries, overtime earnings, and deductions.',
    requiredModules: ['reports', 'hrms'],
    requiredAnyPermissions: ['reports.payroll', 'hrms.payroll'],
    sensitiveRolesOnly: ['Admin', 'Super Admin', 'HR Manager'],
    minTier: 'PROFESSIONAL',
    exportable: true,
    dataSource: 'LEGACY_COMPONENT',
    requiredCollections: ['payslips', 'employees'],
    nameFilterLabel: 'Employee Name / Code',
    nameFilterPlaceholder: 'Search employee code, name or department...',
    statusOptions: [
      { label: 'All Payroll Statuses', value: 'ALL' },
      { label: 'Paid', value: 'PAID' },
      { label: 'Generated', value: 'GENERATED' },
      { label: 'Draft', value: 'DRAFT' }
    ]
  },
  {
    id: 'amc_contracts',
    label: 'AMC Contracts Report',
    shortLabel: 'AMC',
    group: 'Service & AMC',
    description: 'Annual maintenance agreements, visit completion progress, renewals, and contract value.',
    requiredModules: ['reports', 'amc'],
    requiredAnyPermissions: ['service.amc_manage', 'service.tickets_view', 'reports.view'],
    minTier: 'PROFESSIONAL',
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'AMC # / Customer / Plan',
    nameFilterPlaceholder: 'Search contract code, customer or plan...',
    statusOptions: [
      { label: 'All Contract Statuses', value: 'ALL' },
      { label: 'Active', value: 'ACTIVE' },
      { label: 'Expiring Soon', value: 'EXPIRING_SOON' },
      { label: 'Expired', value: 'EXPIRED' },
      { label: 'Cancelled', value: 'CANCELLED' }
    ]
  },
  {
    id: 'analytics',
    label: 'Executive EPC Analytics',
    shortLabel: 'Analytics',
    group: 'Analytics',
    description: 'Cross-module conversion velocity, kW pipeline, collection efficiency, and service SLA trends.',
    requiredModules: ['reports', 'advanced_reports'],
    requiredAnyPermissions: ['reports.view', 'reports.projects', 'reports.leads', 'finance.reports'],
    minTier: 'PROFESSIONAL',
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'Filter Metric / Segment',
    nameFilterPlaceholder: 'Search metric or stage...',
    statusOptions: [
      { label: 'All Modules', value: 'ALL' }
    ]
  },

  // ── ENTERPRISE (Advanced Financial Reporting + Enterprise Data Export) ──
  {
    id: 'financial_statements',
    label: 'Advanced Financial Summary',
    shortLabel: 'Financials',
    group: 'Finance & Accounting',
    description: 'Period revenue, expenses, receivables, payables, and GST tax summary from live ledgers.',
    requiredModules: ['reports', 'finance', 'advanced_reports'],
    requiredAnyPermissions: ['finance.reports', 'finance.audit', 'reports.income_summary'],
    sensitiveRolesOnly: ['Admin', 'Super Admin', 'Accountant'],
    minTier: 'ENTERPRISE',
    exportable: true,
    dataSource: 'API',
    requiredCollections: [],
    nameFilterLabel: 'Category / Account',
    nameFilterPlaceholder: 'Search account or category...',
    statusOptions: [
      { label: 'All Entries', value: 'ALL' },
      { label: 'Paid / Settled', value: 'PAID' },
      { label: 'Pending / Open', value: 'PENDING' }
    ]
  }
] as const;

export const REPORT_CATALOG_MAP: Record<ReportId, ReportDefinition> = REPORT_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ReportId, ReportDefinition>
);

export function getReportDefinition(reportId: string): ReportDefinition | undefined {
  return REPORT_CATALOG_MAP[String(reportId || '').trim().toLowerCase() as ReportId];
}

export function hasPlanEntitlementForReport(params: {
  report: ReportDefinition;
  enabledModules: string[];
  planCode?: string | null;
}): boolean {
  const mods = new Set((params.enabledModules || []).map((m) => String(m || '').toLowerCase()));
  const tierRank = getPlanTierRank(params.planCode, params.enabledModules);
  if (tierRank < PLAN_TIER_RANK[params.report.minTier]) {
    return false;
  }
  return params.report.requiredModules.every((reqMod) => mods.has(reqMod.toLowerCase()));
}

export function canExportReportsForContext(params: {
  enabledModules: string[];
  isAdmin: boolean;
  hasPermission: (perm: string) => boolean;
}): boolean {
  const mods = new Set((params.enabledModules || []).map((m) => String(m || '').toLowerCase()));
  if (!mods.has('data_export')) return false;
  return params.isAdmin || params.hasPermission('reports.export');
}

export function canAccessReport(params: {
  report: ReportDefinition;
  enabledModules: string[];
  planCode?: string | null;
  role: string;
  isAdmin: boolean;
  isCustomer?: boolean;
  hasPermission: (perm: string) => boolean;
}): boolean {
  if (params.isCustomer) return false;
  if (!hasPlanEntitlementForReport({
    report: params.report,
    enabledModules: params.enabledModules,
    planCode: params.planCode
  })) {
    return false;
  }
  if (params.isAdmin) return true;

  const normRole = String(params.role || '').trim().toLowerCase();
  if (params.report.sensitiveRolesOnly && params.report.sensitiveRolesOnly.length > 0) {
    const allowedByRole = params.report.sensitiveRolesOnly.some(
      (r) => r.trim().toLowerCase() === normRole
    );
    if (!allowedByRole) return false;
  }

  // Self-scoped access for operational field roles (API enforces own-record filter)
  if (
    params.report.selfScopedRoles &&
    params.report.selfScopedRoles.some((r) => r.trim().toLowerCase() === normRole)
  ) {
    return true;
  }

  return params.report.requiredAnyPermissions.some((perm) => params.hasPermission(perm));
}

export function getAuthorizedReports(params: {
  enabledModules: string[];
  planCode?: string | null;
  role: string;
  isAdmin: boolean;
  isCustomer?: boolean;
  hasPermission: (perm: string) => boolean;
}): ReportDefinition[] {
  return REPORT_CATALOG.filter((report) => canAccessReport({ ...params, report }));
}

export function isSensitiveFinancialRole(role: string): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return ['admin', 'super admin', 'accountant'].includes(norm);
}

export function isHrOrAdminRole(role: string): boolean {
  const norm = String(role || '').trim().toLowerCase();
  return ['admin', 'super admin', 'hr manager'].includes(norm);
}
