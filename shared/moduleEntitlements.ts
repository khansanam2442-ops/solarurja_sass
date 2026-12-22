export type PlanModuleKey =
  | 'dashboard'
  | 'crm'
  | 'projects'
  | 'survey'
  | 'live_tracking'
  | 'inventory'
  | 'finance'
  | 'hrms'
  | 'service'
  | 'amc'
  | 'reports'
  | 'advanced_reports'
  | 'users'
  | 'settings'
  | 'customer_portal'
  | 'data_export';

export const ALL_PLAN_MODULE_KEYS: readonly PlanModuleKey[] = [
  'dashboard',
  'crm',
  'projects',
  'survey',
  'live_tracking',
  'inventory',
  'finance',
  'hrms',
  'service',
  'amc',
  'reports',
  'advanced_reports',
  'users',
  'settings',
  'customer_portal',
  'data_export'
] as const;

export const PLAN_MODULE_MIN_TIER: Record<PlanModuleKey, 'Starter' | 'Growth' | 'Professional' | 'Enterprise'> = {
  dashboard: 'Starter',
  crm: 'Starter',
  projects: 'Starter',
  survey: 'Starter',
  service: 'Starter',
  reports: 'Starter',
  users: 'Starter',
  settings: 'Starter',
  inventory: 'Growth',
  finance: 'Growth',
  customer_portal: 'Growth',
  live_tracking: 'Professional',
  hrms: 'Professional',
  amc: 'Professional',
  advanced_reports: 'Professional',
  data_export: 'Enterprise'
};

export function normalizeEnabledModules(enabledModules: unknown): Set<string> {
  const out = new Set<string>();
  if (!Array.isArray(enabledModules)) return out;
  for (const mod of enabledModules) {
    const key = String(mod || '').trim().toLowerCase();
    if (key) out.add(key);
  }
  return out;
}

export function hasPlanEntitlement(
  enabledModules: readonly string[] | Set<string> | null | undefined,
  required: PlanModuleKey | PlanModuleKey[] | null | undefined
): boolean {
  if (!required) return true;
  const set = enabledModules instanceof Set ? enabledModules : normalizeEnabledModules(enabledModules);
  if (Array.isArray(required)) {
    return required.some((m) => set.has(m));
  }
  return set.has(required);
}

/**
 * Canonical mapping from frontend module/view names to the subscription plan module key.
 * Returns null ONLY for intentionally universal/unrestricted identifiers (like 'auth' or 'help').
 * Unrecognized ERP module names fail closed on callers that check unknown keys.
 */
export function resolvePlanModuleForFrontend(rawModuleName: string): PlanModuleKey | PlanModuleKey[] | null {
  const m = String(rawModuleName || '').trim().toLowerCase();
  if (!m) return null;

  switch (m) {
    case 'dashboard':
    case 'home':
      return 'dashboard';

    case 'crm':
    case 'crm_leads':
    case 'leads':
    case 'crm_customers':
    case 'customers':
    case 'crm_quotations':
    case 'quotations':
    case 'quotes':
      return 'crm';

    case 'projects':
    case 'projects_all':
    case 'projects_stage_filtered':
    case 'workflow':
    case 'customer_control_center':
    case 'control_center':
      return 'projects';

    case 'survey':
    case 'site_surveys':
    case 'surveys':
      return 'survey';

    case 'live_tracking':
    case 'tracking':
    case 'gps_tracking':
    case 'workforce_tracking':
      return 'live_tracking';

    case 'finance':
    case 'invoices':
    case 'accounting':
    case 'sales_invoices':
    case 'vendor_sales_invoices':
    case 'payments':
    case 'expenses':
      return 'finance';

    case 'hrms':
    case 'employees':
    case 'attendance':
    case 'payroll':
    case 'leaves':
      return 'hrms';

    case 'service':
    case 'service_tickets':
      return 'service';

    case 'amc':
    case 'amc_contracts':
    case 'amc_management':
      return 'amc';

    case 'sales_purchase':
    case 'sales_purchase_hub':
    case 'sales':
    case 'sales_bom':
    case 'bom':
    case 'sales_returns':
    case 'purchase_vendors':
    case 'vendors':
    case 'purchase_orders':
    case 'purchase':
    case 'purchase_returns':
    case 'inventory_products':
    case 'inventory_stock':
    case 'inventory':
    case 'warehouse_management':
    case 'warehouses':
      return 'inventory';

    case 'reports':
      return 'reports';

    case 'advanced_reports':
      return 'advanced_reports';

    case 'data_export':
    case 'export':
      return 'data_export';

    case 'users':
    case 'user_management':
      return 'users';

    case 'settings':
    case 'acl':
    case 'subscription':
    case 'email':
      return 'settings';

    case 'customer_portal':
      return 'customer_portal';

    // Sales & Purchase hub wrapper may be visible if EITHER inventory or finance is active
    case 'expense_claims':
      return ['hrms', 'finance'];

    default:
      return null;
  }
}

