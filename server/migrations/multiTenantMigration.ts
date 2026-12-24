import mysql from 'mysql2/promise';
import { DEFAULT_TENANT_ID } from '../utils/tenantRequestContext';
import { isValidTenantSlug, slugifyCompanyName } from '../../shared/tenantSlugRules';
import {
  FREE_TRIAL_PLAN,
  LEGACY_PLAN_IDS,
  OFFICIAL_PRICING_PLANS,
  OFFICIAL_PRICING_VERSION
} from '../../shared/pricingCatalog';

export const ALL_SOLAR_ERP_TABLES = [
  'solar_users',
  'solar_customers',
  'solar_leads',
  'solar_projects',
  'solar_project_stages',
  'solar_site_surveys',
  'solar_quotations',
  'solar_payments',
  'solar_expenses',
  'solar_expense_attachments',
  'solar_employees',
  'solar_employee',
  'solar_employee_documents',
  'solar_attendance',
  'solar_work_sessions',
  'solar_payslips',
  'solar_holidays',
  'solar_leave_requests',
  'solar_leave_balances',
  'solar_service_tickets',
  'solar_service_ticket_history',
  'solar_amc_contracts',
  'solar_notifications',
  'solar_products',
  'solar_product_packages',
  'solar_product_package_items',
  'solar_vendors',
  'solar_purchase_orders',
  'solar_boms',
  'solar_sales_invoices',
  'solar_sales_returns',
  'solar_sales_return_items',
  'solar_purchase_returns',
  'solar_purchase_return_items',
  'solar_warehouses',
  'solar_stock_movements',
  'solar_stock_audits',
  'solar_acl_config',
  'solar_acl_audit_logs',
  'solar_system_settings',
  'solar_workforce_locations',
  'solar_workforce_location_history',
  'solar_auth_credentials',
  'solar_auth_sessions',
  'solar_email_settings',
  'solar_vendor_sales_invoices',
  'solar_vendor_sales_invoice_items',
  'solar_vendor_sales_payments',
  'solar_acc_accounts',
  'solar_acc_journal_entries',
  'solar_acc_journal_lines',
  'solar_acc_bank_accounts',
  'solar_acc_bank_transfers',
  'solar_acc_bank_reconciliations',
  'solar_acc_vendor_bills',
  'solar_acc_vendor_payments',
  'solar_acc_tds_entries',
  'solar_acc_budgets',
  'solar_acc_fixed_assets',
  'solar_acc_asset_depreciation',
  'solar_acc_settings',
  'solar_acc_audit_logs',
  'solar_acc_master_options',
  'solar_acc_creditors',
  'solar_acc_suspense_entries',
  'solar_acc_suspense_transfers'
];

export const ONBOARDING_TABLES = [
  'saas_tenant_slug_aliases',
  'saas_onboarding_sessions',
  'saas_payment_orders',
  'saas_payment_webhook_events',
  'saas_custom_quotes'
] as const;

export const ONBOARDING_TENANT_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'pin_code', definition: "VARCHAR(16) NOT NULL DEFAULT ''" },
  { name: 'industry_type', definition: "VARCHAR(128) NOT NULL DEFAULT 'Solar EPC'" },
  { name: 'onboarding_status', definition: "VARCHAR(40) NOT NULL DEFAULT 'APPROVED'" },
  { name: 'payment_verified', definition: 'TINYINT(1) NOT NULL DEFAULT 1' },
  { name: 'selected_plan_id', definition: 'VARCHAR(64) DEFAULT NULL' },
  { name: 'selected_billing_cycle', definition: "VARCHAR(16) NOT NULL DEFAULT 'MONTHLY'" },
  { name: 'selected_duration_count', definition: 'INT NOT NULL DEFAULT 1' },
  { name: 'selected_duration_unit', definition: "VARCHAR(16) NOT NULL DEFAULT 'MONTH'" },
  { name: 'selected_quote_id', definition: 'VARCHAR(64) DEFAULT NULL' },
  { name: 'pricing_version', definition: 'VARCHAR(32) DEFAULT NULL' },
  { name: 'selected_package_at', definition: 'DATETIME DEFAULT NULL' },
  { name: 'approved_by', definition: 'VARCHAR(191) DEFAULT NULL' },
  { name: 'approved_at', definition: 'DATETIME DEFAULT NULL' },
  { name: 'rejected_by', definition: 'VARCHAR(191) DEFAULT NULL' },
  { name: 'rejected_at', definition: 'DATETIME DEFAULT NULL' },
  { name: 'rejection_reason', definition: 'TEXT DEFAULT NULL' },
  { name: 'last_payment_order_id', definition: 'VARCHAR(64) DEFAULT NULL' },
  { name: 'active_project_limit_override', definition: 'INT DEFAULT NULL' },
  { name: 'lead_limit_override', definition: 'INT DEFAULT NULL' },
  { name: 'warehouse_limit_override', definition: 'INT DEFAULT NULL' },
  { name: 'branch_limit_override', definition: 'INT DEFAULT NULL' },
  { name: 'enabled_menu_permissions_override_json', definition: 'LONGTEXT DEFAULT NULL' }
];

