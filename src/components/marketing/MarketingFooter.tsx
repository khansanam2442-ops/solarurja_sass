import React, { useState } from 'react';
import { Globe, Mail, ShieldCheck } from 'lucide-react';
import { PLATFORM_LOGO_URL } from '../../utils/platformBranding';

interface MarketingFooterProps {
  mainDomain?: string;
  activePath?: string;
  onNavigate?: (path: string) => void;
}

export const MarketingFooter: React.FC<MarketingFooterProps> = ({
  mainDomain = 'cloud.klyiatechnology.com',
  activePath = '/',
  onNavigate
}) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const year = new Date().getFullYear();

  const handleNav = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith('/#') && (activePath === '/' || activePath === '')) {
      e.preventDefault();
      const id = href.slice(2);
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.history.replaceState({}, '', `/#${id}`);
      }
      return;
    }
    if (onNavigate && href.startsWith('/')) {
      e.preventDefault();
      onNavigate(href);
    }
  };

  return (
    <footer className="bg-slate-950 text-slate-300 border-t border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-4">
            <a
              href="/#home"
              onClick={(e) => handleNav(e, '/#home')}
              className="inline-flex items-center bg-white rounded-md px-2.5 py-1.5"
              aria-label="Solar Urja ERP Home"
            >
              {!logoFailed ? (
                <img
                  src={PLATFORM_LOGO_URL}
                  alt="Solar Urja ERP"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="h-8 w-auto object-contain"
                />
              ) : (
                <span className="font-bold text-slate-900 text-base tracking-tight">
                  Solar Urja ERP
                </span>
              )}
            </a>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              Cloud-based, multi-tenant ERP software built for solar EPC companies, installers,
              distributors, and renewable-energy businesses to manage sales, projects, inventory,
              finance, workforce, and service in one workspace.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Isolated tenant workspaces · Role-based access control</span>
            </div>
          </div>

          {/* Platform Links */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">
              Platform
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="/#home" onClick={(e) => handleNav(e, '/#home')} className="hover:text-white transition-colors">
                  Home
                </a>
              </li>
              <li>
                <a href="/#features" onClick={(e) => handleNav(e, '/#features')} className="hover:text-white transition-colors">
                  Features
                </a>
              </li>
              <li>
                <a href="/#modules" onClick={(e) => handleNav(e, '/#modules')} className="hover:text-white transition-colors">
                  ERP Modules
                </a>
              </li>
              <li>
                <a href="/#solutions" onClick={(e) => handleNav(e, '/#solutions')} className="hover:text-white transition-colors">
                  Product Showcase
                </a>
              </li>
              <li>
                <a href="/#pricing" onClick={(e) => handleNav(e, '/#pricing')} className="hover:text-white transition-colors">
                  Subscription Plans
                </a>
              </li>
            </ul>
          </div>

          {/* Access & Legal */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">
              Access &amp; Policies
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="/login" onClick={(e) => handleNav(e, '/login')} className="hover:text-white transition-colors">
                  Login to Portal
                </a>
              </li>
              <li>
                <a href="/register" onClick={(e) => handleNav(e, '/register')} className="hover:text-white transition-colors">
                  Register Organization
                </a>
              </li>
              <li>
                <a href="/#faq" onClick={(e) => handleNav(e, '/#faq')} className="hover:text-white transition-colors">
                  Frequently Asked Questions
                </a>
              </li>
              <li>
                <a href="/terms" onClick={(e) => handleNav(e, '/terms')} className="hover:text-white transition-colors">
                  Terms &amp; Conditions
                </a>
              </li>
              <li>
                <a href="/privacy" onClick={(e) => handleNav(e, '/privacy')} className="hover:text-white transition-colors">
                  Privacy Policy
                </a>
              </li>
            </ul>
          </div>

          {/* Contact Column */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-100">
              Contact &amp; Enquiries
            </h3>
            <ul className="space-y-3 text-sm text-slate-400">
              <li className="flex items-start gap-2.5">
                <Globe className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
                <span>{mainDomain}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
                <a
                  href="/#contact"
                  onClick={(e) => handleNav(e, '/#contact')}
                  className="hover:text-white transition-colors"
                >
                  Submit an enquiry via our Contact Form
                </a>
              </li>
            </ul>
            <p className="text-xs text-slate-500 leading-relaxed pt-1">
              Official support email, phone, and registered office address are provided on confirmed
              onboarding invoices and subscription correspondence.
            </p>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {year} Solar Urja ERP. All rights reserved.</p>
          <p>
            Subscription prices exclude applicable GST (18%). Illustrative interface previews are
            for layout demonstration only.
          </p>
        </div>
      </div>
    </footer>
  );
};
