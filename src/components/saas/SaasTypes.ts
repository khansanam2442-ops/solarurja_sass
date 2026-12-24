export type BillingCycle = 'TRIAL' | 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL' | 'YEARLY' | 'CUSTOM';

export type PortalMode = 'SAAS_MAIN' | 'TENANT';

export interface SaasOwner {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  status: string;
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  targetCustomer?: string;
  billingCycle: BillingCycle;
  durationDays: number;
  price: number;
  monthlyPrice?: number | null;
  yearlyPrice?: number | null;
  annualSaving?: number | null;
  sortOrder?: number;
  pricingVersion?: string;
  requiresQuote?: boolean;
  currency: string;
  maxUsers: number;
  maxStorageMb: number;
  maxActiveProjects?: number;
  maxLeads?: number;
  maxWarehouses?: number;
  maxBranches?: number | null;
  gracePeriodDays: number;
  enabledModules: string[];
  enabledMenuPermissions?: string[];
  features: string[];
  restrictions?: string[];
  isActive: boolean;
  isCustom: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomQuoteRecord {
  id: string;
  quoteNumber: string;
  tenantId: string;
  companyName?: string;
  subdomain?: string;
  planId: string;
  billingCycle: BillingCycle | string;
  durationDays: number;
  agreedPrice: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  totalAmountSubunits?: number;
  currency: string;
  maxUsers: number;
  maxStorageMb: number;
  maxActiveProjects?: number;
  maxLeads?: number;
  maxWarehouses?: number;
  maxBranches?: number | null;
  gracePeriodDays: number;
  enabledModules: string[];
  notes: string;
  status: 'DRAFT' | 'SENT' | 'APPROVED' | 'PAID' | 'EXPIRED' | 'REJECTED' | string;
  validUntil?: string | null;
  createdBy?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  paidOrderId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type OnboardingStatus =
  | 'REGISTERED'
  | 'PACKAGE_SELECTED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_VERIFIED'
  | 'PENDING_ADMIN_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED';

export interface EffectiveSubscriptionInfo {
  planId: string;
  planName: string;
  planCode: string;
  billingCycle: BillingCycle;
  durationCount?: number;
  durationUnit?: 'MONTH' | 'YEAR' | 'DAYS';
  durationLabel?: string;
  tenantStatus: 'ACTIVE' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'DEACTIVATED';
  onboardingStatus?: OnboardingStatus;
  paymentVerified?: boolean;
  rejectionReason?: string | null;
  subscriptionStatus: string;
  effectiveStatus:
    | 'REGISTERED'
    | 'PACKAGE_SELECTED'
    | 'PAYMENT_PENDING'
    | 'PAYMENT_FAILED'
    | 'PAYMENT_VERIFIED'
    | 'PENDING_ADMIN_APPROVAL'
    | 'REJECTED'
    | 'TRIAL'
    | 'ACTIVE'
    | 'GRACE_PERIOD'
    | 'EXPIRED'
    | 'SUSPENDED'
    | 'CANCELLED'
    | 'DEACTIVATED';
  accessAllowed: boolean;
  inGracePeriod: boolean;
  gracePeriodDays: number;
  graceDaysRemaining: number;
  daysUntilExpiry: number;
  startDate: string;
  endDate: string;
  renewalStatus?: 'ONBOARDING' | 'PENDING_APPROVAL' | 'REJECTED' | 'INACTIVE' | 'EXPIRED' | 'GRACE_PERIOD' | 'DUE_SOON' | 'UPCOMING' | 'ACTIVE';
  pricingVersion?: string | null;
  blockCode?: string;
  blockMessage?: string;
  restrictions?: string[];
  limits: {
    maxUsers: number;
    maxStorageMb: number;
    maxActiveProjects?: number;
    maxLeads?: number;
    maxWarehouses?: number;
    maxBranches?: number | null;
    branchesSupported?: boolean;
    enabledModules: string[];
    enabledMenuPermissions?: string[];
  };
}

export interface TenantBranding {
  companyName: string;
  logoUrl: string;
  companyEmail?: string;
  companyPhone?: string;
}

export interface PublicSubscriptionPlanPricing {
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  totalAmountSubunits: number;
}

export interface PublicSubscriptionPlan {
  id?: string;
  code: string;
  name: string;
  description: string;
  targetCustomer?: string;
  billingCycle: BillingCycle;
  durationDays: number;
  price: number | null;
  monthlyPrice?: number | null;
  yearlyPrice?: number | null;
  annualSaving?: number | null;
  monthlyPricing?: PublicSubscriptionPlanPricing | null;
  yearlyPricing?: PublicSubscriptionPlanPricing | null;
  gstRate?: number;
  gstAmount?: number;
  totalAmount?: number | null;
  currency: string;
  maxUsers?: number;
  maxStorageMb?: number;
  maxActiveProjects?: number;
  maxLeads?: number;
  maxWarehouses?: number;
  maxBranches?: number | null;
  branchesSupported?: boolean;
  gracePeriodDays?: number;
  sortOrder?: number;
  isCustom?: boolean;
  requiresQuote?: boolean;
  pricingVersion?: string;
  enabledModules?: string[];
  features: string[];
  restrictions?: string[];
}

export interface PaymentOrderRecord {
  id: string;
  orderRef: string;
  idempotencyKey: string;
  tenantId: string;
  planId: string;
  planName: string;
  billingCycle: string;
  durationDays: number;
  durationCount?: number;
  durationUnit?: 'MONTH' | 'YEAR' | 'DAYS';
  durationLabel?: string;
  quoteId?: string | null;
  annualSaving?: number;
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  amountSubunits?: number;
  currency: string;
  provider: string;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  status: string;
  invoiceId?: string | null;
  receiptNumber?: string | null;
  failureReason?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingContextResponse {
  organization: {
    id: string;
    tenantCode: string;
    companyName: string;
    subdomain: string;
    workspaceUrl: string;
    loginUrl: string;
    ownerName: string;
    ownerEmail: string;
    ownerPhone: string;
    address: string;
    city: string;
    state: string;
    pinCode: string;
    gstNumber: string;
    industryType: string;
    status: string;
    onboardingStatus: OnboardingStatus;
    paymentVerified: boolean;
    selectedPlanId: string | null;
    selectedBillingCycle?: string;
    selectedDurationCount?: number;
    selectedDurationUnit?: 'MONTH' | 'YEAR' | 'DAYS';
    durationLabel?: string;
    selectedQuoteId?: string | null;
    selectedPackageAt: string | null;
    rejectionReason: string | null;
    approvedAt: string | null;
    rejectedAt: string | null;
    suspensionReason: string | null;
    subscriptionEndDate: string;
  };
  subscription: EffectiveSubscriptionInfo;
  selectedPlan: PublicSubscriptionPlan | null;
  approvedCustomQuote?: CustomQuoteRecord | null;
  paymentSummary: {
    billingCycle?: string;
    durationCount?: number;
    durationUnit?: 'MONTH' | 'YEAR' | 'DAYS';
    durationLabel?: string;
    durationDays?: number;
    unitPrice?: number;
    subtotal: number;
    gstRate: number;
    gstAmount: number;
    totalAmount: number;
    totalAmountSubunits?: number;
    annualSaving?: number;
    quoteId?: string | null;
    quoteNumber?: string | null;
  } | null;
  latestOrder: PaymentOrderRecord | null;
  paymentOrders: PaymentOrderRecord[];
  receipt: SaasInvoice | null;
  plans: PublicSubscriptionPlan[];
  gateway: {
    configured: boolean;
    provider: string;
    mode?: 'LIVE' | 'TEST' | 'UNKNOWN';
    keyId: string | null;
    webhookConfigured?: boolean;
    gstRatePercent: number;
    message?: string;
  };
  gstRatePercent: number;
  pricingVersion?: string;
  migrationPolicy?: string;
}

export interface SaasInitStatusResponse {
  success: boolean;
  initialized: boolean;
  allowPublicRegistration: boolean;
  code?: string;
  message?: string;
}

export interface PortalContextResponse {
  success: boolean;
  portalMode: PortalMode;
  found: boolean;
  mainDomain: string;
  requestedSubdomain?: string | null;
  subdomain?: string | null;
  resolvedFromAlias?: string | null;
  branding: TenantBranding;
  subscription?: EffectiveSubscriptionInfo | null;
  accessStatus?: {
    accessAllowed: boolean;
    effectiveStatus: EffectiveSubscriptionInfo['effectiveStatus'];
    onboardingStatus?: OnboardingStatus;
    blockCode?: string;
    blockMessage?: string;
    rejectionReason?: string;
  } | null;
  publicPlans?: PublicSubscriptionPlan[];
  saasAuth?: {
    initialized: boolean;
    allowPublicRegistration: boolean;
  };
}

export interface SlugAvailabilityResult {
  requestedSlug: string;
  normalizedSlug: string;
  valid: boolean;
  available: boolean;
  reserved: boolean;
  reason?: string;
  suggestedSlug: string;
  tenantUrl: string;
}

export interface TenantUsageStats {
  usersCount: number;
  storageUsedMb: number;
  storageUsedBytes?: number;
  customersCount: number;
  projectsCount: number;
  activeProjectsCount?: number;
  leadsCount?: number;
  warehousesCount?: number;
  branchesCount?: number;
  invoicesCount: number;
}

export interface TenantRecord {
  id: string;
  tenantCode: string;
  companyName: string;
  subdomain: string;
  customDomain?: string | null;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  address: string;
  city: string;
  state: string;
  pinCode?: string;
  gstNumber: string;
  industryType?: string;
  logoUrl: string;
  status: 'ACTIVE' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'DEACTIVATED';
  suspensionReason?: string | null;
  onboardingStatus?: OnboardingStatus;
  paymentVerified?: boolean;
  selectedPlanId?: string | null;
  selectedBillingCycle?: string;
  selectedDurationCount?: number;
  selectedDurationUnit?: 'MONTH' | 'YEAR' | 'DAYS';
  selectedQuoteId?: string | null;
  pricingVersion?: string | null;
  selectedPackageAt?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  lastPaymentOrderId?: string | null;
  lastPaymentAmount?: number | null;
  lastPaymentStatus?: string | null;
  lastPaymentDate?: string | null;
  currentPlanId: string;
  subscriptionStatus: 'PENDING' | 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  subscriptionStartDate: string;
  subscriptionEndDate: string;
  gracePeriodDays: number;
  userLimitOverride?: number | null;
  storageLimitMbOverride?: number | null;
  activeProjectLimitOverride?: number | null;
  leadLimitOverride?: number | null;
  warehouseLimitOverride?: number | null;
  branchLimitOverride?: number | null;
  enabledModulesOverride?: string[] | null;
  enabledMenuPermissionsOverride?: string[] | null;
  storageUsedBytes: number;
  lastActivityAt?: string | null;
  expiryNotifiedAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  subscription: EffectiveSubscriptionInfo;
  usage: TenantUsageStats;
}

export interface SaasInvoice {
  id: string;
  invoiceNumber: string;
  tenantId: string;
  companyName?: string;
  subdomain?: string;
  subscriptionId: string;
  planName: string;
  billingCycle: BillingCycle | string;
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  currency: string;
  status: 'PAID' | 'UNPAID' | 'PARTIAL';
  issuedAt: string;
  dueDate: string;
  paidAt?: string | null;
  notes?: string;
}

export interface SaasPayment {
  id: string;
  invoiceId: string;
  tenantId: string;
  companyName?: string;
  invoiceNumber?: string;
  amount: number;
  paymentMode: string;
  transactionRef: string;
  paymentDate: string;
  recordedBy: string;
  notes?: string;
}

export interface SaasNotification {
  id: string;
  tenantId: string;
  companyName?: string;
  subdomain?: string;
  notificationType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface SaasAuditLog {
  id: string;
  actorScope: 'SAAS_OWNER' | 'TENANT_USER';
  actorId: string;
  actorEmail: string;
  tenantId?: string | null;
  action: string;
  resource: string;
  details?: any;
  ipAddress?: string | null;
  createdAt: string;
}

export interface SaasSupportTicket {
  id: string;
  ticketCode: string;
  tenantId: string;
  companyName: string;
  raisedByName: string;
  raisedByEmail: string;
  subject: string;
  description: string;
  category: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | string;
  adminNotes: string;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaasRevenuePoint {
  monthKey: string;
  label: string;
  collected: number;
  invoiced: number;
  pending: number;
}

export interface SaasGrowthPoint {
  monthKey: string;
  label: string;
  newOrgs: number;
  activated: number;
  churned: number;
}

export interface SaasPlanDistributionItem {
  planId: string;
  planCode: string;
  planName: string;
  count: number;
  activeCount: number;
  trialCount: number;
  expiredCount: number;
  mrr: number;
  sortOrder: number;
}

export interface SaasBillingCycleBreakdown {
  monthly: { count: number; mrr: number };
  yearly: { count: number; mrr: number };
  trial: { count: number; mrr: number };
  custom: { count: number; mrr: number };
  other: { count: number; mrr: number };
}

export interface SaasPaymentHealth {
  collectedTotal: number;
  collectedCount: number;
  pendingInvoiceTotal: number;
  pendingInvoiceCount: number;
  failedOrderTotal: number;
  failedOrderCount: number;
  pendingOrderTotal: number;
  pendingOrderCount: number;
  renewalsCount: number;
  cancellationsCount: number;
}

export interface SaasTrialItem {
  id: string;
  companyName: string;
  subdomain: string;
  ownerEmail: string;
  planName: string;
  daysUntilExpiry: number;
  endDate: string;
  effectiveStatus: string;
}

export interface SaasUsageMetric {
  key: string;
  label: string;
  unit: string;
  used: number;
  limit: number;
  pct: number;
  rawPct: number;
  overCount: number;
  nearCount: number;
}

export interface SaasTenantInsightRow {
  id: string;
  companyName: string;
  subdomain: string;
  ownerName: string;
  ownerEmail: string;
  planName: string;
  billingCycle: string;
  effectiveStatus: string;
  onboardingStatus: string;
  daysUntilExpiry: number;
  createdAt: string;
  approvedAt: string | null;
  endDate: string;
}

export interface SaasApproachingLimitRow {
  id: string;
  companyName: string;
  subdomain: string;
  planName: string;
  effectiveStatus: string;
  maxPct: number;
  isOverLimit: boolean;
  metrics: Array<{ key: string; label: string; used: number; limit: number; pct: number; unit: string }>;
}

export interface SaasOperationalAlert {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  category: string;
  title: string;
  description: string;
  count: number;
  actionLabel: string;
  actionTarget: { tab: string; filter?: string };
}

export interface SaasDashboardSummary {
  filters?: {
    range: '7d' | '30d' | '90d' | '12m' | 'all';
    planId: string;
    generatedAt: string;
  };
  metrics: {
    totalTenants: number;
    activeTenants: number;
    activeSubscriptions?: number;
    trialTenants: number;
    gracePeriodTenants: number;
    pendingApprovalTenants?: number;
    onboardingTenants?: number;
    rejectedTenants?: number;
    suspendedTenants: number;
    cancelledTenants?: number;
    expiredTenants: number;
    inactiveTenants: number;
    totalCollectedRevenue: number;
    monthlyCollectedRevenue?: number;
    pendingReceivables: number;
    pendingPaymentCount?: number;
    failedPaymentCount?: number;
    failedPaymentAmount?: number;
    pendingOrderCount?: number;
    pendingOrderAmount?: number;
    estimatedMrr: number;
    arr?: number;
    renewalsCount?: number;
    cancellationsCount?: number;
    activeTrials?: number;
    expiringTrials?: number;
    convertedTrials?: number;
    expiredTrials?: number;
    approachingLimitTenants?: number;
    overLimitTenants?: number;
    openSupportTickets: number;
    urgentSupportTickets?: number;
    unreadNotifications: number;
  };
  revenueSeries?: SaasRevenuePoint[];
  growthSeries?: SaasGrowthPoint[];
  planDistribution?: SaasPlanDistributionItem[];
  billingCycleBreakdown?: SaasBillingCycleBreakdown;
  paymentHealth?: SaasPaymentHealth;
  trialManagement?: {
    activeCount: number;
    expiringSoonCount: number;
    convertedCount: number;
    expiredCount: number;
    expiringList: SaasTrialItem[];
    activeList: SaasTrialItem[];
  };
  usageSummary?: SaasUsageMetric[];
  tenantInsights?: {
    recentlyRegistered: SaasTenantInsightRow[];
    recentlyActivated: SaasTenantInsightRow[];
    expiringSoon: SaasTenantInsightRow[];
    approachingLimits: SaasApproachingLimitRow[];
  };
  operationalAlerts?: SaasOperationalAlert[];
  upcomingRenewals: TenantRecord[];
  recentInvoices: SaasInvoice[];
  recentNotifications: SaasNotification[];
  plansCount: number;
}

export const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Executive Dashboard',
  crm: 'CRM, Leads & Quotations',
  projects: 'Solar EPC Projects & Stages',
  survey: 'Site Survey & Feasibility',
  live_tracking: 'Live GPS Workforce Tracking',
  inventory: 'Sales, Purchase, BOM & Warehouse',
  finance: 'Accounting, GST & Banking',
  hrms: 'HRMS, Attendance & Payroll',
  service: 'Service Management',
  amc: 'AMC Contracts Management',
  reports: 'Standard Reports',
  advanced_reports: 'Advanced Reports & Analytics',
  users: 'User & Team Management',
  settings: 'Settings & Role Permissions',
  customer_portal: 'Customer Self-Service Portal',
  data_export: 'Data Export'
};
