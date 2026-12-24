import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  FileText,
  FolderKanban,
  Headphones,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  Minus,
  Package,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  Wrench
} from 'lucide-react';
import {
  BRANCH_MANAGEMENT_SUPPORTED,
  FREE_TRIAL_DAYS,
  FREE_TRIAL_PLAN,
  OFFICIAL_PRICING_PLANS,
  OfficialPlanDefinition
} from '../../../shared/pricingCatalog';
import { validateEnquiryInput } from '../../../shared/enquiryValidation';
import aboutSolarImage from '../../assets/images/about_solar_epc_site_1797871054335.jpg';
import { apiClient, PublicEnquiryPayload } from '../../services/apiClient';
import { MarketingHeader } from './MarketingHeader';
import { MarketingFooter } from './MarketingFooter';
import { HeroDeviceComposition, ProductShowcase } from './ProductShowcase';

interface LandingPageProps {
  mainDomain?: string;
  isSaasAuthenticated?: boolean;
  onNavigate?: (path: string) => void;
}

interface ModuleItem {
  title: string;
  category: string;
  description: string;
  icon: React.ReactNode;
  availability: string;
}

const ERP_MODULES: ModuleItem[] = [
  {
    title: 'Dashboard & Business Analytics',
    category: 'Core',
    description:
      'Unified executive overview displaying CRM pipeline, active projects, collections, expenses, and operational alerts.',
    icon: <LayoutDashboard className="w-5 h-5 text-orange-700" />,
    availability: 'All plans'
  },
  {
    title: 'CRM & Lead Management',
    category: 'Sales',
    description:
      'Capture residential and commercial leads, assign sales owners, log follow-ups, and track pipeline conversions.',
    icon: <Users className="w-5 h-5 text-amber-700" />,
    availability: 'All plans'
  },
  {
    title: 'Customer Management',
    category: 'Sales',
    description:
      'Maintain complete customer profiles, contact records, site addresses, linked proposals, projects, and payment history.',
    icon: <UserCheck className="w-5 h-5 text-sky-700" />,
    availability: 'All plans'
  },
  {
    title: 'Quotations & Sales',
    category: 'Sales',
    description:
      'Prepare structured solar proposals, bill-of-material mappings, pricing revisions, and printable quotation PDFs.',
    icon: <FileText className="w-5 h-5 text-orange-700" />,
    availability: 'All plans'
  },
  {
    title: 'Project & EPC Management',
    category: 'Operations',
    description:
      'Track each installation from engineering approval and dispatch through mounting, commissioning, and handover.',
    icon: <FolderKanban className="w-5 h-5 text-sky-700" />,
    availability: 'All plans'
  },
  {
    title: 'Site Survey & Inspections',
    category: 'Field',
    description:
      'Capture roof suitability details, shadow observations, electrical readiness checklists, and pre-install site notes.',
    icon: <ClipboardCheck className="w-5 h-5 text-emerald-700" />,
    availability: 'All plans'
  },
  {
    title: 'Inventory & Purchase Management',
    category: 'Supply Chain',
    description:
      'Manage solar panels, inverters, structures, BOS materials, vendor purchase records, and project stock allocation.',
    icon: <Package className="w-5 h-5 text-amber-700" />,
    availability: 'Growth and above'
  },
  {
    title: 'Finance & Accounting',
    category: 'Finance',
    description:
      'Track customer payment collections, expenses, GST-ready tax invoices, ledgers, and operational cash flow visibility.',
    icon: <Wallet className="w-5 h-5 text-emerald-700" />,
    availability: 'Growth and above'
  },
  {
    title: 'HRMS & Payroll',
    category: 'People',
    description:
      'Store employee profiles, joining dates, documents, attendance summaries, and monthly salary records securely.',
    icon: <Calculator className="w-5 h-5 text-violet-700" />,
    availability: 'Professional and above'
  },
  {
    title: 'GPS Attendance & Live Tracking',
    category: 'Field',
    description:
      'Monitor field staff check-ins and live workforce location visibility to coordinate survey and installation teams.',
    icon: <MapPin className="w-5 h-5 text-rose-700" />,
    availability: 'Professional and above'
  },
  {
    title: 'Service & AMC Management',
    category: 'After-Sales',
    description:
      'Handle post-installation service tickets, technician assignments, and Annual Maintenance Contract workflows.',
    icon: <Wrench className="w-5 h-5 text-orange-700" />,
    availability: 'Basic service all plans · AMC Professional+'
  },
  {
    title: 'Customer Portal',
    category: 'Portal',
    description:
      'Provide customers controlled login access to review their linked solar project status, invoices, and service updates.',
    icon: <Building2 className="w-5 h-5 text-sky-700" />,
    availability: 'Growth and above'
  },
  {
    title: 'Reports & Data Analytics',
    category: 'Insights',
    description:
      'Export operational summaries, track project delivery metrics, and unlock advanced analytics and CSV exports by plan.',
    icon: <BarChart3 className="w-5 h-5 text-emerald-700" />,
    availability: 'Standard all plans · Advanced Pro+'
  },
  {
    title: 'User & Multi-branch Governance',
    category: 'Administration',
    description: BRANCH_MANAGEMENT_SUPPORTED
      ? 'Control user accounts, role-based access permissions, and multi-branch organization structures across eligible plans.'
      : 'Manage user accounts and granular role-based access permissions today. Multi-branch administration is roadmapped where plan quotas apply.',
    icon: <ShieldCheck className="w-5 h-5 text-slate-700" />,
    availability: BRANCH_MANAGEMENT_SUPPORTED
      ? 'Roles all plans · Branches Pro+'
      : 'Roles all plans · Multi-branch roadmapped'
  }
];

