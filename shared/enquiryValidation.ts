export type EnquiryType = 'GENERAL' | 'DEMO' | 'CUSTOM_ENTERPRISE' | 'SUPPORT' | 'PARTNERSHIP';
export type EnquiryStatus = 'NEW' | 'CONTACTED' | 'CONVERTED' | 'CLOSED';
export type EnquiryEmailStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export const ALLOWED_ENQUIRY_TYPES: readonly EnquiryType[] = [
  'GENERAL',
  'DEMO',
  'CUSTOM_ENTERPRISE',
  'SUPPORT',
  'PARTNERSHIP'
] as const;

export const ALLOWED_ENQUIRY_STATUSES: readonly EnquiryStatus[] = [
  'NEW',
  'CONTACTED',
  'CONVERTED',
  'CLOSED'
] as const;

export const ALLOWED_ENQUIRY_PLAN_SLUGS: readonly string[] = [
  'plan-trial',
  'plan-starter',
  'plan-growth',
  'plan-professional',
  'plan-enterprise',
  'custom-enterprise'
] as const;

export const ENQUIRY_TYPE_LABELS: Record<EnquiryType, string> = {
  GENERAL: 'General Enquiry',
  DEMO: 'Request a Demo',
  CUSTOM_ENTERPRISE: 'Custom Enterprise Quote',
  SUPPORT: 'Onboarding / Support',
  PARTNERSHIP: 'Partnership'
};

export const ENQUIRY_STATUS_LABELS: Record<EnquiryStatus, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  CONVERTED: 'Converted',
  CLOSED: 'Closed'
};

export const ENQUIRY_PLAN_LABELS: Record<string, string> = {
  'plan-trial': '7-Day Free Trial',
  'plan-starter': 'Starter (₹999/mo)',
  'plan-growth': 'Growth (₹1,999/mo)',
  'plan-professional': 'Professional (₹3,999/mo)',
  'plan-enterprise': 'Enterprise (₹7,999/mo)',
  'custom-enterprise': 'Custom Enterprise Quotation'
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_ALLOWED_PATTERN = /^[+\d\s().-]+$/;

export interface NormalizedEnquiryInput {
  name: string;
  firstName: string | null;
  lastName: string | null;
  organization: string;
  email: string;
  phone: string;
  enquiryType: EnquiryType;
  interestedPlan: string | null;
  message: string;
  sourcePath: string;
}

export type EnquiryValidationResult =
  | { valid: true; data: NormalizedEnquiryInput }
  | { valid: false; fieldErrors: Record<string, string>; error: string };

/**
 * Shared frontend + backend validation for the public Solar Urja ERP enquiry form.
 * Supports either a single `name` field (single first name or full name) or separate
 * `firstName` / `lastName` fields cleanly so names are never falsely rejected.
 */
export function validateEnquiryInput(raw: Record<string, unknown> | null | undefined): EnquiryValidationResult {
  const body = raw && typeof raw === 'object' ? raw : {};

  const rawFirst = String(body.firstName ?? '').trim().replace(/\s+/g, ' ');
  const rawLast = String(body.lastName ?? '').trim().replace(/\s+/g, ' ');
  const rawFull = String(body.name ?? '').trim().replace(/\s+/g, ' ');

  let name = rawFull;
  let firstName: string | null = rawFirst || null;
  let lastName: string | null = rawLast || null;

  if (!name && (rawFirst || rawLast)) {
    name = [rawFirst, rawLast].filter(Boolean).join(' ').trim();
  } else if (name && !firstName) {
    const parts = name.split(' ');
    firstName = parts[0] || null;
    lastName = parts.length > 1 ? parts.slice(1).join(' ') : null;
  }

  const organization = String(body.organization ?? '').trim().replace(/\s+/g, ' ');
  const email = String(body.email ?? '').trim().toLowerCase();
  const phone = String(body.phone ?? '').trim().replace(/\s+/g, ' ');
  const message = String(body.message ?? '').trim();

  const rawType = String(body.enquiryType ?? 'GENERAL').trim().toUpperCase();
  const enquiryType: EnquiryType = (ALLOWED_ENQUIRY_TYPES as readonly string[]).includes(rawType)
    ? (rawType as EnquiryType)
    : 'GENERAL';

  const rawPlan = String(body.interestedPlan ?? '').trim().toLowerCase();
  const interestedPlan = (ALLOWED_ENQUIRY_PLAN_SLUGS as readonly string[]).includes(rawPlan)
    ? rawPlan
    : null;

  const rawSourcePath = String(body.sourcePath ?? '/').trim().slice(0, 190);
  const sourcePath = rawSourcePath.startsWith('/') ? rawSourcePath : '/';

  const fieldErrors: Record<string, string> = {};

  if (!name) {
    fieldErrors.name = 'Please enter your name.';
  } else if (name.length < 2) {
    fieldErrors.name = 'Name must be at least 2 characters.';
  } else if (name.length > 120) {
    fieldErrors.name = 'Name must be 120 characters or fewer.';
  }

  if (!organization) {
    fieldErrors.organization = 'Please enter your organization or company name.';
  } else if (organization.length < 2) {
    fieldErrors.organization = 'Organization name must be at least 2 characters.';
  } else if (organization.length > 160) {
    fieldErrors.organization = 'Organization name must be 160 characters or fewer.';
  }

  if (!email) {
    fieldErrors.email = 'Please enter your email address.';
  } else if (email.length > 190 || !EMAIL_PATTERN.test(email)) {
    fieldErrors.email = 'Please enter a valid email address (e.g. you@company.com).';
  }

  const phoneDigits = phone.replace(/[^\d]/g, '');
  if (!phone) {
    fieldErrors.phone = 'Please enter your phone number.';
  } else if (!PHONE_ALLOWED_PATTERN.test(phone) || phone.length > 32) {
    fieldErrors.phone = 'Phone number can only include digits, spaces, +, -, and parentheses.';
  } else if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    fieldErrors.phone = 'Please enter a valid phone number (7 to 15 digits).';
  }

  if (!message) {
    fieldErrors.message = 'Please enter your enquiry message.';
  } else if (message.length < 10) {
    fieldErrors.message = 'Please enter at least 10 characters describing your requirement.';
  } else if (message.length > 3000) {
    fieldErrors.message = 'Message must be 3,000 characters or fewer.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      fieldErrors,
      error: Object.values(fieldErrors)[0]
    };
  }

  return {
    valid: true,
    data: {
      name,
      firstName: firstName ? firstName.slice(0, 80) : null,
      lastName: lastName ? lastName.slice(0, 80) : null,
      organization,
      email,
      phone,
      enquiryType,
      interestedPlan,
      message,
      sourcePath
    }
  };
}