export function isKnownFrontendModule(rawModuleName: string): boolean {
  return resolvePlanModuleForFrontend(rawModuleName) !== null;
}

/**
 * Canonical mapping from Express API route paths (relative to /api) to required subscription plan module(s).
 * Returns null only for routes that intentionally handle auth, portal metadata, tenant billing,
 * or fine-grained per-item entitlement checks (e.g., /dashboard/summary, /reports/*, /bootstrap, /sync/push).
 */
export function resolvePlanModuleForApiPath(
  reqPath: string,
  method: string
): PlanModuleKey | PlanModuleKey[] | null {
  const clean = String(reqPath || '/').split('?')[0].toLowerCase().replace(/\/+$/, '') || '/';
  const upperMethod = String(method || 'GET').toUpperCase();

  // Shared cross-module lookups must match at least one parent module
  if (clean === '/customers/search') return ['crm', 'projects', 'service', 'finance'];
  if (clean === '/projects/search') return ['projects', 'crm', 'service', 'finance', 'inventory'];
  if (clean === '/products/search') return ['inventory', 'crm', 'finance'];

  if (clean.startsWith('/customers') || clean.startsWith('/leads') || clean.startsWith('/quotations')) {
    return 'crm';
  }
  if (clean.startsWith('/projects') || clean.startsWith('/uploads/projects')) {
    return 'projects';
  }
  if (clean.startsWith('/surveys')) {
    return 'survey';
  }
  if (
    clean.startsWith('/workforce') ||
    clean.startsWith('/live-tracking') ||
    clean.startsWith('/tracking')
  ) {
    return 'live_tracking';
  }
  if (
    clean.startsWith('/products') ||
    clean.startsWith('/product-packages') ||
    clean.startsWith('/vendors') ||
    clean.startsWith('/purchase-orders') ||
    clean.startsWith('/uploads/purchase-bills') ||
    clean.startsWith('/boms') ||
    clean.startsWith('/warehouses') ||
    clean.startsWith('/stock-movements') ||
    clean.startsWith('/stock-audits') ||
    clean.startsWith('/sales-returns') ||
    clean.startsWith('/purchase-returns')
  ) {
    return 'inventory';
  }
  if (
    clean.startsWith('/employees') ||
    clean.startsWith('/employee') ||
    clean.startsWith('/uploads/employees') ||
    clean.startsWith('/attendance') ||
    clean.startsWith('/payslips') ||
    clean.startsWith('/holidays') ||
    clean.startsWith('/leaves')
  ) {
    return 'hrms';
  }
  // Employee expense claims can be accessed by HRMS staff (submit/review) or Finance (reimburse/pay)
  if (clean.startsWith('/expense-claims') || clean.startsWith('/uploads/expense-claims')) {
    if (clean.endsWith('/pay')) {
      return 'finance';
    }
    return ['hrms', 'finance'];
  }
  if (
    clean.startsWith('/payments') ||
    clean.startsWith('/expenses') ||
    clean.startsWith('/sales-invoices') ||
    clean.startsWith('/vendor-sales-invoices') ||
    clean.startsWith('/accounting')
  ) {
    return 'finance';
  }
  if (clean.startsWith('/amc-contracts')) {
    return 'amc';
  }
  if (clean.startsWith('/service-tickets') || clean.startsWith('/service')) {
    return 'service';
  }
  if (clean.startsWith('/reports')) {
    return 'reports';
  }
  if (clean.startsWith('/dashboard')) {
    return 'dashboard';
  }
  if (clean.startsWith('/db/dump') || clean.startsWith('/db/export-sql')) {
    return 'data_export';
  }
  if (clean.startsWith('/users')) {
    return 'users';
  }
  if (clean.startsWith('/acl') || clean.startsWith('/email') || (clean.startsWith('/settings') && upperMethod !== 'GET')) {
    return 'settings';
  }
  return null;
}