const WHY_CHOOSE_ITEMS = [
  {
    title: 'Centralized Solar Operations',
    description:
      'Replace scattered spreadsheets and chat threads with one connected workspace covering sales, projects, inventory, finance, and service.',
    icon: <Layers className="w-5 h-5 text-orange-700" />
  },
  {
    title: 'Real-Time Operational Visibility',
    description:
      'See lead conversion progress, active installations, payment collections, and pending service requests across your organization.',
    icon: <TrendingUp className="w-5 h-5 text-sky-700" />
  },
  {
    title: 'Improved Team Productivity',
    description:
      'Connect office coordinators, estimators, accountants, and field engineers with structured workflows and clear task ownership.',
    icon: <Clock className="w-5 h-5 text-emerald-700" />
  },
  {
    title: 'Role-Based Access Control',
    description:
      'Protect HR, payroll, financial figures, and admin settings with role-scoped permissions enforced directly on the backend.',
    icon: <Lock className="w-5 h-5 text-slate-800" />
  },
  {
    title: 'Subscription Flexibility',
    description:
      'Start with Starter or Growth and move to Professional, Enterprise, or Custom quotations as your project volume and team expand.',
    icon: <CheckCircle2 className="w-5 h-5 text-amber-700" />
  },
  {
    title: 'Scalable Multi-Tenant Architecture',
    description:
      'Every registered solar company receives an isolated ERP workspace with plan-enforced quotas and dedicated subdomain access.',
    icon: <Headphones className="w-5 h-5 text-violet-700" />
  }
];

