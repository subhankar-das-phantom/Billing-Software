import api from '../api';

// ============= Payment APIs =============

/**
 * Record a new payment
 * @param {Object} paymentData - Payment details
 * @param {string} paymentData.invoiceId - Invoice ID
 * @param {number} paymentData.amount - Payment amount
 * @param {Date} paymentData.paymentDate - Payment date
 * @param {string} paymentData.paymentMethod - Payment method
 * @param {string} paymentData.referenceNumber - Reference/transaction number
 * @param {string} paymentData.notes - Notes
 */
export const recordPayment = async (paymentData) => {
  const response = await api.post('/payments', paymentData);
  return response.data;
};

/**
 * Record multiple FIFO payment allocations atomically in parallel.
 * Creates separate individual Payment / ManualEntry records per target.
 * @param {Object} fifoData - { customerId, allocations: [{ type, id, amount }], paymentDate, paymentMethod, referenceNumber, notes }
 */
export const recordFifoPayment = async (fifoData) => {
  const response = await api.post('/payments/fifo', fifoData);
  return response.data;
};

/**
 * Get all payments with optional filters
 * @param {Object} filters - Filter options
 */
export const getPayments = async (filters = {}) => {
  const params = new URLSearchParams();
  
  if (filters.page) params.append('page', filters.page);
  if (filters.limit) params.append('limit', filters.limit);
  if (filters.customerId) params.append('customerId', filters.customerId);
  if (filters.paymentMethod) params.append('paymentMethod', filters.paymentMethod);
  if (filters.startDate) params.append('startDate', filters.startDate);
  if (filters.endDate) params.append('endDate', filters.endDate);
  
  const response = await api.get(`/payments?${params.toString()}`);
  return response.data;
};

/**
 * Get single payment by ID
 * @param {string} paymentId - Payment ID
 */
export const getPayment = async (paymentId) => {
  const response = await api.get(`/payments/${paymentId}`);
  return response.data;
};

/**
 * Get payments by customer
 * @param {string} customerId - Customer ID
 * @param {Object} params - Query parameters (e.g. page, limit)
 */
export const getPaymentsByCustomer = async (customerId, params = {}) => {
  const query = new URLSearchParams(params).toString();
  const response = await api.get(`/payments/customer/${customerId}${query ? `?${query}` : ''}`);
  return response.data;
};

/**
 * Get payments by invoice
 * @param {string} invoiceId - Invoice ID
 */
export const getPaymentsByInvoice = async (invoiceId) => {
  const response = await api.get(`/payments/invoice/${invoiceId}`);
  return response.data;
};

/**
 * Update a payment
 * @param {string} paymentId - Payment ID
 * @param {Object} data - Updated payment data
 */
export const updatePayment = async (paymentId, data) => {
  const response = await api.put(`/payments/${paymentId}`, data);
  return response.data;
};

/**
 * Delete/reverse a payment
 * @param {string} paymentId - Payment ID
 */
export const deletePayment = async (paymentId) => {
  const response = await api.delete(`/payments/${paymentId}`);
  return response.data;
};

// ============= Credit Report APIs =============

/**
 * Get outstanding report - customers with pending amounts
 */
export const getOutstandingReport = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.page) query.append('page', params.page);
  if (params.limit) query.append('limit', params.limit);
  const queryStr = query.toString();
  const response = await api.get(`/reports/outstanding${queryStr ? `?${queryStr}` : ''}`);
  return response.data;
};

/**
 * Get ageing report - breakdown by days overdue
 */
export const getAgeingReport = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.page) query.append('page', params.page);
  if (params.limit) query.append('limit', params.limit);
  const queryStr = query.toString();
  const response = await api.get(`/reports/ageing${queryStr ? `?${queryStr}` : ''}`);
  return response.data;
};

/**
 * Get credit stats for dashboard
 */
export const getCreditStats = async () => {
  const response = await api.get('/reports/credit-stats');
  return response.data;
};

/**
 * Get recent payments
 * @param {number} limit - Number of payments to fetch
 */
export const getRecentPayments = async (limit = 20) => {
  const response = await api.get(`/reports/recent-payments?limit=${limit}`);
  return response.data;
};

// ============= Helper Functions =============

/**
 * Payment method options
 */
export const PAYMENT_METHODS = [
  { value: 'Cash', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'Bank Transfer', label: 'Bank Transfer' },
  { value: 'Cheque', label: 'Cheque' },
  { value: 'NEFT/RTGS', label: 'NEFT/RTGS' }
];

/**
 * Get payment status badge color
 * @param {string} status - Payment status
 */
export const getPaymentStatusColor = (status) => {
  switch (status) {
    case 'Paid':
      return 'success';
    case 'Partial':
      return 'warning';
    case 'Unpaid':
      return 'danger';
    default:
      return 'default';
  }
};

export default {
  recordPayment,
  recordFifoPayment,
  getPayments,
  getPayment,
  getPaymentsByCustomer,
  getPaymentsByInvoice,
  updatePayment,
  deletePayment,
  getOutstandingReport,
  getAgeingReport,
  getCreditStats,
  getRecentPayments,
  PAYMENT_METHODS,
  getPaymentStatusColor
};
