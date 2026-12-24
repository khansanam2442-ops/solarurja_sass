import React, { useEffect, useState } from 'react';
import {
  Mail,
  Eye,
  EyeOff,
  Server,
  ShieldCheck,
  Send,
  Save,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  KeyRound,
  Info
} from 'lucide-react';
import { apiClient, PlatformEmailSettingsInfo } from '../../services/apiClient';

interface SaasEmailSettingsTabProps {
  ownerEmail: string;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export const SaasEmailSettingsTab: React.FC<SaasEmailSettingsTabProps> = ({ ownerEmail, notify }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [savedMeta, setSavedMeta] = useState<PlatformEmailSettingsInfo | null>(null);

  const [gmailAddress, setGmailAddress] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState<string>('587');
  const [smtpSecurity, setSmtpSecurity] = useState<'TLS' | 'SSL'>('TLS');
  const [senderName, setSenderName] = useState('Solar Urja ERP');
  const [senderEmail, setSenderEmail] = useState('');
  const [notificationEmail, setNotificationEmail] = useState('');
  const [enabled, setEnabled] = useState(true);

  const [testRecipient, setTestRecipient] = useState('');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [testBanner, setTestBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const applyServerSettings = (info: PlatformEmailSettingsInfo) => {
    setSavedMeta(info);
    setGmailAddress(info.gmailAddress || '');
    setSmtpHost(info.smtpHost || 'smtp.gmail.com');
    setSmtpPort(String(info.smtpPort || (info.smtpSecurity === 'SSL' ? 465 : 587)));
    setSmtpSecurity(info.smtpSecurity === 'SSL' ? 'SSL' : 'TLS');
    setSenderName(info.senderName || 'Solar Urja ERP');
    setSenderEmail(info.senderEmail || info.gmailAddress || '');
    setNotificationEmail(info.notificationEmail || info.gmailAddress || '');
    setEnabled(info.enabled !== false);
    setAppPassword('');
    setTestRecipient((prev) => prev || info.notificationEmail || info.gmailAddress || ownerEmail || '');
  };

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiClient
      .getSaasEmailSettings()
      .then((info) => {
        if (mounted) applyServerSettings(info);
      })
      .catch((err: any) => {
        if (mounted) {
          setStatusBanner({
            type: 'error',
            text: err?.message || 'Unable to load platform Gmail SMTP configuration.'
          });
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSecurityChange = (nextSec: 'TLS' | 'SSL') => {
    setSmtpSecurity(nextSec);
    if (nextSec === 'TLS' && smtpPort === '465') setSmtpPort('587');
    if (nextSec === 'SSL' && smtpPort === '587') setSmtpPort('465');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);

    const trimmedGmail = gmailAddress.trim();
    if (!trimmedGmail) {
      setStatusBanner({ type: 'error', text: 'Please enter a valid Gmail address.' });
      return;
    }
    if (!appPassword.trim() && !savedMeta?.hasAppPassword) {
      setStatusBanner({
        type: 'error',
        text: 'Please enter a 16-character Google App Password before saving.'
      });
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.saveSaasEmailSettings({
        gmailAddress: trimmedGmail,
        appPassword: appPassword.trim() || undefined,
        smtpHost: smtpHost.trim() || 'smtp.gmail.com',
        smtpPort: Number(smtpPort) || (smtpSecurity === 'SSL' ? 465 : 587),
        smtpSecurity,
        senderName: senderName.trim() || 'Solar Urja ERP',
        senderEmail: senderEmail.trim() || trimmedGmail,
        notificationEmail: notificationEmail.trim() || trimmedGmail,
        enabled
      });
      applyServerSettings(res.data);
      setStatusBanner({ type: 'success', text: res.message || 'Gmail SMTP configuration saved securely.' });
      notify('Platform Gmail SMTP configuration saved.', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to save Gmail SMTP configuration.';
      setStatusBanner({ type: 'error', text: msg });
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTestBanner(null);
    const recipient = (testRecipient || notificationEmail || gmailAddress || ownerEmail).trim();
    if (!recipient) {
      setTestBanner({ type: 'error', text: 'Enter a recipient email address to send a test email.' });
      return;
    }

    setTesting(true);
    try {
      const res = await apiClient.testSaasEmailSettings({
        gmailAddress: gmailAddress.trim(),
        appPassword: appPassword.trim() || undefined,
        smtpHost: smtpHost.trim() || 'smtp.gmail.com',
        smtpPort: Number(smtpPort) || (smtpSecurity === 'SSL' ? 465 : 587),
        smtpSecurity,
        senderName: senderName.trim() || 'Solar Urja ERP',
        senderEmail: senderEmail.trim() || gmailAddress.trim(),
        testRecipient: recipient
      });
      if (res.data) applyServerSettings(res.data);
      setTestBanner({ type: 'success', text: res.message });
      notify(res.message, 'success');
    } catch (err: any) {
      const msg = err?.message || 'Test email failed. Please check your Gmail address and App Password.';
      setTestBanner({ type: 'error', text: msg });
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setStatusBanner(null);
    setTestBanner(null);
    try {
      const res = await apiClient.deleteSaasEmailSettings();
      applyServerSettings(res.data);
      setConfirmDelete(false);
      setStatusBanner({ type: 'success', text: res.message || 'Platform SMTP credentials removed.' });
      notify('Platform SMTP credentials removed.', 'info');
    } catch (err: any) {
      const msg = err?.message || 'Failed to remove Gmail SMTP credentials.';
      setStatusBanner({ type: 'error', text: msg });
      notify(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-2">
        <Loader2 className="w-6 h-6 text-[#18988E] animate-spin mx-auto" />
        <p className="text-xs font-semibold text-slate-600">Loading platform Gmail SMTP configuration...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[#0C1931] text-white shrink-0">
            <Mail className="w-5 h-5 text-[#F8A41F]" />
          </div>
          <div>
            <h2 className="text-base font-black text-[#0C1931]">Email Configuration (Platform Gmail SMTP)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure the Gmail account used to send automatic website enquiry alerts and platform notifications.
              Credentials are encrypted on the server and never exposed to browsers.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
              savedMeta?.configured && savedMeta.enabled
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : savedMeta?.configured
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {savedMeta?.configured
              ? savedMeta.enabled
                ? 'Configured & Active'
                : 'Configured (Paused)'
              : 'Not Configured'}
          </span>
        </div>
      </div>

      {savedMeta && !savedMeta.encryptionKeyConfigured && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            <strong className="font-bold">Server key required:</strong> Set{' '}
            <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">EMAIL_ENCRYPTION_KEY</code> in your server
            environment before saving a new Gmail App Password.
          </p>
        </div>
      )}

      {statusBanner && (
        <div
          role={statusBanner.type === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl px-4 py-3 text-xs font-semibold border flex items-start gap-2.5 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main SMTP Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#18988E]" />
              <h3 className="text-sm font-black text-[#0C1931]">Gmail SMTP Credentials</h3>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#18988E] accent-[#18988E]"
              />
              <span className="font-bold text-slate-700">Enable notifications</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Gmail Address *</label>
              <input
                type="email"
                required
                value={gmailAddress}
                onChange={(e) => setGmailAddress(e.target.value)}
                placeholder="notifications@gmail.com"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Google App Password {savedMeta?.hasAppPassword ? '(leave blank to keep)' : '*'}
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={appPassword}
                  onChange={(e) => setAppPassword(e.target.value)}
                  placeholder={savedMeta?.hasAppPassword ? '••••••••••••••••' : '16-character App Password'}
                  autoComplete="new-password"
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide app password' : 'Show app password'}
                  className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {savedMeta?.hasAppPassword && (
                <p className="text-[11px] text-emerald-700 font-medium mt-1">
                  An encrypted App Password is already stored on the server.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block font-bold text-slate-700 mb-1">SMTP Host *</label>
              <input
                type="text"
                required
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.gmail.com"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">SMTP Port *</label>
              <input
                type="number"
                required
                min={1}
                max={65535}
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)}
                placeholder="587"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Security</label>
              <select
                value={smtpSecurity}
                onChange={(e) => handleSecurityChange(e.target.value as 'TLS' | 'SSL')}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              >
                <option value="TLS">TLS (Port 587)</option>
                <option value="SSL">SSL (Port 465)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Sender Name</label>
              <input
                type="text"
                maxLength={150}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Solar Urja ERP"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Sender Email</label>
              <input
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="Defaults to Gmail address"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Enquiry Notification Recipient Email *
            </label>
            <input
              type="email"
              value={notificationEmail}
              onChange={(e) => setNotificationEmail(e.target.value)}
              placeholder="Defaults to Gmail address"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Every new landing-page enquiry sends an automatic email alert to this address.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div>
              {savedMeta?.configured && !confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Credentials</span>
                </button>
              )}
              {confirmDelete && (
                <div className="inline-flex items-center gap-2">
                  <span className="text-rose-700 font-semibold">Remove saved SMTP?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                  >
                    {deleting ? 'Removing...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0C1931] hover:bg-[#15284c] disabled:opacity-60 text-white font-bold cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#F8A41F]" />}
              <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          </div>
        </form>

        {/* Right Column: Test Email & Setup Guide */}
        <div className="space-y-5 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Send className="w-4 h-4 text-[#EE6927]" />
              <h3 className="text-sm font-black text-[#0C1931]">Send Test Email</h3>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Test Recipient Email</label>
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="you@company.com"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#EE6927]/30 focus:border-[#EE6927]"
              />
            </div>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EE6927] hover:bg-[#d85a1b] disabled:opacity-60 text-white font-bold cursor-pointer"
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{testing ? 'Sending Test Email...' : 'Test Email'}</span>
            </button>

            {testBanner && (
              <div
                role={testBanner.type === 'error' ? 'alert' : 'status'}
                className={`rounded-xl p-3 border text-[11px] font-medium flex items-start gap-2 ${
                  testBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {testBanner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span>{testBanner.text}</span>
              </div>
            )}

            {savedMeta?.lastTestedAt && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">Last Test</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded ${
                      savedMeta.lastTestStatus === 'SUCCESS'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {savedMeta.lastTestStatus}
                  </span>
                </div>
                <p className="text-slate-500 font-mono">
                  {new Date(savedMeta.lastTestedAt).toLocaleString('en-IN')}
                </p>
                {savedMeta.lastTestMessage && (
                  <p className="text-slate-600 leading-snug">{savedMeta.lastTestMessage}</p>
                )}
              </div>
            )}
          </div>

          <div className="bg-slate-900 text-slate-200 rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[#F8A41F] font-bold">
              <Info className="w-4 h-4" />
              <span>Gmail App Password Setup</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
              <li>Enable 2-Step Verification on your Google account.</li>
              <li>Open Google Account &rarr; Security &rarr; App Passwords.</li>
              <li>Generate a 16-character App Password for &ldquo;Mail&rdquo;.</li>
              <li>Paste it here (spaces are removed automatically).</li>
            </ol>
            <div className="flex items-center gap-1.5 pt-2 text-[11px] text-emerald-300 font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Stored encrypted on server only.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
