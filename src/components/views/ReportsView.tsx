import React, { useState, useMemo, useEffect } from 'react';
import { BarChart3, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { storageService } from '../../services/storage';
import { apiClient } from '../../services/apiClient';
import { useModuleData } from '../../hooks/useModuleData';
import { AccountingWorkspace } from '../../types/solar';
import { ReportCategory, REPORT_CATEGORIES, ReportFilterState } from '../../types/reports';
import {
  REPORT_GROUP_ORDER,
  canExportReportsForContext,
  getAuthorizedReports,
  getReportDefinition
} from '../../../shared/reportCatalog';

import { SalesReport } from '../reports/SalesReport';
import { PurchaseReport } from '../reports/PurchaseReport';
import { ProductStockReport } from '../reports/ProductStockReport';
import { CustomerLedgerReport } from '../reports/CustomerLedgerReport';
import { VendorLedgerReport } from '../reports/VendorLedgerReport';
import { IncomeSummaryReport } from '../reports/IncomeSummaryReport';
import { ExpenseSummaryReport } from '../reports/ExpenseSummaryReport';
import { PayrollReport } from '../reports/PayrollReport';
import { MonthlyAttendanceReport } from '../reports/MonthlyAttendanceReport';
import { LeadsReport } from '../reports/LeadsReport';
import { ProjectReport } from '../reports/ProjectReport';
import { DynamicApiReport } from '../reports/DynamicApiReport';

export const ReportsView: React.FC = () => {
  const { showToast, refreshTrigger, activeReportCategory, setActiveReportCategory } = useApp();
  const {
    currentRole,
    isAdmin,
    isCustomer,
    hasPermission,
    hasPlanSubmenuAccess,
    tenantSubscription
  } = useAuth();

  const enabledModules = tenantSubscription?.limits?.enabledModules || [];
  const planName = tenantSubscription?.planName || 'Subscription';

  const authorizedDefs = useMemo(
    () =>
      getAuthorizedReports({
        enabledModules,
        planCode: tenantSubscription?.planCode,
        role: currentRole,
        isAdmin,
        isCustomer,
        hasPermission
      }).filter((r) => hasPlanSubmenuAccess(`reports.${r.id}`)),
    [enabledModules.join(','), tenantSubscription?.planCode, tenantSubscription?.limits?.enabledMenuPermissions?.join(','), currentRole, isAdmin, isCustomer, hasPermission]
  );

  const canExport = useMemo(
    () =>
      canExportReportsForContext({
        enabledModules,
        isAdmin,
        hasPermission
      }) && hasPlanSubmenuAccess('data_export.reports_csv'),
    [enabledModules.join(','), tenantSubscription?.limits?.enabledMenuPermissions?.join(','), isAdmin, hasPermission]
  );

  const allowedCategories = useMemo(
    () => REPORT_CATEGORIES.filter((cat) => authorizedDefs.some((d) => d.id === cat.id)),
    [authorizedDefs]
  );

  const effectiveCategory: ReportCategory | null =
    allowedCategories.find((c) => c.id === activeReportCategory)?.id ||
    allowedCategories[0]?.id ||
    null;

  const activeDef = effectiveCategory ? getReportDefinition(effectiveCategory) : undefined;

  useEffect(() => {
    if (effectiveCategory && effectiveCategory !== activeReportCategory) {
      setActiveReportCategory(effectiveCategory);
    }
  }, [effectiveCategory, activeReportCategory, setActiveReportCategory]);

  const [filters, setFilters] = useState<ReportFilterState>({
    fromDate: '',
    toDate: '',
    name: '',
    status: 'ALL'
  });

  const handleFilterChange = (updated: Partial<ReportFilterState>) => {
    setFilters((prev) => ({ ...prev, ...updated }));
  };

  const handleFilterReset = () => {
    setFilters({
      fromDate: '',
      toDate: '',
      name: '',
      status: 'ALL'
    });
    showToast('Filters reset to default', 'info');
  };

  const handleSelectCategory = (cat: ReportCategory) => {
    setActiveReportCategory(cat);
    setFilters((prev) => ({ ...prev, status: 'ALL' }));
  };

  // Strictly load ONLY collections required by the active entitled legacy report component
  const reportCollections = useMemo(() => {
    if (!activeDef || activeDef.dataSource !== 'LEGACY_COMPONENT') return [];
    return activeDef.requiredCollections;
  }, [activeDef?.id, activeDef?.dataSource]);

  const { revision } = useModuleData(reportCollections);
  const [localSyncCounter, setLocalSyncCounter] = useState(0);
  const [accountingData, setAccountingData] = useState<Pick<AccountingWorkspace, 'vendorBills' | 'vendorPayments'>>({
    vendorBills: [],
    vendorPayments: []
  });

  useEffect(() => {
    if (!activeDef || activeDef.dataSource !== 'LEGACY_COMPONENT') return;
    const handleStorageUpdate = () => setLocalSyncCounter((c) => c + 1);
    window.addEventListener('solarpulse_storage_updated', handleStorageUpdate);
    return () => window.removeEventListener('solarpulse_storage_updated', handleStorageUpdate);
  }, [activeDef?.id, activeDef?.dataSource]);

  useEffect(() => {
    if (effectiveCategory !== 'vendor_ledger' || !enabledModules.includes('finance')) return;
    let cancelled = false;
    apiClient
      .getAccountingWorkspace()
      .then((ws) => {
        if (cancelled || !ws) return;
        setAccountingData({
          vendorBills: Array.isArray(ws.vendorBills) ? ws.vendorBills : [],
          vendorPayments: Array.isArray(ws.vendorPayments) ? ws.vendorPayments : []
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [effectiveCategory, enabledModules.join(',')]);

  const needs = (col: string) => reportCollections.includes(col);

  const salesInvoices = useMemo(
    () => (needs('sales_invoices') ? storageService.getSalesInvoices() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const purchaseOrders = useMemo(
    () => (needs('purchase_orders') ? storageService.getPurchaseOrders() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const products = useMemo(
    () => (needs('products') ? storageService.getProducts() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const customers = useMemo(
    () => (needs('customers') ? storageService.getCustomers() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const vendors = useMemo(
    () => (needs('vendors') ? storageService.getVendors() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const payments = useMemo(
    () => (needs('payments') ? storageService.getPayments() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const expenses = useMemo(
    () => (needs('expenses') ? storageService.getExpenses() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const payslips = useMemo(
    () => (needs('payslips') ? storageService.getPayslips() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const attendance = useMemo(
    () => (needs('attendance') ? storageService.getAttendance() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const employees = useMemo(
    () => (needs('employees') ? storageService.getEmployees() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const leads = useMemo(
    () => (needs('leads') ? storageService.getLeads() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const projects = useMemo(
    () => (needs('projects') ? storageService.getProjects() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const salesReturns = useMemo(
    () => (needs('sales_returns') ? storageService.getSalesReturns() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const purchaseReturns = useMemo(
    () => (needs('purchase_returns') ? storageService.getPurchaseReturns() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );
  const vendorSalesInvoices = useMemo(
    () => (needs('vendor_sales_invoices') ? storageService.getVendorSalesInvoices() : []),
    [refreshTrigger, localSyncCounter, revision, effectiveCategory]
  );

  const currentMeta = allowedCategories.find((c) => c.id === effectiveCategory) || null;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="border-b border-slate-200 pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Reports · {planName} Plan · {currentRole} · {allowedCategories.length} available
            {canExport ? ' · CSV export enabled' : ' · Export requires Enterprise'}
          </p>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight mt-1">
            {currentMeta ? currentMeta.label : 'Reporting Center'}
          </h1>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            {currentMeta
              ? currentMeta.description
              : 'Access operational and analytical reports included in your active subscription and role permissions.'}
          </p>
        </div>
      </div>

      {allowedCategories.length === 0 || !effectiveCategory || !currentMeta || !activeDef ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
            {tenantSubscription ? (
              <Lock className="w-5 h-5 text-slate-400" />
            ) : (
              <BarChart3 className="w-5 h-5 text-slate-400" />
            )}
          </div>
          <h3 className="text-sm font-semibold text-slate-900">No Reports Available</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Your active subscription plan and role permissions do not currently grant access to any report categories. Contact your workspace administrator to review entitlements.
          </p>
        </div>
      ) : (
        <>
          {/* Grouped Authorized Report Navigation */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 overflow-x-auto">
            <div className="flex items-center gap-4 min-w-max">
              {REPORT_GROUP_ORDER.map((group) => {
                const groupItems = allowedCategories.filter((c) => c.group === group);
                if (groupItems.length === 0) return null;
                return (
                  <div key={group} className="flex items-center gap-1 pr-4 border-r border-slate-100 last:border-r-0 last:pr-0">
                    <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider mr-1.5 whitespace-nowrap">
                      {group}
                    </span>
                    {groupItems.map((cat) => {
                      const isActive = effectiveCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectCategory(cat.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {cat.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Report Body */}
          <div>
            {activeDef.dataSource === 'API' && (
              <DynamicApiReport
                reportId={effectiveCategory}
                meta={currentMeta}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'sales' && (
              <SalesReport
                invoices={salesInvoices}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'purchase' && (
              <PurchaseReport
                orders={purchaseOrders}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'product_stock' && (
              <ProductStockReport
                products={products}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'customer_ledger' && (
              <CustomerLedgerReport
                customers={customers}
                invoices={salesInvoices}
                payments={payments}
                salesReturns={salesReturns}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'vendor_ledger' && (
              <VendorLedgerReport
                vendors={vendors}
                purchaseOrders={purchaseOrders}
                vendorBills={accountingData.vendorBills}
                vendorPayments={accountingData.vendorPayments}
                purchaseReturns={purchaseReturns}
                vendorSalesInvoices={vendorSalesInvoices}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'income_summary' && (
              <IncomeSummaryReport
                payments={payments}
                customers={customers}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'expense_summary' && (
              <ExpenseSummaryReport
                expenses={expenses}
                projects={projects}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'payroll' && (
              <PayrollReport
                payslips={payslips}
                employees={employees}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'monthly_attendance' && (
              <MonthlyAttendanceReport
                attendance={attendance}
                employees={employees}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'leads' && (
              <LeadsReport
                leads={leads}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}

            {effectiveCategory === 'projects' && (
              <ProjectReport
                projects={projects}
                customers={customers}
                filters={filters}
                onFilterChange={handleFilterChange}
                onFilterReset={handleFilterReset}
                meta={currentMeta}
                showToast={showToast}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};