export const PRICING_PLAN_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'monthly_price', definition: 'DECIMAL(12,2) DEFAULT NULL' },
  { name: 'yearly_price', definition: 'DECIMAL(12,2) DEFAULT NULL' },
  { name: 'annual_saving', definition: 'DECIMAL(12,2) DEFAULT NULL' },
  { name: 'target_customer', definition: 'VARCHAR(191) DEFAULT NULL' },
  { name: 'sort_order', definition: 'INT NOT NULL DEFAULT 100' },
  { name: 'pricing_version', definition: "VARCHAR(32) NOT NULL DEFAULT 'legacy'" },
  { name: 'max_active_projects', definition: 'INT NOT NULL DEFAULT 25' },
  { name: 'max_leads', definition: 'INT NOT NULL DEFAULT 500' },
  { name: 'max_warehouses', definition: 'INT DEFAULT NULL' },
  { name: 'max_branches', definition: 'INT DEFAULT NULL' },
  { name: 'restrictions_json', definition: 'JSON DEFAULT NULL' },
  { name: 'enabled_menu_permissions_json', definition: 'LONGTEXT DEFAULT NULL' }
];

export const PAYMENT_ORDER_EXTRA_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'quote_id', definition: 'VARCHAR(64) DEFAULT NULL' },
  { name: 'annual_saving', definition: 'DECIMAL(12,2) NOT NULL DEFAULT 0.00' },
  { name: 'duration_count', definition: 'INT NOT NULL DEFAULT 1' },
  { name: 'duration_unit', definition: "VARCHAR(16) NOT NULL DEFAULT 'MONTH'" }
];

export const CUSTOM_QUOTE_EXTRA_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'max_active_projects', definition: 'INT NOT NULL DEFAULT 5000' },
  { name: 'max_leads', definition: 'INT NOT NULL DEFAULT 100000' },
  { name: 'max_warehouses', definition: 'INT DEFAULT NULL' },
  { name: 'max_branches', definition: 'INT DEFAULT NULL' },
  { name: 'enabled_menu_permissions_json', definition: 'LONGTEXT DEFAULT NULL' }
];

/**
 * Idempotently upgrades saas_subscription_plans, saas_tenants, saas_custom_quotes,
 * and saas_payment_orders for the official v2_2026 catalog and seeds the 5 official
 * plans while marking legacy plans inactive (never deleting them or altering existing subscriptions).
 */
export async function ensurePricingCatalogSchema(rawPool: mysql.Pool): Promise<void> {
  if (!rawPool) return;

  const ensureCols = async (tableName: string, cols: Array<{ name: string; definition: string }>) => {
    for (const col of cols) {
      try {
        const [rows]: any = await rawPool.query(
          `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
          [tableName, col.name]
        );
        if (!Array.isArray(rows) || rows.length === 0) {
          await rawPool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${col.name}\` ${col.definition}`);
        }
      } catch (err: any) {
        if (err?.code === 'ER_DUP_FIELDNAME' || err?.code === 'ER_NO_SUCH_TABLE') continue;
        console.warn(`[Pricing Migration] Notice adding ${tableName}.${col.name}:`, err?.code || err?.message);
      }
    }
  };

  await ensureCols('saas_subscription_plans', PRICING_PLAN_COLUMNS);
  await ensureCols('saas_payment_orders', PAYMENT_ORDER_EXTRA_COLUMNS);
  await ensureCols('saas_tenants', [
    { name: 'active_project_limit_override', definition: 'INT DEFAULT NULL' },
    { name: 'lead_limit_override', definition: 'INT DEFAULT NULL' },
    { name: 'warehouse_limit_override', definition: 'INT DEFAULT NULL' },
    { name: 'branch_limit_override', definition: 'INT DEFAULT NULL' },
    { name: 'enabled_menu_permissions_override_json', definition: 'LONGTEXT DEFAULT NULL' }
  ]);
  await ensureCols('saas_tenant_subscriptions', [
    { name: 'enabled_menu_permissions_json', definition: 'LONGTEXT DEFAULT NULL' }
  ]);
  await ensureCols('saas_custom_quotes', CUSTOM_QUOTE_EXTRA_COLUMNS);

  // Upsert the active 7-day Free Trial + 5 official v2_2026 plans only if the plans table exists
  try {
    for (const plan of [FREE_TRIAL_PLAN, ...OFFICIAL_PRICING_PLANS]) {
      await rawPool.query(
        `INSERT INTO \`saas_subscription_plans\`
         (\`id\`, \`code\`, \`name\`, \`description\`, \`billing_cycle\`, \`duration_days\`, \`price\`,
          \`monthly_price\`, \`yearly_price\`, \`annual_saving\`, \`target_customer\`, \`sort_order\`,
          \`pricing_version\`, \`currency\`, \`max_users\`, \`max_storage_mb\`, \`max_active_projects\`,
          \`max_leads\`, \`max_warehouses\`, \`max_branches\`, \`grace_period_days\`,
          \`enabled_modules_json\`, \`features_json\`, \`restrictions_json\`, \`is_active\`, \`is_custom\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE
           \`code\` = VALUES(\`code\`),
           \`name\` = VALUES(\`name\`),
           \`description\` = VALUES(\`description\`),
           \`billing_cycle\` = VALUES(\`billing_cycle\`),
           \`duration_days\` = VALUES(\`duration_days\`),
           \`price\` = VALUES(\`price\`),
           \`monthly_price\` = VALUES(\`monthly_price\`),
           \`yearly_price\` = VALUES(\`yearly_price\`),
           \`annual_saving\` = VALUES(\`annual_saving\`),
           \`target_customer\` = VALUES(\`target_customer\`),
           \`sort_order\` = VALUES(\`sort_order\`),
           \`pricing_version\` = VALUES(\`pricing_version\`),
           \`max_users\` = VALUES(\`max_users\`),
           \`max_storage_mb\` = VALUES(\`max_storage_mb\`),
           \`max_active_projects\` = VALUES(\`max_active_projects\`),
           \`max_leads\` = VALUES(\`max_leads\`),
           \`max_warehouses\` = IF(\`max_warehouses\` IS NULL OR \`max_warehouses\` <= 0, VALUES(\`max_warehouses\`), \`max_warehouses\`),
           \`max_branches\` = VALUES(\`max_branches\`),
           \`grace_period_days\` = VALUES(\`grace_period_days\`),
           \`enabled_modules_json\` = IF(\`enabled_menu_permissions_json\` IS NOT NULL, \`enabled_modules_json\`, VALUES(\`enabled_modules_json\`)),
           \`features_json\` = VALUES(\`features_json\`),
           \`restrictions_json\` = VALUES(\`restrictions_json\`),
           \`is_active\` = 1,
           \`is_custom\` = VALUES(\`is_custom\`)`,
        [
          plan.id,
          plan.code,
          plan.name,
          plan.description,
          plan.defaultBillingCycle,
          plan.durationDays,
          plan.isCustom ? 0 : (plan.monthlyPrice ?? 0),
          plan.monthlyPrice,
          plan.yearlyPrice,
          plan.annualSaving,
          plan.targetCustomer,
          plan.sortOrder,
          OFFICIAL_PRICING_VERSION,
          plan.currency,
          plan.maxUsers,
          plan.maxStorageMb,
          plan.maxActiveProjects,
          plan.maxLeads,
          plan.maxWarehouses,
          plan.maxBranches,
          plan.gracePeriodDays,
          JSON.stringify(plan.enabledModules),
          JSON.stringify(plan.features),
          JSON.stringify(plan.restrictions),
          plan.isCustom ? 1 : 0
        ]
      );
    }

    // Deactivate legacy plans without deleting them so existing tenants keep full history
    const placeholders = LEGACY_PLAN_IDS.map(() => '?').join(', ');
    await rawPool.query(
      `UPDATE \`saas_subscription_plans\` SET \`is_active\` = 0, \`pricing_version\` = 'legacy' WHERE \`id\` IN (${placeholders})`,
      [...LEGACY_PLAN_IDS]
    );
  } catch (err: any) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') {
      console.warn('[Pricing Migration] Notice seeding official pricing plans:', err?.code || err?.message);
    }
  }
}

