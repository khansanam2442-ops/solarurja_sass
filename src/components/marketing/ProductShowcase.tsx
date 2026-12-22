import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FolderKanban,
  Laptop,
  MapPin,
  PackageCheck,
  Smartphone,
  Tablet,
  Users
} from 'lucide-react';
import { PLATFORM_BRAND_NAME, PLATFORM_ICON_URL } from '../../utils/platformBranding';

/**
 * Shared chrome bar for crisp illustrative ERP desktop mockups.
 * All figures shown inside these device previews are clearly labeled as illustrative layout examples.
 */
const PreviewBarChart: React.FC = () => {
  const months = [
    { label: 'M1', a: 42, b: 28 },
    { label: 'M2', a: 58, b: 36 },
    { label: 'M3', a: 52, b: 31 },
    { label: 'M4', a: 74, b: 44 },
    { label: 'M5', a: 86, b: 48 },
    { label: 'M6', a: 94, b: 53 }
  ];
  return (
    <div className="flex items-end justify-between gap-2 h-24 pt-2 px-1">
      {months.map((m) => (
        <div key={m.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
          <div className="w-full flex items-end justify-center gap-[3px] h-full">
            <div
              className="w-2.5 sm:w-3 rounded-t-sm bg-emerald-500/90"
              style={{ height: `${m.a}%` }}
            />
            <div
              className="w-2.5 sm:w-3 rounded-t-sm bg-orange-400/90"
              style={{ height: `${m.b}%` }}
            />
          </div>
          <span className="text-[9px] text-slate-400 font-medium">{m.label}</span>
        </div>
      ))}
    </div>
  );
};

const DesktopDashboardScreen: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="bg-[#F8FAFC] text-slate-900 flex h-full w-full overflow-hidden">
    {/* Mini Sidebar */}
    <div className={`${compact ? 'w-12' : 'w-32 sm:w-36'} bg-white border-r border-slate-200/80 p-2.5 shrink-0 flex flex-col gap-1.5`}>
      <div className="flex items-center gap-1.5 px-1.5 py-1 mb-1">
        <img
          src={PLATFORM_ICON_URL}
          alt={PLATFORM_BRAND_NAME}
          className="h-5 w-5 object-contain shrink-0"
        />
        {!compact && (
          <span className="text-[10px] font-extrabold text-[#0C1931] truncate">SOLAR URJA</span>
        )}
      </div>
      {[
        { label: 'Dashboard', active: true, color: 'bg-orange-50 text-orange-700' },
        { label: 'CRM Leads', active: false, color: 'text-slate-500' },
        { label: 'Projects', active: false, color: 'text-slate-500' },
        { label: 'Site Survey', active: false, color: 'text-slate-500' },
        { label: 'Inventory', active: false, color: 'text-slate-500' },
        { label: 'Finance', active: false, color: 'text-slate-500' },
        { label: 'HRMS & GPS', active: false, color: 'text-slate-500' }
      ].map((item) => (
        <div
          key={item.label}
          className={`flex items-center gap-1.5 px-1.5 py-1 rounded text-[9px] font-medium ${item.color}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${item.active ? 'bg-orange-500' : 'bg-slate-300'}`} />
          {!compact && <span className="truncate">{item.label}</span>}
        </div>
      ))}
    </div>

    {/* Main Panel */}
    <div className="flex-1 p-3 sm:p-4 flex flex-col gap-2.5 min-w-0">
      {/* Banner */}
      <div className="rounded-lg bg-gradient-to-r from-[#0C1931] via-[#152645] to-[#12766F] px-3 py-2 text-white flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] sm:text-[11px] font-bold truncate">Operations Overview</div>
          <div className="text-[8px] sm:text-[9px] text-slate-200 truncate">
            CRM · EPC Projects · Inventory · Finance · Service
          </div>
        </div>
        <span className="text-[8px] font-semibold bg-[#F8A41F]/25 text-[#F8A41F] px-2 py-0.5 rounded whitespace-nowrap shrink-0">
          Sample Layout
        </span>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'CRM Leads', value: '—', tint: 'border-orange-200/80 bg-orange-50/50', bar: 'bg-orange-500' },
          { label: 'Projects', value: '—', tint: 'border-sky-200/80 bg-sky-50/50', bar: 'bg-sky-500' },
          { label: 'Collections', value: '—', tint: 'border-emerald-200/80 bg-emerald-50/50', bar: 'bg-emerald-500' },
          { label: 'Attendance', value: '—', tint: 'border-violet-200/80 bg-violet-50/50', bar: 'bg-violet-500' }
        ].map((kpi) => (
          <div key={kpi.label} className={`rounded-lg border p-2 ${kpi.tint}`}>
            <div className={`h-1 w-6 rounded-full mb-1.5 ${kpi.bar}`} />
            <div className="text-[8px] text-slate-600 font-medium truncate">{kpi.label}</div>
            <div className="text-[11px] font-bold text-slate-900 tabular-nums mt-0.5">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Charts & Pipeline */}
      <div className="grid grid-cols-12 gap-2 flex-1 min-h-0">
        <div className="col-span-7 rounded-lg bg-white border border-slate-200/80 p-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] font-bold text-slate-800">Collections vs Expenses</span>
            <span className="flex items-center gap-2 text-[8px] text-slate-500">
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />In</span>
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-orange-400" />Out</span>
            </span>
          </div>
          <PreviewBarChart />
        </div>
        <div className="col-span-5 rounded-lg bg-white border border-slate-200/80 p-2.5 flex flex-col gap-1.5">
          <div className="text-[9px] font-bold text-slate-800">EPC Stage Progress</div>
          {[
            { label: 'Site Survey', pct: 84, color: 'bg-sky-500' },
            { label: 'Proposal Sent', pct: 66, color: 'bg-amber-500' },
            { label: 'Installation', pct: 52, color: 'bg-orange-500' },
            { label: 'Net Metering', pct: 38, color: 'bg-emerald-500' }
          ].map((row) => (
            <div key={row.label} className="space-y-0.5">
              <div className="flex justify-between text-[8px] text-slate-600">
                <span className="truncate">{row.label}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className={`h-full rounded-full ${row.color}`} style={{ width: `${row.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

/**
 * Hero multi-device visual: Desktop + Tablet + Mobile rendered cleanly with real HTML/CSS/SVG
 * so every label is razor-sharp at all DPRs with zero AI text distortion.
 */
export const HeroDeviceComposition: React.FC = () => {
  return (
    <div className="relative w-full pt-2 pb-6 sm:pb-10" aria-label="Illustrative Solar Urja ERP dashboard shown across desktop, tablet, and mobile devices">
      {/* Subtle soft backdrop wash */}
      <div className="absolute -inset-x-4 top-6 bottom-2 rounded-3xl bg-gradient-to-br from-orange-100/50 via-amber-50/40 to-sky-100/40 blur-2xl pointer-events-none" />

      {/* Desktop Monitor Frame */}
      <div className="relative mx-auto max-w-[640px] rounded-2xl border border-slate-300/80 bg-slate-900 p-2 sm:p-2.5 shadow-[0_24px_60px_rgba(15,23,42,0.16)]">
        <div className="flex items-center justify-between px-2 pb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-600" />
            <span className="h-2 w-2 rounded-full bg-slate-600" />
            <span className="h-2 w-2 rounded-full bg-slate-600" />
          </div>
          <div className="text-[9px] font-medium text-slate-400 tracking-wide truncate max-w-[200px]">
            your-company.solarurja
          </div>
          <span className="text-[8px] text-slate-500">ERP</span>
        </div>
        <div className="rounded-lg overflow-hidden aspect-[16/10] bg-white">
          <DesktopDashboardScreen />
        </div>
      </div>

      {/* Tablet Frame — Left Overlap */}
      <div className="hidden sm:block absolute -left-2 lg:-left-6 bottom-1 w-[195px] md:w-[215px] rounded-xl border border-slate-300 bg-slate-900 p-1.5 shadow-[0_18px_40px_rgba(15,23,42,0.2)]">
        <div className="rounded-lg bg-white overflow-hidden aspect-[4/3] p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-bold text-slate-900">Site Survey</span>
            <span className="text-[8px] font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded">Tablet</span>
          </div>
          <div className="space-y-1.5">
            {['Roof Measurements', 'Shading Analysis', 'Inverter Location', 'Earthing Check'].map((item, idx) => (
              <div key={item} className="flex items-center gap-1.5 text-[8px] text-slate-700 bg-slate-50 rounded px-2 py-1">
                <CheckCircle2 className={`w-2.5 h-2.5 shrink-0 ${idx < 3 ? 'text-emerald-600' : 'text-slate-300'}`} />
                <span className="truncate">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Phone Frame — Right Overlap */}
      <div className="hidden sm:block absolute -right-1 lg:-right-5 bottom-0 w-[132px] md:w-[144px] rounded-[18px] border-2 border-slate-800 bg-slate-900 p-1.5 shadow-[0_20px_44px_rgba(15,23,42,0.24)]">
        <div className="mx-auto mb-1 h-1 w-8 rounded-full bg-slate-700" />
        <div className="rounded-[12px] bg-white overflow-hidden aspect-[9/16] p-2 flex flex-col gap-2">
          <div className="rounded-md bg-orange-600 text-white p-1.5">
            <div className="text-[8px] font-bold">Field App</div>
            <div className="text-[7px] text-orange-100">GPS Attendance</div>
          </div>
          <div className="rounded-md bg-emerald-50 border border-emerald-200/80 p-1.5 flex items-center gap-1">
            <MapPin className="w-2.5 h-2.5 text-emerald-700 shrink-0" />
            <span className="text-[7px] font-semibold text-emerald-800 truncate">Check-In Ready</span>
          </div>
          <div className="space-y-1.5 flex-1">
            {['Assigned Tasks', 'Lead Follow-ups', 'Service Tickets'].map((row) => (
              <div key={row} className="rounded border border-slate-200/80 px-1.5 py-1.5 bg-slate-50/70">
                <div className="text-[7px] font-semibold text-slate-800 truncate">{row}</div>
                <div className="h-1 w-10 bg-orange-200 rounded-full mt-1" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-500 mt-4 sm:mt-8">
        Illustrative UI preview — layout demonstration only, not live customer data.
      </p>
    </div>
  );
};

interface ShowcaseTab {
  id: string;
  label: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  highlights: string[];
  render: () => React.ReactNode;
}

const SHOWCASE_TABS: ShowcaseTab[] = [
  {
    id: 'desktop',
    label: 'Desktop Dashboard',
    icon: <Laptop className="w-4 h-4" />,
    title: 'Executive ERP Command Center',
    description:
      'Review leads, active EPC installations, collections versus expenses, attendance summaries, and alerts in one cohesive desktop workspace built for decision-makers.',
    highlights: [
      'Module-aware cards synchronized with active plan entitlements',
      'Clean visual breakdowns for collections, expenses, and stage progress',
      'Role-scoped visibility so teams only view authorized operational data'
    ],
    render: () => (
      <div className="rounded-2xl border border-slate-300/80 bg-slate-900 p-2 sm:p-3 shadow-xl max-w-4xl mx-auto">
        <div className="flex items-center justify-between px-2 pb-2">
          <div className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
          </div>
          <span className="text-[11px] text-slate-400">Desktop View · Dashboard Overview</span>
          <span className="text-[10px] text-slate-500">1440px</span>
        </div>
        <div className="rounded-lg overflow-hidden aspect-[16/10] bg-white">
          <DesktopDashboardScreen />
        </div>
      </div>
    )
  },
  {
    id: 'tablet',
    label: 'Tablet View',
    icon: <Tablet className="w-4 h-4" />,
    title: 'On-Site Tablet Workflows',
    description:
      'Field engineers and project supervisors can run site surveys, capture inspection checklists, and coordinate installation milestones directly from a tablet.',
    highlights: [
      'Touch-friendly layouts designed for rooftop and warehouse reviews',
      'Structured site survey milestones aligned with EPC execution stages',
      'Immediate sync back to office estimators and project managers'
    ],
    render: () => (
      <div className="rounded-[24px] border-[6px] border-slate-900 bg-slate-900 shadow-xl max-w-2xl mx-auto overflow-hidden">
        <div className="bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h4 className="text-base font-bold text-slate-900">Site Survey &amp; Inspection Console</h4>
              <p className="text-xs text-slate-500">Tablet Layout · Sample Checklist Structure</p>
            </div>
            <ClipboardCheck className="w-5 h-5 text-sky-700" />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {[
              { group: 'Roof & Structure', items: ['Roof type & tilt angle', 'Usable shadow-free area', 'Mounting rail clearance'] },
              { group: 'Electrical Readiness', items: ['Sanctioned load check', 'Inverter wall placement', 'AC/DC earthing routing'] },
              { group: 'Grid & Metering', items: ['Meter board photos', 'DISCOM feeder notes', 'Net metering documents'] },
              { group: 'Sign-off Notes', items: ['Site supervisor remarks', 'Material estimate notes', 'Survey status update'] }
            ].map((block) => (
              <div key={block.group} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800">{block.group}</div>
                {block.items.map((item) => (
                  <div key={item} className="flex items-center gap-2 text-xs text-slate-600">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'mobile',
    label: 'Mobile App View',
    icon: <Smartphone className="w-4 h-4" />,
    title: 'Responsive Mobile Experience',
    description:
      'Keep sales reps, installation technicians, and service teams connected on smartphones with clean mobile navigation, lead updates, and GPS attendance support.',
    highlights: [
      'Responsive web interface accessible on Android and iOS browsers',
      'Quick access to assigned leads, projects, service tickets, and check-ins',
      'No bloated downloads required for day-to-day field staff'
    ],
    render: () => (
      <div className="flex justify-center">
        <div className="w-[290px] rounded-[34px] border-[8px] border-slate-900 bg-slate-900 shadow-2xl overflow-hidden">
          <div className="mx-auto my-1.5 h-1.5 w-16 rounded-full bg-slate-700" />
          <div className="bg-[#FAF9F6] p-4 space-y-3 min-h-[420px]">
            <div className="rounded-xl bg-gradient-to-r from-orange-700 to-amber-600 p-3.5 text-white">
              <div className="text-xs font-bold">Solar Urja Mobile</div>
              <div className="text-[11px] text-orange-100 mt-0.5">Field Operations Workspace</div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Today Follow-ups', icon: <Users className="w-3.5 h-3.5 text-orange-700" /> },
                { label: 'Site Surveys', icon: <ClipboardCheck className="w-3.5 h-3.5 text-sky-700" /> },
                { label: 'GPS Check-In', icon: <MapPin className="w-3.5 h-3.5 text-emerald-700" /> },
                { label: 'AMC Tickets', icon: <PackageCheck className="w-3.5 h-3.5 text-violet-700" /> }
              ].map((tile) => (
                <div key={tile.label} className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
                  {tile.icon}
                  <div className="text-[11px] font-semibold text-slate-800">{tile.label}</div>
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-900">Quick Actions</div>
              {['Update lead status', 'View assigned project tasks', 'Submit field attendance log'].map((action) => (
                <div key={action} className="flex items-center justify-between text-xs text-slate-600 py-1 border-b border-slate-100 last:border-0">
                  <span>{action}</span>
                  <span className="text-orange-700 font-semibold">→</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'crm',
    label: 'CRM & Leads',
    icon: <Users className="w-4 h-4" />,
    title: 'Solar CRM & Lead Pipeline',
    description:
      'Organize residential and commercial enquiries from first contact to quotation approval without losing track of follow-ups, call notes, or assigned executives.',
    highlights: [
      'Stage-based lead tracking from New Enquiry to Won / Converted',
      'Direct handover from qualified lead to customer record & quotation',
      'Clear ownership and activity notes for sales accountability'
    ],
    render: () => (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-lg p-5 sm:p-6 max-w-4xl mx-auto">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200">
          <div>
            <h4 className="text-base font-bold text-slate-900">CRM Pipeline Board Structure</h4>
            <p className="text-xs text-slate-500">Illustrative workflow stages — sample layout</p>
          </div>
          <span className="text-xs font-medium text-orange-700">Lead → Quotation → Project</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { stage: 'New Enquiry', bar: 'bg-slate-400', cards: ['Residential enquiry', 'Commercial roof enquiry'] },
            { stage: 'Survey Scheduled', bar: 'bg-sky-500', cards: ['Rooftop load check', 'Site visit assigned'] },
            { stage: 'Quotation Sent', bar: 'bg-amber-500', cards: ['On-grid proposal', 'BOM revision review'] },
            { stage: 'Order Confirmed', bar: 'bg-emerald-600', cards: ['Customer approved', 'Handover to EPC'] }
          ].map((col) => (
            <div key={col.stage} className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${col.bar}`} />
                <span className="text-xs font-bold text-slate-800">{col.stage}</span>
              </div>
              {col.cards.map((card) => (
                <div key={card} className="rounded-lg bg-white border border-slate-200/80 p-2.5 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-800">{card}</div>
                  <div className="h-1.5 w-3/4 rounded bg-slate-100" />
                  <div className="h-1.5 w-1/2 rounded bg-orange-100" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  },
  {
    id: 'projects',
    label: 'Project Tracking',
    icon: <FolderKanban className="w-4 h-4" />,
    title: 'EPC Project & Milestone Tracking',
    description:
      'Coordinate design approvals, material dispatch, rooftop mounting, electrical commissioning, and net-metering handovers inside a single structured timeline.',
    highlights: [
      'Stage-wise installation workflow visibility for managers and teams',
      'Linked customer records, survey checklists, and service handovers',
      'Optional customer portal access on Growth plans and above'
    ],
    render: () => (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-lg p-5 sm:p-6 max-w-4xl mx-auto space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div>
            <h4 className="text-base font-bold text-slate-900">Solar EPC Delivery Timeline</h4>
            <p className="text-xs text-slate-500">Illustrative milestone progression</p>
          </div>
          <BarChart3 className="w-5 h-5 text-sky-700" />
        </div>
        <div className="space-y-3">
          {[
            { stage: '1. Engineering & Design', note: 'BOM mapping & proposal sign-off', width: '92%', color: 'bg-sky-600' },
            { stage: '2. Material Procurement & Dispatch', note: 'Modules, inverter & BOS allocation', width: '76%', color: 'bg-amber-500' },
            { stage: '3. Structure & DC/AC Installation', note: 'Site team task tracking', width: '58%', color: 'bg-orange-600' },
            { stage: '4. Testing, Net Metering & Handover', note: 'Commissioning records & AMC setup', width: '36%', color: 'bg-emerald-600' }
          ].map((row) => (
            <div key={row.stage} className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{row.stage}</span>
                <span className="text-xs text-slate-500">{row.note}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-200/70 overflow-hidden">
                <div className={`h-full rounded-full ${row.color}`} style={{ width: row.width }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  },
  {
    id: 'inventory-finance',
    label: 'Inventory & Finance',
    icon: <FileSpreadsheet className="w-4 h-4" />,
    title: 'Inventory, Purchases & Finance Control',
    description:
      'Keep solar panels, inverters, structures, purchase orders, GST invoices, payment collections, and expenses connected accurately across your business.',
    highlights: [
      'Stock movement visibility across purchase, allocation, and billing',
      'Payment receipt tracking, expenses, and accounting ledgers',
      'Included starting on Growth plans and expanded on Professional & Enterprise'
    ],
    render: () => (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-lg p-5 sm:p-6 max-w-4xl mx-auto">
        <div className="grid md:grid-cols-12 gap-5">
          <div className="md:col-span-7 rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Collections vs Expenses Structure</h4>
              <span className="text-[11px] text-slate-500">Monthly bars</span>
            </div>
            <PreviewBarChart />
            <div className="flex items-center gap-4 text-xs text-slate-600 pt-1">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Customer Receipts</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-orange-400" />Project Expenses</span>
            </div>
          </div>
          <div className="md:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900">Inventory &amp; Purchase Categories</h4>
            {['Solar PV Modules', 'String & Hybrid Inverters', 'Mounting Structures', 'ACDB / DCDB & Cables', 'Net Metering Kits'].map((cat) => (
              <div key={cat} className="flex items-center justify-between rounded-lg bg-white border border-slate-200/80 px-3 py-2 text-xs">
                <span className="font-medium text-slate-800">{cat}</span>
                <span className="text-slate-400">Tracked</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'hrms',
    label: 'HRMS & Attendance',
    icon: <MapPin className="w-4 h-4" />,
    title: 'HRMS, Payroll & GPS Attendance',
    description:
      'Support field engineers and office staff with structured employee profiles, salary records, attendance logs, and live GPS tracking on Professional & Enterprise plans.',
    highlights: [
      'Employee records, joining dates, documents, and monthly salary tracking',
      'GPS-enabled attendance check-ins and live field visibility',
      'Role-based access controls protecting sensitive HR and payroll data'
    ],
    render: () => (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-lg p-5 sm:p-6 max-w-4xl mx-auto">
        <div className="grid sm:grid-cols-3 gap-4">
          {[
            { title: 'Employee Directory', desc: 'Profiles, roles, joining records, and documents stored securely under HR permissions.', accent: 'text-orange-700 bg-orange-50' },
            { title: 'GPS Attendance & Tracking', desc: 'Field check-in logs and live staff visibility for installation and survey teams.', accent: 'text-emerald-700 bg-emerald-50' },
            { title: 'Monthly Payroll Support', desc: 'Salary records and attendance summaries restricted to authorized HR & finance roles.', accent: 'text-sky-700 bg-sky-50' }
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/40">
              <div className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${item.accent}`}>
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
              <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    )
  }
];

export const ProductShowcase: React.FC = () => {
  const [activeId, setActiveId] = useState<string>(SHOWCASE_TABS[0].id);
  const current = SHOWCASE_TABS.find((t) => t.id === activeId) || SHOWCASE_TABS[0];

  return (
    <div className="space-y-8">
      {/* Tab Selector */}
      <div
        className="flex flex-wrap items-center justify-center gap-2"
        role="tablist"
        aria-label="Solar Urja ERP product preview views"
      >
        {SHOWCASE_TABS.map((tab) => {
          const isActive = tab.id === current.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveId(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-950'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Preview Stage */}
      <div className="rounded-3xl bg-[#F5F3EE] border border-slate-200/80 p-5 sm:p-8 lg:p-10 space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {current.title}
          </h3>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            {current.description}
          </p>
        </div>

        <div>{current.render()}</div>

        <div className="grid sm:grid-cols-3 gap-3 max-w-4xl mx-auto pt-2">
          {current.highlights.map((h) => (
            <div key={h} className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-700">
              <CheckCircle2 className="w-4 h-4 text-orange-700 shrink-0 mt-0.5" />
              <span>{h}</span>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-slate-500">
          Illustrative interface preview — layout structure shown without fabricated customer statistics.
        </p>
      </div>
    </div>
  );
};
