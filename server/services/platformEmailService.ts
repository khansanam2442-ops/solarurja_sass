import nodemailer from 'nodemailer';
import { dbManager } from '../mysqlDatabase';
import { DEFAULT_TENANT_ID } from '../utils/tenantRequestContext';
import { EmailSettingsRecord, isValidEmailAddress, sendConfiguredEmail } from './emailService';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PlatformEmailSendResult {
  sent: boolean;
  skipped: boolean;
  channel: 'ENV_SMTP' | 'DB_SMTP' | 'NONE';
  reason?: string;
  messageId?: string;
}

function getEnvSmtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim();
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const from = String(process.env.SMTP_FROM || user || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secureEnv = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv === 'true' || secureEnv === '1' || port === 465;
  if (!host || !user || !pass || !from) return null;
  return { host, port: Number.isFinite(port) && port > 0 ? port : 587, user, pass, from, secure };
}

export async function sendPlatformNotificationEmail(params: {
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}): Promise<PlatformEmailSendResult> {
  const recipient = String(params.to || '').trim();
  if (!isValidEmailAddress(recipient)) {
    return { sent: false, skipped: true, channel: 'NONE', reason: 'Invalid recipient email address.' };
  }

  // Priority 1: Super Admin configured platform Gmail SMTP settings
  try {
    const { enquiryService } = await import('./enquiryService');
    const platformRes = await enquiryService.sendViaPlatformSettings({
      to: recipient,
      replyTo: params.replyTo,
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    if (platformRes.sent) {
      return { sent: true, skipped: false, channel: 'DB_SMTP', messageId: platformRes.messageId };
    }
  } catch (err: any) {
    // Continue to env/fallback channels only if platform settings failed before env fallback
    console.warn('[Platform Email] Saved platform SMTP failed, checking fallback:', err?.message);
  }

  const envCfg = getEnvSmtpConfig();
  if (envCfg) {
    try {
      const transporter = nodemailer.createTransport({
        host: envCfg.host,
        port: envCfg.port,
        secure: envCfg.secure,
        requireTLS: !envCfg.secure,
        auth: { user: envCfg.user, pass: envCfg.pass },
        connectionTimeout: 12000,
        greetingTimeout: 12000,
        socketTimeout: 15000
      });
      const info = await transporter.sendMail({
        from: envCfg.from,
        to: recipient,
        ...(params.replyTo && isValidEmailAddress(params.replyTo) ? { replyTo: params.replyTo.trim() } : {}),
        subject: params.subject,
        text: params.text,
        html: params.html
      });
      return { sent: true, skipped: false, channel: 'ENV_SMTP', messageId: info.messageId };
    } catch (err: any) {
      return {
        sent: false,
        skipped: false,
        channel: 'ENV_SMTP',
        reason: String(err?.message || 'SMTP send failed').slice(0, 240)
      };
    }
  }

  try {
    const pool = dbManager.getRawPool();
    if (!pool) {
      return { sent: false, skipped: true, channel: 'NONE', reason: 'SMTP not configured in environment variables.' };
    }
    const [rows]: any = await pool.query(
      'SELECT * FROM `solar_email_settings` WHERE `tenant_id` = ? LIMIT 1',
      [DEFAULT_TENANT_ID]
    );
    const row = Array.isArray(rows) && rows.length > 0 ? (rows[0] as EmailSettingsRecord) : null;
    if (!row || !row.gmail_address || !row.encrypted_app_password) {
      return { sent: false, skipped: true, channel: 'NONE', reason: 'No platform SMTP or default email settings configured.' };
    }
    const result = await sendConfiguredEmail(row, {
      to: recipient,
      ...(params.replyTo && isValidEmailAddress(params.replyTo) ? { replyTo: params.replyTo.trim() } : {}),
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    return { sent: true, skipped: false, channel: 'DB_SMTP', messageId: result.messageId };
  } catch (err: any) {
    return {
      sent: false,
      skipped: true,
      channel: 'DB_SMTP',
      reason: String(err?.message || 'Platform email send skipped').slice(0, 240)
    };
  }
}

export async function sendOrganizationApprovedEmail(params: {
  to: string;
  ownerName: string;
  companyName: string;
  planName: string;
  loginUrl: string;
  subscriptionEndDate: string;
}): Promise<PlatformEmailSendResult> {
  const safeOwner = escapeHtml(params.ownerName || 'Administrator');
  const safeCompany = escapeHtml(params.companyName);
  const safePlan = escapeHtml(params.planName);
  const safeUrl = escapeHtml(params.loginUrl);
  const safeEnd = escapeHtml(params.subscriptionEndDate.slice(0, 10));

  return sendPlatformNotificationEmail({
    to: params.to,
    subject: `Approved: ${params.companyName} is now active on Solar Urja ERP`,
    text: [
      `Hello ${params.ownerName || 'Administrator'},`,
      '',
      `Great news! Your organization "${params.companyName}" has been approved by the Solar Urja Platform Administrator.`,
      `Subscription Plan: ${params.planName}`,
      `Valid Through: ${params.subscriptionEndDate.slice(0, 10)}`,
      `Workspace Login URL: ${params.loginUrl}`,
      '',
      'You can now sign in with your registered business email and password.',
      '',
      'Regards,',
      'SOLAR URJA ERP Team'
    ].join('\n'),
    html: `
      <div style="font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0C1931; color: #FFFFFF; padding: 24px; border-bottom: 3px solid #18988E;">
          <h2 style="margin: 0; font-size: 20px; color: #F8A41F;">Organization Approved</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #cbd5e1;">SOLAR URJA ERP Workspace Activated</p>
        </div>
        <div style="padding: 24px; color: #0C1931; font-size: 14px; line-height: 1.6;">
          <p style="margin-top: 0;">Hello <strong>${safeOwner}</strong>,</p>
          <p>Your organization <strong>${safeCompany}</strong> has been reviewed and approved. Your dedicated ERP workspace is now active.</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; background: #f8fafc; border-radius: 8px; margin: 16px 0;">
            <tr><td style="padding: 10px 14px; color: #64748b;">Plan</td><td style="padding: 10px 14px; font-weight: 600;">${safePlan}</td></tr>
            <tr><td style="padding: 10px 14px; color: #64748b;">Valid Until</td><td style="padding: 10px 14px; font-weight: 600;">${safeEnd}</td></tr>
            <tr><td style="padding: 10px 14px; color: #64748b;">Workspace URL</td><td style="padding: 10px 14px;"><a href="${safeUrl}" style="color: #18988E; font-weight: 600;">${safeUrl}</a></td></tr>
          </table>
          <p style="margin-bottom: 0;">Sign in using your registered business email and password.</p>
        </div>
      </div>
    `
  });
}

export async function sendOrganizationRejectedEmail(params: {
  to: string;
  ownerName: string;
  companyName: string;
  reason: string;
  statusUrl: string;
}): Promise<PlatformEmailSendResult> {
  const safeOwner = escapeHtml(params.ownerName || 'Administrator');
  const safeCompany = escapeHtml(params.companyName);
  const safeReason = escapeHtml(params.reason);
  const safeStatusUrl = escapeHtml(params.statusUrl);

  return sendPlatformNotificationEmail({
    to: params.to,
    subject: `Registration Update: ${params.companyName} — Solar Urja ERP`,
    text: [
      `Hello ${params.ownerName || 'Administrator'},`,
      '',
      `We reviewed the registration application for "${params.companyName}", and unfortunately it could not be approved at this time.`,
      `Reason: ${params.reason}`,
      '',
      `You may review your application status here: ${params.statusUrl}`,
      '',
      'Regards,',
      'SOLAR URJA ERP Team'
    ].join('\n'),
    html: `
      <div style="font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0C1931; color: #FFFFFF; padding: 24px; border-bottom: 3px solid #EE6927;">
          <h2 style="margin: 0; font-size: 20px; color: #F8A41F;">Registration Not Approved</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #cbd5e1;">SOLAR URJA ERP Application Update</p>
        </div>
        <div style="padding: 24px; color: #0C1931; font-size: 14px; line-height: 1.6;">
          <p style="margin-top: 0;">Hello <strong>${safeOwner}</strong>,</p>
          <p>Your registration application for <strong>${safeCompany}</strong> was not approved by the platform administrator.</p>
          <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 14px; margin: 16px 0; color: #9a3412;">
            <strong>Reason:</strong> ${safeReason}
          </div>
          <p style="margin-bottom: 0;">View your application status at <a href="${safeStatusUrl}" style="color: #18988E; font-weight: 600;">${safeStatusUrl}</a>.</p>
        </div>
      </div>
    `
  });
}