/**
 * Idempotently ensures the organization registration, onboarding session,
 * payment order, webhook deduplication tables, and new saas_tenants columns exist.
 * Logs explicit DDL errors and throws on failure so callers never silently mask
 * missing columns or insufficient MySQL ALTER/CREATE privileges.
 */
export async function ensureOnboardingSchema(rawPool: mysql.Pool): Promise<void> {
  if (!rawPool) return;
  const failures: string[] = [];

  const ddlStatements: Array<{ label: string; sql: string }> = [
    {
      label: 'table:saas_tenant_slug_aliases',
      sql: `
        CREATE TABLE IF NOT EXISTS \`saas_tenant_slug_aliases\` (
          \`slug\` VARCHAR(64) PRIMARY KEY,
          \`tenant_id\` VARCHAR(64) NOT NULL,
          \`is_primary\` TINYINT(1) NOT NULL DEFAULT 0,
          \`created_by\` VARCHAR(191) DEFAULT NULL,
          \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX \`idx_saas_slug_aliases_tenant\` (\`tenant_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `
    },
    {
      label: 'table:saas_onboarding_sessions',
      sql: `
        CREATE TABLE IF NOT EXISTS \`saas_onboarding_sessions\` (
          \`id\` VARCHAR(128) PRIMARY KEY,
          \`tenant_id\` VARCHAR(64) NOT NULL,
          \`email\` VARCHAR(191) NOT NULL,
          \`ip_address\` VARCHAR(64) DEFAULT NULL,
          \`user_agent\` TEXT DEFAULT NULL,
          \`expires_at\` TIMESTAMP NOT NULL,
          \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          \`last_active_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX \`idx_saas_onb_sess_tenant\` (\`tenant_id\`),
          INDEX \`idx_saas_onb_sess_expires\` (\`expires_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `
    },
    {
      label: 'table:saas_payment_orders',
      sql: `
        CREATE TABLE IF NOT EXISTS \`saas_payment_orders\` (
          \`id\` VARCHAR(64) PRIMARY KEY,
          \`order_ref\` VARCHAR(64) NOT NULL UNIQUE,
          \`idempotency_key\` VARCHAR(128) NOT NULL UNIQUE,
          \`tenant_id\` VARCHAR(64) NOT NULL,
          \`plan_id\` VARCHAR(64) NOT NULL,
          \`plan_name\` VARCHAR(128) NOT NULL,
          \`billing_cycle\` VARCHAR(32) NOT NULL,
          \`duration_days\` INT NOT NULL DEFAULT 30,
          \`subtotal\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
          \`gst_rate\` DECIMAL(5,2) NOT NULL DEFAULT 18.00,
          \`gst_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
          \`total_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
          \`currency\` VARCHAR(16) NOT NULL DEFAULT 'INR',
          \`provider\` VARCHAR(32) NOT NULL DEFAULT 'RAZORPAY',
          \`gateway_order_id\` VARCHAR(128) DEFAULT NULL UNIQUE,
          \`gateway_payment_id\` VARCHAR(128) DEFAULT NULL UNIQUE,
          \`gateway_signature\` VARCHAR(255) DEFAULT NULL,
          \`status\` VARCHAR(32) NOT NULL DEFAULT 'CREATED',
          \`invoice_id\` VARCHAR(64) DEFAULT NULL,
          \`receipt_number\` VARCHAR(64) DEFAULT NULL,
          \`failure_reason\` TEXT DEFAULT NULL,
          \`verified_at\` DATETIME DEFAULT NULL,
          \`metadata_json\` LONGTEXT DEFAULT NULL,
          \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX \`idx_saas_po_tenant\` (\`tenant_id\`),
          INDEX \`idx_saas_po_status\` (\`status\`),
          INDEX \`idx_saas_po_plan\` (\`plan_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `
    },
    {
      label: 'table:saas_payment_webhook_events',
      sql: `
        CREATE TABLE IF NOT EXISTS \`saas_payment_webhook_events\` (
          \`event_id\` VARCHAR(191) PRIMARY KEY,
          \`provider\` VARCHAR(32) NOT NULL,
          \`event_type\` VARCHAR(128) NOT NULL,
          \`gateway_order_id\` VARCHAR(128) DEFAULT NULL,
          \`gateway_payment_id\` VARCHAR(128) DEFAULT NULL,
          \`payload_json\` LONGTEXT DEFAULT NULL,
          \`processing_status\` VARCHAR(32) NOT NULL DEFAULT 'PROCESSED',
          \`processed_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX \`idx_saas_wh_order\` (\`gateway_order_id\`),
          INDEX \`idx_saas_wh_payment\` (\`gateway_payment_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `
    },
    {
      label: 'table:saas_custom_quotes',
      sql: `
        CREATE TABLE IF NOT EXISTS \`saas_custom_quotes\` (
          \`id\` VARCHAR(64) PRIMARY KEY,
          \`quote_number\` VARCHAR(64) NOT NULL UNIQUE,
          \`tenant_id\` VARCHAR(64) NOT NULL,
          \`plan_id\` VARCHAR(64) NOT NULL DEFAULT 'plan-custom',
          \`billing_cycle\` VARCHAR(32) NOT NULL DEFAULT 'CUSTOM',
          \`duration_days\` INT NOT NULL DEFAULT 365,
          \`agreed_price\` DECIMAL(12,2) NOT NULL,
          \`gst_rate\` DECIMAL(5,2) NOT NULL DEFAULT 18.00,
          \`gst_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
          \`total_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
          \`currency\` VARCHAR(16) NOT NULL DEFAULT 'INR',
          \`max_users\` INT NOT NULL DEFAULT 250,
          \`max_storage_mb\` INT NOT NULL DEFAULT 102400,
          \`grace_period_days\` INT NOT NULL DEFAULT 15,
          \`enabled_modules_json\` LONGTEXT DEFAULT NULL,
          \`notes\` TEXT DEFAULT NULL,
          \`status\` VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
          \`valid_until\` DATETIME DEFAULT NULL,
          \`created_by\` VARCHAR(191) DEFAULT NULL,
          \`approved_by\` VARCHAR(191) DEFAULT NULL,
          \`approved_at\` DATETIME DEFAULT NULL,
          \`paid_order_id\` VARCHAR(64) DEFAULT NULL,
          \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX \`idx_saas_cq_tenant\` (\`tenant_id\`),
          INDEX \`idx_saas_cq_status\` (\`status\`),
          INDEX \`idx_saas_cq_valid\` (\`valid_until\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `
    }
  ];

  for (const stmt of ddlStatements) {
    try {
      await rawPool.query(stmt.sql);
    } catch (err: any) {
      console.error(`[Onboarding Schema Migration] Failed ${stmt.label}:`, err?.code || 'ERR', err?.sqlMessage || err?.message || err);
      failures.push(`${stmt.label} (${err?.code || 'DDL_ERROR'})`);
    }
  }

  for (const col of ONBOARDING_TENANT_COLUMNS) {
    try {
      const [colRows]: any = await rawPool.query(
        `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'saas_tenants' AND COLUMN_NAME = ? LIMIT 1`,
        [col.name]
      );
      if (!Array.isArray(colRows) || colRows.length === 0) {
        await rawPool.query(
          `ALTER TABLE \`saas_tenants\` ADD COLUMN \`${col.name}\` ${col.definition}`
        );
        console.log(`[Onboarding Schema Migration] Added column saas_tenants.${col.name}`);
      }
    } catch (err: any) {
      if (err?.code === 'ER_DUP_FIELDNAME') continue;
      console.error(
        `[Onboarding Schema Migration] Failed column saas_tenants.${col.name}:`,
        err?.code || 'ERR',
        err?.sqlMessage || err?.message || err
      );
      failures.push(`column:saas_tenants.${col.name} (${err?.code || 'DDL_ERROR'})`);
    }
  }

  try {
    const [idxRows]: any = await rawPool.query(
      `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'saas_tenants' AND INDEX_NAME = 'idx_saas_tenants_onboarding_status' LIMIT 1`
    );
    if (!Array.isArray(idxRows) || idxRows.length === 0) {
      await rawPool.query(
        'CREATE INDEX `idx_saas_tenants_onboarding_status` ON `saas_tenants` (`onboarding_status`)'
      );
    }
  } catch (err: any) {
    if (err?.code !== 'ER_DUP_KEYNAME') {
      console.warn(
        '[Onboarding Schema Migration] Notice creating index idx_saas_tenants_onboarding_status:',
        err?.code || 'ERR',
        err?.sqlMessage || err?.message || err
      );
    }
  }

  await ensurePricingCatalogSchema(rawPool);

  try {
    const { ensureEnquiryAndPlatformEmailSchema } = await import('../services/enquiryService');
    await ensureEnquiryAndPlatformEmailSchema(rawPool);
  } catch (err: any) {
    console.warn(
      '[Enquiry/Email Schema Migration] Notice ensuring enquiries & platform email tables:',
      err?.code || 'ERR',
      err?.sqlMessage || err?.message || err
    );
  }

  if (failures.length > 0) {
    const error = new Error(`Onboarding schema migration incomplete: ${failures.join(', ')}`) as any;
    error.code = 'ONBOARDING_SCHEMA_INCOMPLETE';
    error.statusCode = 503;
    error.failures = failures;
    throw error;
  }
}

