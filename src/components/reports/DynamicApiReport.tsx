import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Printer,
  RefreshCw,
  RotateCcw,
  Search
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { apiClient } from '../../services/apiClient';
import { ReportCategoryMeta, ReportFilterState } from '../../types/reports';

interface DynamicApiReportProps {
  reportId: string;
  meta: ReportCategoryMeta;
  filters: ReportFilterState;
  onFilterChange: (updated: Partial<ReportFilterState>) => void;
  onFilterReset: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

interface ReportApiResponse {
  success: boolean;
  canExport: boolean;
  totalCount: number;
  summary: { label: string; value: string | number; numeric?: boolean }[];
  chartSeries: { name: string; value: number }[];
  columns: { key: string; label: string; align?: 'left' | 'right' }[];
  rows: Record<string, any>[];
}

export const DynamicApiReport: React.FC<DynamicApiReportProps> = ({
  reportId,
  meta,
  filters,
  onFilterChange,
  onFilterReset,
  showToast
}) => {
  const [data, setData] = useState<ReportApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getReportData(reportId, filters);
      if (!res?.success) {
        throw new Error(res?.message || 'Unable to load report data.');
      }
      setData(res as ReportApiResponse);
    } catch (err: any) {
      setError(err?.message || 'Failed to retrieve report from the server.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [reportId, filters.fromDate, filters.toDate, filters.name, filters.status]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReport();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadReport]);

  const handleExportCsv = async () => {
    if (!data?.canExport) {
      showToast('Data export requires the Enterprise plan and export permission.', 'warning');
      return;
    }
    setExporting(true);
    try {
      const { filename, blob } = await apiClient.downloadReportCsv(reportId, filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`${meta.label} exported as CSV.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'CSV export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const hasFilters = Boolean(
    filters.fromDate ||
    filters.toDate ||
    filters.name.trim() ||
    (filters.status && filters.status !== 'ALL')
  );

  const hideDates = reportId === 'live_tracking' || reportId === 'analytics';

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{meta.label}</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {loading ? 'Loading records…' : `${data?.totalCount ?? 0} records`}
              {hasFilters ? ' · Filtered' : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={onFilterReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadReport()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            {data?.canExport && (
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? 'Exporting…' : 'Export CSV'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {!hideDates && (
            <>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">From Date</label>
                <input
                  type="date"
                  value={filters.fromDate}
                  onChange={(e) => onFilterChange({ fromDate: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">To Date</label>
                <input
                  type="date"
                  value={filters.toDate}
                  onChange={(e) => onFilterChange({ toDate: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                />
              </div>
            </>
          )}

          <div className={hideDates ? 'lg:col-span-8' : 'lg:col-span-5'}>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              {meta.nameFilterLabel}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filters.name}
                onChange={(e) => onFilterChange({ name: e.target.value })}
                placeholder={meta.nameFilterPlaceholder}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
              />
            </div>
          </div>

          <div className={hideDates ? 'lg:col-span-4' : 'lg:col-span-3'}>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Status</label>
            <select
              value={filters.status || 'ALL'}
              onChange={(e) => onFilterChange({ status: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white cursor-pointer"
            >
              {meta.statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Loading / Error / Content */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 animate-pulse">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 bg-slate-100 rounded-lg" />
            ))}
          </div>
          <div className="h-52 bg-slate-100 rounded-lg" />
        </div>
      ) : error ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <AlertCircle className="w-7 h-7 text-red-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900">Report Unavailable</p>
          <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={() => void loadReport()}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : data ? (
        <>
          {/* Summary KPI Row */}
          {data.summary.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {data.summary.map((item) => (
                <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">{item.label}</p>
                  <p className={`text-xl font-semibold text-slate-900 mt-1.5 ${item.numeric ? 'tabular-nums' : ''}`}>
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Chart */}
          {data.chartSeries.some((pt) => pt.value > 0) && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-4">
                Distribution Overview
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.chartSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="value" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Data Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {data.rows.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">No matching records found</p>
                <p className="text-xs text-slate-500 mt-1">
                  Try clearing filters or adding records in the corresponding ERP module.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {data.columns.map((col) => (
                        <th
                          key={col.key}
                          className={`px-4 py-3 text-[11px] font-semibold text-slate-600 uppercase tracking-wider whitespace-nowrap ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((row, idx) => (
                      <tr key={row.id || idx} className="hover:bg-slate-50/70 transition-colors">
                        {data.columns.map((col) => (
                          <td
                            key={col.key}
                            className={`px-4 py-3 text-xs text-slate-700 whitespace-nowrap ${
                              col.align === 'right' ? 'text-right tabular-nums font-medium text-slate-900' : ''
                            }`}
                          >
                            {row[col.key] ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
};
