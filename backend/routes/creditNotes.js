const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const router = express.Router();
const {
  createCreditNote,
  cancelCreditNote,
  getCreditNotes,
  getCreditNoteStats,
  getCreditNotesByInvoice,
  getCreditNotesByCustomer,
  getCreditNote
} = require('../controllers/creditNoteController');
const {
  exportCreditNotes,
  generateSingleCreditNotePDF
} = require('../controllers/creditNoteExportController');
const { protect, requirePermission } = require('../middleware/auth');
const {
  createCreditNoteValidator,
  cancelCreditNoteValidator,
  mongoIdParam,
  validateMongoIdParam,
  paginationQuery
} = require('../middleware/validators');
const { checkSubscription, checkFeatureAccess, checkWriteAccess } = require('../saas/middleware');
const { Feature } = require('../saas/shared/features');
const getTenantId = require('../utils/getTenantId');

const exportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  keyGenerator: (req) => {
    const tid = getTenantId(req) || 'anon';
    const uid = req.user?._id ? String(req.user._id) : ipKeyGenerator(req.ip || '127.0.0.1');
    return `cn-export:${String(tid)}:${uid}`;
  },
  message: {
    success: false,
    message: 'Too many export requests. Please wait a minute and try again.'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Apply protection and subscription check to all routes
router.use(protect);
router.use(checkSubscription);
router.use(checkFeatureAccess(Feature.CREDIT_NOTES));

// Static routes before :id
router.get('/stats', requirePermission('creditNotes', 'view'), getCreditNoteStats);
router.get('/export', exportLimiter, requirePermission('creditNotes', 'view'), exportCreditNotes);

router.route('/')
  .get(requirePermission('creditNotes', 'view'), paginationQuery, getCreditNotes)
  .post(checkWriteAccess, requirePermission('creditNotes', 'create'), createCreditNoteValidator, createCreditNote);

router.get('/invoice/:invoiceId', requirePermission('creditNotes', 'view'), validateMongoIdParam('invoiceId'), getCreditNotesByInvoice);
router.get('/customer/:customerId', requirePermission('creditNotes', 'view'), validateMongoIdParam('customerId'), getCreditNotesByCustomer);
router.get('/:id/pdf', exportLimiter, requirePermission('creditNotes', 'view'), mongoIdParam, generateSingleCreditNotePDF);
router.post('/:id/cancel', checkWriteAccess, requirePermission('creditNotes', 'cancel'), cancelCreditNoteValidator, cancelCreditNote);
router.get('/:id', requirePermission('creditNotes', 'view'), mongoIdParam, getCreditNote);

module.exports = router;