/**
 * Ensures SaaS platform tables exist and upgrades every existing `solar_*`
 * base table with `tenant_id` + tenant-scoped indexes and composite keys.
 * Preserves 100% of existing production records by backfilling `tenant-default`.
 */
export async function ensureMultiTenantSchema(rawPool: mysql.Pool): Promise<void> {
  if (!rawPool) return;

  // 1. Create SaaS core tables
  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_owners\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`name\` VARCHAR(255) NOT NULL,
      \`email\` VARCHAR(191) NOT NULL UNIQUE,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`role\` VARCHAR(64) NOT NULL DEFAULT 'SUPER_ADMIN',
      \`phone\` VARCHAR(32) DEFAULT '',
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
      \`failed_login_attempts\` INT DEFAULT 0,
      \`last_login_at\` TIMESTAMP NULL DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_saas_owners_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_owner_sessions\` (
      \`id\` VARCHAR(128) PRIMARY KEY,
      \`owner_id\` VARCHAR(64) NOT NULL,
      \`email\` VARCHAR(191) NOT NULL,
      \`role\` VARCHAR(64) NOT NULL,
      \`ip_address\` VARCHAR(64) DEFAULT NULL,
      \`user_agent\` TEXT DEFAULT NULL,
      \`expires_at\` TIMESTAMP NOT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`last_active_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_saas_sess_owner\` (\`owner_id\`),
      INDEX \`idx_saas_sess_expires\` (\`expires_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_subscription_plans\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`code\` VARCHAR(64) NOT NULL UNIQUE,
      \`name\` VARCHAR(128) NOT NULL,
      \`description\` TEXT,
      \`billing_cycle\` VARCHAR(32) NOT NULL DEFAULT 'MONTHLY',
      \`duration_days\` INT NOT NULL DEFAULT 30,
      \`price\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`currency\` VARCHAR(16) NOT NULL DEFAULT 'INR',
      \`max_users\` INT NOT NULL DEFAULT 15,
      \`max_storage_mb\` INT NOT NULL DEFAULT 2048,
      \`grace_period_days\` INT NOT NULL DEFAULT 7,
      \`enabled_modules_json\` LONGTEXT NOT NULL,
      \`features_json\` LONGTEXT DEFAULT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`is_custom\` TINYINT(1) NOT NULL DEFAULT 0,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_saas_plans_cycle\` (\`billing_cycle\`),
      INDEX \`idx_saas_plans_active\` (\`is_active\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_tenants\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`tenant_code\` VARCHAR(32) NOT NULL UNIQUE,
      \`company_name\` VARCHAR(255) NOT NULL,
      \`subdomain\` VARCHAR(64) NOT NULL UNIQUE,
      \`custom_domain\` VARCHAR(191) DEFAULT NULL,
      \`owner_name\` VARCHAR(255) NOT NULL,
      \`owner_email\` VARCHAR(191) NOT NULL,
      \`owner_phone\` VARCHAR(32) DEFAULT '',
      \`address\` TEXT,
      \`city\` VARCHAR(128) DEFAULT '',
      \`state\` VARCHAR(128) DEFAULT '',
      \`gst_number\` VARCHAR(32) DEFAULT '',
      \`logo_url\` TEXT DEFAULT NULL,
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
      \`suspension_reason\` TEXT DEFAULT NULL,
      \`current_plan_id\` VARCHAR(64) NOT NULL,
      \`subscription_status\` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
      \`subscription_start_date\` DATETIME NOT NULL,
      \`subscription_end_date\` DATETIME NOT NULL,
      \`grace_period_days\` INT NOT NULL DEFAULT 7,
      \`user_limit_override\` INT DEFAULT NULL,
      \`storage_limit_mb_override\` INT DEFAULT NULL,
      \`enabled_modules_override_json\` LONGTEXT DEFAULT NULL,
      \`storage_used_bytes\` BIGINT NOT NULL DEFAULT 0,
      \`last_activity_at\` DATETIME DEFAULT NULL,
      \`expiry_notified_at\` DATETIME DEFAULT NULL,
      \`notes\` TEXT DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_saas_tenants_status\` (\`status\`),
      INDEX \`idx_saas_tenants_sub_status\` (\`subscription_status\`),
      INDEX \`idx_saas_tenants_end_date\` (\`subscription_end_date\`),
      INDEX \`idx_saas_tenants_plan\` (\`current_plan_id\`),
      INDEX \`idx_saas_tenants_custom_domain\` (\`custom_domain\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_tenant_subscriptions\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`tenant_id\` VARCHAR(64) NOT NULL,
      \`plan_id\` VARCHAR(64) NOT NULL,
      \`plan_name\` VARCHAR(128) NOT NULL,
      \`billing_cycle\` VARCHAR(32) NOT NULL,
      \`action_type\` VARCHAR(32) NOT NULL DEFAULT 'NEW',
      \`amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`currency\` VARCHAR(16) NOT NULL DEFAULT 'INR',
      \`start_date\` DATETIME NOT NULL,
      \`end_date\` DATETIME NOT NULL,
      \`grace_period_days\` INT NOT NULL DEFAULT 7,
      \`max_users\` INT NOT NULL DEFAULT 15,
      \`max_storage_mb\` INT NOT NULL DEFAULT 2048,
      \`enabled_modules_json\` LONGTEXT NOT NULL,
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
      \`created_by\` VARCHAR(191) DEFAULT '',
      \`notes\` TEXT DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_saas_tsub_tenant\` (\`tenant_id\`),
      INDEX \`idx_saas_tsub_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_subscription_invoices\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`invoice_number\` VARCHAR(64) NOT NULL UNIQUE,
      \`tenant_id\` VARCHAR(64) NOT NULL,
      \`subscription_id\` VARCHAR(64) DEFAULT NULL,
      \`plan_name\` VARCHAR(128) NOT NULL,
      \`billing_cycle\` VARCHAR(32) NOT NULL,
      \`subtotal\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`gst_rate\` DECIMAL(5,2) NOT NULL DEFAULT 18.00,
      \`gst_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`total_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`paid_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`currency\` VARCHAR(16) NOT NULL DEFAULT 'INR',
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'UNPAID',
      \`issued_at\` DATETIME NOT NULL,
      \`due_date\` DATETIME NOT NULL,
      \`paid_at\` DATETIME DEFAULT NULL,
      \`notes\` TEXT DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_saas_inv_tenant\` (\`tenant_id\`),
      INDEX \`idx_saas_inv_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_subscription_payments\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`invoice_id\` VARCHAR(64) NOT NULL,
      \`tenant_id\` VARCHAR(64) NOT NULL,
      \`amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`payment_mode\` VARCHAR(64) NOT NULL DEFAULT 'UPI',
      \`transaction_ref\` VARCHAR(128) DEFAULT '',
      \`payment_date\` DATETIME NOT NULL,
      \`recorded_by\` VARCHAR(191) DEFAULT '',
      \`notes\` TEXT DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_saas_pmt_tenant\` (\`tenant_id\`),
      INDEX \`idx_saas_pmt_invoice\` (\`invoice_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_tenant_audit_logs\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`actor_scope\` VARCHAR(32) NOT NULL,
      \`actor_id\` VARCHAR(64) NOT NULL,
      \`actor_email\` VARCHAR(191) NOT NULL,
      \`tenant_id\` VARCHAR(64) DEFAULT NULL,
      \`action\` VARCHAR(128) NOT NULL,
      \`resource\` VARCHAR(128) NOT NULL,
      \`details_json\` LONGTEXT DEFAULT NULL,
      \`ip_address\` VARCHAR(64) DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_saas_audit_tenant\` (\`tenant_id\`),
      INDEX \`idx_saas_audit_created\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_notifications\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`tenant_id\` VARCHAR(64) NOT NULL,
      \`notification_type\` VARCHAR(64) NOT NULL,
      \`severity\` VARCHAR(32) NOT NULL DEFAULT 'WARNING',
      \`title\` VARCHAR(255) NOT NULL,
      \`message\` TEXT NOT NULL,
      \`is_read\` TINYINT(1) NOT NULL DEFAULT 0,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_saas_notif_tenant\` (\`tenant_id\`),
      INDEX \`idx_saas_notif_read\` (\`is_read\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_support_tickets\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`ticket_code\` VARCHAR(32) NOT NULL UNIQUE,
      \`tenant_id\` VARCHAR(64) NOT NULL,
      \`company_name\` VARCHAR(255) DEFAULT '',
      \`raised_by_name\` VARCHAR(255) NOT NULL,
      \`raised_by_email\` VARCHAR(191) NOT NULL,
      \`subject\` VARCHAR(255) NOT NULL,
      \`description\` TEXT NOT NULL,
      \`category\` VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
      \`priority\` VARCHAR(32) NOT NULL DEFAULT 'MEDIUM',
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'OPEN',
      \`admin_notes\` TEXT DEFAULT NULL,
      \`resolved_at\` DATETIME DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_saas_support_tenant\` (\`tenant_id\`),
      INDEX \`idx_saas_support_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Non-destructive onboarding tables, saas_tenants columns, and index upgrade
  await ensureOnboardingSchema(rawPool);

  // 2. Ensure official v2_2026 pricing plans & preserve legacy plans non-destructively
  await ensurePricingCatalogSchema(rawPool);

  await rawPool.query(`
    INSERT IGNORE INTO \`saas_tenants\`
    (\`id\`, \`tenant_code\`, \`company_name\`, \`subdomain\`, \`owner_name\`, \`owner_email\`, \`owner_phone\`, \`address\`, \`city\`, \`state\`, \`gst_number\`, \`logo_url\`, \`status\`, \`current_plan_id\`, \`selected_billing_cycle\`, \`pricing_version\`, \`subscription_status\`, \`subscription_start_date\`, \`subscription_end_date\`, \`grace_period_days\`)
    VALUES
    (?, 'TEN-0001', 'Solar Urja ERP', 'default', 'Primary Organization Admin', 'admin@solarurja.com', '+91 98250 12345', 'Primary Operations Center', 'Bhilai', 'Chhattisgarh', '', '/logo-dark.png', 'ACTIVE', 'plan-enterprise', 'YEARLY', 'v2_2026', 'ACTIVE', NOW(), DATE_ADD(NOW(), INTERVAL 365 DAY), 14)
  `, [DEFAULT_TENANT_ID]);

  // 2b. Migrate existing tenant slugs non-destructively & register slug aliases
  try {
    const [tenantRows]: any = await rawPool.query(
      'SELECT `id`, `company_name`, `subdomain` FROM `saas_tenants` ORDER BY `created_at` ASC'
    );
    const [aliasRows]: any = await rawPool.query(
      'SELECT `slug`, `tenant_id` FROM `saas_tenant_slug_aliases`'
    ).catch(() => [[]]);
    const claimedSlugs = new Map<string, string>();
    if (Array.isArray(aliasRows)) {
      for (const a of aliasRows) {
        if (a?.slug) claimedSlugs.set(String(a.slug).toLowerCase(), String(a.tenant_id));
      }
    }
    if (Array.isArray(tenantRows)) {
      for (const row of tenantRows) {
        const tId = String(row.id);
        const existingSub = String(row.subdomain || '').trim().toLowerCase();
        let activeSlug = existingSub;

        // Preserve 'default' or valid existing tenant slugs untouched; generate only if missing or invalid/reserved
        const needsSlugRepair = !existingSub || (!isValidTenantSlug(existingSub) && existingSub !== 'default');
        if (needsSlugRepair) {
          const base = slugifyCompanyName(String(row.company_name || tId || 'tenant'));
          let candidate = base;
          let suffix = 2;
          while (
            (!isValidTenantSlug(candidate) || (claimedSlugs.has(candidate) && claimedSlugs.get(candidate) !== tId)) &&
            suffix < 1000
          ) {
            const trimmedBase = base.slice(0, Math.max(3, 49 - String(suffix).length)).replace(/-+$/g, '');
            candidate = `${trimmedBase}-${suffix}`;
            suffix++;
          }
          activeSlug = candidate;
          await rawPool.query(
            'UPDATE `saas_tenants` SET `subdomain` = ? WHERE `id` = ?',
            [activeSlug, tId]
          );
          if (existingSub && isValidTenantSlug(existingSub)) {
            await rawPool.query(
              'INSERT IGNORE INTO `saas_tenant_slug_aliases` (`slug`, `tenant_id`, `is_primary`, `created_by`) VALUES (?, ?, 0, ?)',
              [existingSub, tId, 'migration']
            );
            claimedSlugs.set(existingSub, tId);
          }
        } else if (existingSub !== String(row.subdomain || '')) {
          await rawPool.query(
            'UPDATE `saas_tenants` SET `subdomain` = ? WHERE `id` = ?',
            [activeSlug, tId]
          );
        }

        if (activeSlug) {
          claimedSlugs.set(activeSlug, tId);
          await rawPool.query(
            'INSERT IGNORE INTO `saas_tenant_slug_aliases` (`slug`, `tenant_id`, `is_primary`, `created_by`) VALUES (?, ?, 1, ?)',
            [activeSlug, tId, 'migration']
          );
        }
      }
    }
  } catch (slugMigErr: any) {
    console.warn('[Multi-Tenant Migration] Tenant slug backfill notice:', slugMigErr?.message || slugMigErr);
  }

  // 3. Add tenant_id column and index to all existing solar_* base tables
  const [tableRows]: any = await rawPool.query(
    `SELECT TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'solar\\_%'`
  );
  const existingBaseTables = new Set<string>(
    (tableRows || [])
      .filter((r: any) => String(r.TABLE_TYPE).toUpperCase() === 'BASE TABLE')
      .map((r: any) => String(r.TABLE_NAME))
  );

  for (const tbl of ALL_SOLAR_ERP_TABLES) {
    if (!existingBaseTables.has(tbl)) continue;
    const [colRows]: any = await rawPool.query(
      `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'tenant_id' LIMIT 1`,
      [tbl]
    );
    if (!Array.isArray(colRows) || colRows.length === 0) {
      await rawPool.query(
        `ALTER TABLE \`${tbl}\` ADD COLUMN \`tenant_id\` VARCHAR(64) NOT NULL DEFAULT '${DEFAULT_TENANT_ID}' FIRST`
      ).catch(() => {});
    }
    const idxName = `idx_${tbl}_tenant`;
    const [idxRows]: any = await rawPool.query(
      `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
      [tbl, idxName]
    );
    if (!Array.isArray(idxRows) || idxRows.length === 0) {
      await rawPool.query(`CREATE INDEX \`${idxName}\` ON \`${tbl}\` (\`tenant_id\`)`).catch(() => {});
    }
  }

  // 4. Refresh solar_employees view if it is a VIEW over solar_employee
  const isView = (tableRows || []).some(
    (r: any) => String(r.TABLE_NAME) === 'solar_employees' && String(r.TABLE_TYPE).toUpperCase() === 'VIEW'
  );
  if (isView && existingBaseTables.has('solar_employee')) {
    await rawPool.query('CREATE OR REPLACE SQL SECURITY INVOKER VIEW `solar_employees` AS SELECT * FROM `solar_employee`').catch(() => {});
  }

  // 5. Upgrade singleton/seeded PRIMARY KEY tables to composite (tenant_id, pk_col) so every tenant gets isolated default IDs
  const compositePks: Array<{ table: string; pkCol: string }> = [
    { table: 'solar_system_settings', pkCol: 'setting_key' },
    { table: 'solar_acl_config', pkCol: 'id' },
    { table: 'solar_acc_settings', pkCol: 'id' },
    { table: 'solar_email_settings', pkCol: 'id' },
    { table: 'solar_acc_accounts', pkCol: 'id' },
    { table: 'solar_acc_bank_accounts', pkCol: 'id' },
    { table: 'solar_acc_master_options', pkCol: 'id' }
  ];

  await rawPool.query('SET FOREIGN_KEY_CHECKS = 0').catch(() => {});
  for (const spec of compositePks) {
    if (!existingBaseTables.has(spec.table)) continue;
    try {
      const [pkCols]: any = await rawPool.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY'
         ORDER BY ORDINAL_POSITION`,
        [spec.table]
      );
      const colNames = Array.isArray(pkCols) ? pkCols.map((r: any) => String(r.COLUMN_NAME)) : [];
      if (!(colNames.length === 2 && colNames[0] === 'tenant_id' && colNames[1] === spec.pkCol)) {
        await rawPool.query(
          `ALTER TABLE \`${spec.table}\` DROP PRIMARY KEY, ADD PRIMARY KEY (\`tenant_id\`, \`${spec.pkCol}\`)`
        ).catch(() => {});
      }
    } catch {
      // Non-fatal PK upgrade notice
    }
  }
  await rawPool.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});

  // 6. Relax single-column global UNIQUE indexes into composite (tenant_id, col) indexes so multi-tenant rows never collide
  const compositeUniques: Array<{ table: string; dropIndex: string; newIndex: string; cols: string }> = [
    { table: 'solar_users', dropIndex: 'email', newIndex: 'uq_solar_users_tenant_email', cols: '`tenant_id`, `email`' },
    { table: 'solar_auth_credentials', dropIndex: 'email', newIndex: 'uq_auth_cred_tenant_email', cols: '`tenant_id`, `email`' },
    { table: 'solar_auth_credentials', dropIndex: 'user_id', newIndex: 'uq_auth_cred_tenant_uid', cols: '`tenant_id`, `user_id`' },
    { table: 'solar_customers', dropIndex: 'customer_code', newIndex: 'uq_cust_tenant_code', cols: '`tenant_id`, `customer_code`' },
    { table: 'solar_projects', dropIndex: 'project_code', newIndex: 'uq_proj_tenant_code', cols: '`tenant_id`, `project_code`' },
    { table: 'solar_employees', dropIndex: 'employee_code', newIndex: 'uq_emps_tenant_code', cols: '`tenant_id`, `employee_code`' },
    { table: 'solar_employee', dropIndex: 'employee_code', newIndex: 'uq_emp_tenant_code', cols: '`tenant_id`, `employee_code`' },
    { table: 'solar_acc_accounts', dropIndex: 'code', newIndex: 'uq_acc_coa_tenant_code', cols: '`tenant_id`, `code`' },
    { table: 'solar_acc_master_options', dropIndex: 'uq_acc_master_group_code', newIndex: 'uq_acc_mo_tenant_grp_code', cols: '`tenant_id`, `option_group`, `code`' },
    { table: 'solar_acc_vendor_bills', dropIndex: 'bill_number', newIndex: 'uq_acc_vb_tenant_num', cols: '`tenant_id`, `bill_number`' },
    { table: 'solar_acc_journal_entries', dropIndex: 'entry_number', newIndex: 'uq_acc_je_tenant_num', cols: '`tenant_id`, `entry_number`' },
    { table: 'solar_acc_bank_transfers', dropIndex: 'transfer_number', newIndex: 'uq_acc_bt_tenant_num', cols: '`tenant_id`, `transfer_number`' },
    { table: 'solar_acc_suspense_entries', dropIndex: 'suspense_number', newIndex: 'uq_acc_susp_tenant_num', cols: '`tenant_id`, `suspense_number`' },
    { table: 'solar_acc_suspense_transfers', dropIndex: 'transfer_number', newIndex: 'uq_acc_st_tenant_num', cols: '`tenant_id`, `transfer_number`' }
  ];

  for (const spec of compositeUniques) {
    if (!existingBaseTables.has(spec.table)) continue;
    try {
      const [hasNew]: any = await rawPool.query(
        `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
        [spec.table, spec.newIndex]
      );
      if (!Array.isArray(hasNew) || hasNew.length === 0) {
        const [hasOld]: any = await rawPool.query(
          `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
          [spec.table, spec.dropIndex]
        );
        if (Array.isArray(hasOld) && hasOld.length > 0) {
          await rawPool.query(`ALTER TABLE \`${spec.table}\` DROP INDEX \`${spec.dropIndex}\``).catch(() => {});
        }
        await rawPool.query(`CREATE UNIQUE INDEX \`${spec.newIndex}\` ON \`${spec.table}\` (${spec.cols})`).catch(() => {});
      }
    } catch {
      // Non-fatal index upgrade notice
    }
  }
}
