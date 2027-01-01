import api, { clearCache } from '../api';
import { invalidateCachePatterns } from '../../hooks';

const CREDIT_NOTE_MUTATION_CACHE_PATTERNS = [
  'credit-note',
  'credit-notes',
  'invoice',
  'invoices',
  'customers',
  'customer-outstanding',
  'credits',
  'inventory-ledger',
  'dashboard',
  'products',
  'batches'
];

/**
 * Credit Note Service (Sales Return — CGST Section 34(1))
 * Handles all credit note CRUD, cancellation, stats, and export API calls.
 */
export const creditNoteService = {
  /**
   * Create a credit note (sales return)
   */
  createCreditNote: async (data) => {
    const response = await api.post('/credit-notes', data);
    clearCache();
    invalidateCachePatterns(CREDIT_NOTE_MUTATION_CACHE_PATTERNS, { revalidateInTab: false });
    return response.data;
  },

  /**
   * Cancel an issued credit note atomically
   */
  cancelCreditNote: async (id, cancelReason) => {
    const response = await api.post(`/credit-notes/${id}/cancel`, { cancelReason });
    clearCache();
    invalidateCachePatterns(CREDIT_NOTE_MUTATION_CACHE_PATTERNS, { revalidateInTab: false });
    return response.data;
  },

  /**
   * Get paginated, filtered credit notes register
   */
  getCreditNotes: async (params = {}, options = {}) => {
    const response = await api.get('/credit-notes', { params, ...options });
    return response.data;
  },

  /**
   * Get register KPI statistics
   */
  getCreditNoteStats: async () => {
    const response = await api.get('/credit-notes/stats');
    return response.data;
  },

  /**
   * Get credit notes for a specific invoice (+ returnSummary excluding cancelled)
   */
  getCreditNotesByInvoice: async (invoiceId) => {
    const response = await api.get(`/credit-notes/invoice/${invoiceId}`);
    return response.data;
  },

  /**
   * Get a single credit note by ID
   */
  getCreditNote: async (id) => {
    const response = await api.get(`/credit-notes/${id}`);
    return response.data;
  },

  /**
   * Get credit notes for a specific customer
   */
  getCreditNotesByCustomer: async (customerId, params = {}) => {
    const response = await api.get(`/credit-notes/customer/${customerId}`, { params });
    return response.data;
  },

  /**
   * Export filtered credit notes register as CSV, Excel, or PDF blob
   */
  exportCreditNotes: async (params = {}) => {
    const response = await api.get('/credit-notes/export', {
      params,
      responseType: 'blob'
    });
    return response.data;
  },

  /**
   * Download single statutory Credit Note PDF blob
   */
  getCreditNotePDFBlob: async (id) => {
    const response = await api.get(`/credit-notes/${id}/pdf`, {
      responseType: 'blob'
    });
    return response.data;
  }
};

export default creditNoteService;
