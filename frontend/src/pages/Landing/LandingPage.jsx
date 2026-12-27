import React from 'react';
import { useLocation } from 'react-router-dom';
import './landing-editorial.css';
import LandingNav from './components/LandingNav';
import HeroSection from './components/HeroSection';
import WorkflowConduitSection from './components/WorkflowConduitSection';
import BillingPrintAtelier from './components/BillingPrintAtelier';
import BatchFifoAtelier from './components/BatchFifoAtelier';
import KhataSpreadSection from './components/KhataSpreadSection';
import TelemetryGovernanceSection from './components/TelemetryGovernanceSection';
import PricingSection from './components/PricingSection';
import FAQSection from './components/FAQSection';
import ClosingColophon from './components/ClosingColophon';
import LandingFooter from './components/LandingFooter';

import usePageMetadata from '../../hooks/usePageMetadata';

/**
 * Bharat Enterprise Public Landing Page.
 * Rebuilt using calibrated paper, cotton twill, ledger, and graphite physical surfaces
 * paired with verified live GST, FIFO batch, print format, and Customer Khata demonstrations.
 */
export default function LandingPage() {
  const location = useLocation();
  const canonicalPath = location.pathname === '/' ? '/' : '/landing';

  usePageMetadata({
    title: 'Bharat Enterprise — Billing, Multi-Batch Inventory & Customer Khata Suite',
    description:
      'Enterprise GST & IGST billing, dual-mode multi-batch/FEFO inventory tracking, customer Khata ledger accounting, public invoice PDFs, and thermal/A4 printing for Indian distributors, wholesalers, and retail enterprises.',
    canonicalPath,
    robots: 'index, follow',
  });

  return (
    <div className="be-folio-root relative min-h-screen antialiased">
      <LandingNav />

      <main id="main-content" tabIndex={-1} className="be-landing-main focus:outline-hidden">
        <HeroSection />
        <WorkflowConduitSection />
        <BillingPrintAtelier />
        <BatchFifoAtelier />
        <KhataSpreadSection />
        <TelemetryGovernanceSection />
        <PricingSection />
        <FAQSection />
        <ClosingColophon />
      </main>

      <LandingFooter />
    </div>
  );
}
