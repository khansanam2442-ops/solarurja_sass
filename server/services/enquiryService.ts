import crypto from 'crypto';
import mysql from 'mysql2/promise';
import nodemailer from 'nodemailer';
import { dbManager } from '../mysqlDatabase';
import {
  decryptSecret,
  encryptSecret,
  formatSmtpError,
  isValidEmailAddress,
  normalizeAppPassword,
  SmtpSecurity
} from './emailService';
import {
  ALLOWED_ENQUIRY_STATUSES,
  ENQUIRY_PLAN_LABELS,
  ENQUIRY_TYPE_LABELS,
  EnquiryEmailStatus,
  EnquiryStatus,
  EnquiryType,
  NormalizedEnquiryInput
} from '../../shared/enquiryValidation';

export const PLATFORM_EMAIL_CONFIG_ID = 'platform_gmail_smtp';
const DEFAULT_SMTP_HOST = 'smtp.gmail.com';
const HOST_REGEX = /^[a-zA-Z0-9.-]+$/;

export interface PlatformEmailSettingsRow {
  id: string;
  gmail_address: string;
  smtp_host: string;
  smtp_port: number;
  smtp_security: SmtpSecurity;
  sender_name: string;
  sender_email: string;
  notification_email: string;
  encrypted_app_password: string;
  iv: string;
  auth_tag: string;
  enabled: number | boolean;
  last_tested_at: string | Date | null;
  last_test_status: 'SUCCESS' | 'FAILED' | null;
  last_test_message: string | null;
  updated_by: string | null;
  updated_at: string | Date | null;
}

export interface SanitizedPlatformEmailSettings {
  configured: boolean;
  hasAppPassword: boolean;
  gmailAddress: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SmtpSecurity;
  senderName: string;
  senderEmail: string;
  notificationEmail: string;
  enabled: boolean;
  lastTestedAt: string | null;
  lastTestStatus: 'SUCCESS' | 'FAILED' | null;
  lastTestMessage: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  encryptionKeyConfigured: boolean;
}

export interface PlatformEmailConfigInput {
  gmailAddress: string;
  appPassword?: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SmtpSecurity;
  senderName: string;
  senderEmail: string;
  notificationEmail: string;
  enabled: boolean;
}

export interface EnquiryRecord {
  id: string;
  referenceCode: string;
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
  status: EnquiryStatus;
  internalNotes: string;
  handledBy: string | null;
  handledAt: string | null;
  emailStatus: EnquiryEmailStatus;
  emailSentAt: string | null;
  emailError: string | null;
  emailMessageId: string | null;
  createdAt: string;
  updatedAt: string;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const str = String(val).trim();
  if (!str) return null;
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? str : parsed.toISOString();
}

function hasEncryptionKey(): boolean {
  return Boolean((process.env.EMAIL_ENCRYPTION_KEY || process.env.SESSION_SECRET || '').trim());
}

function formatFromHeader(senderName: string, senderEmail: string): string {
  const cleanName = String(senderName || 'Solar Urja ERP').replace(/["\r\n<>]/g, '').trim();
  return cleanName ? `"${cleanName}" <${senderEmail}>` : senderEmail;
}

function getPoolOrThrow(): mysql.Pool {
  const pool = dbManager.getRawPool();
  if (!pool) {
    const err: any = new Error('MySQL database connection is unavailable. Please verify database connectivity and retry.');
    err.code = 'DB_UNAVAILABLE';
    err.statusCode = 503;
    throw err;
  }
  return pool;
}

const ENQUIRY_EXTRA_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'first_name', definition: 'VARCHAR(80) DEFAULT NULL' },
  { name: 'last_name', definition: 'VARCHAR(80) DEFAULT NULL' },
  { name: 'internal_notes', definition: 'TEXT DEFAULT NULL' },
  { name: 'handled_by', definition: 'VARCHAR(191) DEFAULT NULL' },
  { name: 'handled_at', definition: 'DATETIME DEFAULT NULL' },
  { name: 'email_status', definition: "VARCHAR(24) NOT NULL DEFAULT 'PENDING'" },
  { name: 'email_sent_at', definition: 'DATETIME DEFAULT NULL' },
  { name: 'email_error', definition: 'VARCHAR(500) DEFAULT NULL' },
  { name: 'email_message_id', definition: 'VARCHAR(191) DEFAULT NULL' }
];

let schemaReadyForPool: WeakSet<mysql.Pool> = new WeakSet();

