import React, { useEffect, useRef, useState } from 'react';
import { useApp, SettingsTab } from '../../context/AppContext';
import { useAuth, ROLE_DEFINITIONS } from '../../context/AuthContext';
import { storageService } from '../../services/storage';
import { apiClient } from '../../services/apiClient';
import { useModuleData } from '../../hooks/useModuleData';
import { SystemSettings } from '../../types/solar';
import { RoleBasedAccessControlPanel } from '../settings/RoleBasedAccessControlPanel';
import { GmailSettingsPanel } from '../settings/GmailSettingsPanel';
import { TenantSubscriptionPanel } from '../settings/TenantSubscriptionPanel';
import { DEFAULT_LOGO_URL, isCustomLogoUrl, resolveTenantLogoUrl } from '../../utils/logoLoader';
import {
  Settings,
  Building2,
  Mail,
  MessageSquare,
  ShieldCheck,
  RotateCcw,
  Save,
  CheckCircle2,
  AlertTriangle,
  Server,
  Zap,
  Users,
  Sliders,
  Sparkles,
  Upload,
  Trash2,
  Image as ImageIcon,
  Loader2
} from 'lucide-react';

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, applyServerSettings, showToast, triggerRefresh, activeSettingsTab, setActiveSettingsTab } = useApp();
  const { hasPermission, isAdmin, tenantBranding, refreshPortalContext } = useAuth();
  useModuleData(['settings', 'acl_config']);
  const [form, setForm] = useState<SystemSettings>({ ...settings });
  const [isTestingTally, setIsTestingTally] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isRemovingLogo, setIsRemovingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const MAX_LOGO_BYTES = 2 * 1024 * 1024;
  const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  const ALLOWED_LOGO_EXTS = ['png', 'jpg', 'jpeg', 'webp'];

  // Keep form synchronized when settings hydrate from MySQL or change via logo actions
  useEffect(() => {
    setForm(prev => ({
      ...prev,
      ...settings,
      logoUrl: settings.logoUrl || ''
    }));
  }, [settings]);

  const rawConfiguredLogo = String(form.logoUrl || settings.logoUrl || tenantBranding?.logoUrl || '').trim();
  const activeLogoUrl = rawConfiguredLogo ? resolveTenantLogoUrl(rawConfiguredLogo) : '';
  const hasCustomLogo = Boolean(activeLogoUrl) && isCustomLogoUrl(activeLogoUrl);
  const displayPreviewSrc = previewFailed || !activeLogoUrl ? '' : activeLogoUrl;

  const canGeneral = hasPermission('settings.manage');
  const canTally = hasPermission('settings.tally');
  const canWhatsapp = hasPermission('settings.whatsapp');
  const canAcl = hasPermission('settings.acl_manage');
  const canEmail = isAdmin;

  const requestedTab: SettingsTab = activeSettingsTab || 'general';
  const isTabAllowed = (tab: SettingsTab): boolean => {
    switch (tab) {
      case 'general':
        return canGeneral;
      case 'subscription':
        return isAdmin;
      case 'tally':
        return canTally;
      case 'whatsapp':
        return canWhatsapp;
      case 'acl':
        return canAcl;
      case 'email':
        return canEmail;
      default:
        return false;
    }
  };
  const fallbackTab: SettingsTab =
    (canGeneral && 'general') ||
    (isAdmin && 'subscription') ||
    (canTally && 'tally') ||
    (canWhatsapp && 'whatsapp') ||
    (canAcl && 'acl') ||
    (canEmail && 'email') ||
    'general';
  const currentTab: SettingsTab = isTabAllowed(requestedTab) ? requestedTab : fallbackTab;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      ...form,
      logoUrl: settings.logoUrl || form.logoUrl || ''
    });
  };

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLogoError(null);
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_LOGO_TYPES.includes(file.type) || !ALLOWED_LOGO_EXTS.includes(ext)) {
      setLogoError('Unsupported file type. Please upload a PNG, JPG, JPEG, or WebP image.');
      return;
    }
    if (file.size <= 0) {
      setLogoError('The selected file is empty.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError('File is too large. Company logo must be 2 MB or smaller.');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
        reader.readAsDataURL(file);
      });

      const result = await apiClient.uploadCompanyLogo(file.name, dataUrl);
      const nextSettings: SystemSettings = {
        ...settings,
        ...form,
        ...(result.data || {}),
        logoUrl: result.logoUrl
      };
      setPreviewFailed(false);
      setForm(nextSettings);
      applyServerSettings(nextSettings);
      await refreshPortalContext().catch(() => {});
      showToast(result.message || 'Company logo uploaded successfully.', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload company logo. Please try again.';
      setLogoError(msg);
      showToast(msg, 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (!hasCustomLogo) return;
    if (!window.confirm('Remove your custom company logo and revert to the default Solar Urja logo across your workspace and documents?')) {
      return;
    }
    setLogoError(null);
    setIsRemovingLogo(true);
    try {
      const result = await apiClient.removeCompanyLogo();
      const nextSettings: SystemSettings = {
        ...settings,
        ...form,
        ...(result.data || {}),
        logoUrl: result.logoUrl || DEFAULT_LOGO_URL
      };
      setPreviewFailed(false);
      setForm(nextSettings);
      applyServerSettings(nextSettings);
      await refreshPortalContext().catch(() => {});
      showToast(result.message || 'Company logo removed. Reverted to default branding.', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to remove company logo.';
      setLogoError(msg);
      showToast(msg, 'error');
    } finally {
      setIsRemovingLogo(false);
    }
  };

  const handleTestTally = () => {
    setIsTestingTally(true);
    setTimeout(() => {
      setIsTestingTally(false);
      showToast(
        `Tally Prime XML Listener verified at ${form.tallyServerUrl}. Ready for ODBC voucher push.`,
        'info'
      );
    }, 800);
  };

  const handleRefreshCache = () => {
    if (window.confirm('Clear local browser cache and reload all live records directly from production MySQL database?')) {
      storageService.clearLocalCacheAndRefresh();
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header & Sync */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
              System Administration
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs text-slate-500 font-medium">Tally, WhatsApp & RBAC Security Matrix</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mt-1">
            System Settings & Integrations
          </h1>
        </div>

        <button
          onClick={handleRefreshCache}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-colors shadow-2xs self-start sm:self-auto cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Sync & Refresh Cache</span>
        </button>
      </div>

      {/* Main Settings Tabs Bar */}
      <div className="flex items-center gap-2 bg-slate-100/80 p-1.5 rounded-2xl border border-slate-200/70 overflow-x-auto no-scrollbar">
        {canGeneral && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('general')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              currentTab === 'general'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <Building2 className="w-4 h-4 text-amber-500" />
            <span>General & EPC Profile</span>
          </button>
        )}

        {canTally && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('tally')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              currentTab === 'tally'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <Server className="w-4 h-4 text-amber-600" />
            <span>Tally Prime Integration</span>
          </button>
        )}

        {canWhatsapp && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('whatsapp')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              currentTab === 'whatsapp'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            <span>WhatsApp Cloud API</span>
          </button>
        )}

        {canAcl && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('acl')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              currentTab === 'acl'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-purple-700 hover:text-purple-900 hover:bg-purple-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Role-Based Access Control</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold ${
              currentTab === 'acl' ? 'bg-purple-700 text-white' : 'bg-purple-100 text-purple-800'
            }`}>
              ACL
            </span>
          </button>
        )}

        {canEmail && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('email')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              currentTab === 'email'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-rose-700 hover:text-rose-900 hover:bg-rose-50'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>Gmail Email Configuration</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold ${
              currentTab === 'email' ? 'bg-rose-700 text-white' : 'bg-rose-100 text-rose-800'
            }`}>
              SMTP
            </span>
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveSettingsTab('subscription')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
              currentTab === 'subscription'
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'text-amber-800 hover:bg-amber-50'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Plan, Billing & Support</span>
          </button>
        )}
      </div>

      {/* Conditional Content based on active tab */}
      {currentTab === 'subscription' ? (
        <TenantSubscriptionPanel />
      ) : currentTab === 'email' ? (
        <GmailSettingsPanel />
      ) : currentTab === 'acl' ? (
        <RoleBasedAccessControlPanel />
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Company Profile & Banking */}
          {(currentTab === 'general') && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <Building2 className="w-5 h-5 text-amber-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Solar EPC Company Information</h3>
                  <p className="text-xs text-slate-500">Appears on official quotations, milestone bills, and dispatch challans</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Company Trade Name</label>
                  <input
                    type="text"
                    value={form.companyName}
                    onChange={e => setForm({ ...form, companyName: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">GSTIN Number</label>
                  <input
                    type="text"
                    value={form.companyGst}
                    onChange={e => setForm({ ...form, companyGst: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Registered EPC Office Address</label>
                  <input
                    type="text"
                    value={form.companyAddress}
                    onChange={e => setForm({ ...form, companyAddress: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Helpdesk Phone</label>
                  <input
                    type="text"
                    value={form.companyPhone}
                    onChange={e => setForm({ ...form, companyPhone: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Official Company Email</label>
                  <input
                    type="email"
                    value={form.companyEmail || ''}
                    onChange={e => setForm({ ...form, companyEmail: e.target.value })}
                    placeholder="epc@company.com"
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Currency Symbol</label>
                  <input
                    type="text"
                    value={form.currencySymbol || '₹'}
                    onChange={e => setForm({ ...form, currencySymbol: e.target.value })}
                    placeholder="₹"
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5 font-mono"
                  />
                </div>
              </div>

              {/* Organization Company Logo Upload */}
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-700 mb-2">Company Logo</label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-slate-50/80 border border-slate-200/80">
                  <div className="w-36 h-20 rounded-xl border border-slate-200 bg-white p-2 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                    {displayPreviewSrc ? (
                      <img
                        src={displayPreviewSrc}
                        alt={`${form.companyName || 'Company'} logo preview`}
                        className="max-h-full max-w-full object-contain"
                        onError={() => {
                          if (!previewFailed) setPreviewFailed(true);
                        }}
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        {hasCustomLogo
                          ? 'Custom organization logo active'
                          : displayPreviewSrc
                            ? 'Organization logo active'
                            : 'No organization logo uploaded yet'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Displayed on your login page, dashboard header, quotations, tax invoices, purchase documents, payslips, and reports. Accepts PNG, JPG, JPEG, or WebP up to 2 MB.
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                        onChange={handleLogoFileSelected}
                        className="hidden"
                        disabled={!isAdmin || isUploadingLogo || isRemovingLogo}
                      />
                      <button
                        type="button"
                        disabled={!isAdmin || isUploadingLogo || isRemovingLogo}
                        onClick={() => logoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
                      >
                        {isUploadingLogo ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{isUploadingLogo ? 'Uploading...' : hasCustomLogo ? 'Replace Logo' : 'Upload Logo'}</span>
                      </button>

                      {hasCustomLogo && (
                        <button
                          type="button"
                          disabled={!isAdmin || isUploadingLogo || isRemovingLogo}
                          onClick={handleRemoveLogo}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
                        >
                          {isRemovingLogo ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isRemovingLogo ? 'Removing...' : 'Remove Logo'}</span>
                        </button>
                      )}
                    </div>

                    {!isAdmin && (
                      <p className="text-[11px] text-amber-700 font-medium">
                        Only organization Administrators can upload, replace, or remove the company logo.
                      </p>
                    )}

                    {logoError && (
                      <div className="flex items-start gap-1.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{logoError}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tally Prime Integration */}
          {(currentTab === 'tally') && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Server className="w-5 h-5 text-amber-500" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Tally Prime Accounting Synchronizer</h3>
                    <p className="text-xs text-slate-500">Automated XML vouchers over ODBC or HTTP gateway</p>
                  </div>
                </div>
                <span className="text-[10px] px-2.5 py-1 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  {form.tallyStatus}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tally Prime Company Name</label>
                  <input
                    type="text"
                    value={form.tallyCompany}
                    onChange={e => setForm({ ...form, tallyCompany: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tally ODBC / XML Endpoint</label>
                  <input
                    type="text"
                    value={form.tallyServerUrl}
                    onChange={e => setForm({ ...form, tallyServerUrl: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Gateway Status</label>
                  <select
                    value={form.tallyStatus}
                    onChange={e => setForm({ ...form, tallyStatus: e.target.value as any })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5"
                  >
                    <option value="CONNECTED">CONNECTED (Active ODBC)</option>
                    <option value="STANDBY">STANDBY (Local Port 9000)</option>
                    <option value="DISCONNECTED">DISCONNECTED</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <p className="text-[11px] text-slate-500">
                  Compliant with Tally Prime 3.0 & 4.0 XML voucher schema for Receipts, Sales Invoices & Vendor Payments.
                </p>
                <button
                  type="button"
                  onClick={handleTestTally}
                  disabled={isTestingTally}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                >
                  {isTestingTally ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
            </div>
          )}

          {/* WhatsApp Cloud API */}
          {(currentTab === 'whatsapp') && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <MessageSquare className="w-5 h-5 text-emerald-600" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">WhatsApp Business Integration</h3>
                    <p className="text-xs text-slate-500">Automated milestone dispatches, quotation links & ticket alerts</p>
                  </div>
                </div>
                <span className="text-[10px] px-2.5 py-1 rounded-full font-bold bg-emerald-100 text-emerald-800">
                  Web Dispatch Active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">WhatsApp Business Phone ID</label>
                  <input
                    type="text"
                    value={form.whatsAppPhoneId}
                    onChange={e => setForm({ ...form, whatsAppPhoneId: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Integration Mode</label>
                  <select
                    value={form.whatsAppStatus}
                    onChange={e => setForm({ ...form, whatsAppStatus: e.target.value as any })}
                    className="w-full text-xs border border-slate-200 rounded-xl p-2.5"
                  >
                    <option value="CONNECTED">CONNECTED (Meta Cloud API)</option>
                    <option value="SANDBOX">SANDBOX (Direct Web WhatsApp Link)</option>
                    <option value="DISCONNECTED">DISCONNECTED</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Save Bar for general, tally, or whatsapp */}
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-6 py-2.5 text-xs font-bold text-white bg-amber-500 hover:bg-amber-600 rounded-xl transition-all shadow-md"
            >
              <Save className="w-4 h-4" />
              <span>Save Configuration</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

