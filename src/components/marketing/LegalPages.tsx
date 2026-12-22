import React, { useEffect } from 'react';
import { AlertCircle, ArrowLeft, FileText, Lock } from 'lucide-react';
import { MarketingHeader } from './MarketingHeader';
import { MarketingFooter } from './MarketingFooter';

interface LegalPageProps {
  mainDomain?: string;
  isSaasAuthenticated?: boolean;
  onNavigate?: (path: string) => void;
}

const PendingLegalNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="my-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-950 flex items-start gap-2.5">
    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
    <span>
      <strong>Confirmation Required Before Publication:</strong> {children}
    </span>
  </div>
);

interface SectionItem {
  id: string;
  title: string;
  content: React.ReactNode;
}

const LegalDocumentLayout: React.FC<{
  badge: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  lastUpdatedNote: string;
  sections: SectionItem[];
  mainDomain?: string;
  activePath: string;
  isSaasAuthenticated?: boolean;
  onNavigate?: (path: string) => void;
}> = ({
  badge,
  icon,
  title,
  subtitle,
  lastUpdatedNote,
  sections,
  mainDomain = 'cloud.klyiatechnology.com',
  activePath,
  isSaasAuthenticated = false,
  onNavigate
}) => {
  const handleBack = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate('/');
    }
  };

  return (
    <div className="solar-landing-ui min-h-screen bg-[#FAF9F6] text-slate-900 flex flex-col">
      <MarketingHeader
        activePath={activePath}
        isSaasAuthenticated={isSaasAuthenticated}
        onNavigate={onNavigate}
      />

      <main className="flex-1">
        {/* Document Header */}
        <section className="border-b border-slate-200/80 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
            <a
              href="/"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 mb-6"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Solar Urja ERP Home</span>
            </a>

            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-orange-700 mb-3">
              {icon}
              <span>{badge}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
              {title}
            </h1>
            <p className="mt-3 text-base text-slate-600 max-w-2xl leading-relaxed">
              {subtitle}
            </p>
            <p className="mt-4 text-xs text-slate-500">
              Platform domain: {mainDomain} · {lastUpdatedNote}
            </p>

            <PendingLegalNote>
              This document provides an operational policy draft tailored to Solar Urja ERP’s
              actual workflows and technologies. Replace bracketed business identity, registered
              address, contact, retention period, and governing jurisdiction placeholders after
              legal counsel review before publishing commercially.
            </PendingLegalNote>
          </div>
        </section>

        {/* Body with Sidebar TOC */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid lg:grid-cols-12 gap-10">
            <aside className="lg:col-span-4">
              <div className="lg:sticky lg:top-24 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                  Contents
                </h2>
                <nav className="space-y-1.5" aria-label="Document table of contents">
                  {sections.map((section, idx) => (
                    <a
                      key={section.id}
                      href={`#${section.id}`}
                      className="block text-sm text-slate-600 hover:text-orange-700 py-1 leading-snug transition-colors"
                    >
                      {idx + 1}. {section.title}
                    </a>
                  ))}
                </nav>
              </div>
            </aside>

            <article className="lg:col-span-8 space-y-10">
              {sections.map((section, idx) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="scroll-mt-24 rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-8 space-y-3"
                >
                  <h2 className="text-xl font-bold text-slate-950 tracking-tight">
                    {idx + 1}. {section.title}
                  </h2>
                  <div className="text-[15px] text-slate-700 leading-relaxed space-y-3">
                    {section.content}
                  </div>
                </section>
              ))}
            </article>
          </div>
        </section>
      </main>

      <MarketingFooter
        mainDomain={mainDomain}
        activePath={activePath}
        onNavigate={onNavigate}
      />
    </div>
  );
};

