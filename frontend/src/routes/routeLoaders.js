/**
 * Centralized Lazy Route Loader Registry
 * - Single source of truth for React.lazy() imports & intent prefetching
 * - Deduplicates hover/touch/click fetches into one network request
 * - Retries transient cellular chunk fetch errors before surfacing boundary
 * - Tracks loaded routes synchronously so warm clicks skip pending indicators
 */

import { createElement, lazy, useMemo } from 'react';

const RELOAD_GUARD_KEY = 'bharat_chunk_reload_at';
const loadedKeys = new Set();
const inFlightImports = new Map();
const importerByKey = new Map();
const retryNonceByKey = new Map();
const retryListeners = new Set();

function isChunkLoadError(err) {
  const msg = String(err?.message || err || '');
  return (
    err?.name === 'ChunkLoadError' ||
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Unable to preload CSS')
  );
}

async function importWithRetry(key, importer, retries = 2, { allowReload = true } = {}) {
  if (inFlightImports.has(key)) {
    return inFlightImports.get(key);
  }

  const run = (async () => {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const mod = await importer();
        loadedKeys.add(key);
        return mod;
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          const delayMs = attempt === 0 ? 400 : 1000;
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    // Only active user-triggered React.lazy navigation may trigger a guarded post-deploy reload;
    // background hover/idle prefetching MUST NEVER reload the tab over unsaved user forms.
    if (allowReload && typeof window !== 'undefined' && isChunkLoadError(lastError)) {
      try {
        const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
        if (!lastReload || Date.now() - lastReload > 30000) {
          sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
          window.location.reload();
          // Keep Suspense pending while browser reloads so error UI never flashes
          return new Promise(() => {});
        }
      } catch {
        // Fall through to RouteErrorBoundary
      }
    }

    throw lastError;
  })();

  inFlightImports.set(key, run);
  run.finally(() => {
    inFlightImports.delete(key);
  });

  return run;
}

/**
 * Reset a rejected React.lazy() route instance so RouteErrorBoundary "Try Again"
 * genuinely re-invokes importWithRetry instead of re-throwing React 19's cached rejection.
 */
export function resetLazyRoute(to) {
  const key = resolveRouteKey(to);
  if (!key) return;
  loadedKeys.delete(key);
  inFlightImports.delete(key);
  retryNonceByKey.set(key, (retryNonceByKey.get(key) || 0) + 1);
  retryListeners.forEach((fn) => fn());
}

function createLazyRoute(key, importer) {
  importerByKey.set(key, importer);
  let cachedNonce = -1;
  let LazyComp = null;

  function RetryableLazyRoute(props) {
    const nonce = retryNonceByKey.get(key) || 0;
    const Component = useMemo(() => {
      if (!LazyComp || cachedNonce !== nonce) {
        cachedNonce = nonce;
        LazyComp = lazy(() => importWithRetry(key, importer, 2, { allowReload: true }));
      }
      return LazyComp;
    }, [nonce]);

    return createElement(Component, props);
  }

  RetryableLazyRoute.displayName = `LazyRoute(${key})`;
  return RetryableLazyRoute;
}

