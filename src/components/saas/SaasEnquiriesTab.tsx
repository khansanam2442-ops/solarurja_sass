import React, { useCallback, useEffect, useState } from 'react';
import {
  Inbox,
  Search,
  RefreshCw,
  Mail,
  Phone,
  Building2,
  Eye,
  X,
  Send,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Loader2,
  Save
} from 'lucide-react';
import {
  apiClient,
  SaasEnquiryRecord
} from '../../services/apiClient';
import {
  ENQUIRY_PLAN_LABELS,
  ENQUIRY_STATUS_LABELS,
  ENQUIRY_TYPE_LABELS,
  EnquiryStatus
} from '../../../shared/enquiryValidation';

interface SaasEnquiriesTabProps {
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onCountsChange?: (newCount: number) => void;
}

const STATUS_BADGE_CLASSES: Record<EnquiryStatus, string> = {
  NEW: 'bg-sky-50 text-sky-800 border-sky-200',
  CONTACTED: 'bg-amber-50 text-amber-800 border-amber-200',
  CONVERTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-200'
};

const EMAIL_STATUS_META: Record<string, { label: string; className: string }> = {
  SENT: { label: 'Sent', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  FAILED: { label: 'Failed', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  SKIPPED: { label: 'Not Sent', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  PENDING: { label: 'Pending', className: 'bg-slate-100 text-slate-600 border-slate-200' }
};

export const SaasEnquiriesTab: React.FC<SaasEnquiriesTabProps> = ({ notify, onCountsChange }) => {
  const [enquiries, setEnquiries] = useState<SaasEnquiryRecord[]>([]);
  const [counts, setCounts] = useState({ ALL: 0, NEW: 0, CONTACTED: 0, CONVERTED: 0, CLOSED: 0 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selected, setSelected] = useState<SaasEnquiryRecord | null>(null);
  const [editStatus, setEditStatus] = useState<EnquiryStatus>('NEW');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState(false);

  const loadEnquiries = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getSaasEnquiries({
        status: statusFilter,
        type: typeFilter,
        q: searchQuery,
        limit: 100
      });
      setEnquiries(Array.isArray(res.data) ? res.data : []);
      if (res.counts) {
        setCounts(res.counts);
        onCountsChange?.(res.counts.NEW || 0);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load enquiries from server.');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [statusFilter, typeFilter, searchQuery, onCountsChange]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadEnquiries();
    }, searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadEnquiries]);

  const openDetails = (record: SaasEnquiryRecord) => {
    setSelected(record);
    setEditStatus(record.status);
    setEditNotes(record.internalNotes || '');
  };

  const handleSaveDetails = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await apiClient.updateSaasEnquiry(selected.id, {
        status: editStatus,
        internalNotes: editNotes
      });
      setSelected(res.data);
      notify(`Enquiry ${res.data.referenceCode} updated to ${ENQUIRY_STATUS_LABELS[res.data.status]}.`, 'success');
      await loadEnquiries({ silent: true });
    } catch (err: any) {
      notify(err?.message || 'Failed to update enquiry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResendEmail = async () => {
    if (!selected) return;
    setResending(true);
    try {
      const res = await apiClient.resendSaasEnquiryEmail(selected.id);
      setSelected(res.data);
      if (res.emailResult.status === 'SENT') {
        notify('Enquiry notification email delivered.', 'success');
      } else {
        notify(res.message || 'Email could not be sent. Verify Gmail SMTP configuration.', 'error');
      }
      await loadEnquiries({ silent: true });
    } catch (err: any) {
      notify(err?.message || 'Failed to resend enquiry notification email.', 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Status Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {(
          [
            { key: 'ALL', label: 'All Enquiries', value: counts.ALL, accent: 'text-[#0C1931]', activeBg: 'border-[#0C1931] bg-[#0C1931]/[0.03]' },
            { key: 'NEW', label: 'New', value: counts.NEW, accent: 'text-sky-700', activeBg: 'border-sky-400 bg-sky-50/70' },
            { key: 'CONTACTED', label: 'Contacted', value: counts.CONTACTED, accent: 'text-amber-700', activeBg: 'border-amber-400 bg-amber-50/70' },
            { key: 'CONVERTED', label: 'Converted', value: counts.CONVERTED, accent: 'text-emerald-700', activeBg: 'border-emerald-400 bg-emerald-50/70' },
            { key: 'CLOSED', label: 'Closed', value: counts.CLOSED, accent: 'text-slate-600', activeBg: 'border-slate-400 bg-slate-100/70' }
          ] as const
        ).map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setStatusFilter(card.key)}
            className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer bg-white shadow-2xs ${
              statusFilter === card.key ? card.activeBg : 'border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{card.label}</p>
            <p className={`text-2xl font-black mt-1 tabular-nums ${card.accent}`}>{card.value}</p>
          </button>
        ))}
      </div>

      {/* Filters & Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#0C1931] text-white shrink-0">
              <Inbox className="w-4 h-4 text-[#F8A41F]" />
            </div>
            <div>
              <h2 className="text-sm font-black text-[#0C1931]">Website Enquiries</h2>
              <p className="text-[11px] text-slate-500">
                Track leads submitted from the Solar Urja ERP landing page.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, org, email, ref..."
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
            >
              <option value="ALL">All Statuses</option>
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="CONVERTED">Converted</option>
              <option value="CLOSED">Closed</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
            >
              <option value="ALL">All Types</option>
              <option value="GENERAL">General</option>
              <option value="DEMO">Demo</option>
              <option value="CUSTOM_ENTERPRISE">Custom Enterprise</option>
              <option value="SUPPORT">Support</option>
              <option value="PARTNERSHIP">Partnership</option>
            </select>

            <button
              type="button"
              onClick={() => void loadEnquiries()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Contact &amp; Organization</th>
                <th className="py-3 px-4">Email &amp; Phone</th>
                <th className="py-3 px-4">Type / Package</th>
                <th className="py-3 px-4">Email Alert</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Submitted</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-[#18988E] mx-auto mb-2" />
                    Loading enquiries...
                  </td>
                </tr>
              ) : enquiries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No enquiries match the selected filters.
                  </td>
                </tr>
              ) : (
                enquiries.map((enq) => {
                  const emailMeta = EMAIL_STATUS_META[enq.emailStatus] || EMAIL_STATUS_META.PENDING;
                  return (
                    <tr key={enq.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#0C1931] whitespace-nowrap">
                        {enq.referenceCode}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{enq.name}</p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <Building2 className="w-3 h-3 shrink-0" />
                          <span>{enq.organization}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-slate-700 font-medium">{enq.email}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{enq.phone}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-800">
                          {ENQUIRY_TYPE_LABELS[enq.enquiryType] || enq.enquiryType}
                        </p>
                        {enq.interestedPlan && (
                          <p className="text-[11px] text-[#EE6927] font-semibold">
                            {ENQUIRY_PLAN_LABELS[enq.interestedPlan] || enq.interestedPlan}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          title={enq.emailError || undefined}
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${emailMeta.className}`}
                        >
                          {emailMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            STATUS_BADGE_CLASSES[enq.status]
                          }`}
                        >
                          {ENQUIRY_STATUS_LABELS[enq.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap font-mono">
                        {new Date(enq.createdAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short'
                        })}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetails(enq)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0C1931]/5 hover:bg-[#0C1931] text-[#0C1931] hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Enquiry Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden text-xs my-6">
            <div className="bg-[#0C1931] text-white px-6 py-4 flex items-center justify-between border-b-4 border-[#EE6927]">
              <div>
                <p className="text-[11px] font-bold text-[#F8A41F] font-mono">{selected.referenceCode}</p>
                <h3 className="text-base font-black">{selected.organization}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Contact Name</p>
                  <p className="font-bold text-slate-900 mt-0.5">{selected.name}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Organization</p>
                  <p className="font-bold text-slate-900 mt-0.5">{selected.organization}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Email</p>
                  <a
                    href={`mailto:${selected.email}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#18988E] hover:underline mt-0.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{selected.email}</span>
                  </a>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Phone</p>
                  <a
                    href={`tel:${selected.phone}`}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 hover:underline mt-0.5"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{selected.phone}</span>
                  </a>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Enquiry Type</p>
                  <p className="font-semibold text-slate-800 mt-0.5">
                    {ENQUIRY_TYPE_LABELS[selected.enquiryType] || selected.enquiryType}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Interested Package</p>
                  <p className="font-semibold text-[#EE6927] mt-0.5">
                    {selected.interestedPlan
                      ? ENQUIRY_PLAN_LABELS[selected.interestedPlan] || selected.interestedPlan
                      : 'Not specified'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Submitted At</p>
                  <p className="font-mono text-slate-700 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {new Date(selected.createdAt).toLocaleString('en-IN')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Source Page</p>
                  <p className="font-mono text-slate-600 mt-0.5">{selected.sourcePath}</p>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">Enquiry Message</p>
                <div className="bg-[#FFF9F2] border border-[#EE6927]/20 rounded-2xl p-4 text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {selected.message}
                </div>
              </div>

              {/* Email Delivery Tracking */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">Email Notification Status:</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        (EMAIL_STATUS_META[selected.emailStatus] || EMAIL_STATUS_META.PENDING).className
                      }`}
                    >
                      {(EMAIL_STATUS_META[selected.emailStatus] || EMAIL_STATUS_META.PENDING).label}
                    </span>
                  </div>
                  {selected.emailSentAt && (
                    <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Delivered {new Date(selected.emailSentAt).toLocaleString('en-IN')}
                    </p>
                  )}
                  {selected.emailError && selected.emailStatus !== 'SENT' && (
                    <p className="text-[11px] text-rose-700">{selected.emailError}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={resending}
                  onClick={handleResendEmail}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {resending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-[#EE6927]" />}
                  <span>{resending ? 'Sending...' : 'Resend Notification'}</span>
                </button>
              </div>

              {/* Status & Internal Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Enquiry Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as EnquiryStatus)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
                  >
                    <option value="NEW">New</option>
                    <option value="CONTACTED">Contacted</option>
                    <option value="CONVERTED">Converted</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Internal Follow-up Notes</label>
                  <textarea
                    rows={3}
                    maxLength={5000}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Record call outcomes, demo schedule, or quote details..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18988E]/30 focus:border-[#18988E]"
                  />
                </div>
              </div>

              {selected.handledBy && (
                <p className="text-[11px] text-slate-400">
                  Last updated by <span className="font-semibold text-slate-600">{selected.handledBy}</span>
                  {selected.handledAt ? ` on ${new Date(selected.handledAt).toLocaleString('en-IN')}` : ''}.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveDetails}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0C1931] hover:bg-[#15284c] disabled:opacity-60 text-white font-bold cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5 text-[#F8A41F]" />}
                  <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
