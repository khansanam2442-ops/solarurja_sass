/**
 * Shared Tenant Slug Rules, Reserved Platform Route Registry, and URL Helpers.
 * Used identically across Backend (Express/MySQL) and Frontend (React SPA)
 * to guarantee collision-free root path tenant URLs:
 *   https://cloud.klyiatechnology.com/{tenant-slug}
 */

export const TENANT_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;

/**
 * Reserved slugs encompass:
 * 1) Infrastructure / host subdomains (www, api, saas, app, ...)
 * 2) Backend service prefixes (/api, /auth, /accounting, /uploads, /public, /saas, /health, /status)
 * 3) All top-level ERP & Auth routes (/login, /dashboard, /live-tracking, /projects, /finance, /hrms, ...)
 *    so that neither tenant slug registration nor first-segment URL parsing can ever collide.
 */
export const RESERVED_TENANT_SLUGS: ReadonlySet<string> = new Set([
  // Infrastructure / Subdomain reservations
  'www',
  'app',
  'admin',
  'saas',
  'saas-admin',
  'api',
  'portal',
  'mail',
  'smtp',
  'cdn',
  'static',
  'assets',
  'owner',
  'root',
  'superadmin',
  'public',
  'health',
  'status',
  'uploads',
  'auth',
  'accounting',
  't',

  // Auth & SaaS entry routes
  'login',
  'logout',
  'register',
  'register-organization',
  'signup',
  'signin',
  'onboarding',
  'packages',
  'checkout',
  'payment-status',
  'payment-callback',
  'application-status',
  'subscription-status',
  'forgot-password',
  'reset-password',
  'initialize',

  // Top-level ERP & CRM application routes
  'dashboard',
  'live-tracking',
  'field-tracking',
  'crm',
  'leads',
  'crm-leads',
  'customers',
  'crm-customers',
  'quotations',
  'crm-quotations',
  'proposals',
  'projects',
  'site-visits',
  'surveys',
  'installations',
  'services',
  'service',
  'reports',
  'finance',
  'accounts',
  'hrms',
  'hrm',
  'employees',
  'expense-claims',
  'customer-portal',
  'control-center',
  'customer-control-center',
  'sales',
  'sales-purchase',
  'bom',
  'invoices',
  'vendor-sales-invoices',
  'sales-returns',
  'vendors',
  'purchase-orders',
  'purchase-returns',
  'products',
  'inventory',
  'stock',
  'warehouses',
  'warehouse-management',
  'users',
  'acl',
  'roles',
  'database',
  'mysql',
  'settings',
  'field',
  'hr',
  'customer',

  // Standard web / static root files
  'index',
  'index.html',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
  'manifest.json',
  'site.webmanifest',
  '.htaccess',
  '_redirects'
]);

export const ONBOARDING_STATUSES = [
  'REGISTERED',
  'PACKAGE_SELECTED',
  'PAYMENT_PENDING',
  'PAYMENT_FAILED',
  'PAYMENT_VERIFIED',
  'PENDING_ADMIN_APPROVAL',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
  'EXPIRED'
] as const;

export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

/**
 * Validates whether a tenant slug satisfies URL safety, length (3..50),
 * and non-collision with reserved platform/ERP routes.
 */
export function isValidTenantSlug(slug: string): boolean {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return false;
  if (!TENANT_SLUG_REGEX.test(clean)) return false;
  if (RESERVED_TENANT_SLUGS.has(clean)) return false;
  return true;
}

/**
 * Converts a company/organization name into a clean, human-readable, URL-safe slug.
 * Examples:
 *   "Rejoy Solar Pvt. Ltd." -> "rejoy-solar-pvt-ltd"
 *   "Sunrise Energy"        -> "sunrise-energy"
 *   "Green Power"           -> "green-power"
 */
export function slugifyCompanyName(companyName: string, maxLen = 44): string {
  const normalized = String(companyName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  let base = normalized.slice(0, Math.max(8, maxLen)).replace(/-+$/g, '');
  if (!base) {
    base = 'solar-tenant';
  }
  if (base.length < 3) {
    base = `${base}-solar`;
  }
  if (RESERVED_TENANT_SLUGS.has(base)) {
    base = `${base}-erp`;
  }
  return base.slice(0, 50).replace(/-+$/g, '');
}

export function normalizeDomainHost(rawDomain: string | null | undefined, fallback = 'cloud.klyiatechnology.com'): string {
  const cleaned = String(rawDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
  return cleaned || fallback;
}

export interface ParsedTenantPath {
  slug: string | null;
  prefix: string;
  mode: 'none' | 'legacy_prefix' | 'root_slug';
  strippedPath: string;
}

/**
 * Parses a URL pathname to identify whether it addresses:
 *   1) Legacy path-prefix tenant URL: /t/{tenant-slug}/...
 *   2) Short root path-based tenant URL: /{tenant-slug}/...
 *   3) Non-tenant route (/ or central SaaS/ERP reserved route)
 */
export function parseTenantPathFromPathname(pathname: string, baseUrl = '/'): ParsedTenantPath {
  let clean = String(pathname || '/').trim() || '/';
  const baseClean = String(baseUrl || '/').trim().toLowerCase().replace(/\/+$/, '');
  if (baseClean && baseClean !== '/' && clean.toLowerCase().startsWith(baseClean)) {
    clean = clean.slice(baseClean.length) || '/';
  }
  if (!clean.startsWith('/')) {
    clean = `/${clean}`;
  }

  // Root '/' strictly belongs to the central SaaS Owner/Platform portal
  const trimmedNoTrailing = clean.replace(/\/+$/, '') || '/';
  if (trimmedNoTrailing === '/') {
    return { slug: null, prefix: '', mode: 'none', strippedPath: '/' };
  }

  // Legacy backward-compatible prefix: /t/<slug>(/...)
  const legacyMatch = trimmedNoTrailing.match(/^\/t\/([a-z0-9][a-z0-9-]{0,62})(?:\/(.*))?$/i);
  if (legacyMatch && legacyMatch[1]) {
    const slug = legacyMatch[1].toLowerCase();
    const rest = legacyMatch[2] ? `/${legacyMatch[2].replace(/^\/+/, '')}` : '/';
    return {
      slug,
      prefix: `/t/${slug}`,
      mode: 'legacy_prefix',
      strippedPath: rest
    };
  }

  // Short root slug: /{tenant-slug}(/...)
  const segments = trimmedNoTrailing.split('/').filter(Boolean);
  const firstSeg = (segments[0] || '').toLowerCase();
  if (
    firstSeg &&
    !firstSeg.includes('.') &&
    TENANT_SLUG_REGEX.test(firstSeg) &&
    !RESERVED_TENANT_SLUGS.has(firstSeg)
  ) {
    const rest = segments.length > 1 ? `/${segments.slice(1).join('/')}` : '/';
    return {
      slug: firstSeg,
      prefix: `/${firstSeg}`,
      mode: 'root_slug',
      strippedPath: rest
    };
  }

  return {
    slug: null,
    prefix: '',
    mode: 'none',
    strippedPath: trimmedNoTrailing
  };
}
