import React from 'react';
import { Link } from 'react-router-dom';
import { FOOTER_SECTIONS, AI_DOC_LINKS } from '../data/navigation';
import BharatBrandMark from './BharatBrandMark';

export default function LandingFooter() {
  return (
    <footer className="material-paper-laid text-[var(--be-text-secondary)] text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-8 lg:gap-10">
          <div className="col-span-2 flex flex-col space-y-4">
            <Link to="/landing" className="be-focus-ring w-fit rounded-sm py-0.5">
              <BharatBrandMark size="sm" />
            </Link>

            <p className="text-[var(--be-text-secondary)] text-xs max-w-sm leading-relaxed">
              GST &amp; IGST billing, expiry-tracked batch inventory, customer Khata passbooks, public invoice PDFs, and thermal or A4 printing built for Indian distributors, wholesalers, and retail stores.
            </p>

            <p className="be-font-mono text-[11px] text-[var(--be-text-tertiary)] pt-1">
              CGST / SGST &amp; IGST · Batch Expiry · Party Khata
            </p>
          </div>

          {FOOTER_SECTIONS.map((section) => (
            <div key={section.title} className="flex flex-col space-y-3">
              <span className="be-font-mono text-[11px] font-semibold text-[var(--be-text-primary)] uppercase tracking-wider">
                {section.title}
              </span>
              <ul className="space-y-2">
                {section.links.map((link) => {
                  const isStaticFile =
                    link.staticDoc || link.href.endsWith('.md') || link.href.endsWith('.txt');
                  return (
                    <li key={`${section.title}-${link.label}`}>
                      {link.href.startsWith('/') && !isStaticFile ? (
                        <Link
                          to={link.href}
                          className="be-focus-ring text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] transition-colors"
                        >
                          {link.label}
                        </Link>
                      ) : (
                        <a
                          href={link.href}
                          className="be-focus-ring text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] transition-colors"
                        >
                          {link.label}
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* Public Machine-Readable Docs & AI Context Index */}
        <div className="mt-10 pt-5 border-t border-[var(--be-border)] flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px]">
          <span className="be-font-mono font-semibold uppercase tracking-wider text-[var(--be-text-primary)]">
            Docs &amp; AI Index:
          </span>
          {AI_DOC_LINKS.map((docLink) => (
            <a
              key={docLink.href}
              href={docLink.href}
              className="be-focus-ring text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] transition-colors underline decoration-[var(--be-border-strong)] underline-offset-2"
            >
              {docLink.label}
            </a>
          ))}
        </div>

        <div className="mt-6 pt-5 border-t border-[var(--be-border)] flex flex-col sm:flex-row items-center justify-between text-[11px] text-[var(--be-text-secondary)] gap-4">
          <p>&copy; {new Date().getFullYear()} Bharat Enterprise Billing System. All rights reserved.</p>

          <div className="flex items-center gap-6">
            <Link
              to="/terms"
              className="be-focus-ring hover:text-[var(--be-text-primary)] transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              to="/privacy-policy"
              className="be-focus-ring hover:text-[var(--be-text-primary)] transition-colors"
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
