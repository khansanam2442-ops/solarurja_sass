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

function cleanString(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Shared frontend + backend validation for the public Solar Urja ERP enquiry form.
 * Supports either separate `firstName`/`lastName` (or snake_case aliases) or a single
 * `name`/`fullName` field consistently across client and server.
 */
export function validateEnquiryInput(raw: Record<string, unknown> | null | undefined): EnquiryValidationResult {
  const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const rawFirst = cleanString(body.firstName ?? body.first_name);
  const rawLast = cleanString(body.lastName ?? body.last_name);
  const rawFull = cleanString(body.name ?? body.fullName ?? body.full_name);

  let firstName: string | null = rawFirst || null;
  let lastName: string | null = rawLast || null;
  let name = rawFull;

  if (firstName || lastName) {
    name = [firstName, lastName].filter(Boolean).join(' ').trim();
  } else if (name) {
    const parts = name.split(' ');
    firstName = parts[0] || null;
    lastName = parts.length > 1 ? parts.slice(1).join(' ') : null;
  }

  const organization = cleanString(body.organization ?? body.company);
  const email = cleanString(body.email).toLowerCase();
  const phone = cleanString(body.phone);
  const message =
    typeof body.message === 'string'
      ? body.message.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ').trim()
      : '';

  const rawType = cleanString(body.enquiryType ?? body.enquiry_type ?? 'GENERAL').toUpperCase();
  const enquiryType: EnquiryType = (ALLOWED_ENQUIRY_TYPES as readonly string[]).includes(rawType)
    ? (rawType as EnquiryType)
    : 'GENERAL';

  const rawPlan = cleanString(body.interestedPlan ?? body.interested_plan).toLowerCase();
  const interestedPlan = (ALLOWED_ENQUIRY_PLAN_SLUGS as readonly string[]).includes(rawPlan)
    ? rawPlan
    : null;

  const rawSourcePath = cleanString(body.sourcePath ?? body.source_path ?? '/').slice(0, 190);
  const sourcePath = rawSourcePath.startsWith('/') ? rawSourcePath : '/';

  const fieldErrors: Record<string, string> = {};

  const hasSeparateNameFields =
    Object.prototype.hasOwnProperty.call(body, 'firstName') ||
    Object.prototype.hasOwnProperty.call(body, 'first_name') ||
    Object.prototype.hasOwnProperty.call(body, 'lastName') ||
    Object.prototype.hasOwnProperty.call(body, 'last_name');

  if (hasSeparateNameFields && !rawFull) {
    if (!firstName) {
      fieldErrors.firstName = 'Please enter your first name.';
    } else if (firstName.length > 80) {
      fieldErrors.firstName = 'First name must be 80 characters or fewer.';
    } else if (name.length < 2) {
      fieldErrors.firstName = 'Please enter a name with at least 2 characters.';
    } else if (name.length > 120) {
      fieldErrors.firstName = 'Combined name must be 120 characters or fewer.';
    }
    if (lastName && lastName.length > 80) {
      fieldErrors.lastName = 'Last name must be 80 characters or fewer.';
    }
  } else {
    if (!name) {
      fieldErrors.name = 'Please enter your name.';
    } else if (name.length < 2) {
      fieldErrors.name = 'Name must be at least 2 characters.';
    } else if (name.length > 120) {
      fieldErrors.name = 'Name must be 120 characters or fewer.';
    }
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
