import api from './api';
import { queryClient } from '../lib/queryClient';
import { invalidateCachePatterns } from '../hooks/useSWR';

const API_URL = '/debit-notes';

// Full stock/financial mutation invalidation (single batched localStorage + BroadcastChannel pass)
const invalidateDebitNoteMutationCaches = (options = {}) => {
  invalidateCachePatterns(
    [
      'debit-note',
      'purchase',
      'supplier',
      'products',
      'batches',
      'inventory-ledger',
      'dashboard'
    ],
    options
  );
  queryClient.invalidateQueries({ queryKey: ['reports', 'purchases'] });
  queryClient.invalidateQueries({ queryKey: ['inventory-analytics'] });
};

// Scoped metadata-only invalidation for Supplier Acceptance / GST CN reconciliation updates
const invalidateReconciliationCaches = (debitNoteId = null) => {
  const patterns = ['debit-notes', 'supplier-debit-notes-'];
  if (debitNoteId) patterns.push(`debit-note-${debitNoteId}`);
  else patterns.push('debit-note-');
  invalidateCachePatterns(patterns, {
    excludeKeys: debitNoteId ? [`debit-note-${debitNoteId}`] : []
  });
};

export const debitNoteService = {
  createDebitNote: async (data) => {
    const response = await api.post(API_URL, data);
    // Create page navigates away immediately — purge caches & notify other tabs without firing doomed in-tab refetches
    invalidateDebitNoteMutationCaches({ revalidateInTab: false });
    return response.data;
  },

  getDebitNotes: async (params = {}, options = {}) => {
    const response = await api.get(API_URL, { params, ...options });
    return response.data;
  },

  getDebitNoteStats: async () => {
    const response = await api.get(`${API_URL}/stats`);
    return response.data;
  },

  getDebitNote: async (id) => {
    const response = await api.get(`${API_URL}/${id}`);
    return response.data;
  },

  getDebitNotesByPurchase: async (purchaseId) => {
    const response = await api.get(`${API_URL}/purchase/${purchaseId}`);
    return response.data;
  },

  getDebitNotesBySupplier: async (supplierId, params = {}) => {
    const response = await api.get(`${API_URL}/supplier/${supplierId}`, { params });
    return response.data;
  },

  cancelDebitNote: async (id, cancelReason = '') => {
    const response = await api.post(`${API_URL}/${id}/cancel`, { cancelReason });
    invalidateDebitNoteMutationCaches({ excludeKeys: [`debit-note-${id}`] });
    return response.data;
  },

  updateReconciliation: async (id, payload) => {
    const response = await api.patch(`${API_URL}/${id}/reconciliation`, payload);
    invalidateReconciliationCaches(id);
    return response.data;
  },

  exportDebitNotes: async (params = {}) => {
    const response = await api.get(`${API_URL}/export`, {
      params,
      responseType: 'blob'
    });
    return response.data;
  }
};

export default debitNoteService;