export const TermsPage: React.FC<LegalPageProps> = ({
  mainDomain = 'cloud.klyiatechnology.com',
  isSaasAuthenticated = false,
  onNavigate
}) => {
  useEffect(() => {
    document.title = 'Terms & Conditions — SOLAR URJA ERP';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const sections: SectionItem[] = [
    {
      id: 'acceptance',
      title: 'Acceptance of Terms',
      content: (
        <>
          <p>
            These Terms &amp; Conditions (“Terms”) govern access to and use of the Solar Urja ERP
            cloud platform operated at <strong>{mainDomain}</strong> and its associated isolated
            organization subdomains (collectively, the “Service”).
          </p>
          <p>
            By registering an organization, completing subscription payment, accessing a tenant
            workspace, or clicking to accept these Terms, you confirm that you are authorized to
            bind your organization to these Terms.
          </p>
          <PendingLegalNote>
            Insert legal entity name, corporate registration identifier (CIN/LLPIN/GSTIN, if
            applicable), and registered office address here.
          </PendingLegalNote>
        </>
      )
    },
    {
      id: 'registration',
      title: 'Organization Registration & Onboarding',
      content: (
        <>
          <p>
            To use Solar Urja ERP, an organization must submit accurate registration details, select
            a unique workspace identifier (subdomain/slug), choose a subscription package and
            billing duration, and complete applicable onboarding steps.
          </p>
          <p>
            Self-service registrations do not automatically grant live ERP workspace access until
            payment verification (where applicable) and Platform Super Administrator review and
            approval are completed.
          </p>
        </>
      )
    },
    {
      id: 'account-responsibilities',
      title: 'Account & Administrator Responsibilities',
      content: (
        <>
          <p>
            Each subscribing organization is responsible for safeguarding login credentials,
            managing employee and customer user accounts, assigning appropriate role-based
            permissions, and maintaining the accuracy of all data entered into its isolated
            workspace.
          </p>
          <p>
            You must notify platform support promptly if you suspect unauthorized access to any
            administrator or employee account within your organization.
          </p>
        </>
      )
    },
    {
      id: 'subscriptions',
      title: 'Subscription Plans, Quotas & Module Entitlements',
      content: (
        <>
          <p>
            Solar Urja ERP is offered through tiered SaaS subscription packages (Starter, Growth,
            Professional, Enterprise, and Custom Enterprise quotations). Enabled ERP modules, user
            counts, storage limits, active project limits, lead quotas, and grace periods are
            enforced strictly according to your active subscription record.
          </p>
          <p>
            Certain features—such as Live GPS Tracking, HRMS &amp; Payroll, AMC Management,
            Customer Portal, Advanced Reports, Data Export, or multi-branch management (where
            implemented)—are available only on eligible plans.
          </p>
        </>
      )
    },
    {
      id: 'billing-payments',
      title: 'Billing, Taxes & Payment Verification',
      content: (
        <>
          <p>
            Published subscription prices are denominated in Indian Rupees (INR) and exclude
            applicable GST (currently 18% unless updated by law or quotation). Monthly and annual
            billing cycles are available for standard packages; custom plans follow agreed quotation
            terms.
          </p>
          <p>
            Online subscription payments are processed via Razorpay. Orders and payment statuses
            are verified strictly on the Solar Urja ERP backend using server-side payment records
            and signed gateway confirmations. Client-side payment indicators alone do not activate
            a subscription.
          </p>
          <PendingLegalNote>
            Specify official refund, invoicing, TDS, and failed-payment reconciliation timelines
            approved by finance and legal counsel.
          </PendingLegalNote>
        </>
      )
    },
    {
      id: 'activation',
      title: 'Activation & Administrator Approval',
      content: (
        <p>
          Following payment verification (or custom quotation approval), tenant onboarding enters
          review by the Platform Super Administrator. Solar Urja ERP reserves the right to request
          clarification or decline activation if registration details are incomplete, misleading, or
          conflict with applicable law or acceptable use standards.
        </p>
      )
    },
    {
      id: 'renewals-cancellation',
      title: 'Renewals, Upgrades & Cancellation',
      content: (
        <>
          <p>
            Subscriptions remain active for the paid duration specified on the tenant’s active
            subscription record. Renewals or plan upgrades must be completed before the end of the
            applicable grace period to avoid uninterrupted access suspension.
          </p>
          <p>
            Organizations may request cancellation or non-renewal through platform support or
            account administration channels prior to the next billing term.
          </p>
          <PendingLegalNote>
            Confirm notice period, proration rules for mid-cycle upgrades/downgrades, and
            post-cancellation data export window.
          </PendingLegalNote>
        </>
      )
    },
    {
      id: 'suspension',
      title: 'Suspension & Deactivation',
      content: (
        <p>
          Solar Urja ERP may temporarily suspend or restrict ERP workspace access if a subscription
          expires past its configured grace period, a payment is reversed or remains disputed,
          account usage materially violates these Terms, or suspension is required to protect
          platform security or comply with legal obligations.
        </p>
      )
    },
    {
      id: 'acceptable-use',
      title: 'Acceptable Use',
      content: (
        <ul className="list-disc pl-5 space-y-2">
          <li>Do not attempt to access another tenant’s workspace, APIs, or data records.</li>
          <li>Do not bypass authentication, session validation, rate limits, or quota controls.</li>
          <li>Do not upload malicious code, unlawful content, or unauthorized personal data.</li>
          <li>Do not reverse-engineer, scrape, or disrupt platform infrastructure.</li>
          <li>Do not resell or sublicense access without written platform authorization.</li>
        </ul>
      )
    },
    {
      id: 'intellectual-property',
      title: 'Intellectual Property & Customer Data',
      content: (
        <>
          <p>
            All platform software, interface designs, workflows, documentation, and Solar Urja ERP
            branding remain the intellectual property of the platform operator and its licensors.
          </p>
          <p>
            Subscribing organizations retain ownership of the business records, leads, customer
            profiles, project files, and documents they upload into their isolated workspace,
            subject to the rights needed to host, process, and secure the Service.
          </p>
        </>
      )
    },
    {
      id: 'availability',
      title: 'Service Availability & Maintenance',
      content: (
        <p>
          We aim to keep Solar Urja ERP reliable and available. Occasional scheduled maintenance,
          security patches, database upgrades, or upstream hosting/gateway interruptions may affect
          temporary availability. Custom uptime SLAs apply only when agreed in writing under a
          Custom Enterprise agreement.
        </p>
      )
    },
    {
      id: 'liability',
      title: 'Disclaimers & Limitation of Liability',
      content: (
        <>
          <p>
            Solar Urja ERP is provided as a business management tool. Organizations remain
            responsible for verifying tax calculations, GST invoices, solar engineering proposals,
            regulatory filings, payroll compliance, and customer contracts generated using the
            platform.
          </p>
          <PendingLegalNote>
            Insert legally reviewed liability cap (e.g., fees paid during preceding period) and
            consequential damages exclusions.
          </PendingLegalNote>
        </>
      )
    },
    {
      id: 'disputes',
      title: 'Governing Law & Dispute Resolution',
      content: (
        <>
          <p>
            Any disputes arising out of or relating to these Terms or the Service should first be
            raised in writing so both parties can seek good-faith resolution.
          </p>
          <PendingLegalNote>
            Confirm governing law (e.g., laws of India), courts with exclusive jurisdiction (city /
            state), and official legal notice email address before commercial publication.
          </PendingLegalNote>
        </>
      )
    }
  ];

  return (
    <LegalDocumentLayout
      badge="Legal Agreement"
      icon={<FileText className="w-4 h-4" />}
      title="Terms & Conditions"
      subtitle="Subscription terms, onboarding review rules, billing policies, acceptable use standards, and responsibilities governing Solar Urja ERP."
      lastUpdatedNote="Draft aligned with current platform workflows — confirm effective date upon publication"
      sections={sections}
      mainDomain={mainDomain}
      activePath="/terms"
      isSaasAuthenticated={isSaasAuthenticated}
      onNavigate={onNavigate}
    />
  );
};

export const PrivacyPolicyPage: React.FC<LegalPageProps> = ({
  mainDomain = 'cloud.klyiatechnology.com',
  isSaasAuthenticated = false,
  onNavigate
}) => {
  useEffect(() => {
    document.title = 'Privacy Policy — SOLAR URJA ERP';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const sections: SectionItem[] = [
    {
      id: 'overview',
      title: 'Scope & Overview',
      content: (
        <>
          <p>
            This Privacy Policy describes how Solar Urja ERP at <strong>{mainDomain}</strong>{' '}
            collects, stores, uses, and protects information when visitors browse the marketing
            website, submit enquiries, register an organization, pay for a subscription, or use an
            isolated tenant ERP workspace.
          </p>
          <PendingLegalNote>
            Add official data controller / legal entity name, registered address, and designated
            privacy or grievance officer contact details prior to public launch.
          </PendingLegalNote>
        </>
      )
    },
    {
      id: 'data-collected',
      title: 'Information We Collect',
      content: (
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Website Enquiry Data:</strong> Name, organization name, email address, phone
            number, enquiry type, optional plan interest, message text, request timestamp, IP
            address, and browser user-agent metadata submitted via the contact form.
          </li>
          <li>
            <strong>Organization Registration Data:</strong> Business name, workspace slug,
            authorized contact name, email, phone, address/PIN code, selected plan, and onboarding
            status records.
          </li>
          <li>
            <strong>Account &amp; Authentication Data:</strong> User name, email, role assignment,
            hashed password credentials, and active session metadata.
          </li>
        </ul>
      )
    },
    {
      id: 'tenant-data',
      title: 'Organization, Employee & Customer Records',
      content: (
        <>
          <p>
            Within each isolated tenant ERP workspace, organizations may enter and manage business
            data including leads, solar customers, quotations, project files, site survey records,
            inventory items, invoices, payment entries, service/AMC tickets, and employee HR
            records.
          </p>
          <p>
            On plans with HRMS and Live GPS Tracking enabled, organizations may record employee
            attendance timestamps, GPS check-in coordinates, joining dates, salary details, and
            uploaded employee documents. Each tenant organization acts as the party responsible for
            providing lawful notice and obtaining any required employee or customer consents.
          </p>
        </>
      )
    },
    {
      id: 'usage-data',
      title: 'Usage & Technical Security Data',
      content: (
        <p>
          To protect service reliability, prevent abuse, and maintain auditability, the server
          processes technical request metadata such as IP addresses, user-agent strings, request
          identifiers, authentication events, rate-limit counters, and audit logs for administrative
          actions.
        </p>
      )
    },
    {
      id: 'payment-processing',
      title: 'Payment Processing (Razorpay)',
      content: (
        <p>
          Subscription payments are handled through <strong>Razorpay</strong>. Solar Urja ERP
          stores order references, amounts, GST breakdown, gateway order/payment IDs, verification
          timestamps, and webhook event statuses. Sensitive card numbers, UPI PINs, or net-banking
          passwords are entered directly on Razorpay’s hosted checkout and are not stored in the
          Solar Urja ERP database.
        </p>
      )
    },
    {
      id: 'cookies-sessions',
      title: 'Cookies & Session Technologies',
      content: (
        <>
          <p>
            Solar Urja ERP uses HTTP cookies and server-side session tokens solely for essential
            authentication, tenant portal context integrity, onboarding continuity, and security
            protection against unauthorized requests.
          </p>
          <p>
            The public marketing website does not embed third-party advertising trackers or store
            personal application data in browser storage (<code>localStorage</code> /{' '}
            <code>sessionStorage</code> / <code>IndexedDB</code>).
          </p>
        </>
      )
    },
    {
      id: 'storage-security',
      title: 'Data Storage, Isolation & Security Safeguards',
      content: (
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Relational Storage:</strong> Operational records, enquiries, tenant metadata,
            and payment records are persisted in a server-side MySQL database using parameterized
            queries.
          </li>
          <li>
            <strong>Tenant Isolation:</strong> Each client organization operates in an isolated
            tenant context identified by subdomain and verified backend session checks to prevent
            cross-tenant access.
          </li>
          <li>
            <strong>Access Control &amp; Authentication:</strong> Passwords are hashed securely on
            the server, and protected API routes enforce deny-by-default authentication alongside
            role-based permissions and module entitlements.
          </li>
          <li>
            <strong>Transport &amp; Credential Hygiene:</strong> Production deployments are designed
            to operate over HTTPS, with database, SMTP, and payment gateway secrets kept strictly
            in server-side environment variables.
          </li>
        </ul>
      )
    },
    {
      id: 'sharing',
      title: 'Data Sharing & Service Providers',
      content: (
        <>
          <p>
            We do not sell tenant or visitor personal data. Information may be processed by
            infrastructure and service providers strictly necessary to operate the platform, such
            as:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>Cloud hosting and MySQL database infrastructure providers.</li>
            <li>Razorpay for subscription payment checkout and webhook verification.</li>
            <li>Configured SMTP email services for onboarding, notification, and enquiry alerts.</li>
            <li>Authorities or legal bodies when disclosure is required by applicable law.</li>
          </ul>
        </>
      )
    },
    {
      id: 'retention',
      title: 'Data Retention & Deletion Requests',
      content: (
        <>
          <p>
            We retain account, subscription, invoice, enquiry, and audit records for as long as
            needed to deliver the Service, resolve disputes, maintain financial records, and satisfy
            applicable legal obligations.
          </p>
          <p>
            Organizations or individuals wishing to request access, correction, or deletion of
            personal data may contact the platform administrator using the Contact section or the
            designated privacy contact once published.
          </p>
          <PendingLegalNote>
            Specify exact retention durations (e.g., enquiry logs, cancelled tenant data, backups,
            statutory tax records) and response SLA for deletion requests.
          </PendingLegalNote>
        </>
      )
    },
    {
      id: 'updates-contact',
      title: 'Policy Updates & Privacy Contact',
      content: (
        <>
          <p>
            We may update this Privacy Policy periodically to reflect product changes, security
            improvements, or legal requirements. Updated versions will be published on this page.
          </p>
          <p>
            For privacy enquiries before official contact details are published here, please submit
            a request through our{' '}
            <a
              href="/#contact"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/#contact');
                }
              }}
              className="text-orange-700 font-medium underline underline-offset-2 hover:text-orange-800"
            >
              Contact &amp; Enquiry form
            </a>
            .
          </p>
          <PendingLegalNote>
            Insert dedicated privacy / grievance officer name, email address, and phone number.
          </PendingLegalNote>
        </>
      )
    }
  ];

  return (
    <LegalDocumentLayout
      badge="Privacy & Data Protection"
      icon={<Lock className="w-4 h-4" />}
      title="Privacy Policy"
      subtitle="Transparent explanation of the data Solar Urja ERP collects, how tenant workspaces are isolated, how Razorpay payments and sessions work, and how to submit privacy requests."
      lastUpdatedNote="Draft aligned with current platform architecture — confirm effective date upon publication"
      sections={sections}
      mainDomain={mainDomain}
      activePath="/privacy"
      isSaasAuthenticated={isSaasAuthenticated}
      onNavigate={onNavigate}
    />
  );
};