/**
 * Canonical mapping from bootstrap/sync collection names to required subscription plan module(s).
 */
export function resolvePlanModuleForCollection(collection: string): PlanModuleKey | PlanModuleKey[] | null {
  const c = String(collection || '').trim().toLowerCase();

  if (['customers', 'solar_customers', 'leads', 'solar_leads', 'quotations', 'solar_quotations'].includes(c)) {
    return 'crm';
  }
  if (['projects', 'solar_projects', 'project_stages', 'solar_project_stages'].includes(c)) {
    return 'projects';
  }
  if (['surveys', 'solar_site_surveys'].includes(c)) {
    return 'survey';
  }
  if (['workforce_locations', 'solar_workforce_locations', 'workforce_location_history', 'solar_workforce_location_history'].includes(c)) {
    return 'live_tracking';
  }
  if ([
    'products', 'solar_products',
    'product_packages', 'solar_product_packages',
    'product_package_items', 'solar_product_package_items',
    'vendors', 'solar_vendors',
    'purchase_orders', 'solar_purchase_orders',
    'boms', 'solar_boms',
    'warehouses', 'solar_warehouses',
    'stock_movements', 'solar_stock_movements',
    'stock_audits', 'solar_stock_audits',
    'sales_returns', 'solar_sales_returns',
    'sales_return_items', 'solar_sales_return_items',
    'purchase_returns', 'solar_purchase_returns',
    'purchase_return_items', 'solar_purchase_return_items'
  ].includes(c)) {
    return 'inventory';
  }
  if ([
    'employees', 'employee', 'solar_employees', 'solar_employee',
    'attendance', 'solar_attendance',
    'payslips', 'solar_payslips',
    'holidays', 'solar_holidays',
    'leaves', 'solar_leave_requests',
    'leave_balances', 'solar_leave_balances'
  ].includes(c)) {
    return 'hrms';
  }
  if (['expense_claims', 'solar_expense_claims'].includes(c)) {
    return ['hrms', 'finance'];
  }
  if ([
    'payments', 'solar_payments',
    'expenses', 'solar_expenses',
    'sales_invoices', 'solar_sales_invoices',
    'vendor_sales_invoices', 'solar_vendor_sales_invoices',
    'vendor_sales_invoice_items', 'solar_vendor_sales_invoice_items',
    'vendor_sales_payments', 'solar_vendor_sales_payments'
  ].includes(c)) {
    return 'finance';
  }
  if (['amc_contracts', 'solar_amc_contracts'].includes(c)) {
    return 'amc';
  }
  if (['service_tickets', 'solar_service_tickets'].includes(c)) {
    return 'service';
  }
  if (['users', 'solar_users'].includes(c)) {
    return 'users';
  }
  if (['acl_config', 'solar_acl_config', 'acl_audit_logs', 'solar_acl_audit_logs'].includes(c)) {
    return 'settings';
  }
  return null;
}

/**
 * Strips collections excluded by the organization's active subscription plan from /api/bootstrap payloads.
 * Note: 'settings' (branding/company name), 'acl_config', and 'notifications' remain readable so the
 * workspace shell and RBAC matrix can initialize cleanly.
 */
export function filterBootstrapDataByPlan(
  data: Record<string, any>,
  enabledModules: readonly string[] | null | undefined
): Record<string, any> {
  if (!data || typeof data !== 'object') return {};
  const enabledSet = normalizeEnabledModules(enabledModules);
  const filtered: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === 'settings' || key === 'acl_config' || key === 'notifications') {
      filtered[key] = value;
      continue;
    }
    const reqMod = resolvePlanModuleForCollection(key);
    if (reqMod && !hasPlanEntitlement(enabledSet, reqMod)) {
      filtered[key] = Array.isArray(value) ? [] : null;
      continue;
    }
    filtered[key] = value;
  }
  return filtered;
}
