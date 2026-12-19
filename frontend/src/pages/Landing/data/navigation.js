/**
 * Authoritative navigation & footer route definitions for Bharat Enterprise.
 */

export const NAV_LINKS = [
  { label: 'How It Works', href: '#workflows', type: 'anchor', iconKey: 'workflows' },
  { label: 'Billing & Print', href: '#billing', type: 'anchor', iconKey: 'billing' },
  { label: 'Stock & Expiry', href: '#inventory', type: 'anchor', iconKey: 'inventory' },
  { label: 'Customer Khata', href: '#ledger', type: 'anchor', iconKey: 'ledger' },
  { label: 'Reports & Staff', href: '#analytics', type: 'anchor', iconKey: 'analytics' },
  { label: 'Pricing', href: '#pricing', type: 'anchor', iconKey: 'pricing' },
  { label: 'FAQ', href: '#faq', type: 'anchor', iconKey: 'faq' },
];

export const AUTH_ACTIONS = {
  login: {
    label: 'Sign In',
    href: '/login',
  },
  register: {
    label: 'Start Free Trial',
    href: '/register',
  },
};

export const FOOTER_SECTIONS = [
  {
    title: 'Everyday Work',
    links: [
      { label: 'GST & IGST Billing', href: '#billing' },
      { label: 'Batch & Expiry Tracking', href: '#inventory' },
      { label: 'Customer Khata Passbook', href: '#ledger' },
      { label: 'Monthly Sales & Tax Reports', href: '#analytics' },
      { label: 'Staff Access Controls', href: '#features' },
    ],
  },
  {
    title: 'Printing & Sharing',
    links: [
      { label: 'A4 Single & 2-Copy Bills', href: '#gst' },
      { label: '80mm & 58mm Thermal Slips', href: '#gst' },
      { label: 'Public Invoice Link & PDF', href: '#billing' },
      { label: 'Separate MRP Bill Lines', href: '#inventory' },
    ],
  },
  {
    title: 'Account & Plans',
    links: [
      { label: 'Plans & Pricing', href: '#pricing' },
      { label: 'Sign In', href: '/login' },
      { label: 'Create Business Account', href: '/register' },
      { label: 'Common Questions', href: '#faq' },
    ],
  },
  {
    title: 'Company & Legal',
    links: [
      { label: 'Terms of Service', href: '/terms' },
      { label: 'Privacy Policy', href: '/privacy-policy' },
      { label: 'Product Docs', href: '/docs/overview.md', staticDoc: true },
      { label: 'GST & IGST Spec', href: '/docs/gst-billing.md', staticDoc: true },
    ],
  },
];

export const AI_DOC_LINKS = [
  { label: 'Documentation Overview', href: '/docs/overview.md' },
  { label: 'GST & IGST Specification', href: '/docs/gst-billing.md' },
  { label: 'Batch & Inventory Guide', href: '/docs/inventory.md' },
  { label: 'Plans & Pricing Docs', href: '/docs/pricing.md' },
  { label: 'Security Architecture', href: '/docs/security.md' },
  { label: 'llms.txt', href: '/llms.txt' },
  { label: 'llms-full.txt', href: '/llms-full.txt' },
];