export async function ensureEnquiryAndPlatformEmailSchema(rawPool: mysql.Pool): Promise<void> {
  if (!rawPool) return;

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`solar_contact_enquiries\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`reference_code\` VARCHAR(32) NOT NULL UNIQUE,
      \`name\` VARCHAR(120) NOT NULL,
      \`first_name\` VARCHAR(80) DEFAULT NULL,
      \`last_name\` VARCHAR(80) DEFAULT NULL,
      \`organization\` VARCHAR(160) NOT NULL,
      \`email\` VARCHAR(191) NOT NULL,
      \`phone\` VARCHAR(32) NOT NULL,
      \`enquiry_type\` VARCHAR(48) NOT NULL DEFAULT 'GENERAL',
      \`interested_plan\` VARCHAR(64) DEFAULT NULL,
      \`message\` TEXT NOT NULL,
      \`source_path\` VARCHAR(191) DEFAULT '/',
      \`ip_address\` VARCHAR(64) DEFAULT NULL,
      \`user_agent\` VARCHAR(512) DEFAULT NULL,
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'NEW',
      \`internal_notes\` TEXT DEFAULT NULL,
      \`handled_by\` VARCHAR(191) DEFAULT NULL,
      \`handled_at\` DATETIME DEFAULT NULL,
      \`email_status\` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
      \`email_sent_at\` DATETIME DEFAULT NULL,
      \`email_error\` VARCHAR(500) DEFAULT NULL,
      \`email_message_id\` VARCHAR(191) DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_contact_enquiries_status\` (\`status\`),
      INDEX \`idx_contact_enquiries_created\` (\`created_at\`),
      INDEX \`idx_contact_enquiries_email\` (\`email\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  for (const col of ENQUIRY_EXTRA_COLUMNS) {
    const [existing]: any = await rawPool.query(
      `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'solar_contact_enquiries' AND COLUMN_NAME = ? LIMIT 1`,
      [col.name]
    );
    if (!Array.isArray(existing) || existing.length === 0) {
      await rawPool
        .query(`ALTER TABLE \`solar_contact_enquiries\` ADD COLUMN \`${col.name}\` ${col.definition}`)
        .catch((err: any) => {
          if (err?.code !== 'ER_DUP_FIELDNAME') throw err;
        });
    }
  }

  await rawPool.query(`
    CREATE TABLE IF NOT EXISTS \`saas_platform_email_settings\` (
      \`id\` VARCHAR(64) PRIMARY KEY,
      \`gmail_address\` VARCHAR(191) NOT NULL DEFAULT '',
      \`smtp_host\` VARCHAR(255) NOT NULL DEFAULT 'smtp.gmail.com',
      \`smtp_port\` INT NOT NULL DEFAULT 587,
      \`smtp_security\` VARCHAR(16) NOT NULL DEFAULT 'TLS',
      \`sender_name\` VARCHAR(150) NOT NULL DEFAULT 'Solar Urja ERP',
      \`sender_email\` VARCHAR(191) NOT NULL DEFAULT '',
      \`notification_email\` VARCHAR(191) NOT NULL DEFAULT '',
      \`encrypted_app_password\` TEXT NOT NULL,
      \`iv\` VARCHAR(64) NOT NULL,
      \`auth_tag\` VARCHAR(64) NOT NULL,
      \`enabled\` TINYINT(1) NOT NULL DEFAULT 1,
      \`last_tested_at\` DATETIME DEFAULT NULL,
      \`last_test_status\` VARCHAR(24) DEFAULT NULL,
      \`last_test_message\` VARCHAR(1000) DEFAULT NULL,
      \`updated_by\` VARCHAR(191) DEFAULT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  schemaReadyForPool.add(rawPool);
}

async function ensureSchemaOnce(pool: mysql.Pool): Promise<void> {
  if (schemaReadyForPool.has(pool)) return;
  await ensureEnquiryAndPlatformEmailSchema(pool);
}

export function sanitizePlatformEmailConfig(
  row: PlatformEmailSettingsRow | null | undefined
): SanitizedPlatformEmailSettings {
  const encryptionKeyConfigured = hasEncryptionKey();
  if (!row) {
    return {
      configured: false,
      hasAppPassword: false,
      gmailAddress: '',
      smtpHost: DEFAULT_SMTP_HOST,
      smtpPort: 587,
      smtpSecurity: 'TLS',
      senderName: 'Solar Urja ERP',
      senderEmail: '',
      notificationEmail: '',
      enabled: true,
      lastTestedAt: null,
      lastTestStatus: null,
      lastTestMessage: null,
      updatedBy: null,
      updatedAt: null,
      encryptionKeyConfigured
    };
  }

  const security: SmtpSecurity = String(row.smtp_security || 'TLS').toUpperCase() === 'SSL' ? 'SSL' : 'TLS';
  const hasPassword = Boolean(row.encrypted_app_password && row.iv && row.auth_tag);
  const gmailAddress = String(row.gmail_address || '').trim();
  const senderEmail = String(row.sender_email || gmailAddress).trim();
  const notificationEmail = String(row.notification_email || gmailAddress).trim();

  return {
    configured: Boolean(gmailAddress && hasPassword),
    hasAppPassword: hasPassword,
    gmailAddress,
    smtpHost: String(row.smtp_host || DEFAULT_SMTP_HOST).trim() || DEFAULT_SMTP_HOST,
    smtpPort: Number(row.smtp_port) || (security === 'SSL' ? 465 : 587),
    smtpSecurity: security,
    senderName: String(row.sender_name || 'Solar Urja ERP').trim() || 'Solar Urja ERP',
    senderEmail,
    notificationEmail,
    enabled: row.enabled === 1 || row.enabled === true,
    lastTestedAt: formatIso(row.last_tested_at),
    lastTestStatus: row.last_test_status || null,
    lastTestMessage: row.last_test_message || null,
    updatedBy: row.updated_by || null,
    updatedAt: formatIso(row.updated_at),
    encryptionKeyConfigured
  };
}

export function validatePlatformEmailConfigInput(
  body: any,
  hasExistingPassword: boolean
): { valid: true; data: PlatformEmailConfigInput } | { valid: false; error: string } {
  const gmailAddress = String(body?.gmailAddress || '').trim().toLowerCase();
  if (!gmailAddress || !isValidEmailAddress(gmailAddress)) {
    return { valid: false, error: 'Please enter a valid Gmail address.' };
  }

  const smtpSecurity: SmtpSecurity =
    String(body?.smtpSecurity || 'TLS').trim().toUpperCase() === 'SSL' ? 'SSL' : 'TLS';

  const smtpHost = String(body?.smtpHost || DEFAULT_SMTP_HOST).trim() || DEFAULT_SMTP_HOST;
  if (!HOST_REGEX.test(smtpHost)) {
    return { valid: false, error: 'Invalid SMTP host format (use e.g. smtp.gmail.com).' };
  }

  const rawPort = body?.smtpPort;
  const defaultPort = smtpSecurity === 'SSL' ? 465 : 587;
  const smtpPort =
    rawPort !== undefined && rawPort !== null && String(rawPort).trim() !== ''
      ? Number(rawPort)
      : defaultPort;
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    return { valid: false, error: 'SMTP port must be a valid integer between 1 and 65535.' };
  }

  const senderName = String(body?.senderName || '').trim() || 'Solar Urja ERP';
  if (senderName.length > 150) {
    return { valid: false, error: 'Sender name must be 150 characters or fewer.' };
  }

  const senderEmail = String(body?.senderEmail || gmailAddress).trim().toLowerCase();
  if (!isValidEmailAddress(senderEmail)) {
    return { valid: false, error: 'Please enter a valid sender email address.' };
  }

  const notificationEmail = String(body?.notificationEmail || gmailAddress).trim().toLowerCase();
  if (!isValidEmailAddress(notificationEmail)) {
    return { valid: false, error: 'Please enter a valid enquiry notification recipient email address.' };
  }

  const normalizedPassword = body?.appPassword !== undefined ? normalizeAppPassword(body.appPassword) : '';
  if (!normalizedPassword && !hasExistingPassword) {
    return {
      valid: false,
      error: 'Gmail App Password is required. Generate a 16-character App Password in your Google Account Security settings.'
    };
  }
  if (normalizedPassword && normalizedPassword.length < 8) {
    return { valid: false, error: 'Gmail App Password appears too short. Please enter a valid Google App Password.' };
  }

  const enabled = body?.enabled === undefined ? true : Boolean(body.enabled);

  return {
    valid: true,
    data: {
      gmailAddress,
      ...(normalizedPassword ? { appPassword: normalizedPassword } : {}),
      smtpHost,
      smtpPort,
      smtpSecurity,
      senderName,
      senderEmail,
      notificationEmail,
      enabled
    }
  };
}

function createPlatformTransporter(
  config: {
    gmailAddress: string;
    smtpHost: string;
    smtpPort: number;
    smtpSecurity: SmtpSecurity;
  },
  decryptedPassword: string
) {
  const isSsl = config.smtpSecurity === 'SSL' || config.smtpPort === 465;
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: isSsl,
    requireTLS: !isSsl,
    auth: {
      user: config.gmailAddress,
      pass: decryptedPassword
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 15000
  });
}

function mapEnquiryRow(row: any): EnquiryRecord {
  const statusUpper = String(row.status || 'NEW').toUpperCase();
  const status: EnquiryStatus = (ALLOWED_ENQUIRY_STATUSES as readonly string[]).includes(statusUpper)
    ? (statusUpper as EnquiryStatus)
    : 'NEW';
  const emailStatusUpper = String(row.email_status || 'PENDING').toUpperCase();
  const emailStatus: EnquiryEmailStatus = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'].includes(emailStatusUpper)
    ? (emailStatusUpper as EnquiryEmailStatus)
    : 'PENDING';

  return {
    id: String(row.id),
    referenceCode: String(row.reference_code),
    name: String(row.name || ''),
    firstName: row.first_name ? String(row.first_name) : null,
    lastName: row.last_name ? String(row.last_name) : null,
    organization: String(row.organization || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    enquiryType: String(row.enquiry_type || 'GENERAL').toUpperCase() as EnquiryType,
    interestedPlan: row.interested_plan ? String(row.interested_plan) : null,
    message: String(row.message || ''),
    sourcePath: String(row.source_path || '/'),
    status,
    internalNotes: row.internal_notes ? String(row.internal_notes) : '',
    handledBy: row.handled_by ? String(row.handled_by) : null,
    handledAt: formatIso(row.handled_at),
    emailStatus,
    emailSentAt: formatIso(row.email_sent_at),
    emailError: row.email_error ? String(row.email_error) : null,
    emailMessageId: row.email_message_id ? String(row.email_message_id) : null,
    createdAt: formatIso(row.created_at) || new Date().toISOString(),
    updatedAt: formatIso(row.updated_at) || new Date().toISOString()
  };
}

export function buildEnquiryNotificationEmail(enquiry: EnquiryRecord): {
  subject: string;
  text: string;
  html: string;
} {
  const typeLabel = ENQUIRY_TYPE_LABELS[enquiry.enquiryType] || enquiry.enquiryType.replace(/_/g, ' ');
  const planLabel = enquiry.interestedPlan
    ? ENQUIRY_PLAN_LABELS[enquiry.interestedPlan] || enquiry.interestedPlan
    : null;
  const submittedAt = new Date(enquiry.createdAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  const subject = `[SOLAR URJA ERP] New ${typeLabel} — ${enquiry.organization} (${enquiry.referenceCode})`;
  const text = [
    `SOLAR URJA ERP — New Landing Page Enquiry`,
    `Reference Code: ${enquiry.referenceCode}`,
    `Submitted At (IST): ${submittedAt}`,
    '',
    `Contact Name: ${enquiry.name}`,
    `Organization: ${enquiry.organization}`,
    `Email: ${enquiry.email}`,
    `Phone: ${enquiry.phone}`,
    `Enquiry Type: ${typeLabel}`,
    planLabel ? `Interested Plan: ${planLabel}` : null,
    `Source Page: ${enquiry.sourcePath}`,
    '',
    'Message:',
    enquiry.message,
    '',
    'Manage this enquiry inside the Solar Urja ERP Super Admin Portal → Enquiries.'
  ]
    .filter((line) => line !== null)
    .join('\n');

  const html = `
    <div style="font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#0C1931;background:#FFFFFF">
      <div style="background:#0C1931;color:#FFFFFF;padding:22px 26px;border-bottom:4px solid #EE6927">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#F8A41F">SOLAR URJA ERP</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;color:#FFFFFF">New Website Enquiry Received</h2>
        <p style="margin:6px 0 0;font-size:12px;color:#cbd5e1">Reference: <strong style="color:#F8A41F;font-family:monospace">${escapeHtml(enquiry.referenceCode)}</strong> · ${escapeHtml(submittedAt)} IST</p>
      </div>
      <div style="padding:24px 26px">
        <table style="width:100%;border-collapse:collapse;font-size:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
          <tr style="border-bottom:1px solid #e2e8f0"><td style="padding:10px 14px;color:#64748b;width:160px;font-weight:600">Contact Name</td><td style="padding:10px 14px;font-weight:700;color:#0C1931">${escapeHtml(enquiry.name)}</td></tr>
          <tr style="border-bottom:1px solid #e2e8f0"><td style="padding:10px 14px;color:#64748b;font-weight:600">Organization</td><td style="padding:10px 14px;font-weight:600">${escapeHtml(enquiry.organization)}</td></tr>
          <tr style="border-bottom:1px solid #e2e8f0"><td style="padding:10px 14px;color:#64748b;font-weight:600">Email</td><td style="padding:10px 14px"><a href="mailto:${escapeHtml(enquiry.email)}" style="color:#18988E;text-decoration:none;font-weight:600">${escapeHtml(enquiry.email)}</a></td></tr>
          <tr style="border-bottom:1px solid #e2e8f0"><td style="padding:10px 14px;color:#64748b;font-weight:600">Phone</td><td style="padding:10px 14px;font-weight:600">${escapeHtml(enquiry.phone)}</td></tr>
          <tr style="border-bottom:1px solid #e2e8f0"><td style="padding:10px 14px;color:#64748b;font-weight:600">Enquiry Type</td><td style="padding:10px 14px"><span style="color:#12766F;font-weight:700">${escapeHtml(typeLabel)}</span></td></tr>
          ${planLabel ? `<tr style="border-bottom:1px solid #e2e8f0"><td style="padding:10px 14px;color:#64748b;font-weight:600">Interested Plan</td><td style="padding:10px 14px;font-weight:600;color:#EE6927">${escapeHtml(planLabel)}</td></tr>` : ''}
          <tr><td style="padding:10px 14px;color:#64748b;font-weight:600">Source Page</td><td style="padding:10px 14px;font-family:monospace;font-size:12px;color:#475569">${escapeHtml(enquiry.sourcePath)}</td></tr>
        </table>

        <div style="margin-top:18px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin-bottom:6px">Message</div>
          <div style="padding:14px 16px;background:#fffaf5;border:1px solid #fed7aa;border-radius:10px;white-space:pre-wrap;font-size:14px;line-height:1.6;color:#0C1931">${escapeHtml(enquiry.message)}</div>
        </div>

        <p style="margin:20px 0 0;font-size:12px;color:#64748b">
          Reply directly to this email to respond to <strong>${escapeHtml(enquiry.name)}</strong>, or open the Super Admin Portal &rarr; <strong>Enquiries</strong> to update status and notes.
        </p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

class EnquiryService {
  async getInternalPlatformEmailSettings(): Promise<PlatformEmailSettingsRow | null> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);
    const [rows]: any = await pool.query(
      'SELECT * FROM `saas_platform_email_settings` WHERE `id` = ? LIMIT 1',
      [PLATFORM_EMAIL_CONFIG_ID]
    );
    return Array.isArray(rows) && rows.length > 0 ? (rows[0] as PlatformEmailSettingsRow) : null;
  }

  async getSanitizedPlatformEmailSettings(): Promise<SanitizedPlatformEmailSettings> {
    const row = await this.getInternalPlatformEmailSettings();
    return sanitizePlatformEmailConfig(row);
  }

  async savePlatformEmailSettings(
    body: any,
    updatedBy: string
  ): Promise<SanitizedPlatformEmailSettings> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);
    const existing = await this.getInternalPlatformEmailSettings();
    const hasExistingPassword = Boolean(existing?.encrypted_app_password && existing?.iv && existing?.auth_tag);

    const validation = validatePlatformEmailConfigInput(body, hasExistingPassword);
    if ('error' in validation) {
      const err: any = new Error(validation.error);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    let encryptedAppPassword = existing?.encrypted_app_password || '';
    let iv = existing?.iv || '';
    let authTag = existing?.auth_tag || '';

    if (validation.data.appPassword) {
      if (!hasEncryptionKey()) {
        const err: any = new Error(
          'Server environment variable EMAIL_ENCRYPTION_KEY (or SESSION_SECRET) must be configured before saving SMTP credentials.'
        );
        err.code = 'ENCRYPTION_KEY_MISSING';
        err.statusCode = 500;
        throw err;
      }
      const enc = encryptSecret(validation.data.appPassword);
      encryptedAppPassword = enc.ciphertext;
      iv = enc.iv;
      authTag = enc.authTag;
    }

    await pool.query(
      `INSERT INTO \`saas_platform_email_settings\` (
        \`id\`, \`gmail_address\`, \`smtp_host\`, \`smtp_port\`, \`smtp_security\`,
        \`sender_name\`, \`sender_email\`, \`notification_email\`,
        \`encrypted_app_password\`, \`iv\`, \`auth_tag\`, \`enabled\`, \`updated_by\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        \`gmail_address\` = VALUES(\`gmail_address\`),
        \`smtp_host\` = VALUES(\`smtp_host\`),
        \`smtp_port\` = VALUES(\`smtp_port\`),
        \`smtp_security\` = VALUES(\`smtp_security\`),
        \`sender_name\` = VALUES(\`sender_name\`),
        \`sender_email\` = VALUES(\`sender_email\`),
        \`notification_email\` = VALUES(\`notification_email\`),
        \`encrypted_app_password\` = VALUES(\`encrypted_app_password\`),
        \`iv\` = VALUES(\`iv\`),
        \`auth_tag\` = VALUES(\`auth_tag\`),
        \`enabled\` = VALUES(\`enabled\`),
        \`updated_by\` = VALUES(\`updated_by\`)`,
      [
        PLATFORM_EMAIL_CONFIG_ID,
        validation.data.gmailAddress,
        validation.data.smtpHost,
        validation.data.smtpPort,
        validation.data.smtpSecurity,
        validation.data.senderName,
        validation.data.senderEmail,
        validation.data.notificationEmail,
        encryptedAppPassword,
        iv,
        authTag,
        validation.data.enabled ? 1 : 0,
        updatedBy.slice(0, 191)
      ]
    );

    return this.getSanitizedPlatformEmailSettings();
  }

  async deletePlatformEmailSettings(): Promise<SanitizedPlatformEmailSettings> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);
    await pool.query('DELETE FROM `saas_platform_email_settings` WHERE `id` = ?', [PLATFORM_EMAIL_CONFIG_ID]);
    return sanitizePlatformEmailConfig(null);
  }

  private async updatePlatformTestStatus(
    status: 'SUCCESS' | 'FAILED',
    message: string,
    testedAtIso: string
  ): Promise<SanitizedPlatformEmailSettings> {
    const pool = getPoolOrThrow();
    const mysqlDatetime = testedAtIso.slice(0, 19).replace('T', ' ');
    await pool.query(
      'UPDATE `saas_platform_email_settings` SET `last_tested_at` = ?, `last_test_status` = ?, `last_test_message` = ? WHERE `id` = ?',
      [mysqlDatetime, status, message.slice(0, 1000), PLATFORM_EMAIL_CONFIG_ID]
    );
    return this.getSanitizedPlatformEmailSettings();
  }

  async testPlatformEmailSettings(body: any, requestedBy: string): Promise<{
    messageId: string;
    accepted: string[];
    sentAt: string;
    recipientEmail: string;
    settings: SanitizedPlatformEmailSettings | null;
  }> {
    const stored = await this.getInternalPlatformEmailSettings();
    const gmailAddress = String(body?.gmailAddress || stored?.gmail_address || '').trim().toLowerCase();
    const smtpSecurity: SmtpSecurity =
      String(body?.smtpSecurity || stored?.smtp_security || 'TLS').trim().toUpperCase() === 'SSL' ? 'SSL' : 'TLS';
    const smtpHost = String(body?.smtpHost || stored?.smtp_host || DEFAULT_SMTP_HOST).trim() || DEFAULT_SMTP_HOST;
    const smtpPort = Number(body?.smtpPort || stored?.smtp_port || (smtpSecurity === 'SSL' ? 465 : 587));
    const senderName = String(body?.senderName || stored?.sender_name || 'Solar Urja ERP').trim() || 'Solar Urja ERP';
    const senderEmail = String(body?.senderEmail || stored?.sender_email || gmailAddress).trim().toLowerCase();
    const recipientEmail = String(
      body?.testRecipient || stored?.notification_email || gmailAddress
    )
      .trim()
      .toLowerCase();

    if (!isValidEmailAddress(gmailAddress)) {
      const err: any = new Error('Please enter a valid Gmail address before testing.');
      err.statusCode = 400;
      throw err;
    }
    if (!isValidEmailAddress(senderEmail)) {
      const err: any = new Error('Please enter a valid sender email address before testing.');
      err.statusCode = 400;
      throw err;
    }
    if (!isValidEmailAddress(recipientEmail)) {
      const err: any = new Error('Please enter a valid test recipient email address.');
      err.statusCode = 400;
      throw err;
    }
    if (!HOST_REGEX.test(smtpHost) || !Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      const err: any = new Error('Please enter a valid SMTP host and port (1–65535).');
      err.statusCode = 400;
      throw err;
    }

    let decryptedPassword = body?.appPassword ? normalizeAppPassword(body.appPassword) : '';
    if (!decryptedPassword && stored?.encrypted_app_password && stored?.iv && stored?.auth_tag) {
      try {
        decryptedPassword = decryptSecret(stored.encrypted_app_password, stored.iv, stored.auth_tag);
      } catch {
        const err: any = new Error(
          'Stored App Password could not be decrypted. Please re-enter your Gmail App Password and save.'
        );
        err.statusCode = 400;
        throw err;
      }
    }

    if (!decryptedPassword) {
      const err: any = new Error('Gmail App Password is required to send a test email.');
      err.statusCode = 400;
      throw err;
    }

    try {
      const transporter = createPlatformTransporter(
        { gmailAddress, smtpHost, smtpPort, smtpSecurity },
        decryptedPassword
      );
      await transporter.verify();
      const sentAt = new Date().toISOString();
      const info = await transporter.sendMail({
        from: formatFromHeader(senderName, senderEmail),
        to: recipientEmail,
        subject: 'Solar Urja ERP — Super Admin Gmail SMTP Test',
        text: [
          'Solar Urja ERP — Super Admin Email Gateway Verification',
          '',
          'Your platform Gmail SMTP configuration is active and ready to send enquiry notifications.',
          `Sender: ${senderName} <${senderEmail}>`,
          `SMTP Server: ${smtpHost}:${smtpPort} (${smtpSecurity})`,
          `Tested By: ${requestedBy}`,
          `Timestamp (UTC): ${sentAt}`
        ].join('\n'),
        html: `
          <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;color:#0C1931">
            <div style="background:#0C1931;color:#FFFFFF;padding:20px 24px;border-bottom:3px solid #EE6927">
              <h2 style="margin:0;font-size:18px;color:#F8A41F">SOLAR URJA ERP — Email Verified</h2>
              <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1">Super Admin Gmail SMTP Test Successful</p>
            </div>
            <div style="padding:20px 24px;font-size:14px;line-height:1.6">
              <p style="margin-top:0">Your Super Admin email configuration is verified and ready for automatic website enquiry notifications.</p>
              <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f8fafc;border-radius:8px">
                <tr><td style="padding:8px 12px;color:#64748b">Sender</td><td style="padding:8px 12px;font-weight:600">${escapeHtml(senderName)} &lt;${escapeHtml(senderEmail)}&gt;</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b">Gmail Login</td><td style="padding:8px 12px;font-weight:600">${escapeHtml(gmailAddress)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b">SMTP Server</td><td style="padding:8px 12px;font-family:monospace">${escapeHtml(smtpHost)}:${escapeHtml(smtpPort)} (${escapeHtml(smtpSecurity)})</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b">Tested By</td><td style="padding:8px 12px">${escapeHtml(requestedBy)}</td></tr>
              </table>
              <p style="margin:16px 0 0;font-size:12px;color:#64748b">Sent at ${escapeHtml(sentAt)}</p>
            </div>
          </div>
        `
      });

      const updatedSettings = stored
        ? await this.updatePlatformTestStatus(
            'SUCCESS',
            `Test email delivered to ${recipientEmail} (Message ID: ${info.messageId})`,
            sentAt
          )
        : null;

      return {
        messageId: info.messageId,
        accepted: Array.isArray(info.accepted) ? info.accepted.map(String) : [recipientEmail],
        sentAt,
        recipientEmail,
        settings: updatedSettings
      };
    } catch (err: any) {
      const friendly = formatSmtpError(err);
      if (stored) {
        await this.updatePlatformTestStatus('FAILED', friendly, new Date().toISOString()).catch(() => {});
      }
      const wrapped: any = new Error(friendly);
      wrapped.code = 'SMTP_TEST_FAILED';
      wrapped.statusCode = 400;
      throw wrapped;
    }
  }

  async sendViaPlatformSettings(mail: {
    to: string;
    replyTo?: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ sent: boolean; skipped: boolean; messageId?: string; reason?: string }> {
    const row = await this.getInternalPlatformEmailSettings();
    if (!row || !row.gmail_address || !row.encrypted_app_password || !row.iv || !row.auth_tag) {
      return {
        sent: false,
        skipped: true,
        reason: 'Platform Gmail SMTP is not configured in Super Admin Settings.'
      };
    }
    if (row.enabled === 0 || row.enabled === false) {
      return {
        sent: false,
        skipped: true,
        reason: 'Platform Gmail SMTP notifications are currently disabled.'
      };
    }

    const sanitized = sanitizePlatformEmailConfig(row);
    const decryptedPassword = decryptSecret(row.encrypted_app_password, row.iv, row.auth_tag);
    const transporter = createPlatformTransporter(sanitized, decryptedPassword);
    const info = await transporter.sendMail({
      from: formatFromHeader(sanitized.senderName, sanitized.senderEmail),
      to: mail.to,
      ...(mail.replyTo && isValidEmailAddress(mail.replyTo) ? { replyTo: mail.replyTo.trim() } : {}),
      subject: mail.subject,
      text: mail.text,
      html: mail.html
    });
    return {
      sent: true,
      skipped: false,
      messageId: info.messageId
    };
  }

  async createEnquiry(
    input: NormalizedEnquiryInput,
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ): Promise<{ enquiry: EnquiryRecord; duplicate: boolean }> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);

    // Guard against accidental double-submissions within 30 seconds
    const [dups]: any = await pool.query(
      `SELECT * FROM \`solar_contact_enquiries\`
       WHERE \`email\` = ? AND \`organization\` = ? AND \`message\` = ?
         AND \`created_at\` >= (NOW() - INTERVAL 30 SECOND)
       ORDER BY \`created_at\` DESC LIMIT 1`,
      [input.email, input.organization, input.message]
    );
    if (Array.isArray(dups) && dups.length > 0) {
      return { enquiry: mapEnquiryRow(dups[0]), duplicate: true };
    }

    const id = `enq_${crypto.randomBytes(12).toString('hex')}`;
    const referenceCode = `SU-ENQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    await pool.query(
      `INSERT INTO \`solar_contact_enquiries\`
        (\`id\`, \`reference_code\`, \`name\`, \`first_name\`, \`last_name\`, \`organization\`, \`email\`, \`phone\`,
         \`enquiry_type\`, \`interested_plan\`, \`message\`, \`source_path\`, \`ip_address\`, \`user_agent\`,
         \`status\`, \`email_status\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', 'PENDING')`,
      [
        id,
        referenceCode,
        input.name,
        input.firstName,
        input.lastName,
        input.organization,
        input.email,
        input.phone,
        input.enquiryType,
        input.interestedPlan,
        input.message,
        input.sourcePath,
        meta.ipAddress ? meta.ipAddress.slice(0, 64) : null,
        meta.userAgent ? meta.userAgent.slice(0, 512) : null
      ]
    );

    const [createdRows]: any = await pool.query(
      'SELECT * FROM `solar_contact_enquiries` WHERE `id` = ? LIMIT 1',
      [id]
    );
    return { enquiry: mapEnquiryRow(createdRows[0]), duplicate: false };
  }

  private async updateEmailTracking(
    enquiryId: string,
    status: EnquiryEmailStatus,
    details: { messageId?: string | null; error?: string | null; sentAt?: string | null }
  ): Promise<void> {
    const pool = dbManager.getRawPool();
    if (!pool) return;
    const mysqlSentAt = details.sentAt ? details.sentAt.slice(0, 19).replace('T', ' ') : null;
    await pool
      .query(
        `UPDATE \`solar_contact_enquiries\`
         SET \`email_status\` = ?, \`email_sent_at\` = ?, \`email_message_id\` = ?, \`email_error\` = ?
         WHERE \`id\` = ?`,
        [
          status,
          mysqlSentAt,
          details.messageId ? details.messageId.slice(0, 191) : null,
          details.error ? details.error.slice(0, 500) : null,
          enquiryId
        ]
      )
      .catch((err) => {
        console.warn('[Enquiry Service] Failed to update email tracking status:', err?.message);
      });
  }

  async sendEnquiryNotificationWithTracking(
    enquiry: EnquiryRecord
  ): Promise<{ status: EnquiryEmailStatus; error?: string | null; messageId?: string | null }> {
    const mail = buildEnquiryNotificationEmail(enquiry);

    try {
      const platformCfg = await this.getSanitizedPlatformEmailSettings().catch(() => null);
      const targetEmail =
        platformCfg?.configured && platformCfg.notificationEmail
          ? platformCfg.notificationEmail
          : String(process.env.CONTACT_NOTIFICATION_EMAIL || process.env.SMTP_FROM || '').trim();

      if (!targetEmail || !isValidEmailAddress(targetEmail)) {
        const reason = 'No Gmail notification email is configured in Super Admin Settings.';
        await this.updateEmailTracking(enquiry.id, 'SKIPPED', { error: reason });
        return { status: 'SKIPPED', error: reason };
      }

      // Priority 1: Super Admin configured Gmail SMTP
      if (platformCfg?.configured) {
        if (!platformCfg.enabled) {
          const reason = 'Platform Gmail notifications are disabled in Super Admin Settings.';
          await this.updateEmailTracking(enquiry.id, 'SKIPPED', { error: reason });
          return { status: 'SKIPPED', error: reason };
        }
        const res = await this.sendViaPlatformSettings({
          to: targetEmail,
          replyTo: enquiry.email,
          subject: mail.subject,
          text: mail.text,
          html: mail.html
        });
        if (res.sent) {
          await this.updateEmailTracking(enquiry.id, 'SENT', {
            messageId: res.messageId || null,
            sentAt: new Date().toISOString()
          });
          return { status: 'SENT', messageId: res.messageId || null };
        }
        const status: EnquiryEmailStatus = res.skipped ? 'SKIPPED' : 'FAILED';
        await this.updateEmailTracking(enquiry.id, status, { error: res.reason || 'Email skipped.' });
        return { status, error: res.reason || null };
      }

      // Priority 2: Environment SMTP fallback (via platformEmailService)
      const { sendPlatformNotificationEmail } = await import('./platformEmailService');
      const fallbackRes = await sendPlatformNotificationEmail({
        to: targetEmail,
        replyTo: enquiry.email,
        subject: mail.subject,
        text: mail.text,
        html: mail.html
      });
      if (fallbackRes.sent) {
        await this.updateEmailTracking(enquiry.id, 'SENT', {
          messageId: fallbackRes.messageId || null,
          sentAt: new Date().toISOString()
        });
        return { status: 'SENT', messageId: fallbackRes.messageId || null };
      }
      const status: EnquiryEmailStatus = fallbackRes.skipped ? 'SKIPPED' : 'FAILED';
      await this.updateEmailTracking(enquiry.id, status, { error: fallbackRes.reason || 'Email not sent.' });
      return { status, error: fallbackRes.reason || null };
    } catch (err: any) {
      const friendly = formatSmtpError(err);
      await this.updateEmailTracking(enquiry.id, 'FAILED', { error: friendly });
      return { status: 'FAILED', error: friendly };
    }
  }

  async listEnquiries(params: {
    status?: string;
    type?: string;
    q?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<{
    data: EnquiryRecord[];
    counts: Record<'ALL' | EnquiryStatus, number>;
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);

    const conditions: string[] = [];
    const values: any[] = [];

    const statusParam = String(params.status || '').trim().toUpperCase();
    if (statusParam && statusParam !== 'ALL' && (ALLOWED_ENQUIRY_STATUSES as readonly string[]).includes(statusParam)) {
      conditions.push('`status` = ?');
      values.push(statusParam);
    }

    const typeParam = String(params.type || '').trim().toUpperCase();
    if (typeParam && typeParam !== 'ALL') {
      conditions.push('`enquiry_type` = ?');
      values.push(typeParam);
    }

    const q = String(params.q || '').trim();
    if (q) {
      const like = `%${q}%`;
      conditions.push(
        '(`reference_code` LIKE ? OR `name` LIKE ? OR `organization` LIKE ? OR `email` LIKE ? OR `phone` LIKE ? OR `message` LIKE ?)'
      );
      values.push(like, like, like, like, like, like);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(params.limit) || 50));
    const offset = (page - 1) * limit;

    const [countRows]: any = await pool.query(
      'SELECT `status`, COUNT(*) AS cnt FROM `solar_contact_enquiries` GROUP BY `status`'
    );
    const counts: Record<'ALL' | EnquiryStatus, number> = {
      ALL: 0,
      NEW: 0,
      CONTACTED: 0,
      CONVERTED: 0,
      CLOSED: 0
    };
    if (Array.isArray(countRows)) {
      for (const r of countRows) {
        const key = String(r.status || 'NEW').toUpperCase() as EnquiryStatus;
        const c = Number(r.cnt || 0);
        if (key in counts) counts[key] += c;
        counts.ALL += c;
      }
    }

    const [totalRows]: any = await pool.query(
      `SELECT COUNT(*) AS total FROM \`solar_contact_enquiries\` ${whereSql}`,
      values
    );
    const total = Number(totalRows?.[0]?.total || 0);

    const [rows]: any = await pool.query(
      `SELECT * FROM \`solar_contact_enquiries\` ${whereSql} ORDER BY \`created_at\` DESC LIMIT ? OFFSET ?`,
      [...values, limit, offset]
    );

    return {
      data: Array.isArray(rows) ? rows.map(mapEnquiryRow) : [],
      counts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    };
  }

  async getEnquiryById(id: string): Promise<EnquiryRecord> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);
    const [rows]: any = await pool.query(
      'SELECT * FROM `solar_contact_enquiries` WHERE `id` = ? LIMIT 1',
      [id]
    );
    if (!Array.isArray(rows) || rows.length === 0) {
      const err: any = new Error('Enquiry not found.');
      err.code = 'ENQUIRY_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    return mapEnquiryRow(rows[0]);
  }

  async updateEnquiry(
    id: string,
    updates: { status?: string; internalNotes?: string },
    actor?: { id?: string; email?: string; name?: string } | null
  ): Promise<EnquiryRecord> {
    const pool = getPoolOrThrow();
    await ensureSchemaOnce(pool);
    const existing = await this.getEnquiryById(id);

    const nextStatusRaw = updates.status !== undefined ? String(updates.status).trim().toUpperCase() : existing.status;
    if (!(ALLOWED_ENQUIRY_STATUSES as readonly string[]).includes(nextStatusRaw)) {
      const err: any = new Error('Invalid enquiry status. Allowed values: NEW, CONTACTED, CONVERTED, CLOSED.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    const nextStatus = nextStatusRaw as EnquiryStatus;
    const nextNotes =
      updates.internalNotes !== undefined
        ? String(updates.internalNotes || '').slice(0, 5000)
        : existing.internalNotes;
    const actorLabel = String(actor?.email || actor?.name || 'Super Admin').slice(0, 191);
    const handledAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await pool.query(
      `UPDATE \`solar_contact_enquiries\`
       SET \`status\` = ?, \`internal_notes\` = ?, \`handled_by\` = ?, \`handled_at\` = ?
       WHERE \`id\` = ?`,
      [nextStatus, nextNotes, actorLabel, handledAt, id]
    );

    await pool
      .query(
        `INSERT INTO \`saas_tenant_audit_logs\` (\`id\`, \`actor_scope\`, \`actor_id\`, \`actor_email\`, \`tenant_id\`, \`action\`, \`resource\`, \`details_json\`)
         VALUES (?, 'SAAS_OWNER', ?, ?, NULL, 'ENQUIRY_UPDATED', ?, ?)`,
        [
          `audit_${crypto.randomBytes(8).toString('hex')}`,
          actor?.id || null,
          actorLabel,
          `solar_contact_enquiries:${existing.referenceCode}`,
          JSON.stringify({ previousStatus: existing.status, status: nextStatus })
        ]
      )
      .catch(() => {});

    return this.getEnquiryById(id);
  }

  async resendEnquiryEmail(id: string): Promise<{ enquiry: EnquiryRecord; emailResult: { status: EnquiryEmailStatus; error?: string | null; messageId?: string | null } }> {
    const enquiry = await this.getEnquiryById(id);
    const emailResult = await this.sendEnquiryNotificationWithTracking(enquiry);
    const refreshed = await this.getEnquiryById(id);
    return { enquiry: refreshed, emailResult };
  }
}

export const enquiryService = new EnquiryService();
