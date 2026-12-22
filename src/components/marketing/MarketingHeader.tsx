import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { PLATFORM_BRAND_NAME, PLATFORM_ICON_URL, PLATFORM_LOGO_HEIGHT, PLATFORM_LOGO_URL, PLATFORM_LOGO_WIDTH } from '../../utils/platformBranding';

interface MarketingHeaderProps {
  activePath?: string;
  isSaasAuthenticated?: boolean;
  onNavigate?: (path: string) => void;
}

const NAV_LINKS = [
  { label: 'Home', href: '/#home' },
  { label: 'Features', href: '/#features' },
  { label: 'Modules', href: '/#modules' },
  { label: 'Solutions', href: '/#solutions' },
  { label: 'Pricing', href: '/#pricing' },
  { label: 'FAQ', href: '/#faq' },
  { label: 'Contact', href: '/#contact' }
];

export const MarketingHeader: React.FC<MarketingHeaderProps> = ({
  activePath = '/',
  isSaasAuthenticated = false,
  onNavigate
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    setMenuOpen(false);
    if (href.startsWith('/#')) {
      const hash = href.slice(2);
      if (activePath === '/' || activePath === '') {
        e.preventDefault();
        const el = document.getElementById(hash);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          window.history.replaceState({}, '', `/#${hash}`);
        }
        return;
      }
      if (onNavigate) {
        e.preventDefault();
        onNavigate(href);
        return;
      }
    } else if (onNavigate && href.startsWith('/')) {
      e.preventDefault();
      onNavigate(href);
    }
  };

  return (
    <header
      className={`sticky top-0 z-50 transition-colors duration-200 ${
        scrolled
          ? 'bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_12px_rgba(12,25,49,0.06)]'
          : 'bg-white/90 backdrop-blur-sm border-b border-slate-100'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[72px] gap-4">
          {/* Left: Official SOLAR URJA ERP Logo (Full on sm+, Icon-only + clean name on narrow mobile) */}
          <a
            href="/#home"
            onClick={(e) => handleLinkClick(e, '/#home')}
            className="flex items-center gap-2 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18988E] rounded-md"
            aria-label={`${PLATFORM_BRAND_NAME} Home`}
          >
            <img
              src={PLATFORM_LOGO_URL}
              alt={PLATFORM_BRAND_NAME}
              width={PLATFORM_LOGO_WIDTH}
              height={PLATFORM_LOGO_HEIGHT}
              referrerPolicy="no-referrer"
              className="hidden sm:block h-10 md:h-11 w-auto object-contain"
            />
            <span className="flex sm:hidden items-center gap-2">
              <img
                src={PLATFORM_ICON_URL}
                alt={PLATFORM_BRAND_NAME}
                width={36}
                height={36}
                referrerPolicy="no-referrer"
                className="h-9 w-9 object-contain"
              />
              <span className="font-extrabold text-[#0C1931] text-sm tracking-tight leading-none">
                SOLAR URJA <span className="text-[#18988E] font-bold">ERP</span>
              </span>
            </span>
          </a>

          {/* Center: Single-line navigation */}
          <nav className="hidden lg:flex items-center gap-1 xl:gap-2" aria-label="Primary navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleLinkClick(e, link.href)}
                className="px-3 py-2 text-[14px] font-medium text-[#152645]/80 hover:text-[#0C1931] transition-colors whitespace-nowrap shrink-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18988E]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Right: Actions */}
          <div className="hidden sm:flex items-center gap-2.5 shrink-0">
            <a
              href={isSaasAuthenticated ? '/admin' : '/login'}
              onClick={(e) => handleLinkClick(e, isSaasAuthenticated ? '/admin' : '/login')}
              className="px-4 py-2 text-[14px] font-semibold text-[#0C1931] hover:text-[#18988E] border border-slate-200 hover:border-[#18988E]/50 bg-white rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isSaasAuthenticated ? 'Admin Portal' : 'Login'}
            </a>
            <a
              href="/register"
              onClick={(e) => handleLinkClick(e, '/register')}
              className="px-4 py-2 text-[14px] font-semibold text-white bg-[#0C1931] hover:bg-[#152645] rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </a>
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center p-2 rounded-lg text-[#0C1931] hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18988E]"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white shadow-lg">
          <div className="max-w-7xl mx-auto px-4 py-4 space-y-1">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleLinkClick(e, link.href)}
                className="block px-3 py-2.5 text-[15px] font-medium text-[#152645] hover:text-[#0C1931] hover:bg-slate-50 rounded-lg"
              >
                {link.label}
              </a>
            ))}
            <div className="pt-3 mt-3 border-t border-slate-100 flex flex-col gap-2.5">
              <a
                href={isSaasAuthenticated ? '/admin' : '/login'}
                onClick={(e) => handleLinkClick(e, isSaasAuthenticated ? '/admin' : '/login')}
                className="w-full text-center px-4 py-2.5 text-[14px] font-semibold text-[#0C1931] border border-slate-300 bg-white rounded-lg"
              >
                {isSaasAuthenticated ? 'Admin Portal' : 'Login'}
              </a>
              <a
                href="/register"
                onClick={(e) => handleLinkClick(e, '/register')}
                className="w-full text-center px-4 py-2.5 text-[14px] font-semibold text-white bg-[#0C1931] hover:bg-[#152645] rounded-lg"
              >
                Get Started
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