// ─── Lazy Route Components (Single Source of Truth) ─────────────────────────
export const DashboardPage = createLazyRoute('dashboard', () => import('../pages/Dashboard/DashboardPage'));
export const ProductsPage = createLazyRoute('products', () => import('../pages/Products/ProductsPage'));
export const ProductDetailsPage = createLazyRoute('product-details', () => import('../pages/Products/ProductDetailsPage'));
export const CustomersPage = createLazyRoute('customers', () => import('../pages/Customers/CustomersPage'));
export const CustomerDetailsPage = createLazyRoute('customer-details', () => import('../pages/Customers/CustomerDetailsPage'));
export const SuppliersPage = createLazyRoute('suppliers', () => import('../pages/Suppliers/SuppliersPage'));
export const SupplierDetailsPage = createLazyRoute('supplier-details', () => import('../pages/Suppliers/SupplierDetailsPage'));
export const PurchasesPage = createLazyRoute('purchases', () => import('../pages/Purchases/PurchasesPage'));
export const PurchaseCreatePage = createLazyRoute('purchase-create', () => import('../pages/Purchases/PurchaseCreatePage'));
export const PurchaseDetailsPage = createLazyRoute('purchase-details', () => import('../pages/Purchases/PurchaseDetailsPage'));
export const InventoryLedgerPage = createLazyRoute('inventory-ledger', () => import('../pages/Inventory/InventoryLedgerPage'));
export const InvoicesPage = createLazyRoute('invoices', () => import('../pages/Invoices/InvoicesPage'));
export const InvoiceCreatePage = createLazyRoute('invoice-create', () => import('../pages/Invoices/InvoiceCreatePage'));
export const InvoiceViewPage = createLazyRoute('invoice-view', () => import('../pages/Invoices/InvoiceViewPage'));
export const NotesPage = createLazyRoute('notes', () => import('../pages/Notes/NotesPage'));
export const ReportsPage = createLazyRoute('reports', () => import('../pages/Reports/ReportsPage'));
export const SettingsPage = createLazyRoute('settings', () => import('../pages/Settings/SettingsPage'));
export const NotFoundPage = createLazyRoute('not-found', () => import('../pages/NotFoundPage'));
export const CollectionsPage = createLazyRoute('collections', () => import('../pages/Collections/CollectionsPage'));
export const SubscriptionPage = createLazyRoute('subscription', () => import('../pages/Subscription/SubscriptionPage'));
export const ReferralPage = createLazyRoute('referral', () => import('../pages/Referral/ReferralPage'));
export const CreditsPage = createLazyRoute('credits', () => import('../pages/CreditNotes/CreditsPage'));
export const CreditNotesPage = createLazyRoute('credit-notes', () => import('../pages/CreditNotes/CreditNotesPage'));
export const CreditNoteCreatePage = createLazyRoute('credit-note-create', () => import('../pages/CreditNotes/CreditNoteCreatePage'));
export const CreditNoteViewPage = createLazyRoute('credit-note-view', () => import('../pages/CreditNotes/CreditNoteViewPage'));
export const DebitNotesPage = createLazyRoute('debit-notes', () => import('../pages/DebitNotes/DebitNotesPage'));
export const DebitNoteCreatePage = createLazyRoute('debit-note-create', () => import('../pages/DebitNotes/DebitNoteCreatePage'));
export const DebitNoteViewPage = createLazyRoute('debit-note-view', () => import('../pages/DebitNotes/DebitNoteViewPage'));
export const EmployeesPage = createLazyRoute('employees', () => import('../pages/Employees/EmployeesPage'));
export const EmployeeDetailPage = createLazyRoute('employee-detail', () => import('../pages/Employees/EmployeeDetailPage'));
export const EmployeeAnalyticsPage = createLazyRoute('employee-analytics', () => import('../pages/Employees/EmployeeAnalyticsPage'));
export const ActivityLogPage = createLazyRoute('activity-log', () => import('../pages/Admin/ActivityLogPage'));
export const ManualEntriesPage = createLazyRoute('manual-entries', () => import('../pages/Admin/ManualEntriesPage'));
export const PrivacyPolicyPage = createLazyRoute('privacy-policy', () => import('../pages/Legal/PrivacyPolicyPage'));
export const TermsPage = createLazyRoute('terms', () => import('../pages/Legal/TermsPage'));
export const PublicInvoicePage = createLazyRoute('public-invoice', () => import('../pages/Public/PublicInvoicePage'));