const FAQ_ITEMS = [
  {
    q: 'How do we register our solar company on Solar Urja ERP?',
    a: 'Click Get Started or Register Now on any subscription plan, enter your organization details and preferred workspace slug, choose your billing cycle (monthly or annual), and proceed through the guided onboarding screen.'
  },
  {
    q: 'What happens after we select a package and pay?',
    a: 'Online payments are processed through Razorpay and verified strictly on our backend server using signed confirmations. After payment verification, your registration moves to Super Administrator review and approval before live ERP workspace access is activated.'
  },
  {
    q: 'Why is administrator approval required before activation?',
    a: 'Manual approval helps ensure valid business onboarding, accurate workspace provisioning, and protection of multi-tenant platform resources. Once approved, your organization receives isolated access through its dedicated workspace URL.'
  },
  {
    q: 'What subscription packages and billing durations are available?',
    a: 'You can start with a separate Free Trial (7 Days, ₹0) subject to Super Admin approval, or subscribe to Starter (₹999/mo or ₹9,999/yr), Growth (₹1,999/mo or ₹19,999/yr), Professional (₹3,999/mo or ₹39,999/yr), and Enterprise (₹7,999/mo or ₹79,999/yr). Paid prices exclude 18% GST. Monthly is selected by default, and annual billing saves two months compared to paying monthly. Custom Enterprise quotations are available via the contact form.'
  },
  {
    q: 'Can we upgrade our plan later as our business grows?',
    a: 'Yes. Organizations can request or move to a higher tier to unlock additional user seats, storage capacity, active project limits, lead quotas, and modules such as Inventory, Finance, HRMS, Live GPS Tracking, AMC, or Customer Portal.'
  },
  {
    q: 'How is our company data kept isolated and secure?',
    a: 'Each organization operates in an isolated tenant context backed by parameterized MySQL queries, deny-by-default authentication checks, hashed passwords, and role-based permissions enforced on the server.'
  },
  {
    q: 'Is multi-branch management currently included?',
    a: 'Plan records reserve branch capacities for Professional (up to 2 branches) and Enterprise (up to 10 branches) where multi-branch functionality exists. Multi-branch administration is currently roadmapped and noted transparently on our plan cards so teams know exactly what is active today.'
  },
  {
    q: 'How do renewals, grace periods, and suspensions work?',
    a: 'Each plan includes a configured grace period (7 days on Starter/Growth, 10 days on Professional, 14 days on Enterprise). Renewing before the grace period ends maintains uninterrupted workspace access; expired accounts past the grace period may be temporarily suspended until renewed.'
  },
  {
    q: 'How can we request a product walkthrough or custom enterprise quote?',
    a: 'Use the Contact & Enquiry form at the bottom of this page and choose Product Demo or Custom Enterprise. Enquiries are saved directly in our database with a confirmation reference code.'
  }
];

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function formatStorage(mb: number): string {
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${mb} MB`;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  mainDomain = 'cloud.klyiatechnology.com',
  isSaasAuthenticated = false,
  onNavigate
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [aboutImgFailed, setAboutImgFailed] = useState(false);

  // Contact form state
  const [formState, setFormState] = useState({
    firstName: '',
    lastName: '',
    organization: '',
    email: '',
    phone: '',
    enquiryType: 'GENERAL' as NonNullable<PublicEnquiryPayload['enquiryType']>,
    interestedPlan: '',
    message: '',
    website: '' // honeypot
  });
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{ referenceCode?: string; message: string } | null>(null);

  const updateEnquiryField = <K extends keyof typeof formState>(field: K, value: (typeof formState)[K]) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError(null);
  };

  useEffect(() => {
    document.title = 'SOLAR URJA ERP — Manage Your Entire Solar EPC Business';
    const hash = window.location.hash.replace(/^#/, '');
    if (hash) {
      const target = document.getElementById(hash);
      if (target) {
        setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    }
  }, []);

  const standardPlans = OFFICIAL_PRICING_PLANS.filter((p) => !p.isCustom);

  const navigateTo = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.location.assign(path);
    }
  };

  const handlePlanRegister = (plan: OfficialPlanDefinition) => {
    navigateTo(`/register?plan=${encodeURIComponent(plan.id)}&billing=${billingCycle}`);
  };

  const handleFreeTrialStart = () => {
    navigateTo(`/register?plan=${encodeURIComponent(FREE_TRIAL_PLAN.id)}&billing=trial`);
  };

  const scrollToContact = (preset?: {
    enquiryType?: NonNullable<PublicEnquiryPayload['enquiryType']>;
    interestedPlan?: string;
  }) => {
    if (preset) {
      setFormState((prev) => ({
        ...prev,
        ...(preset.enquiryType ? { enquiryType: preset.enquiryType } : {}),
        ...(preset.interestedPlan !== undefined ? { interestedPlan: preset.interestedPlan } : {})
      }));
    }
    const el = document.getElementById('contact');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const mapServerFieldErrors = (rawErrors: Record<string, string>): Record<string, string> => {
    const mapped: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawErrors)) {
      if (key === 'name' && !rawErrors.firstName) {
        mapped.firstName = value;
      } else {
        mapped[key] = value;
      }
    }
    return mapped;
  };

  const focusFirstErrorField = (errors: Record<string, string>) => {
    const fieldIdMap: Record<string, string> = {
      firstName: 'enq-first-name',
      lastName: 'enq-last-name',
      name: 'enq-first-name',
      organization: 'enq-org',
      email: 'enq-email',
      phone: 'enq-phone',
      message: 'enq-message'
    };
    const firstKey = Object.keys(errors)[0];
    const targetEl = firstKey && fieldIdMap[firstKey] ? document.getElementById(fieldIdMap[firstKey]) : null;
    if (targetEl && typeof targetEl.focus === 'function') {
      targetEl.focus();
    }
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setSubmitError(null);
    setSubmitSuccess(null);

    const validation = validateEnquiryInput({
      firstName: formState.firstName,
      lastName: formState.lastName,
      organization: formState.organization,
      email: formState.email,
      phone: formState.phone,
      enquiryType: formState.enquiryType,
      interestedPlan: formState.interestedPlan,
      message: formState.message,
      sourcePath: window.location.pathname || '/'
    });

    if ('fieldErrors' in validation) {
      const normalizedErrors = mapServerFieldErrors(validation.fieldErrors);
      setFieldErrors(normalizedErrors);
      setSubmitError('Please fix the highlighted fields before submitting your enquiry.');
      focusFirstErrorField(normalizedErrors);
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await apiClient.submitPublicEnquiry({
        name: validation.data.name,
        firstName: validation.data.firstName || undefined,
        lastName: validation.data.lastName || undefined,
        organization: validation.data.organization,
        email: validation.data.email,
        phone: validation.data.phone,
        enquiryType: validation.data.enquiryType,
        interestedPlan: validation.data.interestedPlan || undefined,
        message: validation.data.message,
        sourcePath: validation.data.sourcePath,
        website: formState.website
      });
      setSubmitSuccess({
        referenceCode: result.referenceCode,
        message: result.message || 'Thank you. Your enquiry has been submitted.'
      });
      setFormState({
        firstName: '',
        lastName: '',
        organization: '',
        email: '',
        phone: '',
        enquiryType: 'GENERAL',
        interestedPlan: '',
        message: '',
        website: ''
      });
    } catch (err: any) {
      if (err?.fieldErrors && typeof err.fieldErrors === 'object') {
        const normalizedErrors = mapServerFieldErrors(err.fieldErrors);
        setFieldErrors(normalizedErrors);
        focusFirstErrorField(normalizedErrors);
      }
      setSubmitError(
        String(
          err?.message ||
            'Unable to submit your enquiry right now. Please check your connection and try again.'
        )
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="solar-landing-ui min-h-screen bg-[#FAF9F6] text-slate-900 flex flex-col">
      {/* A. Navigation */}
      <MarketingHeader
        activePath="/"
        isSaasAuthenticated={isSaasAuthenticated}
        onNavigate={navigateTo}
      />

      <main className="flex-1">
        {/* B. Hero Section */}
        <section
          id="home"
          className="relative overflow-hidden bg-gradient-to-b from-[#FAF9F6] via-[#FFFBF5] to-white border-b border-slate-200/70"
        >
          {/* Subtle architectural grid background */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
              backgroundSize: '48px 48px'
            }}
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
            <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              <div className="lg:col-span-6 space-y-6">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#12766F]">
                  Cloud Multi-Tenant ERP · Built for Solar EPC Teams
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-[48px] font-extrabold text-[#0C1931] leading-[1.12] tracking-[-0.025em]">
                  Manage Your Entire Solar EPC Business. One Powerful Platform.
                </h1>
                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  SOLAR URJA ERP brings CRM, quotations, site surveys, EPC project execution,
                  inventory, finance, HRMS, GPS attendance, and AMC service into one structured,
                  role-secured workspace for every solar company.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigateTo('/register')}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-[15px] font-semibold text-white bg-[#0C1931] hover:bg-[#152645] rounded-xl shadow-sm transition-colors cursor-pointer"
                  >
                    <span>Register Now</span>
                    <ArrowRight className="w-4 h-4 text-[#F8A41F]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('modules');
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-[15px] font-semibold text-[#0C1931] bg-white hover:bg-slate-50 border border-slate-300 hover:border-[#18988E]/60 rounded-xl transition-colors cursor-pointer"
                  >
                    <span>Explore Features</span>
                  </button>
                </div>
                <p className="text-xs text-slate-500 pt-1">
                  Isolated workspace per organization · Razorpay-verified subscriptions · Transparent
                  INR pricing
                </p>
              </div>

              <div className="lg:col-span-6">
                <HeroDeviceComposition />
              </div>
            </div>
          </div>
        </section>

        {/* C. About Solar Urja ERP */}
        <section id="features" className="bg-white py-16 sm:py-20 lg:py-24 border-b border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-12 gap-12 lg:gap-14 items-center">
              <div className="lg:col-span-6 order-2 lg:order-1">
                <div className="rounded-3xl overflow-hidden border border-slate-200 bg-slate-100 shadow-lg aspect-[4/3]">
                  {!aboutImgFailed ? (
                    <img
                      src={aboutSolarImage}
                      alt="Commercial rooftop photovoltaic solar installation"
                      referrerPolicy="no-referrer"
                      onError={() => setAboutImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-orange-50 to-sky-50 text-slate-600 p-8 text-center">
                      <Layers className="w-10 h-10 text-orange-600 mb-3" />
                      <p className="font-semibold text-slate-800">Solar Urja ERP</p>
                      <p className="text-sm text-slate-500 mt-1">
                        End-to-end operations for solar EPC companies
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 order-1 lg:order-2 space-y-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
                  About Solar Urja ERP
                </p>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-[-0.02em] leading-tight">
                  Purpose-built operations software for renewable-energy businesses.
                </h2>
                <p className="text-base text-slate-600 leading-relaxed">
                  Generic CRMs and disconnected spreadsheets slow solar projects down between sales,
                  site survey, procurement, installation, billing, and after-sales service. Solar
                  Urja ERP unifies the complete solar delivery lifecycle on a single multi-tenant
                  cloud platform.
                </p>
                <p className="text-base text-slate-600 leading-relaxed">
                  Whether you run a lean rooftop installation team or manage large commercial EPC
                  portfolios, each subscribing organization gets an isolated workspace configured
                  strictly with the modules, user seats, and operational controls matching its plan.
                </p>
                <div className="grid sm:grid-cols-2 gap-4 pt-3">
                  {[
                    { label: 'Solar EPC Companies', detail: 'End-to-end execution tracking from survey to commissioning' },
                    { label: 'Rooftop Installers', detail: 'Fast lead follow-ups, quotations & installation checklists' },
                    { label: 'Solar Distributors', detail: 'Inventory movement, vendor purchases & billing clarity' },
                    { label: 'O&M & Service Teams', detail: 'Ticket resolution, technician assignment & AMC tracking' }
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-[#FAF9F6] border border-slate-200/80 p-4 space-y-1">
                      <div className="text-sm font-bold text-slate-900">{item.label}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* D. Complete ERP Modules */}
        <section id="modules" className="bg-[#FAF9F6] py-16 sm:py-20 lg:py-24 border-b border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-3xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
                Complete ERP Modules
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-[-0.02em]">
                Every workflow your solar team needs, organized clearly by plan.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Explore the modules built into Solar Urja ERP. Plan availability is noted honestly
                on every module card and enforced strictly on the server.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {ERP_MODULES.map((mod) => (
                <article
                  key={mod.title}
                  className="rounded-2xl bg-white border border-slate-200/80 p-6 flex flex-col justify-between gap-4 hover:border-slate-300 hover:shadow-[0_8px_28px_rgba(15,23,42,0.05)] transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FAF9F6] border border-slate-200/70">
                        {mod.icon}
                      </div>
                      <span className="text-[11px] font-medium text-slate-500">
                        {mod.category}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950">{mod.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{mod.description}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs font-medium text-slate-500">
                    {mod.availability}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* E. Product Screenshots / Interactive Showcase */}
        <section id="solutions" className="bg-white py-16 sm:py-20 lg:py-24 border-b border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
                Product Showcase
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-[-0.02em]">
                Built for desktop planning, tablet surveys, and mobile field teams.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Switch between device views and core modules to inspect the Solar Urja ERP interface
                structure across your organization.
              </p>
            </div>

            <ProductShowcase />
          </div>
        </section>

        {/* F. Subscription Packages */}
        <section id="pricing" className="bg-[#FAF9F6] py-16 sm:py-20 lg:py-24 border-b border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#EE6927]">
                  Subscription Packages
                </p>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#0C1931] tracking-[-0.02em]">
                  Transparent plans matched to your solar business stage.
                </h2>
                <p className="text-base text-slate-600 leading-relaxed">
                  All paid prices are in INR and exclude applicable GST (18%). Start with our
                  7-day Free Trial, choose Monthly flexibility, or save two months with Annual
                  billing.
                </p>
              </div>

              {/* Monthly / Annual Billing Toggle (Monthly default) */}
              <div className="flex flex-col sm:items-end gap-1.5 self-start md:self-auto">
                <div
                  className="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200 shadow-sm"
                  role="group"
                  aria-label="Billing cycle toggle"
                >
                  <button
                    type="button"
                    aria-pressed={billingCycle === 'monthly'}
                    onClick={() => setBillingCycle('monthly')}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      billingCycle === 'monthly'
                        ? 'bg-[#0C1931] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#0C1931] hover:bg-slate-50'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    aria-pressed={billingCycle === 'yearly'}
                    onClick={() => setBillingCycle('yearly')}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      billingCycle === 'yearly'
                        ? 'bg-[#12766F] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#0C1931] hover:bg-slate-50'
                    }`}
                  >
                    Annual · Save 2 mo
                  </button>
                </div>
                <p className="text-[11px] font-medium text-slate-500">
                  {billingCycle === 'monthly'
                    ? 'Showing Monthly billing prices (default)'
                    : 'Showing Annual billing prices · Save 2 months'}
                </p>
              </div>
            </div>

            {/* Separate Free Trial – 7 Days Option */}
            <div className="rounded-2xl bg-gradient-to-r from-[#F0FAF9] via-white to-[#FFFBF5] border border-[#18988E]/40 shadow-[0_8px_28px_rgba(12,25,49,0.06)] p-6 sm:p-7">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#12766F]">
                      Free Trial – {FREE_TRIAL_DAYS} Days
                    </span>
                    <span className="text-slate-300" aria-hidden="true">•</span>
                    <span className="text-xs font-semibold text-slate-600">
                      No payment required · Super Admin approval required
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <h3 className="text-xl sm:text-2xl font-extrabold text-[#0C1931] tracking-tight">
                      Evaluate SOLAR URJA ERP with your team
                    </h3>
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl sm:text-3xl font-extrabold tabular-nums text-[#0C1931]">
                        ₹0
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        / {FREE_TRIAL_DAYS} days
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {FREE_TRIAL_PLAN.description} Your {FREE_TRIAL_DAYS}-day access window is
                    enforced securely on the server upon Super Admin approval.
                  </p>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#12766F] shrink-0" />
                      Up to {FREE_TRIAL_PLAN.maxUsers} users
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#12766F] shrink-0" />
                      {formatStorage(FREE_TRIAL_PLAN.maxStorageMb)} storage
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#12766F] shrink-0" />
                      {FREE_TRIAL_PLAN.maxActiveProjects} active projects &amp; {FREE_TRIAL_PLAN.maxLeads} leads
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#12766F] shrink-0" />
                      {FREE_TRIAL_PLAN.enabledModules.length} core EPC modules
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleFreeTrialStart}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold text-white bg-[#12766F] hover:bg-[#0E5E58] shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Start {FREE_TRIAL_DAYS}-Day Free Trial</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <p className="text-[11px] text-slate-500 text-center lg:text-right">
                    One trial per organization · Upgrade anytime
                  </p>
                </div>
              </div>
            </div>

            {/* 4 Official Pricing Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
              {standardPlans.map((plan) => {
                const isRecommended = plan.id === 'plan-professional';
                const price =
                  billingCycle === 'yearly' ? plan.yearlyPrice || 0 : plan.monthlyPrice || 0;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl flex flex-col justify-between p-6 transition-all ${
                      isRecommended
                        ? 'bg-[#0C1931] text-white border-2 border-[#EE6927] shadow-[0_20px_50px_rgba(12,25,49,0.22)]'
                        : 'bg-white text-[#0C1931] border border-slate-200 hover:border-[#18988E]/50 shadow-sm'
                    }`}
                  >
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xl font-bold tracking-tight">{plan.name}</h3>
                          {isRecommended && (
                            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-orange-400">
                              Recommended
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            isRecommended ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {plan.description}
                        </p>
                      </div>

                      <div className="space-y-1 pb-5 border-b border-current/10">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-extrabold tabular-nums tracking-tight">
                            {formatInr(price)}
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              isRecommended ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            /{billingCycle === 'yearly' ? 'year' : 'month'}
                          </span>
                        </div>
                        <p
                          className={`text-[11px] tabular-nums ${
                            isRecommended ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {billingCycle === 'yearly' && plan.annualSaving
                            ? `Billed annually · Saves ${formatInr(plan.annualSaving)} vs monthly · +18% GST`
                            : `Billed monthly · Or ${formatInr(plan.yearlyPrice || 0)}/year (Save ${formatInr(plan.annualSaving || 0)}) · +18% GST`}
                        </p>
                      </div>

                      {/* Quotas */}
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs pb-4 border-b border-current/10">
                        <div>
                          <dt className={isRecommended ? 'text-slate-400' : 'text-slate-500'}>Users</dt>
                          <dd className="font-bold tabular-nums">{plan.maxUsers}</dd>
                        </div>
                        <div>
                          <dt className={isRecommended ? 'text-slate-400' : 'text-slate-500'}>Storage</dt>
                          <dd className="font-bold tabular-nums">{formatStorage(plan.maxStorageMb)}</dd>
                        </div>
                        <div>
                          <dt className={isRecommended ? 'text-slate-400' : 'text-slate-500'}>Active Projects</dt>
                          <dd className="font-bold tabular-nums">{plan.maxActiveProjects.toLocaleString('en-IN')}</dd>
                        </div>
                        <div>
                          <dt className={isRecommended ? 'text-slate-400' : 'text-slate-500'}>Leads</dt>
                          <dd className="font-bold tabular-nums">{plan.maxLeads.toLocaleString('en-IN')}</dd>
                        </div>
                      </dl>

                      {/* Included features */}
                      <div className="space-y-2">
                        <p
                          className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${
                            isRecommended ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          Included
                        </p>
                        <ul className="space-y-2">
                          {plan.features.map((feat) => (
                            <li key={feat} className="flex items-start gap-2 text-xs leading-snug">
                              <Check
                                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                  isRecommended ? 'text-orange-400' : 'text-emerald-700'
                                }`}
                              />
                              <span className={isRecommended ? 'text-slate-200' : 'text-slate-700'}>
                                {feat}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Restrictions */}
                      {plan.restrictions.length > 0 && (
                        <div className="space-y-2 pt-2">
                          <p
                            className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${
                              isRecommended ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            Limitations &amp; Notes
                          </p>
                          <ul className="space-y-1.5">
                            {plan.restrictions.map((rest) => (
                              <li key={rest} className="flex items-start gap-2 text-[11px] leading-snug">
                                <Minus
                                  className={`w-3 h-3 shrink-0 mt-0.5 ${
                                    isRecommended ? 'text-slate-500' : 'text-slate-400'
                                  }`}
                                />
                                <span className={isRecommended ? 'text-slate-400' : 'text-slate-500'}>
                                  {rest}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="pt-6 mt-6">
                      <button
                        type="button"
                        onClick={() => handlePlanRegister(plan)}
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                          isRecommended
                            ? 'bg-[#EE6927] hover:bg-[#d85a1c] text-white'
                            : 'bg-[#0C1931] hover:bg-[#152645] text-white'
                        }`}
                      >
                        <span>
                          Register Now ({billingCycle === 'yearly' ? 'Annual' : 'Monthly'})
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Custom Enterprise Banner */}
            <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-1.5 max-w-2xl">
                <h3 className="text-xl font-bold text-[#0C1931]">Need a Custom Enterprise Plan?</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  For large or specialized organizations requiring custom user, project, lead, or
                  storage quotas, tailored module bundles, or SLA terms via approved Super Admin
                  quotation, submit a custom enquiry.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  scrollToContact({
                    enquiryType: 'CUSTOM_ENTERPRISE',
                    interestedPlan: 'custom-enterprise'
                  })
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-[#0C1931] bg-[#FFF4EB] hover:bg-[#FEE8D6] border border-[#EE6927]/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Request Custom Quote</span>
                <ArrowRight className="w-4 h-4 text-[#EE6927]" />
              </button>
            </div>
          </div>
        </section>

        {/* G. Why Choose Solar Urja ERP */}
        <section className="bg-white py-16 sm:py-20 lg:py-24 border-b border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
                Why Choose Solar Urja ERP
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-[-0.02em]">
                Engineered for operational reliability and disciplined growth.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
              {WHY_CHOOSE_ITEMS.map((item) => (
                <div key={item.title} className="space-y-3">
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#FAF9F6] border border-slate-200">
                    {item.icon}
                  </div>
                  <h3 className="text-lg font-bold text-slate-950">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* H. FAQ Accordion */}
        <section id="faq" className="bg-[#FAF9F6] py-16 sm:py-20 lg:py-24 border-b border-slate-200/70">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
                Frequently Asked Questions
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-[-0.02em]">
                Clear answers about onboarding, billing, and security.
              </h2>
            </div>

            <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white overflow-hidden">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full px-6 py-5 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <span className="text-[15px] font-semibold text-slate-950">{item.q}</span>
                      <ChevronDown
                        className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-orange-700' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* I. Contact / Enquiry Form */}
        <section id="contact" className="bg-white py-16 sm:py-20 lg:py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-12 gap-12 lg:gap-14 items-start">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">
                  Contact &amp; Enquiries
                </p>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-[-0.02em]">
                  Talk to us about onboarding, demos, or custom plans.
                </h2>
                <p className="text-base text-slate-600 leading-relaxed">
                  Have questions about selecting the right package, migrating your solar team, or
                  requesting a Custom Enterprise quotation? Send us your details and our team will
                  follow up using the contact information you provide.
                </p>

                <div className="pt-4 space-y-3 border-t border-slate-200 text-sm text-slate-600">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>Enquiries are stored securely in our backend database with a tracking reference.</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>Already registered? Sign in via the Login portal to check onboarding status.</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7">
                <form
                  onSubmit={handleEnquirySubmit}
                  noValidate
                  className="rounded-2xl border border-slate-200 bg-[#FAF9F6] p-6 sm:p-8 space-y-5"
                >
                  {/* Honeypot anti-spam field */}
                  <input
                    type="text"
                    name="website"
                    value={formState.website}
                    onChange={(e) => setFormState((prev) => ({ ...prev, website: e.target.value }))}
                    tabIndex={-1}
                    autoComplete="off"
                    className="hidden"
                    aria-hidden="true"
                  />

                  {submitSuccess && (
                    <div
                      role="status"
                      className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-950 flex items-start gap-2.5"
                    >
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Enquiry submitted</p>
                        <p className="mt-0.5 text-emerald-900">{submitSuccess.message}</p>
                      </div>
                    </div>
                  )}

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-950 flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Unable to submit enquiry</p>
                        <p className="mt-0.5 text-rose-900">{submitError}</p>
                      </div>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="enq-first-name" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        First Name *
                      </label>
                      <input
                        id="enq-first-name"
                        name="firstName"
                        type="text"
                        required
                        autoComplete="given-name"
                        maxLength={80}
                        value={formState.firstName}
                        aria-invalid={Boolean(fieldErrors.firstName)}
                        aria-describedby={fieldErrors.firstName ? 'enq-first-name-error' : undefined}
                        onChange={(e) => updateEnquiryField('firstName', e.target.value)}
                        placeholder="First name"
                        className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          fieldErrors.firstName
                            ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                            : 'border-slate-300 focus:border-orange-600 focus:ring-orange-600/20'
                        }`}
                      />
                      {fieldErrors.firstName && (
                        <p id="enq-first-name-error" role="alert" className="mt-1 text-xs font-medium text-rose-700">{fieldErrors.firstName}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="enq-last-name" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        Last Name <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <input
                        id="enq-last-name"
                        name="lastName"
                        type="text"
                        autoComplete="family-name"
                        maxLength={80}
                        value={formState.lastName}
                        aria-invalid={Boolean(fieldErrors.lastName)}
                        aria-describedby={fieldErrors.lastName ? 'enq-last-name-error' : undefined}
                        onChange={(e) => updateEnquiryField('lastName', e.target.value)}
                        placeholder="Last name"
                        className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          fieldErrors.lastName
                            ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                            : 'border-slate-300 focus:border-orange-600 focus:ring-orange-600/20'
                        }`}
                      />
                      {fieldErrors.lastName && (
                        <p id="enq-last-name-error" role="alert" className="mt-1 text-xs font-medium text-rose-700">{fieldErrors.lastName}</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="enq-org" className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Organization / Company *
                    </label>
                    <input
                      id="enq-org"
                      name="organization"
                      type="text"
                      required
                      autoComplete="organization"
                      maxLength={160}
                      value={formState.organization}
                      aria-invalid={Boolean(fieldErrors.organization)}
                      aria-describedby={fieldErrors.organization ? 'enq-org-error' : undefined}
                      onChange={(e) => updateEnquiryField('organization', e.target.value)}
                      placeholder="Solar company name"
                      className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                        fieldErrors.organization
                          ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                          : 'border-slate-300 focus:border-orange-600 focus:ring-orange-600/20'
                      }`}
                    />
                    {fieldErrors.organization && (
                      <p id="enq-org-error" role="alert" className="mt-1 text-xs font-medium text-rose-700">{fieldErrors.organization}</p>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="enq-email" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        Work Email *
                      </label>
                      <input
                        id="enq-email"
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        maxLength={190}
                        value={formState.email}
                        aria-invalid={Boolean(fieldErrors.email)}
                        aria-describedby={fieldErrors.email ? 'enq-email-error' : undefined}
                        onChange={(e) => updateEnquiryField('email', e.target.value)}
                        placeholder="you@company.com"
                        className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          fieldErrors.email
                            ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                            : 'border-slate-300 focus:border-orange-600 focus:ring-orange-600/20'
                        }`}
                      />
                      {fieldErrors.email && (
                        <p id="enq-email-error" role="alert" className="mt-1 text-xs font-medium text-rose-700">{fieldErrors.email}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="enq-phone" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        Phone Number *
                      </label>
                      <input
                        id="enq-phone"
                        name="phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        maxLength={32}
                        value={formState.phone}
                        aria-invalid={Boolean(fieldErrors.phone)}
                        aria-describedby={fieldErrors.phone ? 'enq-phone-error' : undefined}
                        onChange={(e) => updateEnquiryField('phone', e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          fieldErrors.phone
                            ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                            : 'border-slate-300 focus:border-orange-600 focus:ring-orange-600/20'
                        }`}
                      />
                      {fieldErrors.phone && (
                        <p id="enq-phone-error" role="alert" className="mt-1 text-xs font-medium text-rose-700">{fieldErrors.phone}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="enq-type" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        Enquiry Type
                      </label>
                      <select
                        id="enq-type"
                        name="enquiryType"
                        value={formState.enquiryType}
                        onChange={(e) =>
                          updateEnquiryField(
                            'enquiryType',
                            e.target.value as NonNullable<PublicEnquiryPayload['enquiryType']>
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20"
                      >
                        <option value="GENERAL">General Enquiry</option>
                        <option value="DEMO">Request a Demo</option>
                        <option value="CUSTOM_ENTERPRISE">Custom Enterprise Quote</option>
                        <option value="SUPPORT">Onboarding / Support</option>
                        <option value="PARTNERSHIP">Partnership</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="enq-plan" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        Interested Package (optional)
                      </label>
                      <select
                        id="enq-plan"
                        name="interestedPlan"
                        value={formState.interestedPlan}
                        onChange={(e) => updateEnquiryField('interestedPlan', e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20"
                      >
                        <option value="">Not sure yet</option>
                        <option value="plan-trial">7-Day Free Trial</option>
                        <option value="plan-starter">Starter (₹999/mo)</option>
                        <option value="plan-growth">Growth (₹1,999/mo)</option>
                        <option value="plan-professional">Professional (₹3,999/mo)</option>
                        <option value="plan-enterprise">Enterprise (₹7,999/mo)</option>
                        <option value="custom-enterprise">Custom Enterprise Quotation</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="enq-message" className="block text-sm font-semibold text-slate-800">
                        Message *
                      </label>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formState.message.trim().length} / 3000
                      </span>
                    </div>
                    <textarea
                      id="enq-message"
                      name="message"
                      rows={4}
                      required
                      maxLength={3000}
                      value={formState.message}
                      aria-invalid={Boolean(fieldErrors.message)}
                      aria-describedby={fieldErrors.message ? 'enq-message-error' : undefined}
                      onChange={(e) => updateEnquiryField('message', e.target.value)}
                      placeholder="Tell us about your team size, project volume, or questions (minimum 10 characters)..."
                      className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 resize-y ${
                        fieldErrors.message
                          ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                          : 'border-slate-300 focus:border-orange-600 focus:ring-orange-600/20'
                      }`}
                    />
                    {fieldErrors.message && (
                      <p id="enq-message-error" role="alert" className="mt-1 text-xs font-medium text-rose-700">{fieldErrors.message}</p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                    <p className="text-xs text-slate-500">
                      By submitting this form, you agree to our{' '}
                      <a
                        href="/privacy"
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo('/privacy');
                        }}
                        className="underline hover:text-slate-800"
                      >
                        Privacy Policy
                      </a>
                      .
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{submitting ? 'Submitting...' : 'Submit Enquiry'}</span>
                      {!submitting && <ArrowRight className="w-4 h-4" />}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* J. Footer */}
      <MarketingFooter
        mainDomain={mainDomain}
        activePath="/"
        onNavigate={navigateTo}
      />
    </div>
  );
};