// ─── Pathname -> Loader Key Resolution ──────────────────────────────────────
const EXACT_PATH_TO_KEY = {
  '/dashboard': 'dashboard',
  '/products': 'products',
  '/customers': 'customers',
  '/suppliers': 'suppliers',
  '/purchases': 'purchases',
  '/purchases/new': 'purchase-create',
  '/inventory/ledger': 'inventory-ledger',
  '/invoices': 'invoices',
  '/invoices/create': 'invoice-create',
  '/notes': 'notes',
  '/reports': 'reports',
  '/reports/purchases': 'reports',
  '/reports/gst': 'reports',
  '/reports/inventory': 'reports',
  '/settings': 'settings',
  '/collections': 'collections',
  '/subscription': 'subscription',
  '/referral': 'referral',
  '/credits': 'credits',
  '/credit-notes': 'credit-notes',
  '/debit-notes': 'debit-notes',
  '/employees': 'employees',
  '/employee-analytics': 'employee-analytics',
  '/activity-log': 'activity-log',
  '/manual-entries': 'manual-entries',
  '/privacy-policy': 'privacy-policy',
  '/terms': 'terms',
};

export function normalizeRoutePath(to) {
  if (!to || typeof to !== 'string') return '';
  const clean = to.split('?')[0].split('#')[0];
  return clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

export function resolveRouteKey(to) {
  const pathname = normalizeRoutePath(to);
  if (!pathname) return null;
  if (EXACT_PATH_TO_KEY[pathname]) return EXACT_PATH_TO_KEY[pathname];

  if (pathname.startsWith('/invoices/') && pathname.endsWith('/edit')) return 'invoice-create';
  if (pathname.startsWith('/invoices/') && pathname.endsWith('/return')) return 'credit-note-create';
  if (pathname.startsWith('/invoices/')) return 'invoice-view';
  if (pathname.startsWith('/purchases/') && pathname.endsWith('/edit')) return 'purchase-create';
  if (pathname.startsWith('/purchases/') && pathname.endsWith('/debit-note')) return 'debit-note-create';
  if (pathname.startsWith('/purchases/')) return 'purchase-details';
  if (pathname.startsWith('/products/')) return 'product-details';
  if (pathname.startsWith('/customers/')) return 'customer-details';
  if (pathname.startsWith('/suppliers/')) return 'supplier-details';
  if (pathname.startsWith('/credit-notes/')) return 'credit-note-view';
  if (pathname.startsWith('/debit-notes/')) return 'debit-note-view';
  if (pathname.startsWith('/employees/')) return 'employee-detail';
  if (pathname.startsWith('/share/')) return 'public-invoice';
  return null;
}

export function isRouteLoaded(to) {
  const key = resolveRouteKey(to);
  if (!key) return true; // Eager or unknown routes never suspend on chunk load
  return loadedKeys.has(key);
}

export function preloadRoute(to) {
  const key = resolveRouteKey(to);
  if (!key || loadedKeys.has(key)) return Promise.resolve();
  const importer = importerByKey.get(key);
  if (!importer) return Promise.resolve();
  return importWithRetry(key, importer, 1, { allowReload: false }).catch(() => {
    // Prefetch failures are silent; real navigation will retry with boundary protection
  });
}

let idlePrefetchScheduled = false;

/**
 * Network-aware idle prefetch of the top operational pages after Dashboard mounts.
 * Strictly skips when Save-Data is enabled or on 2G/slow-2g connections.
 */
export function scheduleIdleRoutePrefetch() {
  if (idlePrefetchScheduled || typeof window === 'undefined') return;
  idlePrefetchScheduled = true;

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn?.saveData || ['slow-2g', '2g'].includes(conn?.effectiveType)) {
    return;
  }

  const topRoutes = ['/invoices', '/invoices/create', '/customers', '/products', '/collections', '/purchases'];
  const runBatch = () => {
    let idx = 0;
    const next = () => {
      if (idx >= topRoutes.length) return;
      const target = topRoutes[idx++];
      preloadRoute(target).finally(() => {
        setTimeout(next, 250);
      });
    };
    next();
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(runBatch, { timeout: 2500 });
  } else {
    setTimeout(runBatch, 1800);
  }
}
